// Potluck: a bluffing warm-up for 3-6 players. DOM-free engine.
// Everyone holds Treats 1..T and one Casserole. Each round all players secretly serve one dish and
// refuse one other player's dish; they eat everything else. Refusing a Treat costs its number.
// (Same standings as paying every eater of a Treat, with far less counting at a real table.)
import { makeRng } from '../../platform/rng.js';

// alone: what each eater pays the cook of a lone Casserole. shared: what each eater pays when two or
// more Casseroles are served (negative = the cooks pay the eaters instead).
// richerOnly: a lone Casserole only costs eaters who started the round with more chips than its cook.
export const DEFAULTS = { treats: 5, alone: 3, step: 0, shared: -1, richerOnly: true, finalDouble: true, startChips: 30 };

function log(G, msg, kind = 'info') { G.log.push({ round: G.round, msg, kind }); }
const you = (G, p) => G.players[p].name === 'You';
const nm = (G, p) => G.players[p].name;
export const cardLabel = (c) => (c === 'C' ? 'Casserole' : `Treat ${c}`);

export function newGame({ seed, players, options = {} }) {
  const opts = { ...DEFAULTS, ...options };
  const G = {
    seed: String(seed), rng: makeRng(seed), opts, n: players.length, round: 1, rounds: opts.treats, log: [],
    players: players.map((s, i) => ({ idx: i, name: s.name || `Player ${i + 1}`, kind: s.kind || 'bot', level: s.level || 'normal',
      hand: [...Array.from({ length: opts.treats }, (_, k) => k + 1), 'C'], served: [], chips: opts.startChips, delta: 0 })),
    start: 0, phase: 'choose', picks: {}, serve: null, last: null, winners: null,
    stats: { lone: 0, shared: 0, loneCatch: 0, casseroles: 0 },
  };
  G.start = G.rng.int(G.n);
  log(G, `Round 1 of ${G.rounds}. Everyone picks a dish to bring and one dish to refuse.`, 'head');
  return G;
}

// A lone Casserole costs `alone` chips, plus `step` more for each round after the first.
export const aloneCost = (G, round = G.round) => (G.opts.alone + (G.opts.step || 0) * (round - 1)) * mult(G, round);
// Optional: everything in the last round counts double.
export const mult = (G, round = G.round) => (G.opts.finalDouble && round === G.rounds ? 2 : 1);
export const hasCasserole = (pl) => pl.hand.includes('C');
export const treatsLeft = (pl) => pl.hand.filter((c) => c !== 'C');
export const waiting = (G) => (G.phase === 'choose' ? G.players.filter((p) => !G.picks[p.idx]).map((p) => p.idx) : []);

export function submit(G, p, { card, refuse }) {
  if (G.phase !== 'choose' || G.picks[p]) return false;
  const pl = G.players[p];
  if (!pl.hand.includes(card) || refuse === p || !G.players[refuse]) return false;
  G.picks[p] = { card, refuse };
  if (!waiting(G).length) startServe(G);
  return true;
}

function startServe(G) {
  const order = Array.from({ length: G.n }, (_, k) => (G.start + k) % G.n);
  const cass = order.filter((p) => G.picks[p].card === 'C');
  G.serve = { order, i: 0, revealed: [], casseroles: cass, settled: false };
  G.phase = 'serve';
  for (const pl of G.players) { pl.delta = 0; pl.before = pl.chips; }
}
export const eaters = (G, cook) => G.players.filter((q) => q.idx !== cook && G.picks[q.idx].refuse !== cook).map((q) => q.idx);
export const refusers = (G, cook) => G.players.filter((q) => q.idx !== cook && G.picks[q.idx].refuse === cook).map((q) => q.idx);

