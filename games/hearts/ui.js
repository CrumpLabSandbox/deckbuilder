// Hearts table. Seats: 0 South, 1 West, 2 North, 3 East.
import { newGame, needsPass, choosePass, legalCards, illegalReason, playCard, collect, nextHand, ledSuit, trickWinner, cardName, rankName, isQS, passTarget, SUIT_INFO, SEATS } from './engine.js';
import { botsPass, botPlay, choosePlay } from './bots.js';

const app = document.getElementById('app'), modalRoot = document.getElementById('modal-root');
const POS = ['south', 'west', 'north', 'east'];
const SPEED = { slow: [1000, 2200], normal: [550, 1400], fast: [200, 650] };
let G = null, timer = null, speed = 'normal', viewer = null, passTo = null, picks = [], hintUid = null;

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v; else if (k === 'onclick') el.onclick = v; else if (k === 'onchange') el.onchange = v;
    else if (k === 'html') el.innerHTML = v; else if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v);
  }
  for (const c of children.flat()) { if (c === null || c === undefined || c === false) continue; el.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return el;
}
function cardEl(c, { classes = '', onclick, title } = {}) {
  const s = SUIT_INFO[c.suit];
  const el = h('div', { class: `pcard ${s.red ? 'red' : ''} ${classes}`, title: title || cardName(c) },
    h('div', { class: 'corner' }, rankName(c.rank), h('br'), s.glyph), h('div', { class: 'pip' }, s.glyph),
    h('div', { class: 'corner', style: 'transform:rotate(180deg);align-self:flex-end' }, rankName(c.rank), h('br'), s.glyph));
  if (isQS(c)) el.append(h('div', { class: 'tag' }, '13'));
  if (onclick) el.onclick = onclick;
  return el;
}
const humans = () => G.players.filter((p) => p.kind === 'human').map((p) => p.idx);
const name = (p) => G.players[p].name;

// ---------------- flow ----------------
// Whose private view should be on screen, and whether the device must be handed over first.
function route() {
  if (!G || G.phase === 'over') return;
  let want = null;
  if (G.phase === 'pass') want = needsPass(G).find((p) => G.players[p].kind === 'human') ?? null;
  else if (G.phase === 'play' && G.players[G.turn].kind === 'human') want = G.turn;
  if (want === null) { if (humans().length === 1) viewer = humans()[0]; return; }
  if (want !== viewer) { if (humans().length > 1) { passTo = want; viewer = null; } else viewer = want; }
}
function after() {
  clearTimeout(timer);
  hintUid = null;
  route();
  render();
  if (!G) return;
  if (G.phase === 'over' || G.phase === 'handover') { showHandEnd(); return; }
  const [botDelay, trickDelay] = SPEED[speed];
  if (G.phase === 'pass' && needsPass(G).some((p) => G.players[p].kind === 'bot')) { botsPass(G); if (G.phase !== 'pass') { after(); return; } }
  if (G.phase === 'trickdone') { timer = setTimeout(() => { collect(G); after(); }, trickDelay); return; }
  if (G.phase === 'play' && G.players[G.turn].kind === 'bot') timer = setTimeout(() => { botPlay(G); after(); }, botDelay);
}
function start(cfg) {
  G = newGame({ seed: Date.now().toString(36), players: cfg.players, options: cfg.options });
  viewer = humans()[0] ?? null; passTo = null; picks = [];
  modalRoot.replaceChildren();
  after();
}

// ---------------- render ----------------
function render() {
  app.replaceChildren();
  if (!G) { app.append(renderSetup()); return; }
  const low = Math.min(...G.players.map((p) => p.score));
  app.append(h('div', { class: 'scorebar' }, ...G.players.map((p) => h('div', { class: `sbox ${p.score === low ? 'lead' : ''}` }, h('span', {}, p.name), h('b', {}, p.score), h('span', { class: 'muted' }, `this hand: ${p.handPts}`)))));
  app.append(h('div', { class: 'status' },
    h('span', {}, h('b', {}, `Hand ${G.handNo}`), ` · passing ${G.dir === 'none' ? 'none' : G.dir === 'across' ? 'across' : `to the ${G.dir}`}`),
    h('span', {}, G.heartsBroken ? h('b', { style: 'color:#e36a6a' }, '♥ Hearts are broken') : 'Hearts not broken yet'),
    h('span', {}, G.played.some(isQS) ? 'Q♠ has been played' : 'Q♠ still out'),
    h('span', {}, `game to ${G.opts.target}`)));
  app.append(h('div', { class: 'main' }, h('div', {}, renderTable(), renderHand()), h('div', {}, renderLog())));
  if (passTo !== null) modalRoot.replaceChildren(h('div', { class: 'overlay pass' }, h('div', { class: 'modal', style: 'max-width:420px;text-align:center' },
    h('h2', {}, `Pass to ${name(passTo)}`), h('p', { class: 'sub' }, G.phase === 'pass' ? 'Time to choose three cards to pass.' : 'Your turn to play.'),
    h('button', { class: 'primary', onclick: () => { viewer = passTo; passTo = null; modalRoot.replaceChildren(); render(); } }, `I'm ${name(passTo)}`))));
}

