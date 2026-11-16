// Potluck bots. The same reasoning drives the computer players and the equilibrium search in sim.mjs.
import { hasCasserole, treatsLeft, submit, waiting, aloneCost, mult } from './engine.js';

// Base chance that a player who still holds the Casserole serves it, by round (index 0 = round 1),
// scaled down when few players are richer than them. Found by `sim.mjs eq`: at these rates no
// timing of the Casserole does better than any other.
export const HAZARD = {
  3: [0.08, 0.10, 0.13, 0.17, 0.35],
  4: [0.18, 0.18, 0.23, 0.30, 0.52],
  5: [0.28, 0.24, 0.31, 0.36, 0.56],
  6: [0.23, 0.27, 0.29, 0.34, 0.58],
};
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

// Players a lone Casserole from `j` could bite: everyone else, or only those richer than j.
export function victimsOf(G, j) {
  const c = G.players[j].chips;
  return G.players.filter((q) => q.idx !== j && (!G.opts.richerOnly || (G.opts.richerOnly === 2 ? q.chips >= c : q.chips > c))).map((q) => q.idx);
}
// Chance that player j serves the Casserole this round.
export function trapProb(G, j, hz) {
  const pl = G.players[j];
  if (!hasCasserole(pl)) return 0;
  if (!treatsLeft(pl).length) return 1;
  const v = victimsOf(G, j).length;
  if (!v) return 0;
  const base = hz[Math.min(G.round - 1, hz.length - 1)];
  return Math.min(0.95, base * Math.sqrt(v / (G.n - 1)));
}

// How much player `me` expects to gain by eating each other player's dish this round.
export function eatValues(G, me, myCard, hazard) {
  const hz = hazard || G.opts.hazard || HAZARD[G.n];
  const q = G.players.map((pl) => trapProb(G, pl.idx, hz));
  const out = [];
  for (const pl of G.players) {
    if (pl.idx === me) continue;
    const t = treatsLeft(pl);
    let lone = myCard === 'C' ? 0 : 1;
    for (const k of G.players) if (k.idx !== me && k.idx !== pl.idx) lone *= 1 - q[k.idx];
    const bites = !G.opts.richerOnly || (G.opts.richerOnly === 2 ? G.players[me].chips >= pl.chips : G.players[me].chips > pl.chips);
    const cost = (bites ? aloneCost(G) : 0) * lone + G.opts.shared * (1 - lone); // shared may be negative (a refund)
    const ev = (1 - q[pl.idx]) * mean(t) * mult(G) - q[pl.idx] * cost;
    out.push({ p: pl.idx, ev, q: q[pl.idx] });
  }
  return out;
}

export function chooseRefuse(G, me, myCard, { temp = 0.5, hazard } = {}) {
  const vals = eatValues(G, me, myCard, hazard);
  if (temp <= 0) return vals.reduce((a, b) => (b.ev < a.ev ? b : a)).p;
  // Softmax on "least appetising".
  const w = vals.map((v) => Math.exp(-v.ev / temp));
  let x = G.rng.next() * w.reduce((s, y) => s + y, 0);
  for (let i = 0; i < vals.length; i++) { x -= w[i]; if (x <= 0) return vals[i].p; }
  return vals[vals.length - 1].p;
}

export function chooseCard(G, me, { hazard } = {}) {
  const pl = G.players[me], hz = hazard || G.opts.hazard || HAZARD[G.n];
  const t = treatsLeft(pl);
  if (!t.length) return 'C';
  if (G.rng.next() < trapProb(G, me, hz)) return 'C';
  return t[Math.floor(G.rng.next() * t.length)];
}

export function botPick(G, p) {
  const pl = G.players[p];
  if (pl.level === 'easy') {
    const card = pl.hand[Math.floor(G.rng.next() * pl.hand.length)];
    const others = G.players.filter((q) => q.idx !== p);
    return { card, refuse: others[Math.floor(G.rng.next() * others.length)].idx };
  }
  const card = chooseCard(G, p);
  return { card, refuse: chooseRefuse(G, p, card, { temp: 0.6 }) };
}
export function botsSubmit(G) { for (const p of waiting(G)) if (G.players[p].kind === 'bot') submit(G, p, botPick(G, p)); }
