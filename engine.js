/* Chess rules, search and bots. No dependencies.
   Loads as a plain script (window.Chess), as a Web Worker, or in Node. */
(function (root) {
'use strict';
// Board is 0x88: square = rank*16 + file, a1 = 0. Pieces: 1-6 = PNBRQK, black = +8.
const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6, BL = 8;
const CH = ' PNBRQK  pnbrqk';
const DIR = { 2: [14, 18, 31, 33, -14, -18, -31, -33], 3: [15, 17, -15, -17], 4: [1, 16, -1, -16], 5: [1, 16, -1, -16, 15, 17, -15, -17], 6: [1, 16, -1, -16, 15, 17, -15, -17] };
const sqName = s => 'abcdefgh'[s & 7] + ((s >> 4) + 1);
const sqNum = n => n.charCodeAt(0) - 97 + (n.charCodeAt(1) - 49) * 16;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// Two 32-bit halves make one key, so clashes are very unlikely.
let seed = 1070372;
const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
const ZA = new Int32Array(16 * 128), ZB = new Int32Array(16 * 128);
for (let i = 0; i < ZA.length; i++) { ZA[i] = rnd(); ZB[i] = rnd(); }
const ZC = Array.from({ length: 16 }, () => [rnd(), rnd()]), ZE = Array.from({ length: 128 }, () => [rnd(), rnd()]), ZS = [rnd(), rnd()];

// Castling rights lost when a move touches a square: 1 K, 2 Q, 4 k, 8 q
const CR = new Uint8Array(128).fill(15);
CR[0] = 13; CR[4] = 12; CR[7] = 14; CR[112] = 7; CR[116] = 3; CR[119] = 11;

// Move = from | to<<7 | promo<<14 | flag<<17 (1 capture, 2 en passant, 4 castle, 8 double push)
const from = m => m & 127, to = m => (m >> 7) & 127, promo = m => (m >> 14) & 7, flag = m => m >> 17;

class Position {
  constructor(fen) { this.load(fen || START); }
  load(fen) {
    const [b, t, c, e, h, n] = fen.trim().split(/\s+/);
    this.b = new Uint8Array(128); this.k = [0, 0]; this.ha = 0; this.hb = 0;
    let r = 7, f = 0;
    for (const x of b) {
      if (x === '/') { r--; f = 0; } else if (x >= '1' && x <= '8') f += +x;
      else { const p = CH.indexOf(x); this.put(r * 16 + f, p); if ((p & 7) === K) this.k[p >> 3] = r * 16 + f; f++; }
    }
    this.t = t === 'b' ? 1 : 0;
    this.c = 0; for (const x of c || '') { const i = 'KQkq'.indexOf(x); if (i >= 0) this.c |= 1 << i; }
    this.e = e && e !== '-' ? sqNum(e) : -1;
    this.h = +h || 0; this.n = +n || 1; this.st = [];
    if (this.t) { this.ha ^= ZS[0]; this.hb ^= ZS[1]; }
    this.ha ^= ZC[this.c][0]; this.hb ^= ZC[this.c][1];
    if (this.e >= 0) { this.ha ^= ZE[this.e][0]; this.hb ^= ZE[this.e][1]; }
  }
  put(s, p) { this.b[s] = p; this.ha ^= ZA[p * 128 + s]; this.hb ^= ZB[p * 128 + s]; }
  del(s) { const p = this.b[s]; this.b[s] = 0; this.ha ^= ZA[p * 128 + s]; this.hb ^= ZB[p * 128 + s]; }
  fen() {
    let o = '';
    for (let r = 7; r >= 0; r--) {
      let e = 0;
      for (let f = 0; f < 8; f++) { const p = this.b[r * 16 + f]; if (!p) e++; else { if (e) o += e; e = 0; o += CH[p]; } }
      if (e) o += e; if (r) o += '/';
    }
    let c = ''; for (let i = 0; i < 4; i++) if (this.c >> i & 1) c += 'KQkq'[i];
    return `${o} ${this.t ? 'b' : 'w'} ${c || '-'} ${this.e >= 0 ? sqName(this.e) : '-'} ${this.h} ${this.n}`;
  }
  attacked(s, by) {
    const b = this.b, c = by << 3;
    const d = by ? 16 : -16;
    let x = s + d - 1; if (!(x & 136) && b[x] === (P | c)) return true;
    x = s + d + 1; if (!(x & 136) && b[x] === (P | c)) return true;
    for (const o of DIR[2]) { x = s + o; if (!(x & 136) && b[x] === (N | c)) return true; }
    for (let i = 0; i < 8; i++) {
      const o = DIR[5][i]; x = s + o;
      if (!(x & 136) && b[x] === (K | c)) return true;
      while (!(x & 136)) { const p = b[x]; if (p) { if (p >> 3 === by) { const y = p & 7; if (y === Q || y === (i < 4 ? R : B)) return true; } break; } x += o; }
    }
    return false;
  }
  inCheck(side = this.t) { return this.attacked(this.k[side], side ^ 1); }
  gen(caps) { // pseudo-legal
    const b = this.b, t = this.t, L = [], up = t ? -16 : 16, last = t ? 0 : 7, home = t ? 6 : 1;
    const pawn = (s, d, f) => { if (d >> 4 === last) for (let p = Q; p >= N; p--) L.push(s | d << 7 | p << 14 | f << 17); else L.push(s | d << 7 | f << 17); };
    for (let s = 0; s < 120; s++) {
      if (s & 136) { s += 7; continue; }
      const p = b[s]; if (!p || p >> 3 !== t) continue;
      const y = p & 7;
      if (y === P) {
        const d = s + up;
        if (!b[d]) { if (!caps || d >> 4 === last) pawn(s, d, 0); if (!caps && s >> 4 === home && !b[d + up]) L.push(s | (d + up) << 7 | 8 << 17); }
        for (const o of [d - 1, d + 1]) if (!(o & 136)) { if (b[o] && b[o] >> 3 !== t) pawn(s, o, 1); else if (o === this.e && !b[o]) L.push(s | o << 7 | 3 << 17); }
      } else {
        const sl = y >= B && y <= Q;
        for (const o of DIR[y]) {
          let d = s + o;
          while (!(d & 136)) { if (b[d]) { if (b[d] >> 3 !== t) L.push(s | d << 7 | 1 << 17); break; } if (!caps) L.push(s | d << 7); if (!sl) break; d += o; }
        }
        if (y === K && !caps) {
          const c = this.c >> (t * 2), o = t ^ 1;
          if (c & 3 && !this.attacked(s, o)) {
            if (c & 1 && !b[s + 1] && !b[s + 2] && !this.attacked(s + 1, o)) L.push(s | (s + 2) << 7 | 4 << 17);
            if (c & 2 && !b[s - 1] && !b[s - 2] && !b[s - 3] && !this.attacked(s - 1, o)) L.push(s | (s - 2) << 7 | 4 << 17);
          }
        }
      }
    }
    return L;
  }
  make(m) { // false (and undone) if it leaves the king in check
    const b = this.b, t = this.t, f = from(m), d = to(m), fl = flag(m), p = b[f], cs = fl & 2 ? d + (t ? 16 : -16) : d;
    this.st.push({ m, p, x: fl & 1 ? b[cs] : 0, c: this.c, e: this.e, h: this.h, ha: this.ha, hb: this.hb });
    if (this.e >= 0) { this.ha ^= ZE[this.e][0]; this.hb ^= ZE[this.e][1]; }
    this.ha ^= ZC[this.c][0]; this.hb ^= ZC[this.c][1];
    if (fl & 1) this.del(cs);
    this.del(f); this.put(d, promo(m) ? promo(m) | t << 3 : p);
    if ((p & 7) === K) this.k[t] = d;
    if (fl & 4) { const a = d > f ? d + 1 : d - 2, z = d > f ? d - 1 : d + 1; this.del(a); this.put(z, R | t << 3); }
    this.c &= CR[f] & CR[d]; this.e = -1;
    if (fl & 8) { const o = P | (t ^ 1) << 3; if ((!((d - 1) & 136) && b[d - 1] === o) || (!((d + 1) & 136) && b[d + 1] === o)) this.e = (f + d) >> 1; }
    if (this.e >= 0) { this.ha ^= ZE[this.e][0]; this.hb ^= ZE[this.e][1]; }
    this.ha ^= ZC[this.c][0] ^ ZS[0]; this.hb ^= ZC[this.c][1] ^ ZS[1];
    this.h = (p & 7) === P || fl & 1 ? 0 : this.h + 1; this.t ^= 1; if (t) this.n++;
    if (this.attacked(this.k[t], t ^ 1)) { this.undo(); return false; }
    return true;
  }
  undo() {
    const u = this.st.pop(), b = this.b, m = u.m, f = from(m), d = to(m), fl = flag(m);
    this.t ^= 1; const t = this.t; if (t) this.n--;
    b[d] = 0; b[f] = u.p; if ((u.p & 7) === K) this.k[t] = f;
    if (fl & 1) b[fl & 2 ? d + (t ? 16 : -16) : d] = u.x;
    if (fl & 4) { const a = d > f ? d + 1 : d - 2, z = d > f ? d - 1 : d + 1; b[z] = 0; b[a] = R | t << 3; }
    this.c = u.c; this.e = u.e; this.h = u.h; this.ha = u.ha; this.hb = u.hb;
  }
  legal() { return this.gen().filter(m => this.make(m) && (this.undo(), true)); }
  uci(m) { return sqName(from(m)) + sqName(to(m)) + (promo(m) ? ' pnbrq'[promo(m)] : ''); }
  parse(u) { return this.legal().find(m => this.uci(m) === u) || 0; }
  san(m) {
    const f = from(m), d = to(m), p = this.b[f] & 7; let s;
    if (flag(m) & 4) s = d > f ? 'O-O' : 'O-O-O';
    else {
      s = p === P ? '' : CH[p];
      if (p !== P && p !== K) {
        const o = this.legal().filter(x => x !== m && to(x) === d && this.b[from(x)] === this.b[f]).map(from);
        if (o.length) s += !o.some(x => (x & 7) === (f & 7)) ? sqName(f)[0] : !o.some(x => x >> 4 === f >> 4) ? sqName(f)[1] : sqName(f);
      }
      if (flag(m) & 1) s += (p === P ? sqName(f)[0] : '') + 'x';
      s += sqName(d) + (promo(m) ? '=' + CH[promo(m)] : '');
    }
    this.make(m); if (this.inCheck()) s += this.legal().length ? '+' : '#'; this.undo();
    return s;
  }
  reps() { let c = 1; for (let i = this.st.length - 2; i >= 0 && i >= this.st.length - this.h; i -= 2) if (this.st[i].ha === this.ha && this.st[i].hb === this.hb) c++; return c; }
  bare() { // too few pieces to mate
    let n = 0, bs = [];
    for (let s = 0; s < 120; s++) { if (s & 136) continue; const y = this.b[s] & 7; if (!y || y === K) continue; if (y === N) n++; else if (y === B) bs.push((s + (s >> 4)) & 1); else return false; }
    return n + bs.length < 2 || (!n && bs.every(x => x === bs[0]));
  }
  result() { // null while the game goes on
    if (!this.legal().length) return this.inCheck() ? { win: this.t ^ 1, why: 'checkmate' } : { win: -1, why: 'stalemate' };
    if (this.bare()) return { win: -1, why: 'not enough pieces to mate' };
    if (this.reps() >= 3) return { win: -1, why: 'same position three times' };
    if (this.h >= 100) return { win: -1, why: '50 moves without a capture or pawn move' };
    return null;
  }
}

/* ---- evaluation: material, piece squares (written from White's side, rank 8 first), pawns, king ---- */
const VAL = [0, 100, 320, 332, 500, 950, 0], VALE = [0, 125, 300, 325, 535, 960, 0];
const T = {
  1: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,5,22,22,0,0,0, 5,0,-5,2,2,-10,0,5, 5,10,10,-22,-22,10,10,5, 0,0,0,0,0,0,0,0],
  2: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,12,15,15,12,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-35,-30,-30,-30,-30,-35,-50],
  3: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,12,10,10,12,0,-10, -10,8,8,8,8,8,8,-10, -10,10,0,5,5,0,10,-10, -20,-10,-15,-10,-10,-15,-10,-20],
  4: [0,0,0,0,0,0,0,0, 5,15,15,15,15,15,15,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,5,10,10,5,0,0],
  5: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, -5,0,5,5,5,5,0,-5, -10,3,5,5,5,3,0,-10, -10,0,5,2,2,0,0,-10, -20,-10,-10,0,-5,-10,-10,-20],
  6: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-25,-25,-20,-20,-10, 15,15,-5,-15,-15,-5,15,15, 20,35,15,-5,0,8,35,20],
};
const KE = [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50];
const PE = [0, 5, 15, 28, 50, 85, 140, 0];
const MG = new Int16Array(16 * 128), EG = new Int16Array(16 * 128), PH = [0, 0, 1, 1, 2, 4, 0];
for (let y = 1; y < 7; y++) for (let s = 0; s < 120; s++) {
  if (s & 136) continue; const f = s & 7, r = s >> 4;
  for (const c of [0, 1]) { const i = (c ? r : 7 - r) * 8 + f, k = (y | c << 3) * 128 + s; MG[k] = VAL[y] + T[y][i]; EG[k] = VALE[y] + (y === K ? KE[i] : y === P ? 0 : T[y][i] >> 1); }
}
const PF = [new Int8Array(10), new Int8Array(10)], PMin = [new Int8Array(10), new Int8Array(10)];
function evaluate(g) {
  const b = g.b; let mg = 0, eg = 0, ph = 0; const bp = [0, 0], cnt = [0, 0], pw = [];
  PF[0].fill(0); PF[1].fill(0); PMin[0].fill(9); PMin[1].fill(9);
  for (let s = 0; s < 120; s++) {
    if (s & 136) { s += 7; continue; }
    const p = b[s]; if (!p) continue;
    const c = p >> 3, y = p & 7, sg = c ? -1 : 1;
    mg += sg * MG[p * 128 + s]; eg += sg * EG[p * 128 + s]; ph += PH[y];
    if (y === P) { const f = (s & 7) + 1, r = c ? 7 - (s >> 4) : s >> 4; PF[c][f]++; if (r < PMin[c][f]) PMin[c][f] = r; pw.push(s); }
    else if (y !== K) {
      cnt[c] += VAL[y]; if (y === B) bp[c]++;
      if (y !== N && y !== Q) { let n = 0; for (const o of DIR[y]) { let d = s + o; while (!(d & 136)) { n++; if (b[d]) break; d += o; } } mg += sg * (n - 6) * 3; eg += sg * (n - 6) * 3; }
      else if (y === Q) { let n = 0; for (const o of DIR[y]) { let d = s + o; while (!(d & 136) && !b[d]) { n++; d += o; } } mg += sg * (n - 10); eg += sg * (n - 10) * 2; }
    }
  }
  for (const s of pw) {
    const c = b[s] >> 3, o = c ^ 1, sg = c ? -1 : 1, f = (s & 7) + 1, r = c ? 7 - (s >> 4) : s >> 4;
    if (PF[c][f] > 1) { mg -= sg * 6; eg -= sg * 12; }
    if (!PF[c][f - 1] && !PF[c][f + 1]) { mg -= sg * 12; eg -= sg * 12; }
    // passed: no enemy pawn ahead on this or a neighbouring file (PMin holds the pawn nearest its own home)
    if (7 - PMin[o][f] <= r && 7 - PMin[o][f - 1] <= r && 7 - PMin[o][f + 1] <= r) { mg += sg * (PE[r] >> 1); eg += sg * PE[r]; }
  }
  for (const c of [0, 1]) {
    const sg = c ? -1 : 1, k = g.k[c], up = c ? -16 : 16;
    if (bp[c] > 1) { mg += sg * 28; eg += sg * 45; }
    let sh = 0; for (const o of [up - 1, up, up + 1]) { const x = k + o; if (!(x & 136)) { if (b[x] === (P | c << 3)) sh += 11; else if (!(x + up & 136) && b[x + up] === (P | c << 3)) sh += 5; if (!PF[c][(x & 7) + 1]) sh -= 10; } }
    mg += sg * sh;
    if (cnt[c] >= 480 && cnt[c ^ 1] === 0 && !PF[c ^ 1].some(Boolean)) { // drive a lone king to the edge
      const a = g.k[c ^ 1], fa = a & 7, ra = a >> 4, fb = k & 7, rb = k >> 4;
      eg += sg * (Math.max(3 - fa, fa - 4) * 22 + Math.max(3 - ra, ra - 4) * 22 + (14 - Math.abs(fa - fb) - Math.abs(ra - rb)) * 9);
    }
  }
  ph = Math.min(24, ph);
  const v = Math.round((mg * ph + eg * (24 - ph)) / 24);
  return (g.t ? -v : v) + 10;
}

