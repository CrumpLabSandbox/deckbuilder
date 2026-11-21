import { newGame, act, proceed, startHand, legal, pot, evaluate, describe, rankLabel, SUITS } from './engine.js';
import { botAct } from './bots.js';

const app = document.getElementById('app'), modalRoot = document.getElementById('modal-root');
const SPEEDS = { slow: 1300, normal: 800, fast: 350 };
let G = null, timer = null, speed = 'normal', raiseTo = 0;

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el[k] = v;
    else if (k === 'html') el.innerHTML = v; else if (v !== null && v !== undefined && v !== false) el.setAttribute(k, v);
  }
  for (const c of children.flat()) { if (c === null || c === undefined || c === false) continue; el.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return el;
}
function cardEl(c, cls = '') {
  if (!c) return h('div', { class: `pcard back ${cls}` });
  return h('div', { class: `pcard ${c.s === 1 || c.s === 2 ? 'red' : ''} ${cls}` }, h('span', { class: 'r' }, rankLabel(c.r)), h('span', { class: 's' }, SUITS[c.s]));
}
const me = () => G.players[0];

// ---------- flow ----------
function after() {
  clearTimeout(timer);
  if (!G) { render(); return; }
  if (G.toAct === 0) { const L = legal(G, 0); raiseTo = L.minTo; }
  render();
  if (G.phase === 'handover' || G.phase === 'over') return;
  // Hurry along when you are no longer in the hand.
  const wait = me().folded || me().out ? Math.min(300, SPEEDS[speed]) : SPEEDS[speed];
  if (G.toAct === null) timer = setTimeout(() => { proceed(G); after(); }, wait);
  else if (G.players[G.toAct].kind === 'bot') timer = setTimeout(() => { act(G, G.toAct, botAct(G, G.toAct)); after(); }, wait);
}
function start(cfg) {
  G = newGame({ seed: Date.now().toString(36), players: cfg.players, options: { stack: cfg.stack, rise: cfg.rise, sb: cfg.stack / 100, bb: cfg.stack / 50 } });
  modalRoot.replaceChildren();
  after();
}
function doAct(a) { if (G && G.toAct === 0) { act(G, 0, a); after(); } }
function nextHand() {
  if (!G || G.phase !== 'handover') return;
  if (me().chips <= 0) { me().chips = G.opts.stack; me().out = false; G.log.push({ msg: `You buy back in for ${G.opts.stack}.`, kind: 'head' }); }
  startHand(G);
  if (G.phase === 'over') { render(); showEnd(); return; }
  after();
}

// ---------- render ----------
function render() {
  app.replaceChildren();
  if (!G) { app.append(renderSetup()); return; }
  const P = pot(G);
  app.append(h('div', { class: 'status' },
    h('div', {}, h('b', {}, `Hand ${G.hand}`), h('span', { class: 'muted' }, ` · blinds ${G.sb}/${G.bb}${G.opts.rise ? ` · blinds double every ${G.opts.rise} hands` : ''}`)),
    h('div', { class: 'muted' }, G.phase === 'handover' ? '' : G.toAct === 0 ? 'Your move' : G.toAct !== null ? `${G.players[G.toAct].name} is thinking…` : 'Dealing…')));
  const main = h('div', { class: 'main' });
  const felt = h('section', { class: 'felt' });
  // Opponents
  const opp = h('div', { class: 'seats' });
  for (const p of G.players.slice(1)) opp.append(seatEl(p));
  felt.append(opp);
  // Board
  const board = h('div', { class: 'board' });
  for (let i = 0; i < 5; i++) board.append(G.board[i] ? cardEl(G.board[i], winningCards().has(key(G.board[i])) ? 'win' : '') : h('div', { class: 'pcard slot' }));
  felt.append(h('div', { class: 'middle' }, board, h('div', { class: 'pot' }, 'Pot ', h('b', {}, P))));
  // You
  felt.append(seatEl(me(), true));
  if (G.phase === 'handover') felt.append(h('div', { class: 'result' }, h('div', {}, G.result.text, me().chips <= 0 ? ' You are out of chips.' : ''),
    h('button', { class: 'primary', onclick: nextHand }, me().chips <= 0 ? `Buy back in for ${G.opts.stack}` : 'Next hand')));
  else if (G.toAct === 0) felt.append(renderControls());
  else felt.append(h('div', { class: 'controls idle muted' }, me().folded ? 'You folded. Watching the rest of the hand.' : me().out ? 'You are out.' : me().allin ? 'You are all in.' : 'Waiting for the others.'));
  main.append(felt, h('div', {}, renderLog()));
  app.append(main);
}
const key = (c) => c.r * 4 + c.s;
// At showdown, light up the five cards that make the winning hand.
function winningCards() {
  const out = new Set();
  if (!G.result || !G.result.showdown) return out;
  for (const w of G.result.winners) {
    const p = G.players[w.p], all = [...p.hole, ...G.board], target = evaluate(all).join();
    let found = null;
    const pick = (start, chosen) => {
      if (found) return;
      if (chosen.length === 5) { if (evaluate(chosen).join() === target) found = chosen.slice(); return; }
      for (let i = start; i < all.length; i++) { chosen.push(all[i]); pick(i + 1, chosen); chosen.pop(); }
    };
    pick(0, []);
    for (const c of found || []) out.add(key(c));
  }
  return out;
}

