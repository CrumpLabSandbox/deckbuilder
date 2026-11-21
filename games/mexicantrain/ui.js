import { newGame, startRound, legal, play, draw, pass, canDraw, mustPass, botStep, pips, handSize } from './engine.js';

const app = document.getElementById('app'), modalRoot = document.getElementById('modal-root');
const SPEEDS = { slow: 1200, normal: 700, fast: 280 };
let G = null, timer = null, speed = 'normal', picked = null, drewNote = '';

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el[k] = v;
    else if (k === 'html') el.innerHTML = v; else if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v);
  }
  for (const c of children.flat()) { if (c === null || c === undefined || c === false) continue; el.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return el;
}
// A domino. `a` is drawn on the left.
function dom(a, b, cls = '', onclick = null) {
  const el = h('div', { class: `dom ${a === b ? 'dbl' : ''} ${cls}` }, h('span', { class: `half v${a}` }, a), h('span', { class: `half v${b}` }, b));
  if (onclick) el.onclick = onclick;
  return el;
}
const myTurn = () => G && G.phase === 'play' && G.turn === 0;

// ---------- flow ----------
function after() {
  clearTimeout(timer);
  if (!G) { render(); return; }
  render();
  if (G.phase === 'roundover' || G.phase === 'over') { timer = setTimeout(showRoundEnd, 700); return; }
  if (G.players[G.turn].kind === 'bot') timer = setTimeout(() => { botStep(G); after(); }, SPEEDS[speed]);
}
function start(cfg) {
  G = newGame({ seed: Date.now().toString(36), players: cfg.players, options: { set: cfg.set, rounds: cfg.rounds } });
  picked = null; drewNote = '';
  modalRoot.replaceChildren();
  after();
}
function clickTile(hi) {
  if (!myTurn()) return;
  const dest = legal(G, 0).filter((m) => m.tile === hi);
  if (!dest.length) return;
  if (dest.length === 1) { doPlay(hi, dest[0].train); return; }
  picked = picked === hi ? null : hi;
  render();
}
function doPlay(hi, ti) { if (play(G, 0, hi, ti)) { picked = null; drewNote = ''; after(); } }
function clickTrain(ti) {
  if (!myTurn() || picked === null) return;
  doPlay(picked, ti);
}
function doDraw() {
  const t = draw(G, 0);
  if (!t) return;
  drewNote = legal(G, 0).length ? `You drew ${t[0]}|${t[1]}. It plays.` : `You drew ${t[0]}|${t[1]}. It does not fit.`;
  after();
}
function doPass() { if (pass(G, 0)) { drewNote = ''; picked = null; after(); } }

// ---------- render ----------
function render() {
  app.replaceChildren();
  if (!G) { app.append(renderSetup()); return; }
  const turn = G.players[G.turn];
  app.append(h('div', { class: 'status' },
    h('div', {}, h('b', {}, `Round ${G.round} of ${G.opts.rounds}`), h('span', { class: 'muted' }, ` · engine double ${G.engine} · boneyard ${G.boneyard.length}`)),
    h('div', { class: 'muted' }, G.phase !== 'play' ? '' : G.turn === 0 ? 'Your turn' : `${turn.name} is playing…`)));
  const main = h('div', { class: 'main' });
  main.append(h('div', {}, renderTrains(), renderHand()), h('div', {}, renderScores(), renderLog()));
  app.append(main);
}

function renderTrains() {
  const sec = h('section', { class: 'panel' });
  const L = myTurn() ? legal(G, 0) : [];
  const targets = new Set(picked !== null ? L.filter((m) => m.tile === picked).map((m) => m.train) : []);
  const od = G.openDouble;
  sec.append(h('h3', {}, 'Trains', h('span', { class: 'hint' }, od !== null && G.phase === 'play' ? `The double ${G.trains[od].end} is open. It must be covered before anything else is played.` : picked !== null ? 'Click a glowing train to play the tile there.' : 'You may play on your own train, the Mexican Train, or any train marked 🚂.')));
  const order = [G.mex, ...G.players.map((p) => p.idx)];
  for (const ti of order) {
    const tr = G.trains[ti], pl = ti === G.mex ? null : G.players[ti];
    const usable = od !== null ? od === ti : ti === 0 || ti === G.mex || tr.marked;
    const row = h('div', { class: `train ${ti === 0 ? 'mine' : ''} ${ti === G.mex ? 'mex' : ''} ${targets.has(ti) ? 'target' : ''} ${od === ti ? 'opendbl' : ''} ${G.turn === ti && G.phase === 'play' ? 'acting' : ''} ${usable ? '' : 'closed'}`, onclick: targets.has(ti) ? () => clickTrain(ti) : null });
    row.append(h('div', { class: 'label' },
      h('div', { class: 'who' }, pl ? pl.name : 'Mexican Train', tr.marked && pl ? h('span', { class: 'mark', title: 'Open: anyone may play here' }, ' 🚂') : null),
      h('div', { class: 'muted small' }, pl ? `${pl.hand.length} tile${pl.hand.length === 1 ? '' : 's'} left` : 'open to all')));
    const line = h('div', { class: 'line' }, h('div', { class: 'hub', title: 'The engine' }, G.engine));
    tr.tiles.forEach((t, i) => line.append(dom(t.a, t.b, `${G.last && G.last.train === ti && G.last.at === i ? 'fresh' : ''}`)));
    line.append(h('div', { class: `need v${tr.end}` }, tr.end));
    row.append(line);
    sec.append(row);
  }
  return sec;
}

