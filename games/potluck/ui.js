import { newGame, submit, step, nextRound, waiting, eaters, refusers, aloneCost, mult, hasCasserole, cardLabel } from './engine.js';
import { botsSubmit } from './bots.js';

const app = document.getElementById('app'), modalRoot = document.getElementById('modal-root');
const SPEEDS = { slow: 1700, normal: 1100, fast: 450 };
const FOOD = { 1: '🍪', 2: '🧁', 3: '🍩', 4: '🥧', 5: '🎂', C: '🍲' };
let G = null, timer = null, speed = 'normal', viewer = null, passTo = null, sel = { card: null, refuse: null };

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v; else if (k === 'onclick') el.onclick = v; else if (k === 'onchange') el.onchange = v;
    else if (k === 'html') el.innerHTML = v; else if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v);
  }
  for (const c of children.flat()) { if (c === null || c === undefined || c === false) continue; el.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return el;
}
const humans = () => G.players.filter((p) => p.kind === 'human').map((p) => p.idx);
const names = (list) => list.map((i) => G.players[i].name).join(', ');
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

function dishEl(card, { classes = '', onclick, double = false } = {}) {
  if (card === null) return h('div', { class: `dish back ${classes}` }, h('div', { class: 'food' }, '🍽️'), h('div', { class: 'lbl' }, '?'));
  const el = h('div', { class: `dish ${card === 'C' ? 'cass' : `t${card}`} ${classes}`, title: cardLabel(card) },
    h('div', { class: 'val' }, card === 'C' ? '!' : double ? `${card}×2` : card),
    h('div', { class: 'food' }, FOOD[card]),
    h('div', { class: 'lbl' }, card === 'C' ? 'Casserole' : 'Treat'));
  if (onclick) { el.onclick = onclick; el.classList.add('clickable'); }
  return el;
}

// ---------- flow ----------
function after() {
  clearTimeout(timer);
  if (!G) { render(); return; }
  if (G.phase === 'choose') {
    botsSubmit(G);
    if (G.phase === 'choose') {
      const next = waiting(G).find((p) => G.players[p].kind === 'human');
      if (next !== viewer) sel = { card: null, refuse: null };
      if (humans().length > 1 && next !== viewer) { passTo = next; viewer = null; } else viewer = next;
    }
  }
  render();
  if (G.phase === 'serve') timer = setTimeout(() => { step(G); after(); }, SPEEDS[speed]);
  if (G.phase === 'over') timer = setTimeout(showEnd, 900);
}
function start(cfg) {
  G = newGame({ seed: Date.now().toString(36), players: cfg.players });
  viewer = null; passTo = null; sel = { card: null, refuse: null };
  modalRoot.replaceChildren();
  after();
}
function serveIt() {
  const p = viewer;
  if (p === null || sel.card === null || sel.refuse === null) return;
  submit(G, p, { card: sel.card, refuse: sel.refuse });
  sel = { card: null, refuse: null };
  if (humans().length > 1) viewer = null;
  after();
}

// ---------- render ----------
function render() {
  app.replaceChildren();
  if (!G) { app.append(renderSetup()); return; }
  const last = G.round === G.rounds;
  const wait = waiting(G);
  const track = h('div', { class: 'track' });
  for (let r = 1; r <= G.rounds; r++) track.append(h('span', { class: `pip ${r < G.round ? 'done' : r === G.round ? 'now' : ''}` }, r === G.rounds ? `${r} ×2` : r));
  app.append(h('div', { class: 'status' },
    h('div', {}, h('b', {}, `Round ${G.round} of ${G.rounds}`), track, last ? h('span', { class: 'double' }, 'Last round: everything counts double') : null),
    h('div', { class: 'muted' }, G.phase === 'choose' ? `Waiting for ${names(wait)}` : G.phase === 'serve' ? 'Lifting the lids…' : '')));
  if (G.phase === 'roundover' || G.phase === 'over') app.append(renderResult());
  const main = h('div', { class: 'main' });
  main.append(h('div', {}, renderTable(), renderHand()), h('div', {}, renderStandings(), renderLog()));
  app.append(main);
  if (passTo !== null) {
    const p = G.players[passTo];
    modalRoot.replaceChildren(h('div', { class: 'overlay pass' }, h('div', { class: 'modal', style: 'max-width:420px;text-align:center' },
      h('h2', {}, `Pass to ${p.name}`), h('p', { class: 'sub' }, 'Choose your dish and the dish you refuse. Nobody else should look.'),
      h('button', { class: 'primary', onclick: () => { viewer = passTo; passTo = null; modalRoot.replaceChildren(); render(); } }, `I'm ${p.name}`))));
  }
}

