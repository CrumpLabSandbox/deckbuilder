import { newGame, flip, waiting, next, faceUp, potSize, rankName, rankWord, SUIT_INFO } from './engine.js';

const app = document.getElementById('app'), modalRoot = document.getElementById('modal-root');
const SPEED = { slow: [900, 1700], normal: [450, 1000], fast: [160, 420], blitz: [30, 80] }; // [flip delay, show delay]
const KEYS = ['a', 'l', 'q', 'p'];
let G = null, timer = null, speed = 'normal', auto = false, keys = [];

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v; else if (k === 'onclick') el.onclick = v; else if (k === 'onchange') el.onchange = v;
    else if (k === 'style') el.setAttribute('style', v); else if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v);
  }
  for (const c of children.flat()) { if (c === null || c === undefined || c === false) continue; el.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return el;
}
const cardEl = (c, cls = '') => { const s = SUIT_INFO[c.suit]; return h('div', { class: `pcard ${s.red ? 'red' : ''} ${cls}` }, h('div', { class: 'corner' }, rankName(c.rank), h('br'), s.glyph), h('div', { class: 'pip' }, s.glyph), h('div', { class: 'corner', style: 'transform:rotate(180deg);align-self:flex-end' }, rankName(c.rank), h('br'), s.glyph)); };
const back = (cls = '') => h('div', { class: `pcard back ${cls}` });
const name = (p) => G.players[p].name;

