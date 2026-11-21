// No-limit Texas Hold'em. DOM-free engine.
import { makeRng } from '../../platform/rng.js';

export const SUITS = ['♠', '♥', '♦', '♣'];
const RN = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
export const rankLabel = (r) => RN[r] || String(r);
const ONE = ['', '', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King', 'Ace'];
const MANY = ONE.map((s) => (s === 'Six' ? 'Sixes' : s ? `${s}s` : ''));

// Best five of up to seven cards. Returns an array that compares left to right; bigger is better.
export function evaluate(cards) {
  const rc = Array(15).fill(0), sc = [[], [], [], []];
  for (const c of cards) { rc[c.r]++; sc[c.s].push(c.r); }
  const straight = (has) => {
    for (let hi = 14; hi >= 5; hi--) {
      let ok = true;
      for (let k = 0; k < 5 && ok; k++) ok = has(hi - k === 1 ? 14 : hi - k);
      if (ok) return hi;
    }
    return 0;
  };
  const fl = sc.find((a) => a.length >= 5);
  if (fl) { const set = new Set(fl); const sh = straight((r) => set.has(r)); if (sh) return [8, sh]; }
  const by = (n) => { const out = []; for (let r = 14; r >= 2; r--) if (rc[r] === n) out.push(r); return out; };
  const kick = (excl, n) => { const out = []; for (let r = 14; r >= 2 && out.length < n; r--) if (rc[r] && !excl.includes(r)) out.push(r); return out; };
  const quads = by(4), trips = by(3), pairs = by(2);
  if (quads.length) return [7, quads[0], ...kick([quads[0]], 1)];
  if (trips.length && (trips.length > 1 || pairs.length)) return [6, trips[0], Math.max(trips[1] || 0, pairs[0] || 0)];
  if (fl) return [5, ...fl.slice().sort((a, b) => b - a).slice(0, 5)];
  const sh = straight((r) => rc[r] > 0);
  if (sh) return [4, sh];
  if (trips.length) return [3, trips[0], ...kick([trips[0]], 2)];
  if (pairs.length >= 2) return [2, pairs[0], pairs[1], ...kick([pairs[0], pairs[1]], 1)];
  if (pairs.length) return [1, pairs[0], ...kick([pairs[0]], 3)];
  return [0, ...kick([], 5)];
}
export function compare(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; }
  return 0;
}
export function describe(s) {
  switch (s[0]) {
    case 8: return s[1] === 14 ? 'Royal flush' : `Straight flush, ${ONE[s[1]]} high`;
    case 7: return `Four ${MANY[s[1]]}`;
    case 6: return `Full house, ${MANY[s[1]]} over ${MANY[s[2]]}`;
    case 5: return `Flush, ${ONE[s[1]]} high`;
    case 4: return `Straight, ${ONE[s[1]]} high`;
    case 3: return `Three ${MANY[s[1]]}`;
    case 2: return `Two pair, ${MANY[s[1]]} and ${MANY[s[2]]}`;
    case 1: return `Pair of ${MANY[s[1]]}`;
    default: return `${ONE[s[1]]} high`;
  }
}
export function freshDeck() { const d = []; for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) d.push({ r, s }); return d; }

function log(G, msg, kind = 'info') { G.log.push({ msg, kind }); }
const verb = (pl, s, pls) => (pl.name === 'You' ? pls : s);

export function newGame({ seed, players, options = {} }) {
  const opts = { stack: 1000, sb: 10, bb: 20, rise: 8, ...options };
  const G = {
    rng: makeRng(seed), opts, log: [], hand: 0, sb: opts.sb, bb: opts.bb, dealer: -1, board: [], deck: [],
    players: players.map((s, i) => ({ idx: i, name: s.name, kind: s.kind || 'bot', level: s.level || 'normal', chips: opts.stack, hole: [], bet: 0, total: 0, folded: false, allin: false, acted: false, inHand: false, out: false, last: '' })),
    phase: 'idle', toAct: null, currentBet: 0, minRaise: opts.bb, raises: 0, result: null,
  };
  G.dealer = G.rng.int(G.players.length);
  startHand(G);
  return G;
}
export const pot = (G) => G.players.reduce((s, p) => s + p.total, 0);
export const live = (G) => G.players.filter((p) => p.inHand && !p.folded);
const seatAfter = (G, from, ok) => { const n = G.players.length; for (let k = 1; k <= n; k++) { const p = G.players[(from + k) % n]; if (ok(p)) return p.idx; } return null; };

