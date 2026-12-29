// node games/weathervane/sim.mjs [games] | --quick
// Plays bot-only games, checks no card is ever lost or duplicated, and prints how rounds go.
import { newGame, startRound, DECK_SIZE } from './engine.js';
import { botStep } from './bots.js';

const quick = process.argv.includes('--quick');
const N = quick ? 100 : Number(process.argv[2]) || 1000;
function run(n, levels) {
  let rounds = 0, turns = 0, blocked = 0, firstWins = 0, left = 0, maxTurns = 0; const wins = {};
  for (let g = 0; g < N; g++) {
    const G = newGame({ seed: `wv${n}-${g}`, players: Array.from({ length: n }, (_, i) => ({ name: `P${i}`, level: levels[(i + g) % levels.length] })) });
    let t = 0, prev = G.turn;
    for (let guard = 0; G.phase !== 'over'; guard++) {
      if (guard > 50000) throw new Error(`stuck: ${n} players, game ${g}`);
      if (G.phase === 'play') {
        if (!botStep(G)) throw new Error('bot had no move');
        if (G.turn !== prev) { t++; prev = G.turn; }
        const ids = new Set([...G.deck, ...G.pile, ...G.players.flatMap((p) => p.hand)].map((c) => c.id));
        const total = G.deck.length + G.pile.length + G.players.reduce((s, p) => s + p.hand.length, 0);
        if (ids.size !== DECK_SIZE || total !== DECK_SIZE) throw new Error('cards lost or duplicated');
      }
      if (G.phase !== 'play') {
        rounds++; turns += t; maxTurns = Math.max(maxTurns, t); t = 0;
        if (G.roundWinner === null) blocked++; else if (G.roundWinner === G.first) firstWins++;
        left += G.players.reduce((s, p) => s + p.roundPts, 0) / (n - 1);
        if (G.phase === 'roundover') { startRound(G); prev = G.turn; }
      }
    }
    for (const w of G.winners) { const l = G.players[w].level; wins[l] = (wins[l] || 0) + 1 / G.winners.length; }
  }
  const w = Object.entries(wins).map(([k, v]) => `${k} ${(100 * v / N).toFixed(0)}%`).join(', ');
  console.log(`${n} players: ${(turns / rounds).toFixed(0)} turns a round (longest ${maxTurns}), starter wins ${(100 * firstWins / rounds).toFixed(0)}% (fair ${(100 / n).toFixed(0)}%), losers hold ${(left / rounds).toFixed(1)}, blocked ${blocked}, game wins ${w}`);
}
for (const n of quick ? [2, 4, 6] : [2, 3, 4, 5, 6]) run(n, ['normal']);
if (!quick) { run(2, ['normal', 'easy']); run(4, ['normal', 'easy']); }
console.log('OK');