function headline() {
  const L = G.last;
  if (!L) return '';
  if (!L.casseroles.length) return 'A quiet round. Nobody brought a Casserole.';
  if (L.casseroles.length > 1) return `Too many cooks! ${names(L.casseroles)} all brought a Casserole, so each of them pays ${-G.opts.shared} to everyone who ate theirs.`;
  const cook = L.casseroles[0], c = G.players[cook];
  const caught = eaters(G, cook).filter((q) => G.players[q].before > c.before);
  return caught.length ? `${c.name} sprang the Mystery Casserole and caught ${names(caught)}.` : `${c.name} brought the Mystery Casserole, but nobody richer ate it.`;
}
function renderResult() {
  const over = G.phase === 'over';
  return h('div', { class: 'result' },
    h('div', {}, h('b', {}, over ? 'Game over. ' : `Round ${G.round} is served. `), headline()),
    over ? h('button', { class: 'primary', onclick: showEnd }, 'Final scores')
      : h('button', { class: 'primary', onclick: () => { nextRound(G); after(); } }, G.round + 1 === G.rounds ? 'Start the last round' : 'Next round'));
}

function renderTable() {
  const sec = h('section', { class: 'panel' });
  const choosing = G.phase === 'choose' && viewer !== null && passTo === null;
  sec.append(h('h3', {}, 'The table', h('span', { class: 'hint' }, choosing ? 'The numbers show the Treats each player has left. Refuse a Treat and you pay its number.' : '')));
  const grid = h('div', { class: 'seats' });
  const S = G.serve, me = viewer !== null ? G.players[viewer] : null;
  const current = S && G.phase === 'serve' && S.revealed.length ? S.revealed[S.revealed.length - 1] : null;
  for (const pl of G.players) {
    const shown = S && S.revealed.includes(pl.idx);
    const seat = h('div', { class: `seat ${me && pl.idx === me.idx ? 'me' : ''} ${choosing && sel.refuse === pl.idx ? 'refusing' : ''} ${current === pl.idx && !S.settled ? 'current' : ''}` });
    seat.append(h('div', { class: 'top' },
      h('span', { class: 'name' }, pl.name, pl.kind === 'bot' ? h('span', { class: 'muted lvl' }, ` ${pl.level}`) : null),
      h('span', { class: 'chips', title: 'chips' }, '🪙 ', h('b', {}, pl.chips)),
      S && pl.delta ? h('span', { class: `delta ${pl.delta > 0 ? 'up' : 'down'}` }, signed(pl.delta)) : null));
    // What this player still has to bring.
    const held = h('div', { class: 'held', title: 'Dishes this player has not served yet' });
    for (const c of [1, 2, 3, 4, 5, 'C']) {
      const servedNow = shown && G.picks[pl.idx].card === c;
      held.append(h('span', { class: `mini ${c === 'C' ? 'c' : ''} ${pl.hand.includes(c) && !servedNow ? '' : 'gone'}` }, c === 'C' ? '🍲' : c));
    }
    seat.append(held);
    // This round's dish.
    const picked = !!G.picks[pl.idx];
    let dish;
    if (S) dish = shown ? dishEl(G.picks[pl.idx].card, { double: mult(G) > 1 }) : dishEl(null);
    else dish = picked ? dishEl(null, { classes: 'ready' }) : h('div', { class: 'dish empty' }, h('div', { class: 'lbl' }, 'choosing…'));
    seat.append(h('div', { class: 'plate' }, dish));
    // Notes under the dish.
    const foot = h('div', { class: 'foot' });
    if (S) {
      const ref = refusers(G, pl.idx), eat = eaters(G, pl.idx);
      foot.append(h('div', { class: ref.length ? 'refd' : 'muted' }, ref.length ? `✋ Refused by ${names(ref)}` : 'Nobody refused it'));
      if (shown) {
        const card = G.picks[pl.idx].card;
        if (card !== 'C') foot.append(h('div', { class: ref.length ? 'bad' : 'good' }, ref.length ? `Missed out: −${card * mult(G)}${ref.length > 1 ? ' each' : ''}` : 'Everyone ate it'));
        else if (!S.settled) foot.append(h('div', { class: 'bad' }, 'Is it the only one?'));
        else if (S.casseroles.length > 1) foot.append(h('div', { class: 'bad' }, `Backfired: pays ${-G.opts.shared} to each eater`));
        else {
          const caught = eat.filter((q) => G.players[q].before > pl.before);
          foot.append(h('div', { class: caught.length ? 'bad' : 'muted' }, caught.length ? `Caught ${names(caught)}: ${aloneCost(G)} each` : 'Caught nobody'));
        }
      }
    } else if (me && pl.idx !== me.idx) {
      if (!hasCasserole(pl)) foot.append(h('div', { class: 'good' }, 'Casserole already served: safe'));
      else if (me.chips > pl.chips) foot.append(h('div', { class: 'bad' }, `Their Casserole could cost you ${aloneCost(G)}`));
      else foot.append(h('div', { class: 'good' }, 'Can’t hurt you: you’re not richer'));
      if (choosing) foot.append(h('button', { class: `refuse ${sel.refuse === pl.idx ? 'on' : ''}`, onclick: () => { sel.refuse = pl.idx; render(); } }, sel.refuse === pl.idx ? '✋ Refusing' : 'Refuse this dish'));
    } else if (me && pl.idx === me.idx) {
      foot.append(h('div', { class: 'muted' }, picked ? 'Your dish is on the table.' : 'This is you.'));
    }
    seat.append(foot);
    grid.append(seat);
  }
  sec.append(grid);
  return sec;
}