/* ---- search ---- */
const MATE = 30000, SZ = 1 << 18;
const tk = new Int32Array(SZ), tm = new Int32Array(SZ), ts = new Int16Array(SZ), td = new Int8Array(SZ), tf = new Uint8Array(SZ), tk2 = new Int32Array(SZ);
const hist = new Int32Array(16 * 128), kill = new Int32Array(256);
let nodes = 0, stopAt = 0, stopped = false;
const mvv = (g, m) => (flag(m) & 1 ? 1e6 + VAL[g.b[to(m)] & 7 || 1] * 16 - (g.b[from(m)] & 7) : 0) + (promo(m) === Q ? 9e5 : 0);
function order(g, L, h, ply) {
  const s = L.map(m => m === h ? 1e9 : mvv(g, m) || (m === kill[ply * 2] ? 8e5 : m === kill[ply * 2 + 1] ? 7e5 : Math.min(6e5, hist[g.b[from(m)] * 128 + to(m)])));
  return i => { let b = i; for (let j = i + 1; j < L.length; j++) if (s[j] > s[b]) b = j; const m = L[b]; L[b] = L[i]; s[b] = s[i]; L[i] = m; return m; };
}
function qs(g, a, b, ply) {
  nodes++; if (!(nodes & 1023) && Date.now() > stopAt) stopped = true;
  if (stopped) return 0;
  const chk = ply < 60 && g.inCheck(); let best = -MATE + ply;
  if (!chk) { best = evaluate(g); if (best >= b) return best; if (best > a) a = best; }
  const base = best, L = g.gen(!chk), next = order(g, L, 0, 127);
  for (let i = 0; i < L.length; i++) {
    const m = next(i);
    if (!chk && !promo(m) && base + VAL[g.b[to(m)] & 7 || 1] + 180 < a) continue;
    if (!g.make(m)) continue;
    const v = -qs(g, -b, -a, ply + 1); g.undo();
    if (stopped) return 0;
    if (v > best) { best = v; if (v > a) { a = v; if (v >= b) break; } }
  }
  return best;
}
function search(g, d, a, b, ply, nul) {
  if (ply && (g.h >= 100 || g.reps() > 1 || g.bare())) return 0;
  const chk = g.inCheck(); if (chk) d++;
  if (d <= 0 || ply > 60) return qs(g, a, b, ply);
  nodes++; if (!(nodes & 1023) && Date.now() > stopAt) stopped = true;
  if (stopped) return 0;
  const ix = g.ha & (SZ - 1); let hm = 0;
  if (tk[ix] === g.ha && tk2[ix] === g.hb) {
    hm = tm[ix];
    if (ply && td[ix] >= d) { let v = ts[ix]; if (v > 29000) v -= ply; else if (v < -29000) v += ply; if (tf[ix] === 0 || (tf[ix] === 1 && v >= b) || (tf[ix] === 2 && v <= a)) return v; }
  }
  const pv = b - a > 1;
  if (!pv && !chk && nul && d >= 3 && Math.abs(b) < 29000 && evaluate(g) >= b) {
    let big = false; for (let s = 0; s < 120 && !big; s++) if (!(s & 136)) { const p = g.b[s]; if (p && p >> 3 === g.t && (p & 7) > P && (p & 7) < K) big = true; }
    if (big) {
      const e = g.e, ha = g.ha, hb = g.hb, h = g.h; if (e >= 0) { g.ha ^= ZE[e][0]; g.hb ^= ZE[e][1]; } g.e = -1; g.h = 0; g.t ^= 1; g.ha ^= ZS[0]; g.hb ^= ZS[1];
      const v = -search(g, d - 3 - (d > 6), -b, -b + 1, ply + 1, false);
      g.t ^= 1; g.e = e; g.ha = ha; g.hb = hb; g.h = h;
      if (stopped) return 0; if (v >= b) return v > 29000 ? b : v;
    }
  }
  const L = g.gen(), next = order(g, L, hm, ply), a0 = a; let best = -MATE, bm = 0, n = 0;
  for (let i = 0; i < L.length; i++) {
    const m = next(i), q = !(flag(m) & 1) && !promo(m), pc = g.b[from(m)];
    if (!g.make(m)) continue;
    n++; let v;
    if (n === 1) v = -search(g, d - 1, -b, -a, ply + 1, true);
    else {
      let r = q && d >= 3 && n > 3 && !chk ? (n > 10 ? 2 : 1) : 0;
      v = -search(g, d - 1 - r, -a - 1, -a, ply + 1, true);
      if (v > a && r) v = -search(g, d - 1, -a - 1, -a, ply + 1, true);
      if (v > a && v < b) v = -search(g, d - 1, -b, -a, ply + 1, true);
    }
    g.undo(); if (stopped) return 0;
    if (v > best) { best = v; bm = m; if (v > a) { a = v; if (v >= b) { if (q) { if (kill[ply * 2] !== m) { kill[ply * 2 + 1] = kill[ply * 2]; kill[ply * 2] = m; } hist[pc * 128 + to(m)] += d * d; } break; } } }
  }
  if (!n) return chk ? -MATE + ply : 0;
  tk[ix] = g.ha; tk2[ix] = g.hb; tm[ix] = bm; td[ix] = d; ts[ix] = best > 29000 ? best + ply : best < -29000 ? best - ply : best; tf[ix] = best >= b ? 1 : best <= a0 ? 2 : 0;
  return best;
}
function pvLine(g, first, n) {
  const o = [], made = []; let m = first;
  while (m && o.length < n) { if (!g.legal().includes(m)) break; o.push(g.san(m)); g.make(m); made.push(m); const ix = g.ha & (SZ - 1); m = tk[ix] === g.ha && tk2[ix] === g.hb ? tm[ix] : 0; }
  made.forEach(() => g.undo()); return o;
}
/** Best move. Score is in centipawns for the side to move; mate is +/-(30000 - plies). */
function think(g, { ms = 1000, depth = 30 } = {}) {
  hist.fill(0); kill.fill(0); nodes = 0; stopped = false; stopAt = Date.now() + ms;
  const L = g.legal(); if (!L.length) return null;
  let out = { move: L[0], score: 0, depth: 0 };
  for (let d = 1; d <= depth; d++) {
    const v = search(g, d, -MATE, MATE, 0, false);
    const ix = g.ha & (SZ - 1);
    if (stopped) break;
    const m = tk[ix] === g.ha && tk2[ix] === g.hb && L.includes(tm[ix]) ? tm[ix] : out.move;
    out = { move: m, score: v, depth: d };
    if (Math.abs(v) > 29000 && MATE - Math.abs(v) <= d) break;
    if (Date.now() - (stopAt - ms) > ms * 0.55) break;
  }
  out.uci = g.uci(out.move); out.san = g.san(out.move); out.pv = pvLine(g, out.move, 6); out.nodes = nodes;
  return out;
}
/** Score every legal move to a fixed depth: used by the weaker bots. */
function scoreAll(g, depth) {
  stopped = false; stopAt = Date.now() + 4000; nodes = 0;
  return g.legal().map(m => { g.make(m); const v = g.result() ? (g.inCheck() ? MATE - 1 : 0) : -search(g, depth - 1, -MATE, MATE, 1, false); g.undo(); return { m, v }; });
}