// Reveal the next dish (treats pay at once), or settle the Casseroles after the last one.
export function step(G) {
  if (G.phase !== 'serve') return false;
  const S = G.serve;
  if (S.i < S.order.length) {
    const cook = S.order[S.i++], card = G.picks[cook].card;
    S.revealed.push(cook);
    const pl = G.players[cook];
    pl.hand.splice(pl.hand.indexOf(card), 1);
    pl.served.push(card);
    const eat = eaters(G, cook), ref = refusers(G, cook);
    if (card === 'C') {
      G.stats.casseroles++;
      log(G, `${nm(G, cook)} brought the MYSTERY CASSEROLE!${ref.length ? ` ${ref.map((q) => nm(G, q)).join(', ')} refused it.` : ''}`, 'cass');
    } else {
      // Everyone who ate a Treat enjoyed it. The players who refused it missed out and pay its number.
      const val = card * mult(G);
      for (const q of ref) { const pay = Math.min(val, G.players[q].chips); G.players[q].chips -= pay; G.players[q].delta -= pay; }
      log(G, `${nm(G, cook)} brought a Treat ${card}.${ref.length ? ` ${ref.map((q) => nm(G, q)).join(', ')} refused it and pay${ref.length === 1 && !you(G, ref[0]) ? 's' : ''} ${val}${ref.length > 1 ? ' each' : ''}.` : ' Nobody refused it.'}`, 'treat');
    }
    return true;
  }
  if (!S.settled) {
    S.settled = true;
    const lone = S.casseroles.length === 1, cost = lone ? aloneCost(G) : G.opts.shared;
    if (S.casseroles.length > 1) { G.stats.shared++; log(G, `Too many cooks! ${S.casseroles.length} Casseroles in one round backfire${cost < 0 ? `: each of those cooks pays ${-cost} to everyone who ate theirs` : cost === 0 ? ' and nobody pays' : `: they cost only ${cost} each`}.`, 'cass'); }
    if (lone) G.stats.lone++;
    for (const cook of S.casseroles) {
      const ate = eaters(G, cook);
      // A lone Casserole only bites eaters who were richer than the cook when the round began.
      const victims = lone && G.opts.richerOnly ? ate.filter((q) => (G.opts.richerOnly === 2 ? G.players[q].before >= G.players[cook].before : G.players[q].before > G.players[cook].before)) : ate;
      const spared = ate.filter((q) => !victims.includes(q));
      let got = 0;
      for (const q of victims) {
        // Positive cost: the eater pays the cook. Negative: the cook pays the eater. Nobody goes below zero.
        const pay = cost >= 0 ? Math.min(cost, G.players[q].chips) : -Math.min(-cost, Math.max(0, G.players[cook].chips + got));
        G.players[q].chips -= pay; G.players[q].delta -= pay; got += pay;
      }
      G.players[cook].chips += got; G.players[cook].delta += got;
      if (lone) {
        G.stats.loneCatch += victims.length;
        log(G, victims.length ? `${victims.map((q) => nm(G, q)).join(', ')} ate ${nm(G, cook)}'s Casserole and pay${victims.length === 1 && !you(G, victims[0]) ? 's' : ''} ${cost} each. ${nm(G, cook)} collect${you(G, cook) ? '' : 's'} ${got}.` : `Nobody richer than ${nm(G, cook)} ate the Casserole. Nothing happens.`, 'cass');
        if (spared.length) log(G, `${spared.map((q) => nm(G, q)).join(', ')} ate it too, but had no more chips than ${nm(G, cook)}, so ${spared.length === 1 && !you(G, spared[0]) ? 'pays' : 'pay'} nothing.`, 'info');
      }
      else if (cost < 0 && victims.length) log(G, `${nm(G, cook)} pay${you(G, cook) ? '' : 's'} ${-cost} each to ${victims.map((q) => nm(G, q)).join(', ')}.`, 'cass');
    }
    if (!S.casseroles.length) log(G, 'No Casserole this round.', 'info');
    G.last = { round: G.round, picks: G.picks, casseroles: S.casseroles.slice(), lone, deltas: G.players.map((p) => p.delta) };
    if (G.round >= G.rounds) {
      const top = Math.max(...G.players.map((p) => p.chips));
      G.winners = G.players.filter((p) => p.chips === top).map((p) => p.idx);
      G.phase = 'over';
      log(G, `${G.winners.map((i) => nm(G, i)).join(' and ')} win${G.winners.length === 1 && !you(G, G.winners[0]) ? 's' : ''} with ${top} chips.`, 'end');
    } else G.phase = 'roundover';
    return true;
  }
  return false;
}
export function resolveAll(G) { while (G.phase === 'serve') step(G); }

export function nextRound(G) {
  if (G.phase !== 'roundover') return false;
  G.round++;
  G.start = (G.start + 1) % G.n;
  G.picks = {}; G.serve = null; G.phase = 'choose';
  log(G, `Round ${G.round} of ${G.rounds}.`, 'head');
  return true;
}