function renderHand() {
  const sec = h('section', { class: 'panel' });
  if (viewer === null || G.phase !== 'choose' || passTo !== null) {
    if (G.phase === 'choose') sec.append(h('h3', {}, 'Your dishes'), h('div', { class: 'muted' }, humans().length ? 'Hidden until the device is passed.' : 'The bots are choosing.'));
    else return h('div');
    return sec;
  }
  const p = G.players[viewer], cost = aloneCost(G), m = mult(G);
  sec.append(h('h3', {}, `${p.name === 'You' ? 'Your' : `${p.name}’s`} dishes`, h('span', { class: 'hint' }, '1. Pick a dish to bring.  2. Pick one other dish to refuse.  3. Serve.')));
  const hand = h('div', { class: 'hand' });
  for (const c of p.hand) hand.append(dishEl(c, { classes: sel.card === c ? 'chosen' : '', double: m > 1, onclick: () => { sel.card = c; render(); } }));
  sec.append(hand);
  let note = 'Pick a dish.';
  if (sel.card === 'C') {
    const richer = G.players.filter((q) => q.idx !== p.idx && q.chips > p.chips).map((q) => q.idx);
    note = richer.length
      ? `Mystery Casserole. If it is the only Casserole this round, ${names(richer)} (richer than ${p.name === 'You' ? 'you' : p.name}) ${richer.length === 1 ? `pays ${cost} if they eat` : `pay ${cost} each if they eat`} it. If anyone else brings one too, you pay ${-G.opts.shared} to everyone who ate yours.`
      : `Mystery Casserole. Nobody has more chips than ${p.name === 'You' ? 'you' : p.name} right now, so it cannot catch anyone this round.`;
  } else if (sel.card !== null) note = `Treat ${sel.card}. Anyone who refuses it misses out and pays ${sel.card * m} chip${sel.card * m === 1 ? '' : 's'}.`;
  sec.append(h('div', { class: 'note' }, note));
  const others = G.players.filter((q) => q.idx !== p.idx);
  sec.append(h('div', { class: 'refrow' }, h('span', { class: 'muted' }, 'Refuse the dish from:'),
    others.map((q) => h('button', { class: `refuse ${sel.refuse === q.idx ? 'on' : ''}`, onclick: () => { sel.refuse = q.idx; render(); } }, q.name))));
  sec.append(h('div', { class: 'controls' },
    h('button', { class: 'primary', disabled: sel.card === null || sel.refuse === null, onclick: serveIt }, 'Serve'),
    h('span', { class: 'muted' }, sel.card !== null && sel.refuse !== null ? `Bring ${sel.card === 'C' ? 'the Casserole' : `Treat ${sel.card}`}, refuse ${G.players[sel.refuse].name}’s dish, eat the rest.` : 'You eat every dish you do not refuse. Refusing a Treat costs its number.')));
  return sec;
}

