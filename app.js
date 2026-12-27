{
const C = Chess, $ = (s, e = document) => e.querySelector(s), app = $('#app');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const say = t => { $('#say').textContent = t; };
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dayNo = () => { const d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };

/* ---- saved progress (this browser only) ---- */
const KEY = 'chess-trainer-v1';
let S = { game: null, pz: {}, wins: {}, day: { d: '', p: 0, g: 0, e: 0 }, slips: [], ends: {}, opens: {}, sight: 0, bot: 'mo', side: 'w', streak: { last: 0, n: 0 } };
try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
function did(k) { if (S.day.d !== today()) S.day = { d: today(), p: 0, g: 0, e: 0 }; S.day[k]++; const n = dayNo(); if (S.streak.last !== n) S.streak = { last: n, n: S.streak.last === n - 1 ? S.streak.n + 1 : 1 }; save(); }
const dayOf = () => S.day.d === today() ? S.day : { p: 0, g: 0, e: 0 };

/* ---- engine in the background, or in the page if workers are unavailable ---- */
let worker = null, seq = 0; const waits = new Map();
function startWorker() {
  try {
    worker = new Worker('engine.js');
    worker.onmessage = e => { const w = waits.get(e.data.id); waits.delete(e.data.id); w && w.ok(e.data.res); };
    worker.onerror = () => { worker = null; for (const w of waits.values()) w.local(); waits.clear(); };
  } catch (e) { worker = null; }
}
startWorker();
const ask = q => new Promise(ok => {
  const id = ++seq, local = () => setTimeout(() => ok(C.handle(q)), 30);
  if (!worker) return local();
  waits.set(id, { ok, local }); worker.postMessage({ ...q, id });
});

/* ---- pieces ---- */
const BASE = '<path d="M26 88v-7q0-5 6-5h36q6 0 6 5v7z"/>';
const ART = {
  1: '<path d="M37 77c1-13 8-17 8-28h10c0 11 7 15 8 28z"/><path d="M38 49h24" class="l"/><circle cx="50" cy="35" r="13"/>',
  2: '<path d="M33 77c0-16 17-20 15-34-6 6-13 8-18 14-5 3-12-2-10-9l13-19 1-14 11 8c21 3 31 24 27 54z"/><path d="M52 26c12 6 16 22 14 42" class="l"/><circle cx="39" cy="34" r="3" class="e"/>',
  3: '<path d="M38 77c0-7 5-10 5-16-14-9-8-28 7-39 15 11 21 30 7 39 0 6 5 9 5 16z"/><circle cx="50" cy="17" r="5"/><path d="M41 61h18M50 32v16M43 40h14" class="l"/>',
  4: '<path d="M34 77l3-32-7-6V19h11v7h5v-7h8v7h5v-7h11v20l-7 6 3 32z"/><path d="M36 45h28M35 69h30" class="l"/>',
  5: '<path d="M32 77l-3-14-11-32 15 15 3-24 14 21 14-21 3 24 15-15-11 32-3 14z"/><circle cx="18" cy="29" r="5"/><circle cx="36" cy="20" r="5"/><circle cx="64" cy="20" r="5"/><circle cx="82" cy="29" r="5"/><path d="M30 65q20-6 40 0" class="l"/>',
  6: '<path d="M50 10v18M41 18h18" class="l x"/><path d="M33 77l-3-13c-18-14-10-34 7-31 7 1 11 6 13 11 2-5 6-10 13-11 17-3 25 17 7 31l-3 13z"/><path d="M50 27q8 8 0 19-8-11 0-19zM30 65q20-6 40 0" class="l"/>',
};
const pieceSVG = p => { const b = p >> 3; return `<svg viewBox="8 4 84 90" aria-hidden="true"><g fill="${b ? '#26333f' : '#fff'}" stroke="${b ? '#0a1219' : '#1b2935'}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">${(ART[p & 7] + BASE).replace(/class="l x"/g, 'fill="none" stroke-width="6"').replace(/class="l"/g, `fill="none" stroke-width="3.5" stroke="${b ? '#c8d6e2' : '#1b2935'}"`).replace(/class="e"/g, `stroke="none" fill="${b ? '#fff' : '#1b2935'}"`)}</g></svg>`; };
const NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];

