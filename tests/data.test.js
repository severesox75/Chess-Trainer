// node tests/data.test.js : every puzzle line must be legal, every mate proven with a single first move, every opening legal.
const C = require('../engine.js'), Z = require('../puzzles.js'), L = require('../lessons.js'); let bad = 0;
const no = (p, t) => { bad++; console.log('FAIL', p.id, t); };
for (const p of Z) {
  const g = new C.Position(p.fen);
  if (p.kind === 'best') { if (p.ch.length !== 4 || p.ch.filter(c => c.best).length !== 1) no(p, 'choices'); for (const c of p.ch) { const m = g.parse(c.uci); if (!m || g.san(m) !== c.san) no(p, 'move ' + c.san); } continue; }
  if (p.kind === 'mate') for (let n = p.n; n > 0; n--) if (n === p.n) {
    if (n > 1 && C.forcedMate(g, n - 1)) no(p, 'shorter mate');
    const ok = g.legal().filter(m => { g.make(m); const R = g.legal(), r = R.length ? n > 1 && R.every(x => { g.make(x); const y = C.forcedMate(g, n - 1); g.undo(); return y; }) : g.inCheck(); g.undo(); return r; }).map(m => g.uci(m));
    if (!ok.includes(p.line[0]) || (n > 1 && ok.length !== 1)) no(p, 'first move ' + ok);
  }
  for (const u of p.line) { const m = g.parse(u); if (!m) { no(p, 'illegal ' + u); break; } g.make(m); }
  if (p.kind === 'mate' && g.result()?.why !== 'checkmate') no(p, 'no mate at the end');
  if (p.line.length % 2 === 0) no(p, 'ends on the reply');
}
if (new Set(Z.map(p => p.fen)).size !== Z.length) { bad++; console.log('FAIL duplicates'); }
for (const o of L.OPENINGS) { const g = new C.Position(); o.moves.split(' ').forEach((s, i) => { const m = g.legal().find(m => g.san(m) === s); if (!m) { bad++; console.log('FAIL', o.id, s); return; } if (i % 2 === o.side && !o.why[i]) { bad++; console.log('FAIL no reason', o.id, i); } g.make(m); }); }
for (const e of L.ENDGAMES) { const g = new C.Position(e.fen); if (g.result() || g.fen() !== e.fen) { bad++; console.log('FAIL', e.id); } }
console.log(Z.length, 'puzzles checked,', bad, 'problems'); process.exit(bad ? 1 : 0);