function put(G, p, amt) {
  const x = Math.min(amt, p.chips);
  p.chips -= x; p.bet += x; p.total += x;
  if (p.chips === 0) p.allin = true;
  return x;
}

export function startHand(G) {
  for (const p of G.players) if (p.chips <= 0) p.out = true;
  const seated = G.players.filter((p) => !p.out);
  if (seated.length < 2) { G.phase = 'over'; G.toAct = null; return false; }
  G.hand++;
  if (G.opts.rise && G.hand > 1 && (G.hand - 1) % G.opts.rise === 0) { G.sb *= 2; G.bb *= 2; log(G, `Blinds go up to ${G.sb}/${G.bb}.`, 'head'); }
  for (const p of G.players) Object.assign(p, { hole: [], bet: 0, total: 0, folded: false, allin: false, acted: false, inHand: !p.out, last: '' });
  G.dealer = seatAfter(G, G.dealer, (p) => !p.out);
  G.deck = G.rng.shuffle(freshDeck());
  G.board = []; G.result = null; G.phase = 'preflop'; G.raises = 0;
  for (let k = 0; k < 2; k++) for (const p of seated) p.hole.push(G.deck.pop());
  // Heads-up, the dealer posts the small blind.
  const sbSeat = seated.length === 2 ? G.dealer : seatAfter(G, G.dealer, (p) => p.inHand);
  const bbSeat = seatAfter(G, sbSeat, (p) => p.inHand);
  log(G, `Hand ${G.hand}. ${G.players[G.dealer].name} ${verb(G.players[G.dealer], 'has', 'have')} the button. Blinds ${G.sb}/${G.bb}.`, 'head');
  put(G, G.players[sbSeat], G.sb); G.players[sbSeat].last = `Small blind ${G.players[sbSeat].bet}`;
  put(G, G.players[bbSeat], G.bb); G.players[bbSeat].last = `Big blind ${G.players[bbSeat].bet}`;
  G.currentBet = G.bb; G.minRaise = G.bb;
  G.toAct = nextToAct(G, bbSeat);
  return true;
}

// Who still has a decision to make this betting round, starting after `from`.
function nextToAct(G, from) {
  const can = live(G).filter((p) => !p.allin);
  if (can.length === 1 && can[0].bet >= G.currentBet) return null;
  return seatAfter(G, from, (p) => p.inHand && !p.folded && !p.allin && (!p.acted || p.bet < G.currentBet));
}

export function legal(G, idx = G.toAct) {
  const p = G.players[idx];
  const toCall = Math.min(p.chips, Math.max(0, G.currentBet - p.bet));
  const maxTo = p.bet + p.chips;
  const others = live(G).filter((q) => q.idx !== idx && !q.allin);
  const canRaise = maxTo > G.currentBet && others.length > 0;
  return { toCall, canCheck: toCall === 0, canRaise, minTo: Math.min(maxTo, G.currentBet + G.minRaise), maxTo };
}

export function act(G, idx, a) {
  if (G.toAct !== idx) return false;
  const p = G.players[idx], L = legal(G, idx);
  let type = a.type;
  if (type === 'raise' && !L.canRaise) type = 'call';
  if (type === 'fold' && L.canCheck) type = 'call';
  if (type === 'fold') {
    p.folded = true; p.last = 'Folds';
    log(G, `${p.name} ${verb(p, 'folds', 'fold')}.`);
  } else if (type === 'call') {
    const paid = put(G, p, L.toCall);
    p.last = paid === 0 ? 'Checks' : p.allin ? `Calls ${paid}, all in` : `Calls ${paid}`;
    log(G, paid === 0 ? `${p.name} ${verb(p, 'checks', 'check')}.` : `${p.name} ${verb(p, 'calls', 'call')} ${paid}${p.allin ? ' and is all in' : ''}.`);
  } else {
    const to = Math.max(L.minTo, Math.min(L.maxTo, Math.round(a.to)));
    const opening = G.currentBet === 0;
    put(G, p, to - p.bet);
    const size = to - G.currentBet;
    if (size >= G.minRaise) G.minRaise = size;
    G.currentBet = to; G.raises++;
    for (const q of G.players) if (q.idx !== idx) q.acted = false;
    p.last = `${p.allin ? 'All in' : opening ? 'Bets' : 'Raises to'} ${to}`;
    log(G, `${p.name} ${p.allin ? verb(p, 'goes', 'go') + ' all in for' : opening ? verb(p, 'bets', 'bet') : verb(p, 'raises', 'raise') + ' to'} ${to}.`, 'raise');
  }
  p.acted = true;
  const still = live(G);
  if (still.length === 1) { awardFold(G, still[0]); return true; }
  G.toAct = nextToAct(G, idx);
  return true;
}