/* ---- board: tap a piece then a square, or drag ---- */
function Board(host, onMove) {
  host.className = 'bw'; host.innerHTML = '<div class="board"></div>';
  const el = host.firstChild; let g = new C.Position(), flip = 0, side = -1, sel = -1, legal = [], last = null, hint = [], arrow = null, drag = null, skip = false, prev = null, squares = {};
  const xy = s => { const f = s & 7, r = s >> 4; return flip ? [7 - f, r] : [f, 7 - r]; };
  const rookOf = m => C.to(m) > C.from(m) ? C.from(m) + 3 : C.from(m) - 4; // castling: the rook's corner
  /** Why a castling or en passant attempt is not allowed, or '' if it was neither. */
  function whyNot(a, b) {
    const t = g.t, p = g.b[a], home = t ? 116 : 4, o = t ^ 1;
    if ((p & 7) === 6 && a === home && [home + 2, home + 3, home - 2, home - 4].includes(b)) {
      const short = b > a, d = short ? 1 : -1, no = 'You can’t castle that way: ';
      if (!(g.c >> (t * 2) & (short ? 1 : 2))) return no + 'your king or that rook has already moved.';
      if ((short ? [5, 6] : [1, 2, 3]).some(f => g.b[home - 4 + f])) return no + 'there are pieces between the king and rook.';
      if (g.inCheck()) return no + 'your king is in check.';
      if (g.attacked(a + d, o) || g.attacked(a + 2 * d, o)) return no + 'your king would cross or land on an attacked square.';
    }
    if ((p & 7) === 1 && !g.b[b] && Math.abs((a & 7) - (b & 7)) === 1 && b - a > 0 === !t && Math.abs((a >> 4) - (b >> 4)) === 1 && g.b[b + (t ? 16 : -16)] === (1 | o << 3))
      return b === g.e ? 'You can’t take en passant here: it would leave your king in check.' : 'En passant only works on the very next move after a pawn jumps two squares to land beside yours.';
    return '';
  }
  function draw() {
    let h = ''; squares = {};
    const mv = sel >= 0 ? legal.filter(m => C.from(m) === sel) : [], tg = mv.map(C.to), ring = mv.flatMap(m => C.flag(m) & 4 ? [rookOf(m)] : C.flag(m) & 2 ? [C.to(m)] : []), chk = g.inCheck() ? g.k[g.t] : -1;
    const foc = document.activeElement && el.contains(document.activeElement) ? document.activeElement.dataset.s : null;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const f = flip ? 7 - x : x, r = flip ? y : 7 - y, s = r * 16 + f, p = g.b[s];
      const c = [(f + r) % 2 ? '' : 'd', last && last.includes(s) ? 'last' : '', s === sel ? 'sel' : '', hint.includes(s) ? 'hint' : '', s === chk ? 'chk' : '', p && p >> 3 === side && g.t === side ? 'mine' : '', ring.includes(s) || (p && tg.includes(s)) ? 'cap' : tg.includes(s) ? 'dot' : ''].join(' ');
      h += `<button class="${c}" data-s="${s}" aria-label="${C.sqName(s)}${p ? `, ${p >> 3 ? 'black' : 'white'} ${NAMES[p & 7]}` : ''}">${x ? '' : `<i class="r">${r + 1}</i>`}${y < 7 ? '' : `<i class="f">${'abcdefgh'[f]}</i>`}</button>`;
    }
    for (let s = 0; s < 120; s++) if (!(s & 136) && g.b[s]) { const [x, y] = xy(s); h += `<div class="pc" data-p="${s}" style="left:${x * 12.5}%;top:${y * 12.5}%">${pieceSVG(g.b[s])}</div>`; }
    if (arrow) {
      const [a, b] = arrow.map(s => xy(s).map(v => v * 100 + 50)), L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], e = [b[0] - u[0] * 42, b[1] - u[1] * 42];
      h += `<svg class="arrow" viewBox="0 0 800 800"><g fill="#d23b27" opacity=".88"><path d="M${a} L${e}" stroke="#d23b27" stroke-width="17" stroke-linecap="round"/><path d="M${b} L${e[0] - u[1] * 27},${e[1] + u[0] * 27} L${e[0] + u[1] * 27},${e[1] - u[0] * 27}z"/></g></svg>`;
    }
    el.innerHTML = h; if (foc) $(`[data-s="${foc}"]`, el)?.focus();
  }
  function slide(a, b) {
    if (calm) return; const e = $(`[data-p="${b}"]`, el); if (!e || !e.animate) return;
    const [x, y] = xy(a), [z, w] = xy(b); e.animate([{ transform: `translate(${(x - z) * 100}%,${(y - w) * 100}%)` }, { transform: 'none' }], { duration: 170, easing: 'ease-out' });
  }
  function attempt(a, b) {
    const L = legal.filter(m => C.from(m) === a && (C.to(m) === b || (C.flag(m) & 4 && rookOf(m) === b)));
    if (!L.length) { const w = whyNot(a, b), e = $('#msg'); if (w && e) { e.textContent = w; e.className = 'msg bad'; say(w); } return false; }
    sel = -1; if (L.length === 1) { onMove(L[0], g); return true; }
    draw(); const d = document.createElement('div'); d.className = 'promo';
    d.innerHTML = [5, 4, 3, 2].map(p => `<button data-k="${p}" aria-label="Promote to ${NAMES[p]}">${pieceSVG(p | g.t << 3)}</button>`).join('');
    d.onclick = e => { const k = e.target.closest('[data-k]'); d.remove(); if (k) onMove(L.find(m => C.promo(m) === +k.dataset.k), g); };
    el.append(d); $('button', d).focus(); return true;
  }
  const own = s => side >= 0 && g.t === side && g.b[s] && g.b[s] >> 3 === side;
  const sqAt = e => { const r = el.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * 8), y = Math.floor((e.clientY - r.top) / r.height * 8); return x < 0 || y < 0 || x > 7 || y > 7 ? -1 : flip ? y * 16 + 7 - x : (7 - y) * 16 + x; };
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-s]'); if (!b) return; if (skip) { skip = false; return; }
    const s = +b.dataset.s; if (api.onTap) return api.onTap(s);
    if (sel >= 0 && s !== sel && attempt(sel, s)) return;
    sel = own(s) && s !== sel ? s : -1; draw();
  });
  el.addEventListener('pointerdown', e => { skip = false; const b = e.target.closest('[data-s]'); if (!b || e.button || api.onTap) return; const s = +b.dataset.s; if (own(s)) drag = { s, x: e.clientX, y: e.clientY, on: false }; });
  const move = e => {
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) { if (Math.hypot(dx, dy) < 7) return; drag.on = true; sel = drag.s; draw(); drag.e = $(`[data-p="${drag.s}"]`, el); drag.e?.classList.add('drag'); }
    if (drag.e) drag.e.style.translate = `${dx}px ${dy}px`;
  };
  const end = e => { if (!drag) return; const d = drag; drag = null; if (!d.on) return; skip = true; setTimeout(() => skip = false, 60); const t = e.type === 'pointerup' ? sqAt(e) : -1; if (t === d.s || t < 0 || !attempt(d.s, t)) { if (t !== d.s) sel = -1; draw(); } };
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  const api = {
    /** side: 0 white, 1 black, -1 nobody may move */
    show(pos, o = {}) {
      const before = prev; g = pos; flip = o.flip ?? flip; side = o.side ?? -1; last = o.last || null; hint = o.hint || []; arrow = o.arrow || null; sel = -1; drag = null;
      legal = side === g.t ? g.legal() : []; draw();
      const f = g.fen(); if (last && before !== f && !o.still) slide(last[0], last[1]); prev = f;
    },
    off() { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); },
  };
  return api;
}
const lastOf = g => g.st.length ? [C.from(g.st.at(-1).m), C.to(g.st.at(-1).m)] : null;
const uciSq = u => u ? [C.sqNum(u), C.sqNum(u.slice(2))] : null;

