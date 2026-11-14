// Hearts simulation: points add up, games end, and the bot levels differ.
import { newGame, collect, nextHand } from './engine.js';
import { botsPass, botPlay } from './bots.js';
const quick = process.argv.includes('--quick');
const N = quick ? 10 : Number(process.argv[2] || 200);
const mixes = process.env.MIX ? [JSON.parse(process.env.MIX)] : quick ? [['normal', 'normal', 'normal', 'normal']] : [['normal', 'easy', 'normal', 'easy'], ['normal', 'normal', 'normal', 'normal'], ['hard', 'normal', 'normal', 'normal']];
for (const mix of mixes) {
  const wins = {}, seats = {}, seatWins = [0, 0, 0, 0];
  let hands = 0, moons = 0;
  const t0 = Date.now();
  for (let g = 0; g < N; g++) {
    const levels = mix.map((_, i) => mix[(i + g) % 4]);
    const G = newGame({ seed: `h-${mix.join('')}-${g}`, players: levels.map((l, i) => ({ name: 'P' + i, level: l })) });
    let guard = 0;
    while (G.phase !== 'over') {
      if (G.phase === 'pass') botsPass(G);
      else if (G.phase === 'play') { if (!botPlay(G)) throw new Error('illegal play'); }
      else if (G.phase === 'trickdone') collect(G);
      else if (G.phase === 'handover') nextHand(G);
      if (++guard > 20000) throw new Error('runaway');
    }
    for (const add of G.history) {
      const s = add.reduce((a, b) => a + b, 0);
      if (s !== 26 && s !== 78) throw new Error(`hand points add to ${s}`);
      if (s === 78) moons++;
      hands++;
    }
    for (const p of G.players) { seats[p.level] = (seats[p.level] || 0) + 1; if (G.winners.includes(p.idx)) { wins[p.level] = (wins[p.level] || 0) + 1 / G.winners.length; seatWins[p.idx] += 1 / G.winners.length; } }
  }
  console.log(`[${mix.join(',')}] ${N} games in ${((Date.now() - t0) / 1000).toFixed(0)}s · ${(hands / N).toFixed(1)} hands/game · moons ${(100 * moons / hands).toFixed(1)}% of hands · ` + Object.keys(seats).map((l) => `${l} wins ${(100 * (wins[l] || 0) / seats[l]).toFixed(0)}% per seat`).join(', ') + ` (fair 25%) · by seat ${seatWins.map((w) => (100 * w / N).toFixed(0) + '%').join('/')}`);
}
console.log('OK');
