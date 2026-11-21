// Hold'em bots: estimate the chance of winning by dealing out random futures, then compare with the price.
import { evaluate, compare, freshDeck, legal, pot, live } from './engine.js';

// Chance that `hole` wins against `nOpp` random hands on this board.
export function equity(hole, board, nOpp, samples = 220) {
  const known = new Set([...hole, ...board].map((c) => c.r * 4 + c.s));
  const deck = freshDeck().filter((c) => !known.has(c.r * 4 + c.s));
  const need = 5 - board.length + 2 * nOpp;
  let win = 0;
  for (let s = 0; s < samples; s++) {
    for (let i = 0; i < need; i++) { const j = i + Math.floor(Math.random() * (deck.length - i)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    const full = board.concat(deck.slice(0, 5 - board.length));
    const mine = evaluate(hole.concat(full));
    let best = 1, ties = 1, at = 5 - board.length;
    for (let o = 0; o < nOpp && best > 0; o++, at += 2) {
      const d = compare(mine, evaluate([deck[at], deck[at + 1], ...full]));
      if (d < 0) best = 0; else if (d === 0) ties++;
    }
    win += best / ties;
  }
  return win / samples;
}

export function botAct(G, idx) {
  const p = G.players[idx], L = legal(G, idx);
  const nOpp = live(G).length - 1, P = pot(G), rnd = Math.random(), pre = G.phase === 'preflop';
  const odds = L.toCall / (P + L.toCall || 1);
  const call = { type: 'call' }, fold = { type: 'fold' };
  const raise = (frac) => ({ type: 'raise', to: G.currentBet + Math.max(G.minRaise, Math.round((P + L.toCall) * frac / 10) * 10) });
  if (p.level === 'easy') {
    const eq = equity(p.hole, G.board, nOpp, 120);
    if (L.toCall === 0) return rnd < 0.1 && L.canRaise ? raise(0.5) : call;
    return eq > odds * 0.75 || rnd < 0.15 ? call : fold;
  }
  const canRaise = L.canRaise && G.raises < 3;
  if (pre) {
    // Before the flop, judge the two cards against one random hand.
    const hu = equity(p.hole, [], 1, 260), price = L.toCall / G.bb;
    if (canRaise && hu > 0.6 + 0.03 * G.raises && rnd < 0.75) return raise(hu > 0.68 ? 1 : 0.8);
    if (L.toCall === 0) return call;
    return hu > 0.49 + Math.min(0.17, 0.012 * price) ? call : fold;
  }
  const eq = equity(p.hole, G.board, nOpp);
  const strong = Math.min(0.72, 1.8 / (nOpp + 1));
  if (L.toCall === 0) {
    if (canRaise && eq > strong && rnd < 0.8) return raise(0.5 + 0.4 * Math.random());
    if (canRaise && eq > strong * 0.75 && rnd < 0.3) return raise(0.4);
    if (canRaise && rnd < 0.07) return raise(0.6); // a bluff now and then
    return call;
  }
  if (canRaise && eq > Math.min(0.88, strong + 0.12) && rnd < 0.7) return raise(0.8);
  const need = odds + (L.toCall > P * 0.35 ? 0.09 : 0.03);
  return eq >= need ? call : fold;
}
