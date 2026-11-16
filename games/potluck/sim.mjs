// Potluck design simulation.
//   node games/potluck/sim.mjs eq [n] [key=value...]   find the timing equilibrium for the Casserole
//   node games/potluck/sim.mjs report [n]              play the shipped bots and report how games go
//   node games/potluck/sim.mjs --quick                 CI sanity check
import { newGame, submit, resolveAll, nextRound, hasCasserole } from './engine.js';
import { chooseRefuse, chooseCard, botPick, victimsOf, HAZARD } from './bots.js';
import { makeRng } from '../../platform/rng.js';

const args = process.argv.slice(2);
const mode = args.includes('--quick') ? 'quick' : args[0] || 'report';
const opt = {};
for (const a of args) { const m = a.match(/^(\w+)=(.+)$/); if (m) opt[m[1]] = Number(m[2]); }

// Play one game. policy(G, p) -> {card, refuse}. Returns final chips.
function play(seed, n, options, policy) {
  const G = newGame({ seed, players: Array.from({ length: n }, (_, i) => ({ name: 'P' + i })), options });
  while (G.phase !== 'over') {
    for (let p = 0; p < n; p++) submit(G, p, policy(G, p));
    resolveAll(G);
    if (G.phase === 'roundover') nextRound(G);
  }
  return G;
}
const toHazard = (pi) => { let left = 1; return pi.map((x) => { const h = left > 1e-9 ? Math.min(1, x / left) : 1; left -= x; return h; }); };

function equilibrium(n, options, iters = 40, games = 6000) {
  const R = options.treats || 5;
  // pi[r] = probability of serving the Casserole in round r+1; pi[R] = never.
  let pi = Array(R + 1).fill(1 / (R + 1));
  let util = [];
  for (let it = 0; it < iters; it++) {
    const hz = toHazard(pi.slice(0, R));
    util = [];
    for (let d = 0; d <= R; d++) {
      let tot = 0;
      for (let g = 0; g < games; g++) {
        const G = play(`eq-${n}-${it}-${d}-${g}`, n, options, (G, p) => {
          let card;
          const pl = G.players[p];
          if (p === 0) { // the focal player commits to serving the Casserole in round d+1 (or never)
            const t = pl.hand.filter((c) => c !== 'C');
            // serve it in round d+1, or as soon after that as it could bite someone
            const ready = G.round - 1 >= d && victimsOf(G, 0).length > 0;
            card = hasCasserole(pl) && ((d < R && ready) || !t.length) ? 'C' : t[Math.floor(G.rng.next() * t.length)];
          } else card = chooseCard(G, p, { hazard: hz });
          return { card, refuse: chooseRefuse(G, p, card, { temp: 0.25, hazard: hz }) };
        });
        const others = G.players.slice(1).reduce((s, q) => s + q.chips, 0) / (n - 1);
        tot += G.players[0].chips - others;
      }
      util.push(tot / games);
    }
    const avg = util.reduce((s, u, i) => s + u * pi[i], 0);
    const eta = 0.25;
    pi = pi.map((x, i) => Math.max(1e-4, x * Math.exp(eta * (util[i] - avg))));
    const z = pi.reduce((s, x) => s + x, 0);
    pi = pi.map((x) => x / z);
  }
  return { pi, hz: toHazard(pi.slice(0, R)), util };
}

function report(n, options, N = 20000, policyFor = null) {
  let leadWins = 0, botHalfWins = 0, loneLate = 0;
  let lone = 0, shared = 0, quiet = 0, catches = 0, spread = 0, winLone = 0, lastWins = 0, games = 0, margin = 0, never = 0, rounds = 0;
  const focal = { wins: 0, n: 0 };
  for (let g = 0; g < N; g++) {
    const loneBy = new Set();
    let lastAfter = null;
    const G = newGame({ seed: `rep-${n}-${g}`, players: Array.from({ length: n }, (_, i) => ({ name: 'P' + i })), options });
    while (G.phase !== 'over') {
      for (let p = 0; p < n; p++) submit(G, p, policyFor && p === 0 ? policyFor(G, p) : botPick(G, p));
      resolveAll(G);
      rounds++;
      if (G.last.casseroles.length === 1) { lone++; loneBy.add(G.last.casseroles[0]); } else if (G.last.casseroles.length > 1) shared++; else quiet++;
      if (G.round === G.rounds - 1) { const cs = G.players.map((p) => p.chips); const min = Math.min(...cs), max = Math.max(...cs); lastAfter = G.players.filter((p) => p.chips === min).map((p) => p.idx); G._lead = G.players.filter((p) => p.chips === max).map((p) => p.idx); const sorted = cs.slice().sort((a, b) => b - a); const cut = sorted[Math.floor(n / 2) - 1]; G._bottom = G.players.filter((p) => p.chips < cut).map((p) => p.idx); }
      if (G.phase === 'roundover') nextRound(G);
    }
    games++;
    catches += G.stats.loneCatch;
    const sorted = G.players.map((p) => p.chips).sort((a, b) => b - a);
    spread += sorted[0] - sorted[sorted.length - 1]; margin += sorted[0] - sorted[1];
    if (G.winners.some((w) => loneBy.has(w))) winLone++;
    if (lastAfter && G.winners.some((w) => lastAfter.includes(w))) lastWins += 1;
    if (G._lead && G.winners.some((w) => G._lead.includes(w))) leadWins++;
    if (G._bottom && G.winners.some((w) => G._bottom.includes(w))) botHalfWins++;
    never += G.players.filter((p) => hasCasserole(p)).length;
    focal.n++; if (G.winners.includes(0)) focal.wins += 1 / G.winners.length;
  }
  return { loneRounds: lone / rounds, sharedRounds: shared / rounds, quietRounds: quiet / rounds, lonePerGame: lone / games, catchPerLone: catches / Math.max(1, lone), spread: spread / games, margin: margin / games, winnerHadLone: winLone / games, lastPlaceWins: lastWins / games, neverServed: never / games / n, leadWins: leadWins / games, botHalfWins: botHalfWins / games, focalWin: focal.wins / focal.n };
}