function renderStandings() {
  const sec = h('section', { class: 'panel players' }, h('h3', {}, 'Chips'));
  const t = h('table');
  const top = Math.max(...G.players.map((p) => p.chips), 1);
  for (const p of G.players.slice().sort((a, b) => b.chips - a.chips || a.idx - b.idx)) {
    const chose = G.phase === 'choose' && G.picks[p.idx];
    t.append(h('tr', { class: p.idx === viewer ? 'me' : '' },
      h('td', {}, p.name, chose ? h('span', { class: 'tick' }, ' ✓') : null, hasCasserole(p) ? h('span', { title: 'Still holds the Casserole' }, ' 🍲') : null,
        h('div', { class: 'bar' }, h('div', { style: `width:${100 * p.chips / top}%` }))),
      h('td', { class: 'num' }, G.serve && p.delta ? signed(p.delta) : ''),
      h('td', { class: 'num' }, h('b', {}, p.chips))));
  }
  sec.append(t, h('div', { class: 'muted small' }, '🍲 still holds the Casserole. It only bites players richer than its cook.'));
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

function showEnd() {
  if (!G || G.phase !== 'over') return;
  const m = h('div', { class: 'modal', style: 'max-width:560px' });
  m.append(h('h2', {}, `${G.winners.map((i) => G.players[i].name).join(' and ')} win${G.winners.length === 1 && G.players[G.winners[0]].name !== 'You' ? 's' : ''} the potluck!`));
  m.append(h('p', { class: 'sub' }, 'Most chips left after five rounds.'));
  const t = h('table', { class: 'sc' }, h('tr', {}, h('th', {}, 'Player'), h('th', {}, 'Dishes served, in order'), h('th', {}, 'Chips')));
  for (const p of G.players.slice().sort((a, b) => b.chips - a.chips)) {
    t.append(h('tr', {}, h('td', {}, p.name), h('td', {}, p.served.map((c) => (c === 'C' ? '🍲' : c)).join('  ')), h('td', { class: 'num' }, h('b', {}, p.chips))));
  }
  m.append(t, h('div', { class: 'actions' },
    h('button', { class: 'primary', onclick: () => { G = null; modalRoot.replaceChildren(); render(); } }, 'New game'),
    h('button', { onclick: () => modalRoot.replaceChildren() }, 'Look at the table')));
  modalRoot.replaceChildren(h('div', { class: 'overlay' }, m));
}

function renderSetup() {
  const nm = ['You', 'Ada', 'Ben', 'Cleo', 'Dev', 'Eli'];
  const seats = nm.map((n, i) => ({ name: n, kind: i === 0 ? 'human' : 'bot', level: 'normal' }));
  let count = 5;
  const seatsEl = h('div');
  const draw = () => {
    seatsEl.replaceChildren();
    for (let i = 0; i < count; i++) {
      const s = seats[i];
      const kind = h('select', { onchange: (e) => { s.kind = e.target.value; draw(); } }, h('option', { value: 'human' }, 'Person'), h('option', { value: 'bot' }, 'Bot'));
      kind.value = s.kind;
      const lvl = h('select', { onchange: (e) => { s.level = e.target.value; }, disabled: s.kind === 'human' }, h('option', { value: 'easy' }, 'Easy'), h('option', { value: 'normal' }, 'Normal'));
      lvl.value = s.level;
      seatsEl.append(h('div', { class: 'seatrow' }, h('input', { type: 'text', value: s.name, onchange: (e) => { s.name = e.target.value.trim() || s.name; } }), kind, lvl));
    }
  };
  draw();
  const countSel = h('select', { onchange: (e) => { count = Number(e.target.value); draw(); } }, ...[3, 4, 5, 6].map((n) => h('option', { value: n }, `${n} players`)));
  countSel.value = count;
  const spd = h('select', { onchange: (e) => { speed = e.target.value; } }, h('option', { value: 'slow' }, 'Slow reveal'), h('option', { value: 'normal' }, 'Normal reveal'), h('option', { value: 'fast' }, 'Fast reveal'));
  spd.value = speed;
  return h('div', { class: 'overlay' }, h('div', { class: 'modal', style: 'max-width:620px' },
    h('h2', {}, 'Potluck'),
    h('p', { class: 'sub' }, 'A five-minute bluffing warm-up for 3 to 6. Everyone secretly brings a dish and refuses one. Refuse a Treat and you pay for missing out. Eat the Mystery Casserole and its cook robs you, if you are richer than they are and no other cook had the same idea.'),
    h('div', { class: 'opts' }, countSel, spd), seatsEl,
    h('p', { class: 'muted small' }, 'Several people can share one device: it asks for the device to be passed before each secret choice.'),
    h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => start({ players: seats.slice(0, count).map((s) => ({ ...s })) }) }, 'Start'), h('button', { onclick: showRules }, 'Rules'))));
}

