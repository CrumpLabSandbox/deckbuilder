import { newGame, startRound, legal, play, draw, stop, canStop, soakUp, cardName, SUITS, SUIT_KEYS } from './engine.js';
import { botStep } from './bots.js';

const app = document.getElementById('app'), modalRoot = document.getElementById('modal-root');
const SPEEDS = { slow: 1500, normal: 900, fast: 350 };
let G = null, timer = null, speed = 'normal', viewer = null, passTo = null, calling = null;

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el[k] = v;
    else if (k === 'html') el.innerHTML = v; else if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v);
  }
  for (const c of children.flat()) { if (c === null || c === undefined || c === false) continue; el.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return el;
}
const humans = () => G.players.filter((p) => p.kind === 'human').map((p) => p.idx);
const myTurn = () => G.phase === 'play' && viewer === G.turn && passTo === null;
const NOTE = { sun: 'lay another Sun', rain: 'next draws 2', snow: 'next is skipped', wind: 'hands blow left' };

function cardEl(c, cls = '', onclick = null) {
  const el = h(onclick ? 'button' : 'div', { class: `wcard ${c.wild ? 'wild' : c.s} ${c.special || c.wild ? 'sp' : ''} ${cls}`, title: cardName(c), onclick },
    h('span', { class: 'ico' }, c.wild ? '🔮' : SUITS[c.s].icon),
    c.n ? h('span', { class: 'num' }, c.n) : h('span', { class: 'nm' }, cardName(c)),
    h('span', { class: 'sub' }, c.n ? SUITS[c.s].name : c.wild ? 'call any weather' : NOTE[c.s]));
  return el;
}

// ---------- flow ----------
function after() {
  clearTimeout(timer);
  if (!G) { render(); return; }
  if (G.phase === 'play') {
    const p = G.players[G.turn];
    if (p.kind === 'human' && viewer !== p.idx) {
      if (humans().length > 1) { viewer = null; passTo = p.idx; } else viewer = p.idx;
    } else if (p.kind === 'bot' && humans().length > 1) viewer = null;
  }
  render();
  if (G.phase !== 'play') timer = setTimeout(showRoundEnd, 800);
  else if (G.players[G.turn].kind === 'bot') timer = setTimeout(() => { botStep(G); after(); }, SPEEDS[speed]);
}
function start(cfg) {
  G = newGame({ seed: Date.now().toString(36), players: cfg.players, options: { rounds: cfg.rounds } });
  viewer = humans().length === 1 ? humans()[0] : null; passTo = null; calling = null;
  modalRoot.replaceChildren();
  after();
}
function clickCard(c) {
  if (!myTurn()) return;
  if (c.wild) { calling = calling === c.id ? null : c.id; render(); return; }
  calling = null;
  if (play(G, viewer, c.id)) after();
}
function call(s) { const id = calling; calling = null; if (play(G, viewer, id, s)) after(); }
const doIt = (fn) => () => { calling = null; fn(G, viewer); after(); };

// ---------- render ----------
function render() {
  app.replaceChildren();
  if (!G) { app.append(renderSetup()); return; }
  const turn = G.players[G.turn];
  app.append(h('div', { class: 'status' },
    h('div', {}, h('b', {}, `Round ${G.round} of ${G.opts.rounds}`), h('span', { class: 'muted' }, ' · one point for every card left in hand · fewest points wins')),
    h('div', { class: 'muted' }, G.phase !== 'play' ? '' : myTurn() ? 'Your move' : `${turn.name} to play`)));
  app.append(h('div', { class: 'main' }, h('div', {}, renderTable(), renderHand()), h('div', {}, renderLog())));
  if (passTo !== null) {
    const p = G.players[passTo];
    modalRoot.replaceChildren(h('div', { class: 'overlay pass' }, h('div', { class: 'modal', style: 'max-width:420px;text-align:center' },
      h('h2', {}, `Pass to ${p.name}`), h('p', { class: 'sub' }, 'The hand appears on the next screen.'),
      h('button', { class: 'primary', onclick: () => { viewer = passTo; passTo = null; modalRoot.replaceChildren(); render(); } }, `I'm ${p.name}`))));
  }
}

