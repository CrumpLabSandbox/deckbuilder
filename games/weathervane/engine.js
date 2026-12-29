// Weathervane: an original shedding game in the Crazy Eights family. DOM-free engine.
import { makeRng } from '../../platform/rng.js';

// Each weather has its own special card, so which weather is showing matters as much as the number.
export const SUITS = {
  sun: { name: 'Sun', icon: '☀️', special: 'Heatwave' },
  rain: { name: 'Rain', icon: '🌧️', special: 'Downpour' },
  snow: { name: 'Snow', icon: '❄️', special: 'Whiteout' },
  wind: { name: 'Wind', icon: '🍃', special: 'Gust' },
};
export const SUIT_KEYS = Object.keys(SUITS);
export const DECK_SIZE = 88;
const HAND = 7;

export function freshDeck() {
  const d = [];
  const add = (c) => d.push({ id: d.length, ...c });
  for (const s of SUIT_KEYS) {
    for (let n = 1; n <= 9; n++) { add({ s, n }); add({ s, n }); }
    for (let k = 0; k < 3; k++) add({ s, special: true });
  }
  for (let k = 0; k < 4; k++) add({ wild: true });
  return d;
}
export const cardName = (c) => (c.wild ? 'Forecast' : c.special ? SUITS[c.s].special : `${SUITS[c.s].name} ${c.n}`);

function log(G, msg, kind = 'info') { G.log.push({ msg, kind }); }
const verb = (p, s, pl) => (p.name === 'You' ? pl : s);

export function newGame({ seed, players, options = {} }) {
  const G = {
    rng: makeRng(seed), opts: { rounds: 3, ...options }, log: [], round: 0, n: players.length,
    players: players.map((s, i) => ({ idx: i, name: s.name, kind: s.kind || 'bot', level: s.level || 'normal', hand: [], score: 0, roundPts: 0, notice: '' })),
    winners: null,
  };
  G.first = G.rng.int(G.n);
  startRound(G);
  return G;
}

export function startRound(G) {
  G.round++;
  if (G.round > 1) G.first = (G.first + 1) % G.n;
  G.deck = G.rng.shuffle(freshDeck());
  for (const p of G.players) { p.hand = G.deck.splice(0, HAND); p.roundPts = 0; p.notice = ''; }
  const i = G.deck.findIndex((c) => c.n);
  const [top] = G.deck.splice(i, 1);
  // suit and num are what the next card must match. more: what the current player may keep laying.
  Object.assign(G, { pile: [top], suit: top.s, num: top.n, turn: G.first, drew: false, more: null, soak: 0, skip: false, stuck: 0, phase: 'play', roundWinner: null });
  const f = G.players[G.turn];
  log(G, `Round ${G.round} of ${G.opts.rounds}. The first card is ${cardName(top)}. ${f.name} ${verb(f, 'starts', 'start')}.`, 'head');
}

export function canPlay(G, c) {
  if (G.more) return G.more === 'sun' ? c.s === 'sun' : c.n === G.more;
  if (G.soak) return c.special && c.s === 'rain';
  return !!c.wild || c.s === G.suit || (!!c.n && c.n === G.num);
}
export const legal = (G, p = G.turn) => (G.phase === 'play' ? G.players[p].hand.filter((c) => canPlay(G, c)) : []);

function takeCards(G, p, k) {
  const got = [];
  for (let i = 0; i < k; i++) {
    if (!G.deck.length) {
      if (G.pile.length < 2) break;
      G.deck = G.rng.shuffle(G.pile.splice(0, G.pile.length - 1));
      log(G, 'The deck ran out, so the pile was shuffled back in.');
    }
    got.push(G.deck.pop());
  }
  G.players[p].hand.push(...got);
  return got;
}