function renderTable() {
  const t = h('div', { class: 'table' });
  for (const p of [2, 1, 3, 0]) {
    const pl = G.players[p];
    const backs = h('div', { class: 'backs' });
    if (p !== viewer) for (let i = 0; i < pl.hand.length; i++) backs.append(h('div', { class: 'back' }));
    const turn = (G.phase === 'play' && G.turn === p) || (G.phase === 'pass' && needsPass(G).includes(p));
    t.append(h('div', { class: `seat ${POS[p]}` }, h('div', { class: `who ${turn ? 'turn' : ''}` }, pl.name, pl.kind === 'bot' ? h('span', { class: 'muted', style: 'font-size:0.75rem' }, ` · ${pl.level}`) : null),
      p !== viewer ? backs : null, h('div', { class: 'pts' }, `${pl.handPts} point${pl.handPts === 1 ? '' : 's'} this hand`)));
  }
  const c = h('div', { class: 'center' });
  if (G.phase === 'pass') c.append(h('div', { class: 'note' }, `Everyone chooses three cards to pass ${G.dir === 'across' ? 'across' : `to the ${G.dir}`}.`));
  else {
    const showing = G.phase === 'trickdone' || G.phase === 'handover' || G.phase === 'over' ? G.lastTrick : null;
    const cards = showing ? showing.cards : G.trick ? G.trick.cards : [];
    const grid = h('div', { class: 'trickgrid' });
    for (const e of cards) grid.append(h('div', { class: `pos-${POS[e.p]}` }, cardEl(e.card, { classes: showing && showing.winner === e.p ? 'win' : '' })));
    c.append(grid);
    if (showing) c.append(h('div', { class: 'note' }, `${name(showing.winner)} take${name(showing.winner) === 'You' ? '' : 's'} the trick${showing.pts ? ` and ${showing.pts} point${showing.pts === 1 ? '' : 's'}` : ' (no points)'}.`));
    else if (cards.length) c.append(h('div', { class: 'note' }, `${SUIT_INFO[ledSuit(G)].name[0].toUpperCase() + SUIT_INFO[ledSuit(G)].name.slice(1)} led.`));
    else if (G.tricksPlayed === 0 && G.phase === 'play') c.append(h('div', { class: 'note' }, `${name(G.turn)} lead${name(G.turn) === 'You' ? '' : 's'} the 2♣.`));
  }
  t.append(c);
  return t;
}