function renderHand() {
  const sec = h('section', { class: 'panel' });
  const me = G.players[0], L = myTurn() ? legal(G, 0) : [];
  const playable = new Set(L.map((m) => m.tile));
  sec.append(h('h3', {}, `Your tiles · ${pips(me.hand)} pips`, h('span', { class: 'hint' }, myTurn() ? (L.length ? 'Click a glowing tile to play it.' : 'Nothing fits.') : '')));
  const hand = h('div', { class: 'hand' });
  me.hand.forEach((t, hi) => hand.append(dom(t[0], t[1], `big ${playable.has(hi) ? 'can' : myTurn() ? 'cant' : ''} ${picked === hi ? 'picked' : ''}`, playable.has(hi) ? () => clickTile(hi) : null)));
  sec.append(hand);
  if (myTurn()) {
    const bar = h('div', { class: 'controls' });
    if (drewNote) bar.append(h('span', {}, drewNote));
    if (canDraw(G, 0)) bar.append(h('button', { class: 'primary', onclick: doDraw }, `Draw a tile (${G.boneyard.length} left)`));
    else if (mustPass(G, 0)) bar.append(h('button', { class: 'primary', onclick: doPass }, 'Pass and open your train'));
    else if (G.openDouble !== null) bar.append(h('span', { class: 'muted' }, 'You must cover the open double.'));
    if (bar.children.length) sec.append(bar);
  }
  return sec;
}

function renderScores() {
  const sec = h('section', { class: 'panel players' }, h('h3', {}, 'Scores', h('span', { class: 'hint' }, 'low wins')));
  const t = h('table');
  for (const p of G.players.slice().sort((a, b) => a.score - b.score || a.idx - b.idx)) {
    t.append(h('tr', { class: p.idx === 0 ? 'me' : '' }, h('td', {}, p.name, p.kind === 'bot' ? h('span', { class: 'muted' }, ` · ${p.level}`) : null), h('td', { class: 'num' }, `${p.hand.length} tile${p.hand.length === 1 ? '' : 's'}`), h('td', { class: 'num' }, h('b', {}, p.score))));
  }
  sec.append(t);
  return sec;
}
function renderLog() {
  const sec = h('section', { class: 'panel' }, h('h3', {}, 'Log'));
  const log = h('div', { class: 'log' });
  for (const e of G.log.slice(-60)) log.append(h('p', { class: `l-${e.kind}` }, e.msg));
  sec.append(log);
  requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  return sec;
}

function showRoundEnd() {
  if (!G || (G.phase !== 'roundover' && G.phase !== 'over')) return;
  const over = G.phase === 'over';
  const m = h('div', { class: 'modal', style: 'max-width:520px' });
  const w = G.roundWinner;
  m.append(h('h2', {}, over ? `${G.winners.map((i) => G.players[i].name).join(' and ')} win${G.winners.length === 1 && G.winners[0] !== 0 ? 's' : ''} the game!` : w === null ? 'The round is blocked' : `${G.players[w].name} ${w === 0 ? 'go' : 'goes'} out`));
  m.append(h('p', { class: 'sub' }, over ? 'Lowest total wins.' : 'Everyone scores the pips left in their hand. Low is good.'));
  const t = h('table', { class: 'sc' }, h('tr', {}, h('th', {}, 'Player'), h('th', {}, 'This round'), h('th', {}, 'Total')));
  for (const p of G.players.slice().sort((a, b) => a.score - b.score)) t.append(h('tr', {}, h('td', {}, p.name), h('td', { class: 'num' }, p.roundPts), h('td', { class: 'num' }, h('b', {}, p.score))));
  m.append(t, h('div', { class: 'actions' }, over
    ? h('button', { class: 'primary', onclick: () => { G = null; modalRoot.replaceChildren(); render(); } }, 'New game')
    : h('button', { class: 'primary', onclick: () => { modalRoot.replaceChildren(); startRound(G); picked = null; drewNote = ''; after(); } }, `Start round ${G.round + 1} (engine double ${G.engine - 1})`),
  h('button', { onclick: () => modalRoot.replaceChildren() }, 'Look at the table')));
  modalRoot.replaceChildren(h('div', { class: 'overlay' }, m));
}

