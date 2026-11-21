// Mexican Train dominoes. DOM-free engine.
import { makeRng } from '../../platform/rng.js';

function log(G, msg, kind = 'info') { G.log.push({ msg, kind }); }
const verb = (pl, s, pls) => (pl.name === 'You' ? pls : s);
export const tileText = (t) => `${t[0]}|${t[1]}`;
export const pips = (hand) => hand.reduce((s, t) => s + t[0] + t[1], 0);
// Tiles each, by set size and player count.
export const handSize = (set, n) => (set === 12 ? (n <= 4 ? 15 : 12) : n <= 4 ? 10 : 8);

export function newGame({ seed, players, options = {} }) {
  const opts = { set: 9, rounds: 3, ...options };
  opts.rounds = Math.min(opts.rounds, opts.set + 1);
  const G = {
    rng: makeRng(seed), opts, log: [], round: 0, n: players.length, first: 0,
    players: players.map((s, i) => ({ idx: i, name: s.name, kind: s.kind || 'bot', level: s.level || 'normal', hand: [], score: 0, roundPts: 0 })),
    trains: [], mex: players.length, boneyard: [], engine: 0, openDouble: null, turn: 0, drew: false, passes: 0, phase: 'play', last: null, winners: null,
  };
  G.first = G.rng.int(G.n);
  startRound(G);
  return G;
}

export function startRound(G) {
  G.round++;
  G.engine = G.opts.set - (G.round - 1);
  const tiles = [];
  for (let a = 0; a <= G.opts.set; a++) for (let b = 0; b <= a; b++) if (!(a === G.engine && b === G.engine)) tiles.push([a, b]);
  G.boneyard = G.rng.shuffle(tiles);
  const k = handSize(G.opts.set, G.n);
  for (const p of G.players) { p.hand = G.boneyard.splice(0, k).sort((x, y) => y[0] - x[0] || y[1] - x[1]); p.roundPts = 0; }
  G.trains = G.players.map((p) => ({ owner: p.idx, tiles: [], end: G.engine, marked: false }));
  G.trains.push({ owner: 'mex', tiles: [], end: G.engine, marked: false });
  if (G.round > 1) G.first = (G.first + 1) % G.n;
  Object.assign(G, { openDouble: null, turn: G.first, drew: false, passes: 0, phase: 'play', last: null });
  log(G, `Round ${G.round} of ${G.opts.rounds}. The engine is the double ${G.engine}. ${G.players[G.turn].name} ${verb(G.players[G.turn], 'starts', 'start')}.`, 'head');
}

export const trainName = (G, ti) => (ti === G.mex ? 'the Mexican Train' : G.players[ti].name === 'You' ? 'your train' : `${G.players[ti].name}'s train`);

// Every legal play for a player: { tile: index in hand, train: index }.
export function legal(G, p = G.turn) {
  const out = [], hand = G.players[p].hand;
  const open = G.openDouble !== null ? [G.openDouble] : G.trains.map((_, i) => i).filter((i) => i === p || i === G.mex || G.trains[i].marked);
  for (const ti of open) { const end = G.trains[ti].end; hand.forEach((t, hi) => { if (t[0] === end || t[1] === end) out.push({ tile: hi, train: ti }); }); }
  return out;
}
export const canDraw = (G, p = G.turn) => !legal(G, p).length && !G.drew && G.boneyard.length > 0;
export const mustPass = (G, p = G.turn) => !legal(G, p).length && (G.drew || !G.boneyard.length);
const next = (G) => { G.turn = (G.turn + 1) % G.n; G.drew = false; };

export function play(G, p, hi, ti) {
  if (G.phase !== 'play' || G.turn !== p || !legal(G, p).some((m) => m.tile === hi && m.train === ti)) return false;
  const pl = G.players[p], tr = G.trains[ti];
  const [t] = pl.hand.splice(hi, 1);
  const out = t[0] === tr.end ? t[1] : t[0], dbl = t[0] === t[1];
  tr.tiles.push({ a: tr.end, b: out, by: p });
  tr.end = out; G.passes = 0; G.last = { train: ti, at: tr.tiles.length - 1 };
  if (ti === p && tr.marked) { tr.marked = false; }
  log(G, `${pl.name} ${verb(pl, 'plays', 'play')} ${tileText(t)} on ${ti === p ? (pl.name === 'You' ? 'your own train' : 'their own train') : trainName(G, ti)}.${dbl && pl.hand.length ? ' A double: play again.' : ''}`, dbl ? 'dbl' : 'info');
  if (!pl.hand.length) { endRound(G, p); return true; }
  if (dbl) { G.openDouble = ti; G.drew = false; return true; }
  if (G.openDouble === ti) G.openDouble = null;
  next(G);
  return true;
}

export function draw(G, p) {
  if (G.phase !== 'play' || G.turn !== p || !canDraw(G, p)) return null;
  const t = G.boneyard.pop();
  G.players[p].hand.push(t);
  G.drew = true;
  log(G, `${G.players[p].name} ${verb(G.players[p], 'draws', 'draw')} a tile.`);
  return t;
}

export function pass(G, p) {
  if (G.phase !== 'play' || G.turn !== p || !mustPass(G, p)) return false;
  const pl = G.players[p];
  G.trains[p].marked = true; G.passes++;
  log(G, `${pl.name} cannot play. ${pl.name === 'You' ? 'Your' : 'Their'} train is open to everyone.`, 'pass');
  if (G.passes >= G.n && !G.boneyard.length) { endRound(G, null); return true; }
  next(G);
  return true;
}

function endRound(G, winner) {
  for (const p of G.players) { p.roundPts = pips(p.hand); p.score += p.roundPts; }
  G.roundWinner = winner;
  log(G, winner === null ? 'Nobody can play and the boneyard is empty. The round is blocked.' : `${G.players[winner].name} ${verb(G.players[winner], 'goes', 'go')} out!`, 'end');
  if (G.round >= G.opts.rounds) {
    const best = Math.min(...G.players.map((p) => p.score));
    G.winners = G.players.filter((p) => p.score === best).map((p) => p.idx);
    G.phase = 'over';
  } else G.phase = 'roundover';
}

// ---------- bots ----------
export function botMove(G, p) {
  const L = legal(G, p), pl = G.players[p];
  if (!L.length) return null;
  if (pl.level === 'easy') return L[Math.floor(Math.random() * L.length)];
  let best = null, bestScore = -Infinity;
  for (const m of L) {
    const t = pl.hand[m.tile], tr = G.trains[m.train], dbl = t[0] === t[1];
    let s = t[0] + t[1] + Math.random();
    if (m.train === p) s += tr.marked ? 9 : 4; else if (m.train === G.mex) s += 1;
    if (dbl) s += pl.hand.length === 1 ? 100 : pl.hand.some((u, i) => i !== m.tile && (u[0] === t[0] || u[1] === t[0])) ? 6 : -9;
    else {
      // Prefer plays that leave the train's new end matching something else in hand.
      const out = t[0] === tr.end ? t[1] : t[0];
      if (m.train === p && pl.hand.some((u, i) => i !== m.tile && (u[0] === out || u[1] === out))) s += 3;
    }
    if (s > bestScore) { bestScore = s; best = m; }
  }
  return best;
}
// One bot action: play, draw, or pass.
export function botStep(G) {
  const p = G.turn, m = botMove(G, p);
  if (m) return play(G, p, m.tile, m.train);
  if (canDraw(G, p)) return !!draw(G, p);
  return pass(G, p);
}