/* ---- shell ---- */
let bye = null, view = 0; // view changes whenever the screen does, so late engine replies are dropped
function screen(html, tab) {
  view++; bye?.(); bye = null; app.innerHTML = html; scrollTo(0, 0);
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  return view;
}
const boardOf = f => { const b = Board($('#board'), f); bye = b.off; return b; };
const on = (sel, f) => { const e = $(sel); if (e) e.onclick = f; };
const moveList = (sans, start = 0) => sans.map((s, i) => ((i + start) % 2 ? (i ? '' : `<b>${(i + start + 1) >> 1}…</b>`) : `<b>${((i + start) >> 1) + 1}.</b>`) + `<span>${esc(s)}</span>`).join('');

/* ---- Play ---- */
const botBy = id => C.BOTS.find(b => b.id === id) || C.BOTS[1];
function playHome() {
  if (S.game) return gameScreen();
  screen(`<h1>Pick an opponent</h1><div class="bots">${C.BOTS.map((b, i) => `<button data-b="${b.id}" aria-pressed="${b.id === S.bot}">${pieceSVG(i + 1)}<span><b>${b.name}</b><p>${b.line}${S.wins[b.id] ? ` Beaten ${S.wins[b.id]}×.` : ''}</p></span><b>~${b.elo}</b></button>`).join('')}</div>
  <div class="row" role="group" aria-label="Your colour">${[['w', 'White'], ['b', 'Black'], ['r', 'Random']].map(([k, n]) => `<button class="grow" data-c="${k}" aria-pressed="${S.side === k}">${n}</button>`).join('')}</div>
  <button class="go" id="start">Play</button><p class="soft">Ratings are a rough guide, not official. Start with a bot you beat about half the time.</p>`, 'play');
  app.querySelectorAll('[data-b]').forEach(e => e.onclick = () => { S.bot = e.dataset.b; save(); app.querySelectorAll('[data-b]').forEach(x => x.setAttribute('aria-pressed', x === e)); });
  app.querySelectorAll('[data-c]').forEach(e => e.onclick = () => { S.side = e.dataset.c; save(); app.querySelectorAll('[data-c]').forEach(x => x.setAttribute('aria-pressed', x === e)); });
  on('#start', () => { S.game = { fen: C.START, moves: [], bot: S.bot, side: S.side === 'r' ? +(Math.random() < .5) : +(S.side === 'b'), over: null, helped: false }; save(); gameScreen(); });
}
const build = (fen, moves) => { const g = new C.Position(fen), sans = []; for (const u of moves) { const m = g.parse(u); if (!m) break; sans.push(g.san(m)); g.make(m); } return { g, sans }; };
function gameScreen() {
  const G = S.game, end = G.drill && ENDGAMES.find(e => e.id === G.drill), bot = botBy(G.bot), ix = C.BOTS.indexOf(bot);
  const v = screen(`<div class="duo"><div class="stackv"><div class="who">${pieceSVG((ix + 1) | (G.side ^ 1) << 3)}<span>${end ? 'Defender' : bot.name}</span><small id="tk"></small></div><div id="board"></div><div class="who">${pieceSVG(1 | G.side << 3)}<span>You</span><small id="yk"></small></div></div>
  <div class="stackv"><div class="msg" id="msg"></div><div class="moves scroll" id="mv" tabindex="0" aria-label="Moves"></div><div class="row" id="ctl"></div></div></div>`, 'play');
  let { g, sans } = build(G.fen, G.moves), flip = G.side, hint = [], busy = false, sure = false;
  const bd = boardOf(m => play(g.uci(m)));
  const ply0 = new C.Position(G.fen).t;
  const msg = (t, c = '') => { $('#msg').innerHTML = t; $('#msg').className = 'msg ' + c; say($('#msg').textContent); };
  function taken() { // material each side is ahead by
    let d = 0; for (let s = 0; s < 120; s++) if (!(s & 136) && g.b[s]) d += [0, 1, 3, 3, 5, 9, 0][g.b[s] & 7] * (g.b[s] >> 3 === G.side ? 1 : -1);
    $('#yk').textContent = d > 0 ? `+${d}` : ''; $('#tk').textContent = d < 0 ? `+${-d}` : '';
  }
  function draw(still) {
    bd.show(g, { flip, side: G.over || busy ? -1 : G.side, last: lastOf(g), hint, still });
    $('#mv').innerHTML = moveList(sans, ply0); $('#mv').scrollLeft = 1e6; taken();
    $('#ctl').innerHTML = G.over
      ? `${end ? '<button class="go grow" id="again">Try again</button>' : G.moves.length > 5 ? '<button class="go grow" id="rev">Review my game</button>' : ''}<button class="grow" id="new">${end ? 'Back to drills' : 'New game'}</button><button id="flip">Flip</button>`
      : `<button class="grow" id="hint" ${busy ? 'disabled' : ''}>Hint</button><button class="grow" id="back" ${busy || !G.moves.some((_, i) => (i + ply0) % 2 === G.side) ? 'disabled' : ''}>Take back</button><button id="flip">Flip</button><button id="quit">${sure ? 'Tap to confirm' : end ? 'Stop' : 'Resign'}</button>`;
    on('#flip', () => { flip ^= 1; draw(true); });
    on('#new', () => { S.game = null; save(); end ? (location.hash === '#improve' ? improve() : location.hash = 'improve') : playHome(); });
    on('#again', () => startDrill(end)); on('#rev', review);
    on('#quit', () => { if (!sure) { sure = true; draw(true); setTimeout(() => { if (v === view && sure) { sure = false; draw(true); } }, 3000); return; } finish({ win: G.side ^ 1, why: end ? 'stopped' : 'you resigned' }); });
    on('#back', () => { do G.moves.pop(); while (G.moves.length && (G.moves.length + ply0) % 2 !== G.side); G.helped = true; hint = []; ({ g, sans } = build(G.fen, G.moves)); save(); draw(true); msg('Your move again.'); });
    on('#hint', async () => { busy = true; draw(true); msg('Looking…'); const r = await ask({ type: 'think', fen: G.fen, moves: G.moves, ms: 900 }); if (v !== view || G.over) return; busy = false; G.helped = true; hint = uciSq(r.uci); draw(true); msg(`Try <b>${esc(r.san)}</b>. The idea: ${esc(r.pv.slice(0, 4).join(' '))}`); });
  }
  function finish(r) {
    G.over = r; hint = []; busy = false; const won = r.win === G.side;
    if (end) { const n = Math.ceil(G.moves.length / 2); if (won) { const b = S.ends[end.id]; if (!b || n < b) S.ends[end.id] = n; did('e'); } msg(won ? `Mate in ${n} moves. ${n <= end.limit ? 'Inside the target.' : `Target is ${end.limit}, so try to be quicker.`}` : r.win < 0 ? `Draw: ${r.why}. That one slipped away.` : 'Stopped. Have another go.', won ? 'good' : 'bad'); }
    else { if (won && !G.helped) S.wins[bot.id] = (S.wins[bot.id] || 0) + 1; if (G.moves.length > 5) did('g'); msg(`${won ? 'You won' : r.win < 0 ? 'Draw' : `${bot.name} won`}: ${esc(r.why)}.${won && G.helped ? ' Now try it without hints or take backs.' : ''}`, won ? 'good' : r.win < 0 ? '' : 'bad'); }
    save(); draw(true);
  }
  function play(u) {
    const m = g.parse(u); if (!m) return; sans.push(g.san(m)); g.make(m); G.moves.push(u); hint = []; sure = false; save();
    const r = g.result(); if (r) { draw(); return finish(r); }
    if (g.t !== G.side) reply(); else { draw(); msg(`${end ? 'Defender' : bot.name} played <b>${esc(sans.at(-1))}</b>.${g.inCheck() ? ' You are in check.' : ''}`); }
  }
  async function reply() {
    busy = true; draw(); msg(`${end ? 'Defender' : bot.name} is thinking…`); const t = Date.now();
    const r = await ask({ type: 'bot', fen: G.fen, moves: G.moves, bot: end ? { ms: 500, exact: true } : bot });
    await new Promise(k => setTimeout(k, Math.max(0, 450 - Date.now() + t)));
    if (v !== view || G.over) return; busy = false; play(r.uci);
  }
  async function review() {
    const rv = screen(`<div class="stackv"><h1>Reviewing</h1><p>Checking every position in your game.</p><div class="bar"><span id="pb" style="width:0"></span></div></div>`, 'play');
    const res = []; for (let i = 0; i <= G.moves.length; i++) {
      const p = build(G.fen, G.moves.slice(0, i)).g; res.push(p.result() ? { score: p.inCheck() ? -C.MATE : 0, over: true } : await ask({ type: 'think', fen: G.fen, moves: G.moves.slice(0, i), ms: 260 }));
      if (rv !== view) return; $('#pb').style.width = i / G.moves.length * 100 + '%';
    }
    const cl = x => Math.max(-1000, Math.min(1000, x)), bad = []; let n = 0, sum = 0;
    G.moves.forEach((u, i) => {
      if ((i + ply0) % 2 !== G.side) return; const a = res[i], b = res[i + 1], loss = u === a.uci ? 0 : Math.max(0, cl(a.score) + cl(b.score)); n++; sum += loss;
      if (loss >= 120) { const p = build(G.fen, G.moves.slice(0, i)).g; bad.push({ i, loss, fen: p.fen(), played: sans[i], best: a.uci, san: a.san, pv: a.pv, reply: b.san, last: G.moves[i - 1] || null }); }
    });
    bad.sort((a, b) => b.loss - a.loss); const keep = bad.slice(0, 5).sort((a, b) => a.i - b.i);
    if (!G.reviewed) { G.reviewed = true; S.slips = [...keep.map(k => ({ fen: k.fen, best: k.best, san: k.san, played: k.played, last: k.last })), ...S.slips.filter(s => !keep.some(k => k.fen === s.fen))].slice(0, 40); save(); }
    const size = l => l >= 400 ? 'Big mistake' : l >= 220 ? 'Mistake' : 'Slip';
    screen(`<div class="stackv"><h1>${keep.length ? `${keep.length} moment${keep.length > 1 ? 's' : ''} to learn from` : 'Clean game'}</h1><p>${keep.length ? 'Tap one to go back and find the better move. They are also saved under Improve.' : 'No serious mistakes found. Try a stronger bot.'} On average your moves cost ${(sum / Math.max(1, n) / 100).toFixed(1)} pawns each.</p>
    <div class="cards">${keep.map((k, j) => `<button data-k="${j}"><b>Move ${((k.i + ply0) >> 1) + 1}: you played ${esc(k.played)}</b><span class="soft">${size(k.loss)}.${k.reply ? ` It allowed ${esc(k.reply)}.` : ''}</span></button>`).join('')}</div>
    <div class="row"><button class="go grow" id="new">New game</button><button class="grow" id="board1">Back to the board</button></div></div>`, 'play');
    app.querySelectorAll('[data-k]').forEach(e => e.onclick = () => slipScreen(keep[+e.dataset.k], () => { gameScreen(); }));
    on('#new', () => { S.game = null; save(); playHome(); }); on('#board1', gameScreen);
  }
  draw(true);
  if (G.over) finishText(); else if (g.t !== G.side) reply(); else msg(end ? `${end.tip}` : G.moves.length ? 'Your move.' : `You play ${G.side ? 'Black' : 'White'}. Tap a piece, then a square, or drag it.`);
  function finishText() { const r = G.over, won = r.win === G.side; msg(`${won ? 'You won' : r.win < 0 ? 'Draw' : 'You lost'}: ${esc(r.why)}.`); }
}