function renderHand() {
  const sec = h('section', { class: 'panel' });
  if (viewer === null) { sec.append(h('h3', {}, 'Hand'), h('div', { class: 'muted' }, 'Hidden until the device is passed.')); return sec; }
  const me = G.players[viewer];
  const passing = G.phase === 'pass' && needsPass(G).includes(viewer) && passTo === null;
  const playing = G.phase === 'play' && G.turn === viewer && passTo === null;
  let hint = 'Your cards.';
  if (passing) hint = `Choose 3 cards to pass to ${name(passTarget(viewer, G.dir))} (${picks.length}/3).`;
  else if (G.phase === 'pass') hint = 'Waiting for the others to pass.';
  else if (playing) hint = ledSuit(G) ? `Follow ${SUIT_INFO[ledSuit(G)].name} if you can.` : G.tricksPlayed === 0 ? 'Lead the 2♣.' : G.heartsBroken ? 'Lead any card.' : 'Lead anything but a heart (hearts not broken).';
  sec.append(h('h3', {}, `Your hand${humans().length > 1 ? ` · ${me.name}` : ''}`, h('span', { class: 'hint' }, hint)));
  const legal = playing ? legalCards(G, viewer).map((c) => c.uid) : [];
  const fresh = (G.received[viewer] || []);
  const row = h('div', { class: 'handrow' });
  for (const c of me.hand) {
    let classes = '', onclick = null, title;
    if (passing) { classes = `legal ${picks.includes(c.uid) ? 'chosen' : ''}`; onclick = () => { picks = picks.includes(c.uid) ? picks.filter((u) => u !== c.uid) : picks.length < 3 ? [...picks, c.uid] : picks; render(); }; }
    else if (playing) {
      if (legal.includes(c.uid)) { classes = 'legal'; onclick = () => { playCard(G, c.uid); after(); }; }
      else { classes = 'illegal'; title = illegalReason(G, viewer, c); }
    }
    if (G.tricksPlayed === 0 && fresh.includes(c.uid) && G.phase !== 'pass') classes += ' new';
    if (hintUid === c.uid) classes += ' hint';
    row.append(cardEl(c, { classes, onclick, title }));
  }
  sec.append(row);
  const ctrl = h('div', { class: 'controls' });
  if (passing) ctrl.append(h('button', { class: 'primary', disabled: picks.length !== 3, onclick: () => { choosePass(G, viewer, picks); picks = []; after(); } }, `Pass ${G.dir === 'across' ? 'across' : G.dir}`));
  if (playing) ctrl.append(h('button', { onclick: () => { const saved = me.level; me.level = 'hard'; hintUid = choosePlay(G, viewer).uid; me.level = saved; render(); } }, 'Hint'), hintUid ? h('span', { class: 'muted', style: 'font-size:0.85rem' }, 'The hard bot would play the outlined card.') : null);
  if (G.tricksPlayed === 0 && fresh.length && G.phase === 'play') ctrl.append(h('span', { class: 'muted', style: 'font-size:0.85rem' }, 'Cards outlined in blue were passed to you.'));
  sec.append(ctrl);
  return sec;
}

function renderLog() {
  const sp = h('select', { onchange: (e) => { speed = e.target.value; } }, ...Object.keys(SPEED).map((s) => h('option', { value: s }, s[0].toUpperCase() + s.slice(1)))); sp.value = speed;
  const sec = h('section', { class: 'panel' }, h('h3', {}, 'Table talk', h('label', { class: 'hint', style: 'margin-left:auto' }, 'speed ', sp)));
  const log = h('div', { class: 'log' });
  for (const e of G.log.slice(-70)) log.append(h('p', { class: e.kind }, e.msg));
  sec.append(log);
  requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  return sec;
}

function showHandEnd() {
  const L = G.lastHand, over = G.phase === 'over';
  const m = h('div', { class: 'modal', style: 'max-width:520px' });
  m.append(h('h2', {}, over ? `${G.winners.map(name).join(' and ')} win${G.winners.length === 1 && name(G.winners[0]) !== 'You' ? 's' : ''}!` : `End of hand ${G.handNo}`));
  if (L.moon >= 0) m.append(h('p', { style: 'color:var(--good);font-weight:600' }, `${name(L.moon)} shot the moon: took every heart and the Q♠, so everyone else takes 26.`));
  const t = h('table', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'This hand'), h('th', {}, 'Total')));
  G.players.slice().sort((a, b) => a.score - b.score).forEach((p) => t.append(h('tr', {}, h('td', {}, p.name), h('td', { class: 'num' }, `+${L.add[p.idx]}`), h('td', { class: 'num' }, h('b', {}, p.score)))));
  m.append(t, h('p', { class: 'muted', style: 'font-size:0.85rem' }, over ? `Someone reached ${G.opts.target}; the lowest score wins.` : `Lowest score wins when someone reaches ${G.opts.target}.`));
  m.append(h('div', { class: 'rowbtns' }, over
    ? h('button', { class: 'primary', onclick: () => { G = null; modalRoot.replaceChildren(); render(); } }, 'New game')
    : h('button', { class: 'primary', onclick: () => { modalRoot.replaceChildren(); nextHand(G); after(); } }, 'Deal the next hand'),
  h('button', { onclick: () => modalRoot.replaceChildren() }, 'Look at the table')));
  modalRoot.replaceChildren(h('div', { class: 'overlay' }, m));
}