function renderTable() {
  const sec = h('section', { class: `panel sky ${G.suit}` });
  const seats = h('div', { class: 'seats' });
  for (const p of G.players) {
    const k = p.hand.length;
    seats.append(h('div', { class: `seat ${G.turn === p.idx && G.phase === 'play' ? 'acting' : ''} ${k <= 2 ? 'close' : ''}` },
      h('div', { class: 'who' }, p.name),
      h('div', { class: 'cnt' }, h('b', {}, k), ` card${k === 1 ? '' : 's'}`),
      h('div', { class: 'pts' }, `${p.score} point${p.score === 1 ? '' : 's'}`)));
  }
  const top = G.pile[G.pile.length - 1];
  sec.append(seats, h('div', { class: 'centre' },
    h('div', { class: 'deck' }, h('div', { class: 'wcard back' }, '🧭'), h('div', { class: 'cap' }, `${G.deck.length} in the deck`)),
    h('div', { class: 'deck' }, cardEl(top, 'top'), h('div', { class: 'cap' }, `${G.pile.length} played`)),
    h('div', { class: 'now' }, h('div', { class: 'muted' }, 'The weather is'), h('div', { class: 'wx' }, `${SUITS[G.suit].icon} ${SUITS[G.suit].name}`),
      h('div', {}, G.soak ? `Downpour waiting: ${G.soak} cards` : G.num ? `Match ${SUITS[G.suit].name} or any ${G.num}` : `Match ${SUITS[G.suit].name}`))));
  return sec;
}

function renderHand() {
  const sec = h('section', { class: 'panel' });
  if (viewer === null) { sec.append(h('h3', {}, 'Hand'), h('div', { class: 'muted' }, passTo !== null ? 'Hidden until the device is passed.' : 'Hands are hidden while the bots play.')); return sec; }
  const p = G.players[viewer], mine = myTurn(), ok = new Set(mine ? legal(G, viewer).map((c) => c.id) : []);
  sec.append(h('h3', {}, p.name === 'You' ? 'Your hand' : `${p.name}’s hand`));
  if (p.notice) sec.append(h('div', { class: 'notice' }, `🍃 ${p.notice}`));
  const key = (c) => (c.wild ? 99 : SUIT_KEYS.indexOf(c.s) * 20 + (c.n || 10));
  const hand = h('div', { class: 'hand' });
  for (const c of p.hand.slice().sort((a, b) => key(a) - key(b))) hand.append(cardEl(c, `${mine ? (ok.has(c.id) ? 'can' : 'cant') : ''} ${calling === c.id ? 'picked' : ''}`, ok.has(c.id) ? () => clickCard(c) : null));
  sec.append(hand);
  if (!mine) return sec;
  const bar = h('div', { class: 'controls' });
  if (calling !== null) bar.append(h('span', {}, 'Which weather?'), ...SUIT_KEYS.map((s) => h('button', { class: `call ${s}`, onclick: () => call(s) }, `${SUITS[s].icon} ${SUITS[s].name}`)));
  else if (G.soak) bar.append(h('button', { class: 'primary', onclick: doIt(soakUp) }, `Draw ${G.soak}, then take your turn`), h('span', { class: 'muted' }, ok.size ? `Or play a Downpour and pass ${G.soak + 2} along.` : 'You have no Downpour to pass it along.'));
  else if (G.more) bar.append(h('button', { class: 'primary', onclick: doIt(stop) }, 'End turn'), h('span', { class: 'muted' }, G.more === 'sun' ? 'Heatwave: you may lay another Sun card.' : `Front: you may lay your other ${G.more}s. The last one sets the weather.`));
  else if (canStop(G, viewer)) bar.append(h('button', { class: 'primary', onclick: doIt(stop) }, 'End turn'), h('span', { class: 'muted' }, 'You drew a card. Play one that fits, or end your turn.'));
  else bar.append(h('button', { class: ok.size ? '' : 'primary', onclick: doIt(draw) }, 'Draw a card'), h('span', { class: 'muted' }, ok.size ? 'Play a raised card, or draw instead.' : 'Nothing fits.'));
  sec.append(bar);
  return sec;
}

function renderLog() {
  const log = h('div', { class: 'log' });
  for (const e of G.log.slice(-60)) log.append(h('p', { class: `l-${e.kind}` }, e.msg));
  requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  return h('section', { class: 'panel' }, h('h3', {}, 'Log'), log);
}

function showRoundEnd() {
  if (!G || G.phase === 'play') return;
  const over = G.phase === 'over', w = G.roundWinner === null ? null : G.players[G.roundWinner];
  const t = h('table', { class: 'sc' }, h('tr', {}, h('th', {}, 'Player'), h('th', {}, 'Cards left'), h('th', {}, 'Total')));
  for (const p of G.players.slice().sort((a, b) => a.score - b.score)) t.append(h('tr', {}, h('td', {}, p.name), h('td', {}, p.roundPts), h('td', {}, h('b', {}, p.score))));
  modalRoot.replaceChildren(h('div', { class: 'overlay' }, h('div', { class: 'modal', style: 'max-width:480px' },
    h('h2', {}, over ? `${G.winners.map((i) => G.players[i].name).join(' and ')} win${G.winners.length === 1 && G.players[G.winners[0]].name !== 'You' ? 's' : ''} the game!` : w ? `${w.name} ${w.name === 'You' ? 'are' : 'is'} out of cards` : 'Nobody can move'),
    h('p', { class: 'sub' }, over ? 'Fewest points wins.' : 'Everyone else scores a point for each card left.'), t,
    h('div', { class: 'actions' }, over
      ? h('button', { class: 'primary', onclick: () => { G = null; modalRoot.replaceChildren(); render(); } }, 'New game')
      : h('button', { class: 'primary', onclick: () => { modalRoot.replaceChildren(); startRound(G); if (humans().length > 1) viewer = null; after(); } }, 'Next round')))));
}