export function play(G, p, id, suit) {
  if (G.phase !== 'play' || G.turn !== p) return false;
  const pl = G.players[p], i = pl.hand.findIndex((c) => c.id === id);
  if (i < 0 || !canPlay(G, pl.hand[i])) return false;
  const c = pl.hand[i];
  if (c.wild && !SUITS[suit]) return false;
  pl.hand.splice(i, 1);
  G.pile.push(c);
  G.suit = c.wild ? suit : c.s;
  G.num = c.n || null;
  G.stuck = 0; G.more = null;
  log(G, `${pl.name} ${verb(pl, 'plays', 'play')} ${cardName(c)}${c.wild ? ` and ${verb(pl, 'calls', 'call')} ${SUITS[suit].name}` : ''}.`, c.special || c.wild ? 'special' : 'info');
  if (!pl.hand.length) { endRound(G, p); return true; }
  if (c.n) G.more = c.n;
  else if (c.special && c.s === 'sun') G.more = 'sun';
  else if (c.special && c.s === 'rain') G.soak += 2;
  else if (c.special && c.s === 'snow') G.skip = true;
  else if (c.special && c.s === 'wind') gust(G);
  if (!G.more || !legal(G, p).length) finish(G);
  return true;
}

// Everyone passes one random card to the player on their left, all at once.
function gust(G) {
  const gone = G.players.map((pl) => pl.hand.splice(G.rng.int(pl.hand.length), 1)[0]);
  G.players.forEach((pl, i) => {
    const got = gone[(i - 1 + G.n) % G.n];
    pl.hand.push(got);
    pl.notice = `The gust took your ${cardName(gone[i])} and blew in ${cardName(got)}.`;
  });
  log(G, 'A gust blows one random card from every hand to the next player.', 'special');
}

// Take the soaking that is waiting for you. You still get your turn afterwards.
export function soakUp(G, p) {
  if (G.phase !== 'play' || G.turn !== p || !G.soak) return false;
  const pl = G.players[p], got = takeCards(G, p, G.soak);
  G.soak = 0;
  log(G, `${pl.name} ${verb(pl, 'gets', 'get')} soaked and ${verb(pl, 'draws', 'draw')} ${got.length}.`, 'bad');
  return true;
}
// Draw one card. If it can be played you may play it (or anything else that fits), otherwise the turn ends.
export function draw(G, p) {
  if (G.phase !== 'play' || G.turn !== p || G.soak || G.more || G.drew) return null;
  const pl = G.players[p], got = takeCards(G, p, 1);
  G.drew = true;
  if (got.length) G.stuck = 0; else G.stuck++;
  log(G, got.length ? `${pl.name} ${verb(pl, 'draws', 'draw')} a card.` : `${pl.name} ${verb(pl, 'has', 'have')} nothing to draw.`);
  if (G.stuck >= G.n) { endRound(G, null); return got; }
  if (!legal(G, p).length) finish(G);
  return got;
}
export const canStop = (G, p) => G.phase === 'play' && G.turn === p && !G.soak && (!!G.more || G.drew);
export function stop(G, p) { if (!canStop(G, p)) return false; finish(G); return true; }

function finish(G) {
  G.players[G.turn].notice = '';
  let next = (G.turn + 1) % G.n;
  if (G.skip) {
    const s = G.players[next];
    log(G, `${s.name} ${verb(s, 'is', 'are')} snowed in and ${verb(s, 'misses', 'miss')} a turn.`, 'bad');
    next = (next + 1) % G.n;
  }
  Object.assign(G, { turn: next, drew: false, more: null, skip: false });
}

function endRound(G, winner) {
  G.roundWinner = winner;
  for (const p of G.players) { p.roundPts = p.hand.length; p.score += p.roundPts; p.notice = ''; }
  log(G, winner === null ? 'Nobody can play or draw. The round is over.' : `${G.players[winner].name} ${verb(G.players[winner], 'is', 'are')} out of cards!`, 'end');
  if (G.round >= G.opts.rounds) {
    const best = Math.min(...G.players.map((p) => p.score));
    G.winners = G.players.filter((p) => p.score === best).map((p) => p.idx);
    G.phase = 'over';
  } else G.phase = 'roundover';
}
