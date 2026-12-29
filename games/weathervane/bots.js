import { legal, play, draw, stop, soakUp, SUIT_KEYS } from './engine.js';

const count = (hand, s) => hand.filter((c) => c.s === s).length;
export const bestSuit = (hand) => SUIT_KEYS.reduce((a, b) => (count(hand, b) > count(hand, a) ? b : a));

export function pickCard(G, p) {
  const pl = G.players[p], L = legal(G, p);
  if (!L.length) return null;
  if (pl.level === 'easy') {
    if (G.more && G.rng.next() < 0.5) return null; // often forgets to lay the whole front
    return L[Math.floor(G.rng.next() * L.length)];
  }
  const next = G.players[(p + 1) % G.n].hand.length, left = pl.hand.length;
  const lowest = Math.min(...G.players.filter((q) => q.idx !== p).map((q) => q.hand.length));
  let best = null, top = -Infinity;
  for (const c of L) {
    const rest = pl.hand.filter((x) => x.id !== c.id);
    let v = G.rng.next() * 0.5;
    if (left === 1) v += 100;
    if (c.wild) v += left <= 3 ? 1 : -4; // hold a Forecast for the end
    else {
      v += count(rest, c.s) * 0.6; // leave a weather showing that I hold
      if (c.n) v += 3 * rest.filter((x) => x.n === c.n).length;
      else if (c.s === 'sun') v += count(rest, 'sun') ? 3 : -1;
      else if (c.s === 'rain' || c.s === 'snow') v += next <= 3 ? 4 : 1;
      else v += lowest < left ? 1 : 0;
    }
    if (v > top) { top = v; best = c; }
  }
  return best;
}
// One bot action. Returns false only if nothing was possible.
export function botStep(G) {
  const p = G.turn, c = pickCard(G, p);
  if (c) return play(G, p, c.id, c.wild ? bestSuit(G.players[p].hand.filter((x) => x.id !== c.id)) : undefined);
  if (G.soak) return soakUp(G, p);
  if (G.more || G.drew) return stop(G, p);
  return draw(G, p) !== null;
}
