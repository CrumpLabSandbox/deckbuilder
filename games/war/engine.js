// War: the classic card game for 2-4 players. DOM-free engine.
import { makeRng } from '../../platform/rng.js';

export const SUITS = ['S', 'H', 'D', 'C'];
export const SUIT_INFO = { S: { glyph: '♠', red: false }, H: { glyph: '♥', red: true }, D: { glyph: '♦', red: true }, C: { glyph: '♣', red: false } };
export const rankName = (r) => ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' })[r] || String(r);
export const rankWord = (r) => ({ 11: 'jack', 12: 'queen', 13: 'king', 14: 'ace' })[r] || String(r);
// warDown: cards placed face down in a war. limit: battles before "most cards wins" (null = play to the end).
// shuffleWinnings: shuffle won cards before they go under your pile (prevents endless games).
export const DEFAULTS = { warDown: 3, limit: null, shuffleWinnings: true, hardCap: 5000 };

function log(G, msg, kind = 'info') { G.log.push({ msg, kind, battle: G.battle }); if (G.log.length > 300) G.log.splice(0, G.log.length - 300); }
const nm = (G, p) => G.players[p].name;
const you = (G, p) => G.players[p].name === 'You';

export function newGame({ seed, players, options = {} }) {
  const G = {
    seed: String(seed), rng: makeRng(seed), opts: { ...DEFAULTS, ...options }, log: [],
    players: players.map((s, i) => ({ idx: i, name: s.name || `Player ${i + 1}`, kind: s.kind || 'bot', pile: [], won: 0, out: false })),
    battle: 0, phase: 'flip', contenders: [], flipped: [], table: [], warDepth: 0, last: null, winners: null, endReason: null,
    stats: { wars: 0, doubleWars: 0, biggestPot: 0, longest: 0 },
  };
  let uid = 0;
  const deck = [];
  for (const s of SUITS) for (let r = 2; r <= 14; r++) deck.push({ uid: ++uid, suit: s, rank: r });
  const shuffled = G.rng.shuffle(deck);
  shuffled.forEach((c, i) => G.players[i % G.players.length].pile.push(c));
  log(G, `The deck is split: ${G.players.map((p) => `${p.name} ${p.pile.length}`).join(', ')}.`, 'head');
  startBattle(G);
  return G;
}

export const alive = (G) => G.players.filter((p) => p.pile.length > 0 || G.contenders.includes(p.idx) && G.table.some((t) => t.p === p.idx));
function startBattle(G) {
  G.battle++;
  G.table = [];
  G.warDepth = 0;
  G.contenders = G.players.filter((p) => p.pile.length > 0).map((p) => p.idx);
  G.flipped = [];
  G.phase = 'flip';
  G.last = null;
}
// Players who still need to flip in the current step.
export const waiting = (G) => (G.phase === 'flip' || G.phase === 'war' ? G.contenders.filter((p) => !G.flipped.includes(p)) : []);

// One player turns over their card(s) for this step: one card in a battle, or the war cards in a war.
export function flip(G, p) {
  if (!waiting(G).includes(p)) return false;
  const pl = G.players[p];
  const spot = G.table.find((t) => t.p === p) || (G.table.push({ p, cards: [] }), G.table[G.table.length - 1]);
  if (G.phase === 'war') {
    // Face-down cards first; if short of cards, keep the last one to play face up.
    const down = Math.min(G.opts.warDown, Math.max(0, pl.pile.length - 1));
    for (let k = 0; k < down; k++) spot.cards.push({ card: pl.pile.shift(), up: false });
  }
  if (pl.pile.length) spot.cards.push({ card: pl.pile.shift(), up: true });
  G.flipped.push(p);
  if (!waiting(G).length) resolve(G);
  return true;
}
export const faceUp = (G, p) => { const s = G.table.find((t) => t.p === p); if (!s) return null; const ups = s.cards.filter((x) => x.up); return ups.length ? ups[ups.length - 1].card : null; };
export const potSize = (G) => G.table.reduce((s, t) => s + t.cards.length, 0);