function seatEl(p, mine = false) {
  const show = mine || (G.phase === 'handover' && G.result.showdown && p.inHand && !p.folded);
  const won = G.result && G.result.winners.find((w) => w.p === p.idx);
  const lit = winningCards();
  const seat = h('div', { class: `seat ${mine ? 'mine' : ''} ${G.toAct === p.idx ? 'acting' : ''} ${p.folded || p.out || !p.inHand ? 'dim' : ''} ${won ? 'won' : ''}` });
  seat.append(h('div', { class: 'top' },
    h('span', { class: 'name' }, p.name, G.dealer === p.idx ? h('span', { class: 'btn', title: 'Dealer button' }, 'D') : null),
    h('span', { class: 'chips' }, p.out ? 'out' : p.chips)));
  const cards = h('div', { class: 'hole' });
  if (p.inHand && !(p.folded && !mine)) for (const c of p.hole) cards.append(cardEl(show ? c : null, `${mine ? 'big' : ''} ${show && lit.has(key(c)) && won ? 'win' : ''}`));
  seat.append(cards);
  let note = p.last;
  if (won) note = `Wins ${won.amount}`;
  seat.append(h('div', { class: `last ${won ? 'good' : p.last === 'Folds' ? 'muted' : ''}` }, note || ' '));
  if (show && p.inHand && !p.folded && (G.board.length >= 3)) seat.append(h('div', { class: 'handname' }, describe(evaluate([...p.hole, ...G.board]))));
  else if (mine && p.inHand && !p.folded) seat.append(h('div', { class: 'handname' }, p.hole[0].r === p.hole[1].r ? describe(evaluate(p.hole)) : `${rankLabel(Math.max(p.hole[0].r, p.hole[1].r))} high${p.hole[0].s === p.hole[1].s ? ', suited' : ''}`));
  if (p.bet > 0 && G.phase !== 'handover') seat.append(h('div', { class: 'bet' }, `Bet ${p.bet}`));
  return seat;
}

function renderControls() {
  const L = legal(G, 0), P = pot(G);
  const box = h('div', { class: 'controls' });
  const raiseBtn = h('button', { class: 'primary', onclick: () => doAct({ type: 'raise', to: raiseTo }) });
  const label = () => { raiseBtn.textContent = raiseTo >= L.maxTo ? `All in ${L.maxTo}` : `${G.currentBet === 0 ? 'Bet' : 'Raise to'} ${raiseTo}`; };
  const slider = h('input', { type: 'range', min: L.minTo, max: L.maxTo, step: Math.max(1, G.sb / 2), value: raiseTo });
  const num = h('input', { type: 'number', min: L.minTo, max: L.maxTo, value: raiseTo });
  const set = (v) => { raiseTo = Math.max(L.minTo, Math.min(L.maxTo, Math.round(v) || L.minTo)); slider.value = raiseTo; num.value = raiseTo; label(); };
  slider.oninput = () => set(Number(slider.value)); num.onchange = () => set(Number(num.value));
  label();
  box.append(h('div', { class: 'row' },
    h('button', { class: 'fold', disabled: L.canCheck, onclick: () => doAct({ type: 'fold' }) }, 'Fold'),
    h('button', { onclick: () => doAct({ type: 'call' }) }, L.canCheck ? 'Check' : L.toCall >= me().chips ? `Call ${L.toCall} (all in)` : `Call ${L.toCall}`),
    L.canRaise ? raiseBtn : null));
  if (L.canRaise && L.maxTo > L.minTo) box.append(h('div', { class: 'row sizing' }, slider, num,
    h('button', { onclick: () => set(L.minTo) }, 'Min'),
    h('button', { onclick: () => set(G.currentBet + (P + L.toCall) / 2) }, '½ pot'),
    h('button', { onclick: () => set(G.currentBet + P + L.toCall) }, 'Pot'),
    h('button', { onclick: () => set(L.maxTo) }, 'All in')));
  if (L.toCall > 0) box.append(h('div', { class: 'muted small' }, `It costs ${L.toCall} to win a pot of ${P}. You need to win more than ${Math.round(100 * L.toCall / (P + L.toCall))}% of the time for a call to pay.`));
  return box;
}

function renderLog() {
  const sec = h('section', { class: 'panel' }, h('h3', {}, 'Log'));
  const log = h('div', { class: 'log' });
  for (const e of G.log.slice(-70)) log.append(h('p', { class: `l-${e.kind}` }, e.msg));
  sec.append(log);
  requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  return sec;
}

function showEnd() {
  const w = G.players.find((p) => !p.out);
  modalRoot.replaceChildren(h('div', { class: 'overlay' }, h('div', { class: 'modal', style: 'max-width:440px;text-align:center' },
    h('h2', {}, w.idx === 0 ? 'You win the table!' : `${w.name} wins the table`), h('p', { class: 'sub' }, `${G.hand} hands played.`),
    h('div', { class: 'actions', style: 'justify-content:center' }, h('button', { class: 'primary', onclick: () => { G = null; modalRoot.replaceChildren(); render(); } }, 'New game')))));
}