function renderSetup() {
  const names = ['Ada', 'Ben', 'Cleo', 'Dev', 'Eli'];
  let bots = 3, level = 'normal', set = 9, rounds = 3;
  const sel = (opts, val, on) => { const s = h('select', { onchange: (e) => on(e.target.value) }, ...opts.map(([v, t]) => h('option', { value: v }, t))); s.value = val; return s; };
  const note = h('p', { class: 'muted small' });
  const upd = () => { note.textContent = `${handSize(set, bots + 1)} tiles each. Each round starts from the next double down, beginning with the double ${set}.`; };
  upd();
  return h('div', { class: 'overlay' }, h('div', { class: 'modal', style: 'max-width:600px' },
    h('h2', {}, 'Mexican Train'),
    h('p', { class: 'sub' }, 'A dominoes game. Build your own train out from the engine, hop onto open trains, and be the first to play every tile.'),
    h('div', { class: 'opts' },
      sel([[1, '1 opponent'], [2, '2 opponents'], [3, '3 opponents'], [4, '4 opponents'], [5, '5 opponents']], bots, (v) => { bots = Number(v); upd(); }),
      sel([['easy', 'Easy bots'], ['normal', 'Normal bots']], level, (v) => { level = v; }),
      sel([[9, 'Double-nine set'], [12, 'Double-twelve set']], set, (v) => { set = Number(v); upd(); }),
      sel([[1, '1 round'], [3, '3 rounds'], [5, '5 rounds'], [13, 'Every double']], rounds, (v) => { rounds = Number(v); }),
      sel([['slow', 'Slow'], ['normal', 'Normal speed'], ['fast', 'Fast']], speed, (v) => { speed = v; })),
    note,
    h('div', { class: 'actions' },
      h('button', { class: 'primary', onclick: () => start({ set, rounds, players: [{ name: 'You', kind: 'human' }, ...names.slice(0, bots).map((n) => ({ name: n, kind: 'bot', level }))] }) }, 'Start'),
      h('button', { onclick: showRules }, 'Rules'))));
}

function showRules() {
  const m = h('div', { class: 'modal' }, h('h2', {}, 'How to play Mexican Train'), h('div', { class: 'rules', html: `
    <p><b>Goal:</b> get rid of your dominoes. When a round ends, you score the pips left in your hand. <b>Lowest total wins.</b></p>
    <h4>Setup</h4>
    <p>A double sits in the middle as the <b>engine</b>. Every train starts from it, so the first tile on any train must match the engine's number. Each player has their own train, and there is one shared <b>Mexican Train</b>.</p>
    <h4>Your turn</h4>
    <ol>
      <li>Play <b>one tile</b> whose number matches the open end of a train. You may always play on <b>your own train</b> or the <b>Mexican Train</b>.</li>
      <li>If you cannot play, <b>draw one tile</b>. If it fits, play it.</li>
      <li>If you still cannot play, you pass and your train gets a marker (🚂). <b>Anyone may play on a marked train.</b> The marker comes off when you next play on your own train.</li>
    </ol>
    <h4>Doubles</h4>
    <p>When you play a double, <b>you play again</b>. A double must be <b>covered</b>: until someone plays a tile on it, nobody may play anywhere else. If you cannot cover your own double, even after drawing, your train is marked and the next player must cover it, and so on round the table. You may finish the round on a double.</p>
    <h4>End of a round</h4>
    <p>The round ends when someone plays their last tile, or when the boneyard is empty and nobody can play. Count the pips left in each hand. The next round starts from the next double down.</p>
    <h4>House rules used here</h4>
    <ul>
      <li>One tile per turn from the start. Some groups let everyone lay a long opening train on the first turn.</li>
      <li>The engine double is set out for you each round instead of being hunted for.</li>
      <li>The player who lays a double must cover it themselves if they can. Some groups let that player play elsewhere and leave it for the next player.</li>
      <li>The double blank counts zero. Some groups score it as 50.</li>
    </ul>` }),
    h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => modalRoot.replaceChildren() }, 'Close')));
  modalRoot.replaceChildren(h('div', { class: 'overlay' }, m));
}

document.getElementById('btn-rules').onclick = showRules;
document.getElementById('btn-new').onclick = () => { clearTimeout(timer); G = null; modalRoot.replaceChildren(); render(); };
render();