function awardFold(G, w) {
  const amt = pot(G);
  w.chips += amt;
  G.result = { showdown: false, winners: [{ p: w.idx, amount: amt }], text: `${w.name} ${verb(w, 'wins', 'win')} ${amt}. Everyone else folded.` };
  log(G, G.result.text, 'win');
  G.phase = 'handover'; G.toAct = null;
}

// Call when the betting round is finished (toAct is null): deals the next street or the showdown.
export function proceed(G) {
  if (G.toAct !== null || !['preflop', 'flop', 'turn', 'river'].includes(G.phase)) return false;
  if (G.phase === 'river') { showdown(G); return true; }
  for (const p of G.players) { p.bet = 0; p.acted = false; if (!p.folded && !p.allin) p.last = ''; }
  G.currentBet = 0; G.minRaise = G.bb; G.raises = 0;
  G.deck.pop();
  if (G.phase === 'preflop') { G.board.push(G.deck.pop(), G.deck.pop(), G.deck.pop()); G.phase = 'flop'; }
  else { G.board.push(G.deck.pop()); G.phase = G.phase === 'flop' ? 'turn' : 'river'; }
  const txt = G.board.map((c) => rankLabel(c.r) + SUITS[c.s]).join(' ');
  log(G, `${G.phase[0].toUpperCase() + G.phase.slice(1)}: ${txt}`, 'street');
  const can = live(G).filter((p) => !p.allin);
  G.toAct = can.length < 2 ? null : seatAfter(G, G.dealer, (p) => p.inHand && !p.folded && !p.allin);
  return true;
}

function showdown(G) {
  const inIt = live(G);
  const score = new Map(inIt.map((p) => [p.idx, evaluate([...p.hole, ...G.board])]));
  const levels = [...new Set(inIt.map((p) => p.total))].sort((a, b) => a - b);
  const won = new Map();
  let prev = 0;
  levels.forEach((L, li) => {
    const cap = li === levels.length - 1 ? Infinity : L;
    let amt = 0;
    for (const p of G.players) amt += Math.max(0, Math.min(p.total, cap) - prev);
    // Chips nobody matched simply go back to their owner.
    const paidIn = G.players.filter((p) => p.total > prev);
    if (paidIn.length === 1) { paidIn[0].chips += amt; prev = L; return; }
    const elig = inIt.filter((p) => p.total >= L);
    let best = null;
    for (const p of elig) if (!best || compare(score.get(p.idx), best) > 0) best = score.get(p.idx);
    const winners = elig.filter((p) => compare(score.get(p.idx), best) === 0);
    // Odd chips go to the first winner left of the button.
    const order = winners.slice().sort((a, b) => ((a.idx - G.dealer - 1 + G.players.length) % G.players.length) - ((b.idx - G.dealer - 1 + G.players.length) % G.players.length));
    const share = Math.floor(amt / order.length);
    order.forEach((p, k) => won.set(p.idx, (won.get(p.idx) || 0) + share + (k === 0 ? amt - share * order.length : 0)));
    prev = L;
  });
  const winners = [];
  for (const p of inIt) {
    const amt = won.get(p.idx) || 0;
    p.chips += amt;
    p.handName = describe(score.get(p.idx));
    if (amt > 0) winners.push({ p: p.idx, amount: amt, hand: p.handName });
  }
  for (const p of inIt) log(G, `${p.name} ${verb(p, 'shows', 'show')} ${p.hole.map((c) => rankLabel(c.r) + SUITS[c.s]).join(' ')}: ${p.handName}.`);
  const text = winners.map((w) => `${G.players[w.p].name} ${verb(G.players[w.p], 'wins', 'win')} ${w.amount} with ${w.hand}`).join('. ') + '.';
  G.result = { showdown: true, winners, text };
  log(G, text, 'win');
  G.phase = 'handover'; G.toAct = null;
}