// ---------------- flow ----------------
function after() {
  clearTimeout(timer);
  render();
  if (!G) return;
  if (G.phase === 'over') { showEnd(); return; }
  const [flipDelay, showDelay] = SPEED[speed];
  if (G.phase === 'shown') { timer = setTimeout(() => { next(G); after(); }, G.last && G.last.war ? showDelay * 1.8 : showDelay); return; }
  // Computers (and everyone, when auto-play is on) flip after a short pause.
  const who = waiting(G).filter((p) => auto || G.players[p].kind === 'bot');
  if (who.length) timer = setTimeout(() => { for (const p of waiting(G).filter((q) => auto || G.players[q].kind === 'bot')) flip(G, p); after(); }, flipDelay);
}
function humanFlip(p) { if (G && waiting(G).includes(p)) { flip(G, p); after(); } }
function start(cfg) {
  G = newGame({ seed: Date.now().toString(36), players: cfg.players, options: cfg.options });
  const humans = G.players.filter((p) => p.kind === 'human');
  keys = G.players.map((p) => (p.kind === 'human' ? (humans.length === 1 ? ' ' : KEYS[humans.indexOf(p)]) : null));
  modalRoot.replaceChildren();
  after();
}
document.addEventListener('keydown', (e) => {
  if (!G || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  const k = e.key.toLowerCase();
  const p = keys.indexOf(k === ' ' ? ' ' : k);
  if (p >= 0) { e.preventDefault(); humanFlip(p); }
});

// ---------------- render ----------------
function render() {
  app.replaceChildren();
  if (!G) { app.append(renderSetup()); return; }
  const ab = h('input', { type: 'checkbox', onchange: (e) => { auto = e.target.checked; after(); } }); ab.checked = auto;
  const sp = h('select', { onchange: (e) => { speed = e.target.value; } }, ...Object.keys(SPEED).map((s) => h('option', { value: s }, s[0].toUpperCase() + s.slice(1)))); sp.value = speed;
  app.append(h('div', { class: 'bar' },
    h('div', {}, h('b', {}, `Battle ${G.battle}`), G.opts.limit ? h('span', { class: 'muted' }, ` of ${G.opts.limit}`) : null),
    h('label', { class: 'toggle', title: 'Flip for everyone automatically' }, ab, 'Auto-play'),
    h('label', { class: 'toggle' }, 'Speed ', sp)));
  app.append(renderBanner(), renderField());
  app.append(h('div', { class: 'two' }, renderStats(), renderLog()));
}

function renderBanner() {
  const L = G.last;
  if (G.phase === 'war' && L && L.type === 'war') {
    const depth = G.warDepth;
    return h('div', { class: 'banner war' }, depth === 1 ? 'WAR!' : depth === 2 ? 'DOUBLE WAR!' : `WAR ×${depth}!`);
  }
  if (G.phase === 'shown' && L && L.winner !== null) return h('div', { class: 'banner' }, `${name(L.winner)} take${name(L.winner) === 'You' ? '' : 's'} ${L.n} card${L.n === 1 ? '' : 's'}${L.war ? ` after ${L.war === 1 ? 'a war' : `${L.war} wars`}!` : '.'}`);
  const w = waiting(G).filter((p) => G.players[p].kind === 'human');
  if (w.length && !auto) return h('div', { class: 'banner', style: 'font-size:1.1rem;color:var(--muted)' }, w.map((p) => `${name(p)}: press ${keys[p] === ' ' ? 'Space' : keys[p].toUpperCase()} or Flip`).join(' · '));
  return h('div', { class: 'banner' }, '');
}

function renderField() {
  const field = h('div', { class: 'battlefield', style: `--n:${G.players.length}` });
  const showing = G.phase === 'shown' ? G.last : null;
  const fighting = G.phase === 'war' ? G.contenders : [];
  for (const pl of G.players) {
    const spot = (showing ? showing.table : G.table).find((t) => t.p === pl.idx);
    const played = h('div', { class: 'played' });
    if (spot) spot.cards.forEach((x, i) => played.append(x.up ? cardEl(x.card, i === spot.cards.length - 1 && !showing ? 'pop' : '') : back()));
    const pileEl = h('div', { class: 'stackpile' });
    const layers = Math.min(5, Math.ceil(pl.pile.length / 8));
    for (let k = 0; k < layers; k++) pileEl.append(h('div', { class: 'pcard back', style: `top:${10 - 2 * k}px;left:${2 * k}px` }));
    const canFlip = waiting(G).includes(pl.idx) && pl.kind === 'human' && !auto;
    field.append(h('div', { class: `side ${showing && showing.winner === pl.idx ? 'winner' : ''} ${fighting.includes(pl.idx) ? 'fighting' : ''} ${pl.out ? 'out' : ''}` },
      h('div', { class: 'name' }, pl.name, pl.kind === 'bot' ? h('span', { class: 'muted', style: 'font-size:0.75rem' }, ' · computer') : null),
      pileEl,
      h('div', { class: 'count' }, pl.out ? 'out of cards' : `${pl.pile.length} card${pl.pile.length === 1 ? '' : 's'}`),
      h('div', { class: 'meter' }, h('div', { style: `width:${100 * pl.pile.length / 52}%` })),
      played,
      pl.kind === 'human' && !pl.out ? h('button', { class: 'primary flipbtn', disabled: !canFlip, onclick: () => humanFlip(pl.idx) }, G.phase === 'war' && fighting.includes(pl.idx) ? 'Go to war' : 'Flip', h('kbd', {}, keys[pl.idx] === ' ' ? 'Space' : keys[pl.idx].toUpperCase())) : null));
  }
  return field;
}

function renderStats() {
  const s = G.stats;
  const lead = G.players.slice().sort((a, b) => b.pile.length - a.pile.length)[0];
  return h('section', { class: 'panel stats' }, h('h3', {}, 'Battle report'),
    h('div', {}, h('span', {}, 'Battles fought'), h('b', {}, G.battle)),
    h('div', {}, h('span', {}, 'Wars'), h('b', {}, s.wars)),
    h('div', {}, h('span', {}, 'Double wars (or worse)'), h('b', {}, s.doubleWars)),
    h('div', {}, h('span', {}, 'Biggest pile won'), h('b', {}, `${s.biggestPot} cards`)),
    h('div', {}, h('span', {}, 'In the lead'), h('b', {}, `${lead.name} (${lead.pile.length})`)),
    h('div', {}, h('span', {}, 'Battles won'), h('b', {}, G.players.map((p) => `${p.name} ${p.won}`).join(' · '))));
}
function renderLog() {
  const sec = h('section', { class: 'panel' }, h('h3', {}, 'Dispatches'));
  const log = h('div', { class: 'log' });
  for (const e of G.log.slice(-40)) log.append(h('p', { class: e.kind }, e.msg));
  sec.append(log);
  requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  return sec;
}

function showEnd() {
  const ranked = G.players.slice().sort((a, b) => b.pile.length - a.pile.length);
  const m = h('div', { class: 'modal', style: 'max-width:480px' }, h('h2', {}, `${G.winners.map(name).join(' and ')} win${G.winners.length === 1 && name(G.winners[0]) !== 'You' ? 's' : ''} the war!`), h('p', { class: 'sub' }, G.endReason),
    ...ranked.map((p) => h('div', { style: 'display:flex;justify-content:space-between;padding:3px 0' }, h('span', {}, p.name), h('b', {}, `${p.pile.length} cards · ${p.won} battles won`))),
    h('p', { class: 'muted', style: 'margin-top:10px' }, `${G.battle} battles, ${G.stats.wars} wars, biggest pile ${G.stats.biggestPot} cards.`),
    h('div', { class: 'rowbtns' }, h('button', { class: 'primary', onclick: () => { G = null; modalRoot.replaceChildren(); render(); } }, 'Play again'), h('button', { onclick: () => modalRoot.replaceChildren() }, 'Look at the table')));
  modalRoot.replaceChildren(h('div', { class: 'overlay' }, m));
}

function renderSetup() {
  const seats = [{ name: 'You', kind: 'human' }, { name: 'General Bot', kind: 'bot' }, { name: 'Player 3', kind: 'bot' }, { name: 'Player 4', kind: 'bot' }];
  const cfg = { count: 2, warDown: 3, limit: 0, shuffleWinnings: true };
  const seatsEl = h('div');
  const draw = () => {
    seatsEl.replaceChildren();
    const humans = seats.slice(0, cfg.count).filter((s) => s.kind === 'human');
    for (let i = 0; i < cfg.count; i++) {
      const s = seats[i];
      const kind = h('select', { onchange: (e) => { s.kind = e.target.value; draw(); } }, h('option', { value: 'human' }, 'Person'), h('option', { value: 'bot' }, 'Computer'));
      kind.value = s.kind;
      const key = s.kind === 'human' ? (humans.length === 1 ? 'Space' : KEYS[humans.indexOf(s)].toUpperCase()) : '';
      seatsEl.append(h('div', { class: 'seatrow' }, h('input', { type: 'text', value: s.name, onchange: (e) => { s.name = e.target.value; } }), kind, h('span', { class: 'muted', style: 'font-size:0.8rem' }, key ? `key: ${key}` : '')));
    }
  };
  draw();
  const sel = (opts, val, set) => { const s = h('select', { onchange: (e) => set(e.target.value) }, ...opts.map(([v, l]) => h('option', { value: v }, l))); s.value = String(val); return s; };
  const sp = sel([['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast'], ['blitz', 'Blitz']], speed, (v) => { speed = v; });
  return h('div', { class: 'overlay' }, h('div', { class: 'modal' },
    h('h2', {}, 'War'), h('p', { class: 'sub' }, 'Flip, compare, and when the cards tie: war! Two to four players, each a person or the computer. People can race at one keyboard with their own keys.'),
    h('div', { class: 'opts' },
      'Players', sel([[2, '2 players'], [3, '3 players'], [4, '4 players']], 2, (v) => { cfg.count = Number(v); draw(); }),
      'War', sel([[3, 'Classic: 3 cards face down, 1 up'], [1, 'Short: 1 card face down, 1 up']], 3, (v) => { cfg.warDown = Number(v); }),
      'Length', sel([[0, 'Until someone has every card'], [100, 'Quick: 100 battles, most cards wins'], [250, 'Medium: 250 battles, most cards wins']], 0, (v) => { cfg.limit = Number(v); }),
      'Won cards', sel([['shuffle', 'Shuffled under your pile (always ends)'], ['order', 'In the order played (can go on forever)']], 'shuffle', (v) => { cfg.shuffleWinnings = v === 'shuffle'; }),
      'Speed', sp),
    seatsEl,
    h('div', { class: 'rowbtns' }, h('button', { class: 'primary', onclick: () => start({ players: seats.slice(0, cfg.count).map((s) => ({ ...s })), options: { warDown: cfg.warDown, limit: cfg.limit || null, shuffleWinnings: cfg.shuffleWinnings } }) }, 'Deal'), h('button', { onclick: showRules }, 'Rules'))));
}

function showRules() {
  const m = h('div', { class: 'modal' }, h('h2', {}, 'How to play War'));
  const r = h('div', { class: 'rules' });
  r.innerHTML = `
    <p>Deal the whole deck out face down. Nobody looks at their cards.</p>
    <h4>A battle</h4><p>Everyone turns over their top card. The highest card (aces high) takes all of them, and they go under the winner's pile.</p>
    <h4>War</h4><p>If the highest cards tie, those players go to war: each puts 3 cards face down and 1 face up. The highest new face-up card takes everything on the table. Another tie means another war. If you run short of cards during a war, your last card is your face-up card; if you have none left, you lose the war.</p>
    <h4>Winning</h4><p>Run out of cards and you're out. The last player with cards wins, or in a quick game, whoever has the most cards when the battles run out.</p>
    <h4>Why the shuffle?</h4><p>If won cards always go under your pile in the order they were played, some deals repeat forever. Shuffling them first (the default here) guarantees the war ends. In testing, half of two-player games end within about 200 battles and 9 in 10 within about 550.</p>`;
  m.append(r, h('div', { class: 'rowbtns' }, h('button', { class: 'primary', onclick: () => { modalRoot.replaceChildren(); if (G) render(); } }, 'Close')));
  modalRoot.replaceChildren(h('div', { class: 'overlay' }, m));
}

document.getElementById('btn-rules').onclick = showRules;
document.getElementById('btn-new').onclick = () => { clearTimeout(timer); G = null; modalRoot.replaceChildren(); render(); };
render();
