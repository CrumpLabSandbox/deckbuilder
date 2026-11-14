// Hearts: four players, standard rules. DOM-free engine.
import { makeRng } from '../../platform/rng.js';

export const SUITS = ['C', 'D', 'S', 'H'];
export const SUIT_INFO = {
  C: { glyph: '♣', name: 'clubs', one: 'club', red: false },
  D: { glyph: '♦', name: 'diamonds', one: 'diamond', red: true },
  S: { glyph: '♠', name: 'spades', one: 'spade', red: false },
  H: { glyph: '♥', name: 'hearts', one: 'heart', red: true },
};
export const SEATS = ['South', 'West', 'North', 'East'];
export const DIRS = ['left', 'right', 'across', 'none'];
export const DEFAULTS = { target: 100, jackDiamonds: false };
export const rankName = (r) => ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' })[r] || String(r);
export const cardName = (c) => `${rankName(c.rank)}${SUIT_INFO[c.suit].glyph}`;
export const isQS = (c) => c.suit === 'S' && c.rank === 12;
export const isJD = (c) => c.suit === 'D' && c.rank === 11;
export const cardPoints = (c, opts) => (c.suit === 'H' ? 1 : isQS(c) ? 13 : opts.jackDiamonds && isJD(c) ? -10 : 0);
export const passTarget = (p, dir) => (dir === 'left' ? (p + 1) % 4 : dir === 'right' ? (p + 3) % 4 : dir === 'across' ? (p + 2) % 4 : p);