if (mode === 'eq') {
  const ns = args[1] && !args[1].includes('=') ? [Number(args[1])] : [3, 4, 5, 6];
  for (const n of ns) {
    const e = equilibrium(n, opt, opt.iters || 40, opt.games || 5000);
    console.log(`n=${n} ${JSON.stringify(opt)}`);
    console.log(`  serve Casserole in round: ${e.pi.slice(0, -1).map((x, i) => `${i + 1}:${(100 * x).toFixed(0)}%`).join(' ')} never:${(100 * e.pi[e.pi.length - 1]).toFixed(0)}%`);
    console.log(`  hazards ${e.hz.map((x) => x.toFixed(2)).join(', ')}`);
    console.log(`  value of each timing (chips ahead of the others): ${e.util.map((u, i) => `${i < e.util.length - 1 ? 'r' + (i + 1) : 'never'} ${u.toFixed(2)}`).join(' · ')}`);
    const { iters, games, ...ruleOpts } = opt;
    const r = report(n, { ...ruleOpts, hazard: e.hz }, 12000);
    const pc = (x) => (100 * x).toFixed(0) + '%';
    console.log(`  rounds: lone ${pc(r.loneRounds)}, too many cooks ${pc(r.sharedRounds)}, none ${pc(r.quietRounds)} · ${r.lonePerGame.toFixed(1)} lone/game catching ${r.catchPerLone.toFixed(1)} · winner landed one ${pc(r.winnerHadLone)} · margin ${r.margin.toFixed(1)} · final round: leader wins ${pc(r.leadWins)}, bottom half ${pc(r.botHalfWins)}, last place ${pc(r.lastPlaceWins)}`);
  }
} else {
  const quick = mode === 'quick';
  for (const n of quick ? [4] : args[1] ? [Number(args[1])] : [3, 4, 5, 6]) {
    const r = report(n, opt, quick ? 500 : 20000);
    const pc = (x) => (100 * x).toFixed(0) + '%';
    console.log(`${n} players: rounds with a lone Casserole ${pc(r.loneRounds)}, too many cooks ${pc(r.sharedRounds)}, none ${pc(r.quietRounds)} · ${r.lonePerGame.toFixed(1)} lone Casseroles per game catching ${r.catchPerLone.toFixed(1)} eaters · winner landed one in ${pc(r.winnerHadLone)} of games · first-to-last spread ${r.spread.toFixed(1)}, winning margin ${r.margin.toFixed(1)} · going into the final round: the leader wins ${pc(r.leadWins)}, someone from the bottom half wins ${pc(r.botHalfWins)}, last place wins ${pc(r.lastPlaceWins)} · Casseroles never served ${pc(r.neverServed)}`);
    if (!quick) {
      const rnd = makeRng('x');
      const naive = report(n, opt, 12000, (G, p) => { const pl = G.players[p]; const card = chooseCard(G, p); const others = G.players.filter((q) => q.idx !== p); return { card, refuse: others[Math.floor(rnd.next() * others.length)].idx }; });
      const r1 = report(n, opt, 12000, (G, p) => { const pl = G.players[p]; const card = hasCasserole(pl) ? 'C' : chooseCard(G, p); return { card, refuse: chooseRefuse(G, p, card, { temp: 0.6 }) }; });
      const nv = report(n, opt, 12000, (G, p) => { const pl = G.players[p]; const t = pl.hand.filter((c) => c !== 'C'); const card = t.length ? t[Math.floor(rnd.next() * t.length)] : 'C'; return { card, refuse: chooseRefuse(G, p, card, { temp: 0.6 }) }; });
      console.log(`   one player deviating wins (fair ${pc(1 / n)}): refuses at random ${pc(naive.focalWin)} · always Casserole in round 1 ${pc(r1.focalWin)} · never serves it ${pc(nv.focalWin)}`);
    }
  }
  console.log('OK');
}