/* ---- Puzzles ---- */
const KINDS = { mate: 'Forced mate', win: 'Win material', best: 'Best choice' }, GAP = [1, 3, 7, 21];
const LV = ['', 'Easy', 'Medium', 'Hard'];
const due = p => { const r = S.pz[p.id]; return r && r.miss && r.due <= dayNo(); };
let filt = { k: 'all', l: 0 };
const pool = () => PUZZLES.filter(p => (filt.k === 'all' || p.kind === filt.k) && (!filt.l || p.lv === filt.l));
function mark(p, ok) {
  const r = S.pz[p.id] || { box: 0 };
  if (ok) { r.ok = true; if (r.miss) { if (r.due <= dayNo()) { r.box++; if (r.box >= GAP.length) r.miss = false; else r.due = dayNo() + GAP[r.box]; } } }
  else { r.miss = true; r.box = 0; r.due = dayNo() + GAP[0]; r.ok = r.ok || false; }
  if (r.first === undefined) r.first = ok; S.pz[p.id] = r; did('p');
}
function puzzleHome() {
  const L = pool(), d = PUZZLES.filter(due), nx = L.find(p => !S.pz[p.id]?.ok) || L[0], done = PUZZLES.filter(p => S.pz[p.id]?.ok).length;
  screen(`<h1>${PUZZLES.length} puzzles</h1><p>${done} solved. Missed ones come back after 1, 3, 7 and 21 days.</p>
  ${d.length ? `<button class="go" id="due">Retry ${d.length} due today</button>` : ''}
  <div class="row" role="group" aria-label="Type">${[['all', 'All'], ...Object.entries(KINDS)].map(([k, n]) => `<button data-k="${k}" aria-pressed="${filt.k === k}">${n}</button>`).join('')}</div>
  <div class="row" role="group" aria-label="Level">${['Any level', 'Easy', 'Medium', 'Hard'].map((n, i) => `<button data-l="${i}" aria-pressed="${filt.l === i}">${n}</button>`).join('')}</div>
  ${nx ? `<button class="${d.length ? '' : 'go'}" id="next">${done ? 'Next puzzle' : 'Start solving'}</button>` : '<p>None at this level. Pick another.</p>'}
  <div class="nums">${L.map(p => { const r = S.pz[p.id]; return `<button data-p="${p.id}" class="${r ? r.miss ? 'miss' : 'ok' : ''}" aria-label="Puzzle ${p.id}, ${KINDS[p.kind]}, ${r ? r.miss ? 'to retry' : 'solved' : 'new'}">${p.id}</button>`; }).join('')}</div>`, 'puzzles');
  app.querySelectorAll('[data-k]').forEach(e => e.onclick = () => { filt.k = e.dataset.k; puzzleHome(); });
  app.querySelectorAll('[data-l]').forEach(e => e.onclick = () => { filt.l = +e.dataset.l; puzzleHome(); });
  app.querySelectorAll('[data-p]').forEach(e => e.onclick = () => puzzle(PUZZLES.find(p => p.id === +e.dataset.p), L));
  on('#due', () => puzzle(d[0], d)); on('#next', () => puzzle(nx, L));
}
function nextIn(p, list) { const i = list.indexOf(p), r = [...list.slice(i + 1), ...list.slice(0, i)]; return r.find(q => !S.pz[q.id]?.ok || due(q)); }
const goalOf = p => p.kind === 'mate' ? `Force mate in ${p.n}` : p.kind === 'win' ? 'Find the move that wins material' : 'Choose the best move';
function puzzle(p, list) {
  let { g } = build(p.fen, []); const me = g.t;
  const v = screen(`<div class="duo"><div class="stackv"><div><h2>${goalOf(p)}</h2><p class="soft">Puzzle ${p.id}. ${me ? 'Black' : 'White'} to play. ${LV[p.lv]}.</p></div><div id="board"></div></div><div class="stackv"><div class="msg" id="msg"></div><div id="extra" class="stackv"></div><div class="row" id="ctl"></div></div></div>`, 'puzzles');
  let i = 0, clean = true, over = false, busy = false, hints = 0, hint = [], arrow = null;
  const msg = (t, c = '') => { $('#msg').innerHTML = t; $('#msg').className = 'msg ' + c; say($('#msg').textContent); };
  const bd = boardOf(m => p.kind === 'best' ? 0 : tryMove(m));
  const draw = still => bd.show(g, { flip: me, side: over || busy || p.kind === 'best' ? -1 : me, last: lastOf(g) || uciSq(p.last), hint, arrow, still });
  const done = ok => {
    over = true; mark(p, ok); const q = nextIn(p, list);
    $('#ctl').innerHTML = `${q ? '<button class="go grow" id="nx">Next puzzle</button>' : ''}<button class="grow" id="re">Replay</button><button class="grow" id="all">All puzzles</button>`;
    on('#nx', () => puzzle(q, list)); on('#re', () => puzzle(p, list)); on('#all', puzzleHome);
  };
  if (p.kind === 'best') { choice(); return; }
  const ctl = () => { $('#ctl').innerHTML = `<button class="grow" id="hint">${hints ? 'Show the move' : 'Hint'}</button><button class="grow" id="all">All puzzles</button>`; on('#all', puzzleHome); on('#hint', () => { if (busy || over) return; clean = false; const [a, b] = uciSq(p.line[i]); hints++; hint = hints > 1 ? [a, b] : [a]; draw(true); msg(hints > 1 ? `Play <b>${esc(g.san(g.parse(p.line[i])))}</b>.` : 'Move the marked piece.'); ctl(); }); };
  async function tryMove(m) {
    const u = g.uci(m), san = g.san(m), want = p.line[i], lastStep = i === p.line.length - 1;
    g.make(m); const mate = g.inCheck() && !g.legal().length;
    if (u === want || (p.kind === 'mate' && mate && lastStep)) {
      hint = []; hints = 0; i++;
      if (i >= p.line.length) { over = true; draw(); msg(`<b>${esc(san)}${/[+#]$/.test(san) ? '' : '.'}</b> ${esc(p.why)} ${clean ? 'Solved first time.' : 'Solved. It will come back for another go.'}`, 'good'); done(clean); return; }
      busy = true; draw(); msg(`<b>${esc(san)}</b> is right. Keep going.`, 'good'); ctl();
      await new Promise(r => setTimeout(r, 650)); if (v !== view) return;
      const r = g.parse(p.line[i]), rs = g.san(r); g.make(r); i++; busy = false; draw(); msg(`${me ? 'White' : 'Black'} replies <b>${esc(rs)}</b>. What next?`); return;
    }
    clean = false; busy = true; hint = []; draw(); msg(`<b>${esc(san)}</b>…`);
    const over1 = g.result(), a = over1 ? null : await ask({ type: 'think', fen: g.fen(), ms: 350 }); if (v !== view) return;
    const text = a ? `The reply <b>${esc(a.san)}</b> ${p.kind === 'mate' ? 'keeps the king alive' : 'spoils it'}.` : `That ends in a draw.`;
    if (a) { await new Promise(r => setTimeout(r, 350)); if (v !== view) return; g.make(g.parse(a.uci)); draw(); await new Promise(r => setTimeout(r, 1000)); if (v !== view) return; g.undo(); }
    else { await new Promise(r => setTimeout(r, 900)); if (v !== view) return; }
    g.undo(); busy = false; draw(true); msg(`Not ${esc(san)}. ${text} Try again.`, 'bad');
  }
  function choice() {
    let pick = null; draw(true); msg('Which one would you play? Tap a move to see it on the board.');
    const box = $('#extra'), btns = () => { box.innerHTML = `<div class="choices">${p.ch.map((c, j) => `<button data-c="${j}" aria-pressed="${pick === j}">${esc(c.san)}</button>`).join('')}</div>`; box.querySelectorAll('[data-c]').forEach(e => e.onclick = () => { pick = +e.dataset.c; arrow = uciSq(p.ch[pick].uci); draw(true); btns(); $('#lock').disabled = false; }); };
    $('#ctl').innerHTML = '<button class="go grow" id="lock" disabled>Lock it in</button><button class="grow" id="all">All puzzles</button>'; btns(); on('#all', puzzleHome);
    on('#lock', () => {
      const ok = !!p.ch[pick].best, b = p.ch.find(c => c.best); arrow = uciSq(b.uci); over = true; draw(true);
      msg(ok ? `<b>${esc(b.san)}</b> is best.` : `<b>${esc(b.san)}</b> was best, not ${esc(p.ch[pick].san)}.`, ok ? 'good' : 'bad');
      $('#ctl').after(box); box.innerHTML = `<div class="why">${[b, ...p.ch.filter(c => !c.best)].map(c => `<p><b class="${c.best ? 'good' : ''}">${esc(c.san)}</b> ${esc(c.why)}</p>`).join('')}</div>`; done(ok);
    });
  }
  draw(true); if (!p.last) hint = []; msg(p.kind === 'mate' ? 'Every reply loses if you find the right first move.' : 'Look at checks, captures and threats first.'); ctl();
}