function renderSetup() {
  const seats = [{ name: 'You', kind: 'human', level: 'normal' }, { name: 'Wendy', kind: 'bot', level: 'normal' }, { name: 'Ned', kind: 'bot', level: 'normal' }, { name: 'Eli', kind: 'bot', level: 'normal' }];
  const cfg = { target: 100, jackDiamonds: false };
  const seatsEl = h('div');
  seats.forEach((s, i) => {
    const kind = h('select', { onchange: (e) => { s.kind = e.target.value; lvl.disabled = s.kind === 'human'; } }, h('option', { value: 'human' }, 'Person'), h('option', { value: 'bot' }, 'Bot'));
    kind.value = s.kind;
    const lvl = h('select', { onchange: (e) => { s.level = e.target.value; }, disabled: s.kind === 'human' }, h('option', { value: 'easy' }, 'Easy'), h('option', { value: 'normal' }, 'Normal'), h('option', { value: 'hard' }, 'Hard'));
    lvl.value = s.level;
    seatsEl.append(h('div', { class: 'seatrow' }, h('span', { class: 'muted' }, SEATS[i]), h('input', { type: 'text', value: s.name, onchange: (e) => { s.name = e.target.value; } }), kind, lvl));
  });
  const sel = (opts, val, set) => { const s = h('select', { onchange: (e) => set(e.target.value) }, ...opts.map(([v, l]) => h('option', { value: v }, l))); s.value = String(val); return s; };
  return h('div', { class: 'overlay' }, h('div', { class: 'modal' },
    h('h2', {}, 'Hearts'), h('p', { class: 'sub' }, 'Avoid hearts and the queen of spades, or take them all and shoot the moon. Four seats: fill them with people sharing the device, or with bots.'),
    h('div', { class: 'opts' },
      'Play to', sel([[100, '100 points (standard)'], [50, '50 points (quick)']], 100, (v) => { cfg.target = Number(v); }),
      'Jack of diamonds', sel([['no', 'No bonus (standard)'], ['yes', 'J♦ is worth −10 (variant)']], 'no', (v) => { cfg.jackDiamonds = v === 'yes'; }),
      'Speed', sel(Object.keys(SPEED).map((s) => [s, s[0].toUpperCase() + s.slice(1)]), speed, (v) => { speed = v; })),
    seatsEl,
    h('div', { class: 'rowbtns' }, h('button', { class: 'primary', onclick: () => start({ players: seats.map((s) => ({ ...s })), options: cfg }) }, 'Deal'), h('button', { onclick: showRules }, 'Rules'))));
}

function showRules() {
  const m = h('div', { class: 'modal' }, h('h2', {}, 'How to play Hearts'), h('div', { class: 'rules', html: `
    <p>Four players, 13 cards each. <b>Points are bad:</b> each heart is 1 point and the queen of spades is 13. When someone reaches 100, the lowest score wins.</p>
    <h4>Passing</h4><p>Before each hand, pass three cards: to the left, then right, then across, then no passing, and repeat.</p>
    <h4>Playing</h4><ul>
      <li>Whoever has the 2♣ leads it. Everyone must follow the suit led if they can; otherwise they may play anything.</li>
      <li>The highest card of the suit led takes the trick and leads next. There are no trumps.</li>
      <li>On the first trick you can't play a heart or the Q♠ unless you have nothing else.</li>
      <li>You can't lead a heart until hearts are <b>broken</b> (someone has discarded one), unless you have only hearts.</li></ul>
    <h4>Shooting the moon</h4><p>Take every heart and the Q♠ in one hand and you score 0 while everyone else takes 26.</p>
    <h4>Tips</h4><ul>
      <li>Pass the Q♠, A♠ and K♠ unless you hold plenty of low spades to protect them.</li>
      <li>Passing away all your clubs or diamonds lets you discard points early.</li>
      <li>When you can't win a trick safely, play the highest card that still loses ("duck").</li>
      <li>Watch for someone taking every heart: one stray heart in someone else's pile stops a moon.</li></ul>` }),
    h('div', { class: 'rowbtns' }, h('button', { class: 'primary', onclick: () => { modalRoot.replaceChildren(); if (G) render(); } }, 'Close')));
  modalRoot.replaceChildren(h('div', { class: 'overlay' }, m));
}

document.getElementById('btn-rules').onclick = showRules;
document.getElementById('btn-new').onclick = () => { clearTimeout(timer); G = null; modalRoot.replaceChildren(); render(); };
render();