function renderSetup() {
  const names = ['Ada', 'Ben', 'Cleo', 'Dev', 'Eli'];
  let bots = 3, level = 'normal', stack = 1000, rise = 8;
  const sel = (opts, val, on) => { const s = h('select', { onchange: (e) => on(e.target.value) }, ...opts.map(([v, t]) => h('option', { value: v }, t))); s.value = val; return s; };
  return h('div', { class: 'overlay' }, h('div', { class: 'modal', style: 'max-width:560px' },
    h('h2', {}, 'Texas Hold’em'),
    h('p', { class: 'sub' }, 'No-limit poker against the bots. Two cards each, five on the table, best five-card hand wins.'),
    h('div', { class: 'opts' },
      sel([[1, '1 opponent'], [2, '2 opponents'], [3, '3 opponents'], [4, '4 opponents'], [5, '5 opponents']], bots, (v) => { bots = Number(v); }),
      sel([['easy', 'Easy bots'], ['normal', 'Normal bots']], level, (v) => { level = v; }),
      sel([[1000, '1,000 chips'], [2000, '2,000 chips'], [5000, '5,000 chips']], stack, (v) => { stack = Number(v); }),
      sel([[8, 'Blinds double every 8 hands'], [0, 'Blinds stay the same']], rise, (v) => { rise = Number(v); }),
      sel([['slow', 'Slow'], ['normal', 'Normal speed'], ['fast', 'Fast']], speed, (v) => { speed = v; })),
    h('div', { class: 'actions' },
      h('button', { class: 'primary', onclick: () => start({ stack, rise, players: [{ name: 'You', kind: 'human' }, ...names.slice(0, bots).map((n) => ({ name: n, kind: 'bot', level }))] }) }, 'Deal'),
      h('button', { onclick: showRules }, 'Rules'))));
}

function showRules() {
  const m = h('div', { class: 'modal' }, h('h2', {}, 'How to play Texas Hold’em'), h('div', { class: 'rules', html: `
    <p>Everyone gets <b>two cards</b> of their own. <b>Five shared cards</b> are dealt face up in the middle. Make the best five-card hand from any of those seven. Win the pot by having the best hand at the end, or by betting until everyone else folds.</p>
    <h4>A hand</h4>
    <ol>
      <li><b>Blinds.</b> The two players left of the dealer button (D) put in the small and big blind.</li>
      <li><b>Before the flop.</b> Two cards each, then a round of betting.</li>
      <li><b>The flop.</b> Three shared cards, then betting.</li>
      <li><b>The turn.</b> A fourth shared card, then betting.</li>
      <li><b>The river.</b> A fifth shared card, then the last betting round and the showdown.</li>
    </ol>
    <h4>On your turn</h4>
    <p><b>Fold</b> gives up the hand. <b>Check</b> passes when nobody has bet. <b>Call</b> matches the current bet. <b>Bet</b> or <b>Raise</b> puts in more, and it is no-limit, so you may push in every chip you have. A player who is all in can only win as much from each opponent as they put in themselves.</p>
    <h4>Hands, best to worst</h4>
    <table class="sc">
      <tr><td>Royal flush</td><td>A K Q J 10, all one suit</td></tr>
      <tr><td>Straight flush</td><td>Five in a row, all one suit</td></tr>
      <tr><td>Four of a kind</td><td>Four cards of one rank</td></tr>
      <tr><td>Full house</td><td>Three of one rank and two of another</td></tr>
      <tr><td>Flush</td><td>Five cards of one suit</td></tr>
      <tr><td>Straight</td><td>Five in a row. The Ace can be high or low</td></tr>
      <tr><td>Three of a kind</td><td>Three cards of one rank</td></tr>
      <tr><td>Two pair</td><td>Two different pairs</td></tr>
      <tr><td>Pair</td><td>Two cards of one rank</td></tr>
      <tr><td>High card</td><td>None of the above</td></tr>
    </table>
    <p>Ties are broken by the highest remaining cards. Equal hands split the pot.</p>` }),
    h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => modalRoot.replaceChildren() }, 'Close')));
  modalRoot.replaceChildren(h('div', { class: 'overlay' }, m));
}

document.getElementById('btn-rules').onclick = showRules;
document.getElementById('btn-new').onclick = () => { clearTimeout(timer); G = null; modalRoot.replaceChildren(); render(); };
// Keyboard: F fold, C check or call, Enter for the next hand.
document.addEventListener('keydown', (e) => {
  if (!G || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || modalRoot.children.length) return;
  if (G.phase === 'handover' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); nextHand(); }
  else if (G.toAct === 0 && e.key.toLowerCase() === 'c') doAct({ type: 'call' });
  else if (G.toAct === 0 && e.key.toLowerCase() === 'f' && !legal(G, 0).canCheck) doAct({ type: 'fold' });
});
render();