/* ---- Improve ---- */
function startDrill(e) { S.game = { fen: e.fen, moves: [], bot: 'atlas', side: 0, over: null, helped: true, drill: e.id }; save(); if (location.hash === '#play') gameScreen(); else location.hash = 'play'; }
function improve() {
  const d = dayOf(), st = Object.keys(KINDS).map(k => { const a = PUZZLES.filter(p => p.kind === k), t = a.filter(p => S.pz[p.id]); return { k, n: a.length, ok: a.filter(p => S.pz[p.id]?.ok).length, tried: t.length, first: t.filter(p => S.pz[p.id].first).length }; });
  const tried = st.filter(s => s.tried > 2).sort((a, b) => a.first / a.tried - b.first / b.tried), weak = tried.length > 1 && tried[0].first < tried[0].tried ? tried[0] : null;
  const run = S.streak.last >= dayNo() - 1 ? S.streak.n : 0, tick = (n, m) => n >= m ? 'Done' : `${n} of ${m}`;
  screen(`<h1>Get better</h1>
  <div class="plan"><h2>Today, about 20 minutes</h2><button id="t1"><span>Solve 5 puzzles</span><b>${tick(d.p, 5)}</b></button><button id="t2"><span>Play one game, then review it</span><b>${tick(d.g, 1)}</b></button><button id="t3"><span>Win one endgame drill</span><b>${tick(d.e, 1)}</b></button>${run ? `<p>${run} day${run > 1 ? 's' : ''} in a row.</p>` : ''}</div>
  <section class="sec"><h2>Puzzle progress</h2>${st.map(s => `<div class="stackv" style="gap:4px"><div class="row"><b class="grow">${KINDS[s.k]}</b><span class="soft">${s.ok} of ${s.n}${s.tried ? `, ${Math.round(s.first / s.tried * 100)}% first try` : ''}</span></div><div class="bar"><span style="width:${s.ok / s.n * 100}%"></span></div></div>`).join('')}${weak ? `<button id="weak">Work on your weakest: ${KINDS[weak.k].toLowerCase()}</button>` : ''}</section>
  <section class="sec"><h2>Mistakes from your games</h2>${S.slips.length ? `<p>${S.slips.length} saved. Find the better move and it leaves the list.</p><button class="go" id="slip">Fix one now</button>` : '<p class="soft">Finish a game and tap Review my game. Your worst moments land here as puzzles.</p>'}</section>
  <section class="sec"><h2>Endgame drills</h2><p class="soft">You are White and winning. Deliver mate against a strong defender.</p><div class="cards">${ENDGAMES.map(e => `<button data-e="${e.id}"><b>${e.name}</b><span class="soft">Target ${e.limit} moves${S.ends[e.id] ? `, your best ${S.ends[e.id]}` : ''}</span></button>`).join('')}</div></section>
  <section class="sec"><h2>Openings</h2><p class="soft">Learn one for White and one for each reply as Black. Watch it once, then play it from memory.</p><div class="cards">${OPENINGS.map(o => `<button data-o="${o.id}"><b>${esc(o.name)}</b><span class="soft">${o.side ? 'Black' : 'White'}. ${esc(o.idea)}${S.opens[o.id] ? ' Learned.' : ''}</span></button>`).join('')}</div></section>
  <section class="sec"><h2>Know the squares</h2><p>Tap the named square as many times as you can in 30 seconds.${S.sight ? ` Best: ${S.sight}.` : ''}</p><button id="sight">Start</button></section>
  <section class="sec"><h2>Before every move</h2><ol class="tips">${HABITS.map(([a, b]) => `<li><b>${a}.</b> ${b}</li>`).join('')}</ol></section>
  <section class="sec"><h2>Special moves</h2><ol class="tips">${SPECIAL.map(([a, b]) => `<li><b>${a}.</b> ${b}</li>`).join('')}</ol></section>
  <p class="soft">Progress is saved in this browser only.</p>`, 'improve');
  on('#t1', () => { filt = { k: 'all', l: 0 }; location.hash = 'puzzles'; }); on('#t2', () => location.hash = 'play'); on('#t3', () => $('[data-e]').scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' }));
  if (weak) on('#weak', () => { filt = { k: weak.k, l: 0 }; location.hash = 'puzzles'; });
  on('#slip', () => slipScreen(S.slips[0], improve)); on('#sight', sight);
  app.querySelectorAll('[data-e]').forEach(b => b.onclick = () => {
    const e = ENDGAMES.find(x => x.id === b.dataset.e);
    if (S.game && !S.game.over && !S.game.drill && S.game.moves.length && !b.dataset.sure) { b.dataset.sure = 1; b.innerHTML = '<b>You have a game in progress</b><span class="soft">Tap again to drop it and start this drill.</span>'; return; }
    startDrill(e);
  });
  app.querySelectorAll('[data-o]').forEach(b => b.onclick = () => opening(OPENINGS.find(o => o.id === b.dataset.o)));
}
function slipScreen(s, back) {
  const { g } = build(s.fen, []), me = g.t;
  const v = screen(`<div class="duo"><div class="stackv"><div><h2>Find a better move than ${esc(s.played)}</h2><p class="soft">From your game. You are ${me ? 'Black' : 'White'}.</p></div><div id="board"></div></div><div class="stackv"><div class="msg" id="msg">What did you miss?</div><div class="row"><button class="grow" id="show">Show me</button><button class="grow" id="bk">Back</button></div></div></div>`, back === improve ? 'improve' : 'play');
  let busy = false, over = false; const msg = (t, c = '') => { $('#msg').innerHTML = t; $('#msg').className = 'msg ' + c; say($('#msg').textContent); };
  const bd = boardOf(go), draw = (o = {}) => bd.show(g, { flip: me, side: busy || over ? -1 : me, last: lastOf(g) || uciSq(s.last), ...o }); draw({ still: true });
  on('#bk', back); on('#show', () => { if (busy || over) return; draw({ still: true, arrow: uciSq(s.best) }); msg(`<b>${esc(s.san)}</b> was the move. Play it to see how it feels.`); });
  async function go(m) {
    const u = g.uci(m), san = g.san(m); if (san === s.played) return draw({ still: true }), msg(`${esc(san)} is what you played. Look for something else.`, 'bad');
    let ok = u === s.best; const fen = g.fen(); g.make(m); busy = true; draw(); let r = g.result(), a = null;
    if (!ok) { msg('Checking…'); const b = await ask({ type: 'think', fen, ms: 500 }); a = r ? { score: r.win === me ? -C.MATE : 0 } : await ask({ type: 'think', fen: g.fen(), ms: 500 }); if (v !== view) return; ok = -a.score >= b.score - 45; }
    busy = false;
    if (ok) { over = true; draw({ still: true }); S.slips = S.slips.filter(x => x.fen !== s.fen); save(); msg(`<b>${esc(san)}</b> is ${u === s.best ? 'the best move' : 'just as good'}. Lesson learned.`, 'good'); $('#show').remove(); }
    else { g.undo(); draw({ still: true }); msg(`Not ${esc(san)}. ${a.san ? `They answer <b>${esc(a.san)}</b>.` : ''} Try again.`, 'bad'); }
  }
}
function opening(o) {
  const S0 = o.moves.split(' '), v = screen(`<div class="duo"><div class="stackv"><div><h2>${esc(o.name)}</h2><p class="soft">${esc(o.idea)}</p></div><div id="board"></div></div><div class="stackv"><div class="msg" id="msg"></div><div class="moves scroll" id="mv" tabindex="0" aria-label="Moves"></div><div class="row" id="ctl"></div></div></div>`, 'improve');
  let g = new C.Position(), i = 0, quiz = false, miss = 0, busy = false; const by = s => g.legal().find(m => g.san(m) === s);
  const msg = (t, c = '') => { $('#msg').innerHTML = t; $('#msg').className = 'msg ' + c; say($('#msg').textContent); };
  const bd = boardOf(m => { const s = g.san(m); if (s === S0[i]) { g.make(m); i++; draw(); msg(`<b>${esc(s)}</b>. ${esc(o.why[i - 1] || '')}`, 'good'); step(); } else { miss++; draw(true); msg(`Not ${esc(s)} here. ${miss % 2 ? 'Think about the plan and try again.' : `The move is <b>${esc(S0[i])}</b>.`}`, 'bad'); } });
  function draw(still) {
    bd.show(g, { flip: o.side, side: quiz && !busy ? o.side : -1, last: lastOf(g), still }); $('#mv').innerHTML = moveList(S0.slice(0, i)); $('#mv').scrollLeft = 1e6;
    $('#ctl').innerHTML = quiz ? '<button class="grow" id="learn">Watch again</button><button class="grow" id="bk">Back</button>' : `<button id="pv" ${i ? '' : 'disabled'}>Previous</button>${i < S0.length ? '<button class="go grow" id="nx">Next move</button>' : '<button class="go grow" id="quiz">Play it from memory</button>'}<button id="bk">Back</button>`;
    on('#bk', improve); on('#learn', () => { quiz = false; reset(); }); on('#pv', () => { g.undo(); i--; draw(true); note(); }); on('#nx', () => { g.make(by(S0[i])); i++; draw(); note(); }); on('#quiz', () => { quiz = true; miss = 0; reset(); });
  }
  const note = () => msg(i ? `<b>${esc(S0[i - 1])}</b>. ${esc(o.why[i - 1] || `${(i - 1) % 2 ? 'Black' : 'White'}'s usual move.`)}` : 'Step through the moves first. Each one says why.');
  function reset() { g = new C.Position(); i = 0; busy = false; draw(true); if (quiz) { msg('Your turn. Play the moves from memory.'); step(); } else note(); }
  async function step() {
    if (i >= S0.length) { busy = true; draw(true); if (!miss) S.opens[o.id] = true; save(); msg(miss ? `Finished with ${miss} miss${miss > 1 ? 'es' : ''}. One more run should do it.` : 'Perfect run. You know this one.', miss ? '' : 'good'); return; }
    if (i % 2 === o.side) return; busy = true; const run = g; await new Promise(r => setTimeout(r, i ? 900 : 500)); if (v !== view || !quiz || run !== g) return;
    g.make(by(S0[i])); i++; busy = false; draw(); if (i >= S0.length) step();
  }
  reset();
}
function sight() {
  const v = screen(`<div class="duo"><div class="stackv"><div class="big" id="sq">…</div><div id="board"></div></div><div class="stackv"><div class="msg" id="msg">30 seconds. Go.</div><button id="bk">Back</button></div></div>`, 'improve');
  const g = new C.Position('8/8/8/8/8/8/8/8 w - - 0 1'); g.k = [120, 120]; const bd = boardOf(() => {}); let want, n = 0, left = 30, flip = 0;
  g.inCheck = () => false; bd.show(g, { flip }); app.querySelectorAll('.board i').forEach(e => e.remove());
  const next = () => { let s; do s = (Math.random() * 8 | 0) * 16 + (Math.random() * 8 | 0); while (s === want); want = s; $('#sq').textContent = C.sqName(s); };
  const stat = t => $('#msg').textContent = `${t ? t + ' ' : ''}${n} right. ${left} seconds left.`;
  bd.onTap = s => { if (left <= 0) return; if (s === want) { n++; next(); stat(''); } else stat(`That was ${C.sqName(s)}.`); };
  const t = setInterval(() => { if (v !== view) return clearInterval(t); left--; if (left > 0) return stat(''); clearInterval(t); const best = n > S.sight; if (best) { S.sight = n; save(); } $('#sq').textContent = n; $('#msg').innerHTML = `${n} squares.${best ? ' New best.' : ` Best: ${S.sight}.`}`; $('#bk').insertAdjacentHTML('beforebegin', '<button class="go" id="ag">Again</button>'); on('#ag', sight); }, 1000);
  on('#bk', improve); next();
}

const route = () => ({ '#puzzles': puzzleHome, '#improve': improve }[location.hash] || playHome)();
addEventListener('hashchange', route);
document.querySelectorAll('nav a').forEach(a => a.addEventListener('click', () => { if (a.hash === location.hash) route(); }));
route();
}