/* ---- bots: noise = how blurred their judgement is, slip = chance of not looking at a reply ---- */
const BOTS = [
  { id: 'pip', name: 'Pip', elo: 300, line: 'Just learned the rules. Leaves pieces hanging.', depth: 1, noise: 170, slip: .45 },
  { id: 'mo', name: 'Mo', elo: 600, line: 'Loves grabbing pieces and forgets to look behind.', depth: 1, noise: 80, slip: .16, grab: 60 },
  { id: 'tilly', name: 'Tilly', elo: 900, line: 'Sees your next move, but not the one after it.', depth: 2, noise: 60, slip: .07 },
  { id: 'rook', name: 'Rocco', elo: 1200, line: 'All attack. Gives checks and hunts your king.', depth: 3, noise: 45, slip: .03, check: 45 },
  { id: 'vera', name: 'Vera', elo: 1500, line: 'Patient and tidy. Punishes loose pieces.', depth: 4, noise: 18, slip: 0 },
  { id: 'atlas', name: 'Atlas', elo: 2100, line: 'The full engine. Rarely misses a tactic.', ms: 1200 },
];
function botMove(g, bot, rand = Math.random) {
  if (bot.ms) return g.st.length < 6 && !bot.exact ? varied(g, think(g, { ms: bot.ms }), rand) : think(g, { ms: bot.ms }).move;
  const slip = rand() < bot.slip, L = scoreAll(g, slip ? 1 : bot.depth);
  if (slip) for (const x of L) { g.make(x.m); x.v = -evaluate(g); g.undo(); } // never checks the reply
  const gauss = () => (rand() + rand() + rand() - 1.5) * 1.6;
  let best = null, bv = -1e9;
  for (const x of L) {
    let v = Math.max(-2500, Math.min(x.v, 25000)) + gauss() * bot.noise;
    if (bot.grab && flag(x.m) & 1) v += bot.grab;
    if (bot.check) { g.make(x.m); if (g.inCheck()) v += bot.check; g.undo(); }
    if (v > bv) { bv = v; best = x.m; }
  }
  return best;
}
function varied(g, best, rand) { // small variety in the first moves
  const L = scoreAll(g, 4).sort((a, b) => b.v - a.v).filter((x, i, a) => a[0].v - x.v < 25);
  return L.length ? L[Math.floor(rand() * Math.min(4, L.length))].m : best.move;
}
/** Exhaustive check that the side to move can force mate within n moves. */
function forcedMate(g, n) {
  for (const m of g.gen()) {
    if (!g.make(m)) continue;
    const L = g.legal(); let ok = L.length ? n > 1 : g.inCheck();
    if (L.length) for (const r of L) { if (!ok) break; g.make(r); ok = forcedMate(g, n - 1); g.undo(); }
    g.undo(); if (ok) return true;
  }
  return false;
}
function handle(d) {
  const g = new Position(d.fen); for (const u of d.moves || []) g.make(g.parse(u));
  if (d.type === 'bot') { const m = botMove(g, d.bot); return { uci: g.uci(m) }; }
  const r = think(g, { ms: d.ms, depth: d.depth }); return r && { uci: r.uci, san: r.san, score: r.score, pv: r.pv, depth: r.depth };
}
const Chess = { Position, START, BOTS, MATE, from, to, promo, flag, sqName, sqNum, think, botMove, scoreAll, evaluate, forcedMate, handle, VAL };
if (typeof module !== 'undefined' && module.exports) module.exports = Chess; else root.Chess = Chess;
if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) root.onmessage = e => root.postMessage({ id: e.data.id, res: handle(e.data) });
})(typeof self !== 'undefined' ? self : globalThis);
