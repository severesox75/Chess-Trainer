// node tests/engine.test.js : counts every legal line to a fixed depth and compares with the published totals.
const C = require('../engine.js');
const perft = (g, d) => { if (!d) return 1; let n = 0; for (const m of g.gen()) if (g.make(m)) { n += perft(g, d - 1); g.undo(); } return n; };
const T = [
  [C.START, 4, 197281],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 5, 674624],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 4, 422333],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 4, 2103487],
];
let bad = 0;
for (const [f, d, n] of T) { const g = new C.Position(f), h = [g.ha, g.hb], r = perft(g, d); const ok = r === n && g.fen() === f && g.ha === h[0] && g.hb === h[1]; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', r, n); }
process.exit(bad ? 1 : 0);
