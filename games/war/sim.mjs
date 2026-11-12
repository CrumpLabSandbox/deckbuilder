// War simulation: games end, seats are fair, and how long a game takes.
import { newGame, flip, waiting, next } from './engine.js';
const quick = process.argv.includes('--quick');
const N = quick ? 200 : Number(process.argv[2] || 3000);
function play(n, options, seed) {
  const G = newGame({ seed, players: Array.from({ length: n }, (_, i) => ({ name: 'P' + i })), options });
  let guard = 0;
  while (G.phase !== 'over') {
    if (G.phase === 'shown') next(G); else for (const p of waiting(G)) flip(G, p);
    if (++guard > 200000) throw new Error('runaway');
  }
  const cards = G.players.reduce((s, p) => s + p.pile.length, 0);
  if (cards !== 52) throw new Error(`cards lost: ${cards}`);
  return G;
}
for (const [label, n, options] of [
  ['2 players, classic, winnings shuffled', 2, {}],
  ['2 players, classic, winnings in order', 2, { shuffleWinnings: false }],
  ['2 players, short war (1 down)', 2, { warDown: 1 }],
  ['3 players, classic', 3, {}],
  ['4 players, classic', 4, {}],
  ['2 players, quick (150 battles)', 2, { limit: 150 }],
]) {
  const lens = [], wins = Array(n).fill(0);
  let capped = 0, wars = 0;
  for (let g = 0; g < N; g++) {
    const G = play(n, options, `war-${label}-${g}`);
    lens.push(G.battle); wars += G.stats.wars;
    if (/exhausted/.test(G.endReason)) capped++;
    for (const w of G.winners) wins[w] += 1 / G.winners.length;
  }
  lens.sort((a, b) => a - b);
  const q = (x) => lens[Math.floor(x * (lens.length - 1))];
  console.log(`${label}: battles median ${q(0.5)}, 90% under ${q(0.9)}, max ${lens[lens.length - 1]} · ${(wars / N).toFixed(1)} wars/game · hit the 5000 cap ${(100 * capped / N).toFixed(1)}% · wins by seat ${wins.map((w) => (100 * w / N).toFixed(0) + '%').join('/')}`);
}
console.log('OK');