function resolve(G) {
  // Contenders who could not put down a face-up card this step drop out of the fight.
  const able = G.contenders.filter((p) => faceUp(G, p) && G.table.find((t) => t.p === p).cards[G.table.find((t) => t.p === p).cards.length - 1].up);
  const lastUp = (p) => { const s = G.table.find((t) => t.p === p); const c = s.cards[s.cards.length - 1]; return c.up ? c.card : null; };
  const fighters = G.contenders.filter((p) => lastUp(p));
  if (!fighters.length) return finishBattle(G, null);
  const top = Math.max(...fighters.map((p) => lastUp(p).rank));
  const best = fighters.filter((p) => lastUp(p).rank === top);
  const shown = fighters.map((p) => `${nm(G, p)} ${rankName(lastUp(p).rank)}${SUIT_INFO[lastUp(p).suit].glyph}`).join(', ');
  if (best.length === 1) {
    log(G, `${G.warDepth ? 'War cards: ' : ''}${shown}. ${nm(G, best[0])} take${you(G, best[0]) ? '' : 's'} ${potSize(G)} card${potSize(G) === 1 ? '' : 's'}.`, G.warDepth ? 'warwin' : 'win');
    return finishBattle(G, best[0]);
  }
  // Tie at the top: war among the tied players who still have cards.
  const canFight = best.filter((p) => G.players[p].pile.length > 0);
  G.warDepth++;
  G.stats.wars += G.warDepth === 1 ? 1 : 0;
  if (G.warDepth === 2) G.stats.doubleWars++;
  log(G, `${shown}. ${best.map((p) => nm(G, p)).join(' and ')} tie with ${rankWord(top)}s: ${G.warDepth === 1 ? 'WAR!' : G.warDepth === 2 ? 'DOUBLE WAR!' : `WAR x${G.warDepth}!`}`, 'war');
  if (canFight.length === 0) return finishBattle(G, best[G.rng.int(best.length)]);
  if (canFight.length === 1) { log(G, `${best.filter((p) => !canFight.includes(p)).map((p) => nm(G, p)).join(' and ')} ${best.length - canFight.length === 1 ? 'has' : 'have'} no cards left to fight with.`, 'war'); return finishBattle(G, canFight[0]); }
  G.contenders = canFight;
  G.flipped = [];
  G.phase = 'war';
  G.last = { type: 'war', tied: best, rank: top };
}

function finishBattle(G, w) {
  const cards = G.table.flatMap((t) => t.cards.map((x) => x.card));
  G.stats.biggestPot = Math.max(G.stats.biggestPot, cards.length);
  if (w !== null) {
    const pile = G.opts.shuffleWinnings ? G.rng.shuffle(cards) : cards;
    G.players[w].pile.push(...pile);
    G.players[w].won++;
  }
  G.last = { type: 'won', winner: w, n: cards.length, war: G.warDepth, table: G.table.map((t) => ({ p: t.p, cards: t.cards.slice() })) };
  G.phase = 'shown';
  for (const p of G.players) if (!p.out && !p.pile.length) { p.out = true; log(G, `${p.name} ${you(G, p.idx) ? 'are' : 'is'} out of cards!`, 'out'); }
}

// After a won battle has been shown, move on (or end the game).
export function next(G) {
  if (G.phase !== 'shown') return false;
  const left = G.players.filter((p) => p.pile.length > 0);
  if (left.length <= 1) return end(G, left.length ? `${left[0].name} ${you(G, left[0].idx) ? 'have' : 'has'} all 52 cards.` : 'Nobody has cards left.');
  if (G.opts.limit && G.battle >= G.opts.limit) return end(G, `${G.opts.limit} battles have been fought: most cards wins.`);
  if (G.battle >= G.opts.hardCap) return end(G, 'The armies are exhausted after a very long war: most cards wins.');
  startBattle(G);
  return true;
}
function end(G, reason) {
  G.phase = 'over';
  const most = Math.max(...G.players.map((p) => p.pile.length));
  G.winners = G.players.filter((p) => p.pile.length === most).map((p) => p.idx);
  G.endReason = reason;
  log(G, `${reason} ${G.winners.map((i) => nm(G, i)).join(' and ')} win${G.winners.length === 1 && !you(G, G.winners[0]) ? 's' : ''}!`, 'end');
  return true;
}
