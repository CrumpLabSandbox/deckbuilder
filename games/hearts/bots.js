// Hearts bots. Easy plays any legal card. Normal follows sound habits (duck, dump the queen, shed
// high cards when void). Hard samples the hidden hands and plays the rest of the hand out with the
// normal policy for each card it could play.
import { legalCards, playCard, choosePass, collect, trickWinner, trickPoints, cloneGame, isQS, needsPass, SUITS, cardName } from './engine.js';

export const SAMPLES = { easy: 0, normal: 0, hard: 24 };

export function choosePassCards(G, p) {
  const hand = G.players[p].hand;
  const count = (s) => hand.filter((c) => c.suit === s).length;
  const lowSpades = hand.filter((c) => c.suit === 'S' && c.rank < 12).length;
  const danger = (c) => {
    if (isQS(c)) return lowSpades >= 4 ? 30 : 100;
    if (c.suit === 'S' && c.rank > 12) return lowSpades >= 4 ? 25 : 90;
    let d = c.rank;
    if (c.suit === 'H') d += 12;
    if ((c.suit === 'C' || c.suit === 'D') && count(c.suit) <= 2) d += 15; // try to make a void
    if (c.suit === 'C' && c.rank === 2) d -= 30;
    return d;
  };
  return hand.slice().sort((a, b) => danger(b) - danger(a)).slice(0, 3).map((c) => c.uid);
}

export function heuristicPlay(G, p) {
  const legal = legalCards(G, p), tr = G.trick.cards, hand = G.players[p].hand;
  const qsOut = !G.played.some(isQS);
  const by = (f) => legal.slice().sort(f);
  if (legal.length === 1) return legal[0];
  if (!tr.length) {
    const holdHighSpade = hand.some((c) => c.suit === 'S' && c.rank >= 12);
    const spades = legal.filter((c) => c.suit === 'S' && c.rank < 12);
    if (qsOut && !holdHighSpade && spades.length) return spades.sort((a, b) => a.rank - b.rank)[0]; // flush out the queen
    const nonH = legal.filter((c) => c.suit !== 'H' && !(c.suit === 'S' && c.rank >= 12));
    const pool = nonH.length ? nonH : legal;
    return pool.slice().sort((a, b) => a.rank - b.rank)[0];
  }
  const led = tr[0].card.suit, win = trickWinner(tr), last = tr.length === 3, pts = trickPoints(tr, G.opts);
  if (legal[0].suit === led) {
    const below = legal.filter((c) => c.rank < win.card.rank);
    if (below.length) {
      const qs = below.find(isQS);
      if (qs) return qs;
      return below.sort((a, b) => b.rank - a.rank)[0];
    }
    const nonQ = legal.filter((c) => !isQS(c));
    if (last && pts <= 0) return (nonQ.length ? nonQ : legal).sort((a, b) => b.rank - a.rank)[0];
    if (led === 'S' && qsOut && nonQ.length) return nonQ.sort((a, b) => a.rank - b.rank)[0];
    return (nonQ.length ? nonQ : legal).sort((a, b) => (last ? b.rank - a.rank : a.rank - b.rank))[0];
  }
  // Void in the led suit: unload.
  const qs = legal.find(isQS); if (qs) return qs;
  if (qsOut) { const big = legal.filter((c) => c.suit === 'S' && c.rank > 12); if (big.length) return big.sort((a, b) => b.rank - a.rank)[0]; }
  const hearts = legal.filter((c) => c.suit === 'H'); if (hearts.length) return hearts.sort((a, b) => b.rank - a.rank)[0];
  const cnt = (s) => hand.filter((c) => c.suit === s).length;
  return by((a, b) => cnt(a.suit) - cnt(b.suit) || b.rank - a.rank)[0];
}

function sampleWorld(G, p, salt) {
  const C = cloneGame(G, salt);
  const others = [0, 1, 2, 3].filter((q) => q !== p);
  const myPass = G.passedTo[p];
  const fixed = new Map(others.map((q) => [q, []]));
  if (myPass && myPass.to !== p) {
    const tgt = C.players[myPass.to];
    fixed.set(myPass.to, tgt.hand.filter((c) => myPass.uids.includes(c.uid)));
  }
  const fixedIds = new Set([...fixed.values()].flat().map((c) => c.uid));
  let pool = C.rng.shuffle(others.flatMap((q) => C.players[q].hand).filter((c) => !fixedIds.has(c.uid)));
  const order = C.rng.shuffle(others.slice());
  // Players with more known voids pick first so the constraints can be met.
  order.sort((a, b) => G.voids[b].length - G.voids[a].length);
  for (const q of order) {
    const keep = fixed.get(q), need = C.players[q].hand.length - keep.length;
    const fits = pool.filter((c) => !G.voids[q].includes(c.suit));
    const take = (fits.length >= need ? fits : pool).slice(0, need);
    pool = pool.filter((c) => !take.includes(c));
    C.players[q].hand = [...keep, ...take];
  }
  return C;
}
function rollout(C, p) {
  let guard = 0;
  const before = C.players.map((q) => q.score);
  while (C.phase !== 'handover' && C.phase !== 'over' && guard++ < 200) {
    if (C.phase === 'trickdone') { collect(C); continue; }
    playCard(C, heuristicPlay(C, C.turn).uid);
  }
  const gain = C.players.map((q, i) => q.score - before[i]);
  const others = gain.filter((_, i) => i !== p);
  return others.reduce((s, x) => s + x, 0) / 3 - gain[p]; // higher is better for p
}

export function choosePlay(G, p) {
  const level = G.players[p].level, legal = legalCards(G, p);
  if (legal.length === 1) return legal[0];
  if (level === 'easy') return legal[Math.floor(G.rng.next() * legal.length)];
  if (level === 'normal') return heuristicPlay(G, p);
  let best = null, bestV = -Infinity;
  for (const c of legal) {
    let tot = 0;
    for (let s = 0; s < SAMPLES.hard; s++) {
      const C = sampleWorld(G, p, `${G.handNo}:${G.played.length}:${c.uid}:${s}`);
      playCard(C, c.uid);
      tot += rollout(C, p);
    }
    if (tot > bestV) { bestV = tot; best = c; }
  }
  return best;
}

// Let every bot that still needs to pass choose its cards.
export function botsPass(G) { for (const p of needsPass(G)) if (G.players[p].kind === 'bot') choosePass(G, p, G.players[p].level === 'easy' ? G.players[p].hand.slice(0, 3).map((c) => c.uid) : choosePassCards(G, p)); }
export function botPlay(G) { return playCard(G, choosePlay(G, G.turn).uid); }