function log(G, msg, kind = 'info') { G.log.push({ hand: G.handNo, msg, kind }); if (G.log.length > 400) G.log.splice(0, G.log.length - 400); }
const nm = (G, p) => G.players[p].name;
const you = (G, p) => G.players[p].name === 'You';
const say = (G, p, v) => `${nm(G, p)} ${you(G, p) ? v.replace(/es\b/, 'e').replace(/s\b/, '') : v}`;
const sortHand = (h) => h.sort((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || a.rank - b.rank);

export function newGame({ seed, players, options = {} }) {
  const G = {
    seed: String(seed), rng: makeRng(seed), opts: { ...DEFAULTS, ...options }, log: [],
    players: players.map((s, i) => ({ idx: i, name: s.name || SEATS[i], kind: s.kind || 'bot', level: s.level || 'normal', hand: [], score: 0, handPts: 0, taken: [] })),
    handNo: 0, phase: 'pass', dir: 'left', passes: {}, received: {}, passedTo: {},
    trick: null, turn: 0, heartsBroken: false, tricksPlayed: 0, played: [], voids: [[], [], [], []], lastTrick: null,
    history: [], winners: null, lastHand: null,
  };
  startHand(G);
  return G;
}

function startHand(G) {
  G.handNo++;
  let uid = 0;
  const deck = [];
  for (const s of SUITS) for (let r = 2; r <= 14; r++) deck.push({ uid: ++uid, suit: s, rank: r });
  const d = G.rng.shuffle(deck);
  G.players.forEach((p, i) => { p.hand = sortHand(d.slice(i * 13, i * 13 + 13)); p.handPts = 0; p.taken = []; });
  G.dir = DIRS[(G.handNo - 1) % 4];
  G.passes = {}; G.received = {}; G.passedTo = {};
  G.played = []; G.voids = [[], [], [], []]; G.heartsBroken = false; G.tricksPlayed = 0; G.lastTrick = null;
  log(G, `Hand ${G.handNo}. ${G.dir === 'none' ? 'No passing this hand.' : `Pass three cards ${G.dir === 'across' ? 'across' : `to the ${G.dir}`}.`}`, 'head');
  if (G.dir === 'none') startPlay(G); else G.phase = 'pass';
}

export const needsPass = (G) => (G.phase === 'pass' ? G.players.filter((p) => !G.passes[p.idx]).map((p) => p.idx) : []);
export function choosePass(G, p, uids) {
  if (G.phase !== 'pass' || G.passes[p] || uids.length !== 3 || new Set(uids).size !== 3) return false;
  const hand = G.players[p].hand;
  if (!uids.every((u) => hand.some((c) => c.uid === u))) return false;
  G.passes[p] = uids;
  if (needsPass(G).length) return true;
  // Everyone has chosen: exchange.
  const moving = G.players.map((pl) => pl.hand.filter((c) => G.passes[pl.idx].includes(c.uid)));
  G.players.forEach((pl) => { pl.hand = pl.hand.filter((c) => !G.passes[pl.idx].includes(c.uid)); });
  G.players.forEach((pl, i) => {
    const t = passTarget(i, G.dir);
    G.players[t].hand.push(...moving[i]);
    sortHand(G.players[t].hand);
    G.received[t] = moving[i].map((c) => c.uid);
    G.passedTo[i] = { to: t, uids: moving[i].map((c) => c.uid) };
  });
  log(G, `Everyone passes three cards ${G.dir === 'across' ? 'across' : `to the ${G.dir}`}.`);
  startPlay(G);
  return true;
}

function startPlay(G) {
  const lead = G.players.findIndex((p) => p.hand.some((c) => c.suit === 'C' && c.rank === 2));
  G.trick = { leader: lead, cards: [] };
  G.turn = lead;
  G.phase = 'play';
  log(G, `${say(G, lead, 'holds')} the 2♣ and lead${you(G, lead) ? '' : 's'}.`);
}

export const ledSuit = (G) => (G.trick && G.trick.cards.length ? G.trick.cards[0].card.suit : null);
export function legalCards(G, p) {
  const hand = G.players[p].hand, led = ledSuit(G), first = G.tricksPlayed === 0;
  if (!led) {
    if (first) return hand.filter((c) => c.suit === 'C' && c.rank === 2);
    if (!G.heartsBroken) { const non = hand.filter((c) => c.suit !== 'H'); if (non.length) return non; }
    return hand.slice();
  }
  const follow = hand.filter((c) => c.suit === led);
  if (follow.length) return follow;
  if (first) { const safe = hand.filter((c) => c.suit !== 'H' && !isQS(c)); if (safe.length) return safe; }
  return hand.slice();
}
export function illegalReason(G, p, card) {
  const led = ledSuit(G);
  if (!led && G.tricksPlayed === 0) return 'The 2♣ must lead the first trick.';
  if (!led && card.suit === 'H' && !G.heartsBroken) return 'Hearts have not been broken yet, so you cannot lead one.';
  if (led && card.suit !== led) return `You must follow ${SUIT_INFO[led].name} while you have them.`;
  if (G.tricksPlayed === 0) return 'No points on the first trick: no hearts and no Q♠ unless you have nothing else.';
  return '';
}
export const trickWinner = (cards) => { const led = cards[0].card.suit; return cards.filter((e) => e.card.suit === led).reduce((a, b) => (b.card.rank > a.card.rank ? b : a)); };
export const trickPoints = (cards, opts) => cards.reduce((s, e) => s + cardPoints(e.card, opts), 0);

export function playCard(G, uid) {
  if (G.phase !== 'play') return false;
  const p = G.turn, hand = G.players[p].hand;
  if (!legalCards(G, p).some((c) => c.uid === uid)) return false;
  const card = hand.splice(hand.findIndex((c) => c.uid === uid), 1)[0];
  const led = ledSuit(G);
  if (led && card.suit !== led && !G.voids[p].includes(led)) G.voids[p].push(led);
  G.trick.cards.push({ p, card });
  G.played.push(card);
  if (card.suit === 'H' && !G.heartsBroken) { G.heartsBroken = true; log(G, `Hearts are broken by ${nm(G, p)}.`, 'broken'); }
  if (G.trick.cards.length < 4) { G.turn = (p + 1) % 4; return true; }
  const w = trickWinner(G.trick.cards), pts = trickPoints(G.trick.cards, G.opts);
  G.players[w.p].taken.push(...G.trick.cards.map((e) => e.card));
  G.players[w.p].handPts += pts;
  G.lastTrick = { cards: G.trick.cards.slice(), winner: w.p, pts };
  G.phase = 'trickdone';
  log(G, `${say(G, w.p, 'takes')} the trick with the ${cardName(w.card)}${pts ? ` (${pts > 0 ? '+' : ''}${pts} point${Math.abs(pts) === 1 ? '' : 's'})` : ''}: ${G.trick.cards.map((e) => cardName(e.card)).join(' ')}.`, pts ? 'pts' : 'trick');
  return true;
}

export function collect(G) {
  if (G.phase !== 'trickdone') return false;
  G.tricksPlayed++;
  if (G.tricksPlayed === 13) { scoreHand(G); return true; }
  G.trick = { leader: G.lastTrick.winner, cards: [] };
  G.turn = G.lastTrick.winner;
  G.phase = 'play';
  return true;
}

function scoreHand(G) {
  const raw = G.players.map((p) => p.taken.filter((c) => c.suit === 'H').length + (p.taken.some(isQS) ? 13 : 0));
  const jd = G.players.map((p) => (G.opts.jackDiamonds && p.taken.some(isJD) ? -10 : 0));
  const moon = raw.findIndex((x) => x === 26);
  const add = raw.map((x, i) => (moon >= 0 ? (i === moon ? 0 : 26) : x) + jd[i]);
  G.players.forEach((p, i) => { p.score += add[i]; });
  G.lastHand = { add, raw, moon, scores: G.players.map((p) => p.score) };
  G.history.push(add);
  if (moon >= 0) log(G, `${nm(G, moon)} shot the moon! Everyone else takes 26.`, 'moon');
  log(G, `Hand ${G.handNo}: ${G.players.map((p, i) => `${p.name} +${add[i]}`).join(', ')}.`, 'score');
  const top = Math.max(...G.players.map((p) => p.score));
  if (top >= G.opts.target) {
    const low = Math.min(...G.players.map((p) => p.score));
    G.winners = G.players.filter((p) => p.score === low).map((p) => p.idx);
    G.phase = 'over';
    log(G, `Someone reached ${G.opts.target}. ${G.winners.map((i) => nm(G, i)).join(' and ')} win${G.winners.length === 1 && !you(G, G.winners[0]) ? 's' : ''} with ${low}.`, 'score');
  } else G.phase = 'handover';
}
export function nextHand(G) { if (G.phase !== 'handover') return false; startHand(G); return true; }

export function cloneGame(G, salt) {
  const { rng, log: _l, history: _h, ...rest } = G;
  const C = structuredClone(rest);
  C.log = []; C.history = [];
  C.rng = makeRng(`${G.seed}:${salt}`);
  return C;
}