function showRules() {
  const m = h('div', { class: 'modal' }, h('h2', {}, 'How to play Potluck'), h('div', { class: 'rules', html: `
    <p>Everyone has the same six cards: <b>Treats 1, 2, 3, 4, 5</b> and one <b>Mystery Casserole</b>. Everyone starts with 30 chips. <b>Most chips left after five rounds wins.</b></p>
    <h4>Each round</h4>
    <ol>
      <li><b>Bring a dish.</b> Everyone secretly picks one of their cards.</li>
      <li><b>Refuse a dish.</b> Everyone also picks one other player whose dish they will not touch. You eat all the others.</li>
      <li><b>Lift the lids.</b>
        <ul>
          <li><b>You refused a Treat:</b> you missed out. Pay its number to the bank.</li>
          <li><b>Exactly one Mystery Casserole:</b> everyone who ate it and had <b>more chips than its cook</b> pays the cook <b>3</b>.</li>
          <li><b>Two or more Casseroles:</b> too many cooks! Each of those cooks pays <b>1</b> to everyone who ate theirs.</li>
        </ul></li>
    </ol>
    <p>Served cards stay face up, so everyone can see who still holds a Casserole and which Treats they have left. In the <b>last round everything counts double</b>: a refused Treat costs twice its number and a lone Casserole costs 6. You hold six cards for five rounds, so one card never gets served.</p>
    <p>“More chips than the cook” is checked as the round begins. Nobody is richer than anybody in round 1, so no Casserole can rob anyone in the first round.</p>
    <h4>Things to chew on</h4>
    <ul>
      <li>You get one refusal. The player to fear is someone poorer than you who still holds the Casserole.</li>
      <li>The leader is the one everybody can rob. Sitting just behind makes every dish safe to eat.</li>
      <li>A refusal is never free. If you expect the leaders to refuse you, serve a 5 and make them pay for it.</li>
      <li>The Casserole is wasted, and costs you, if somebody else has the same idea. The obvious moment is the dangerous one.</li>
      <li>You never have to serve it. Just holding it makes richer players spend refusals on you.</li>
    </ul>
    <p><a href="rules.html">Printable rules for the table</a>, including how to play with ordinary playing cards.</p>` }),
    h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => { modalRoot.replaceChildren(); if (G) render(); } }, 'Close')));
  modalRoot.replaceChildren(h('div', { class: 'overlay' }, m));
}

document.getElementById('btn-rules').onclick = showRules;
document.getElementById('btn-new').onclick = () => { clearTimeout(timer); G = null; modalRoot.replaceChildren(); render(); };
render();