function renderSetup() {
  const seats = ['You', 'Ada', 'Ben', 'Cleo', 'Dev', 'Eli'].map((name, i) => ({ name, kind: i ? 'bot' : 'human', level: 'normal' }));
  let count = 4, rounds = 3;
  const sel = (opts, val, on, off = false) => { const s = h('select', { onchange: (e) => on(e.target.value), disabled: off }, ...opts.map(([v, t]) => h('option', { value: v }, t))); s.value = val; return s; };
  const box = h('div');
  const drawSeats = () => box.replaceChildren(...seats.slice(0, count).map((s) => h('div', { class: 'seatrow' },
    h('input', { type: 'text', value: s.name, 'aria-label': 'Name', onchange: (e) => { s.name = e.target.value.trim() || s.name; } }),
    sel([['human', 'Person'], ['bot', 'Bot']], s.kind, (v) => { s.kind = v; drawSeats(); }),
    sel([['easy', 'Easy'], ['normal', 'Normal']], s.level, (v) => { s.level = v; }, s.kind === 'human'))));
  drawSeats();
  return h('div', { class: 'overlay' }, h('div', { class: 'modal', style: 'max-width:600px' },
    h('h2', {}, 'Weathervane'),
    h('p', { class: 'sub' }, 'Match the weather or the number, lay whole fronts at once, and be first to empty your hand. An original game in the Crazy Eights family.'),
    h('div', { class: 'opts' }, sel([2, 3, 4, 5, 6].map((n) => [n, `${n} players`]), count, (v) => { count = Number(v); drawSeats(); }),
      sel([[1, '1 round'], [3, '3 rounds'], [5, '5 rounds']], rounds, (v) => { rounds = Number(v); }),
      sel([['slow', 'Slow bots'], ['normal', 'Normal speed'], ['fast', 'Fast bots']], speed, (v) => { speed = v; })),
    box,
    h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => start({ rounds, players: seats.slice(0, count).map((s) => ({ ...s })) }) }, 'Deal'), h('button', { onclick: showRules }, 'Rules'))));
}

function showRules() {
  modalRoot.replaceChildren(h('div', { class: 'overlay' }, h('div', { class: 'modal' }, h('h2', {}, 'How to play Weathervane'), h('div', { class: 'rules', html: `
    <p><b>Goal:</b> be first to play all your cards. Everyone starts with seven. When someone goes out, the others score a point for each card they still hold. Fewest points after the last round wins.</p>
    <h4>Your turn</h4>
    <p>Play a card that matches the <b>weather</b> (Sun, Rain, Snow or Wind) or the <b>number</b> on top of the pile. If you cannot, or would rather not, draw one card. If you now hold something that fits you may play it; otherwise your turn ends.</p>
    <h4>Fronts</h4>
    <p>When you play a number, you may lay <b>all your other cards of that number</b> on top of it, one after another. The last one sets the weather, so choose the order with care.</p>
    <h4>Special cards</h4>
    <table class="sc">
      <tr><td>☀️ Heatwave</td><td>You may lay another Sun card straight away. If it is a number, you may carry on with a front.</td></tr>
      <tr><td>🌧️ Downpour</td><td>The next player draws 2 and then takes their turn. If they have a Downpour of their own they can play it instead, and the player after them faces 4, and so on.</td></tr>
      <tr><td>❄️ Whiteout</td><td>The next player misses a turn.</td></tr>
      <tr><td>🍃 Gust</td><td>Every hand passes one random card to the next player, all at the same time.</td></tr>
      <tr><td>🔮 Forecast</td><td>Play it on anything except a waiting Downpour, and call the weather.</td></tr>
    </table>
    <p>A special card must match the current weather. You may go out on any card.</p>
    <h4>Tips</h4>
    <ul><li>Collect matching numbers. A front of three is three cards gone in one turn.</li><li>Keep a Forecast for the end, when you need one exact weather.</li><li>Watch for anyone down to one or two cards, and save a Whiteout or Downpour for them.</li></ul>` }),
    h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => { modalRoot.replaceChildren(); if (G) after(); } }, 'Close')))));
}

document.getElementById('btn-rules').onclick = () => { clearTimeout(timer); showRules(); };
document.getElementById('btn-new').onclick = () => { clearTimeout(timer); G = null; modalRoot.replaceChildren(); render(); };
render();
