/* Dilia Scan engine: finds the page in a photo, flattens it and cleans it. Plain arithmetic on pixels, no network, no document code.
   Runs in a worker (assets/scan-worker.js) and in Node for the tests (dev/tests/test-scancore.js). Images are {data: RGBA bytes, w, h}; a quad is [tl, tr, br, bl], each [x, y] in pixels. */
(function (root) {
'use strict';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/* ---------- small pictures ---------- */
function shrink(img, W, H, box) {                       // area average; box = part of the photo, may reach outside it (edge pixels repeat)
  const { data, w, h } = img, [bx, by, bw, bh] = box || [0, 0, w, h], out = new Uint8ClampedArray(W * H * 4), sx = bw / W, sy = bh / H;
  const nx = Math.max(1, Math.min(6, Math.round(sx))), ny = Math.max(1, Math.min(6, Math.round(sy))), n = nx * ny, X = new Int32Array(W * nx);
  for (let x = 0; x < W; x++) for (let i = 0; i < nx; i++) X[x * nx + i] = clamp(Math.floor(bx + (x + (i + .5) / nx) * sx), 0, w - 1) * 4;
  for (let y = 0, o = 0; y < H; y++) {
    const rows = []; for (let j = 0; j < ny; j++) rows.push(clamp(Math.floor(by + (y + (j + .5) / ny) * sy), 0, h - 1) * w * 4);
    for (let x = 0; x < W; x++, o += 4) {
      let r = 0, g = 0, b = 0;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const p = rows[j] + X[x * nx + i]; r += data[p]; g += data[p + 1]; b += data[p + 2]; }
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
    }
  }
  return { data: out, w: W, h: H };
}
const fit = (img, side) => { const k = Math.min(1, side / Math.max(img.w, img.h)); return k === 1 ? img : shrink(img, Math.max(1, Math.round(img.w * k)), Math.max(1, Math.round(img.h * k))); };

/* ---------- geometry ---------- */
const area = q => { let a = 0; for (let i = 0; i < 4; i++) { const p = q[i], n = q[(i + 1) % 4]; a += p[0] * n[1] - n[0] * p[1]; } return a / 2; };
function convex(q) { let s = 0; for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4], z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (Math.abs(z) < 1e-6) return false; if (!s) s = Math.sign(z); else if (Math.sign(z) !== s) return false; } return true; }
function order(p) {                                     // any four points -> tl, tr, br, bl as seen in the photo
  const cx = (p[0][0] + p[1][0] + p[2][0] + p[3][0]) / 4, cy = (p[0][1] + p[1][1] + p[2][1] + p[3][1]) / 4;
  const a = p.slice().sort((m, n) => Math.atan2(m[1] - cy, m[0] - cx) - Math.atan2(n[1] - cy, n[0] - cx)); let k = 0, best = 1e9;
  for (let i = 0; i < 4; i++) { const v = a[i][0] + a[i][1]; if (v < best) { best = v; k = i; } }
  return [a[k], a[(k + 1) % 4], a[(k + 2) % 4], a[(k + 3) % 4]];
}
function cross(l, m) { const d = l[0] * m[1] - m[0] * l[1]; return Math.abs(d) < 1e-9 ? null : [(l[1] * m[2] - m[1] * l[2]) / d, (m[0] * l[2] - l[0] * m[2]) / d]; }
const line = (p, q) => { const a = q[1] - p[1], b = p[0] - q[0], n = Math.hypot(a, b) || 1; return [a / n, b / n, -(a * p[0] + b * p[1]) / n]; };
const scaleQ = (q, k) => q.map(p => [p[0] * k, p[1] * k]);

const P = { floor: .02, pull: .35, band: .045, outer: .3, go: .075, rel: .45, over: 1.4 };
/* ---------- where exactly is the side? ----------
   Along one side of a rough quad, look across the side at many places and find the straight line where the colour changes in the same way all along.
   Text lines change colour in both directions, a paper edge always from paper to table, so adding the changes as vectors makes the paper edge win. */
function snapSide(im, p, q, B, step, sides) {
  const len = dist(p, q); if (len < 8) return null;
  const ux = (q[0] - p[0]) / len, uy = (q[1] - p[1]) / len, nx = -uy, ny = ux, M = clamp(Math.round(len / 5), 24, 96), T = Math.round(B / step), N = 2 * T + 1, R = 9;
  const { data, w, h } = im, prof = new Float32Array((N + 2 * R) * 3), G = new Float32Array(M * N * 3), OK = new Uint8Array(M * N);
  for (let i = 0; i < M; i++) {
    const s = len * (.03 + .94 * (i + .5) / M), x0 = p[0] + ux * s, y0 = p[1] + uy * s; let lastOk = -1;
    for (let t = 0; t < N + 2 * R; t++) {
      const d = (t - R - T) * step; let r = 0, g = 0, b = 0, c = 0;
      for (let e = -1; e <= 1; e++) { const x = Math.round(x0 + nx * d + ux * e * 1.6), y = Math.round(y0 + ny * d + uy * e * 1.6); if (x < 0 || y < 0 || x >= w || y >= h) continue; const k = (y * w + x) * 4; r += data[k]; g += data[k + 1]; b += data[k + 2]; c++; }
      if (c) { prof[t * 3] = r / c; prof[t * 3 + 1] = g / c; prof[t * 3 + 2] = b / c; } else prof[t * 3] = -1;
    }
    for (let t = 0; t < N; t++) {
      const m = t + R, o = (i * N + t) * 3; let ok = 1, lum = 0; const g = [0, 0, 0];
      for (let c = 0; c < 3; c++) {
        let a = 0, z = 0, A = 0, Z = 0;
        for (let e = 1; e <= 4; e++) { if (prof[(m - e) * 3] < 0 || prof[(m + e) * 3] < 0) { ok = 0; break; } a += prof[(m - e) * 3 + c]; z += prof[(m + e) * 3 + c]; }
        if (!ok) break;
        for (let e = 5; e <= R; e++) { A += prof[(m - e) * 3] < 0 ? a / 4 : prof[(m - e) * 3 + c]; Z += prof[(m + e) * 3] < 0 ? z / 4 : prof[(m + e) * 3 + c]; }
        const near = (z - a) / 4, far = (Z - A) / (R - 4); lum += a + z;
        g[c] = near * far <= 0 ? near * .25 : Math.abs(far) < Math.abs(near) ? near * .25 + far * .75 : near;                              // a thin line changes back a few pixels later, an edge does not
      }
      if (!ok) continue;
      lum = Math.max(24, lum / 24); const v = Math.hypot(g[0], g[1], g[2]) / lum, k = (v > .28 ? .28 / v : 1) / lum; OK[i * N + t] = 1;      // relative change, capped so one black object cannot win
      G[o] = g[0] * k; G[o + 1] = g[1] * k; G[o + 2] = g[2] * k;
    }
  }
  let best = null, lit = null; const stepUV = Math.max(1, Math.round(T / 26));
  const test = (u, v) => {
    let a = 0, b = 0, c = 0, n = 0, sq = 0;
    for (let i = 0; i < M; i++) { const t = Math.round(u + (v - u) * (i + .5) / M); if (t < 0 || t >= N) return; const k = i * N + t; if (OK[k]) { const x = G[k * 3], y = G[k * 3 + 1], z = G[k * 3 + 2]; a += x; b += y; c += z; sq += x * x + y * y + z * z; n++; } }
    if (n < M * .4) return;
    const m = Math.hypot(a, b, c) / n, sd = Math.sqrt(Math.max(0, sq / n - m * m)), far = (Math.abs(u - T) + Math.abs(v - T)) / (2 * T);
    const s = m / (m + sd + P.floor) * (.35 + n / M * .65) * (1 - P.pull * far * far);                                                   // even all along = paper; strong here and nothing there = text
    if (!best || s > best.s) best = { s, u, v, dir: [a / M, b / M, c / M], n: n / M };
    if (a + b + c > 0 && (!lit || s > lit.s)) lit = { s, u, v, dir: [a / M, b / M, c / M], n: n / M };      // lighter inside than outside
  };
  for (let u = 0; u < N; u += stepUV) for (let v = 0; v < N; v += stepUV) test(u, v);
  if (!best) return null;
  if (stepUV > 1) for (const { u, v } of [best, lit].filter(Boolean)) for (let a = -stepUV; a <= stepUV; a++) for (let b = -stepUV; b <= stepUV; b++) test(u + a, v + b);
  const share = c => { const m = Math.hypot(...c.dir) || 1, d = c.dir.map(x => x / m); let k = 0; for (let i = 0; i < M; i++) { const t = Math.round(c.u + (c.v - c.u) * (i + .5) / M); let g = 0; for (let e = -1; e <= 1; e++) { const tt = t + e; if (tt < 0 || tt >= N) continue; const o = (i * N + tt) * 3; g = Math.max(g, G[o] * d[0] + G[o + 1] * d[1] + G[o + 2] * d[2]); } if (g > .035) k++; } return k / M; };   // share of the side that really shows this edge
  // the line found is darker inside (a text block or a picture) and further out lies an even, lighter edge: that one is the paper
  if (lit && best.dir[0] + best.dir[1] + best.dir[2] < 0 && lit.u < best.u && lit.v < best.v && lit.s > best.s * P.outer && share(lit) > .7) best = lit;
  const at = (s, t) => [p[0] + ux * s + nx * (t - T) * step, p[1] + uy * s + ny * (t - T) * step];
  const off = s => best.u + (best.v - best.u) * ((s / len - .03) / .94);
  return { p: at(0, off(0)), q: at(len, off(len)), s: best.s, agree: share(best), dir: best.dir, seen: best.n };
}
const good = r => r ? r.s * r.agree : 0;
function snap(im, q, frac, step) {
  const mean = (dist(q[0], q[1]) + dist(q[1], q[2]) + dist(q[2], q[3]) + dist(q[3], q[0])) / 4, S = []; let B = Math.max(8 * step, mean * frac), used = B;
  for (let i = 0; i < 4; i++) S.push(snapSide(im, q[i], q[(i + 1) % 4], B, step));
  const build = () => {
    const L = S.map((r, i) => r && r.agree > .3 ? line(r.p, r.q) : line(q[i], q[(i + 1) % 4])), out = [];
    for (let i = 0; i < 4; i++) { const c = cross(L[(i + 3) % 4], L[i]); if (!c) return null; out.push(c); }
    return convex(out) && !out.some((p, i) => dist(p, q[i]) > used * 3.2) ? out : null;
  };
  // a side that shows no clear edge gets a wider search, starting from where its neighbours ended
  if (frac < .12 && S.some(r => !r || r.agree < .6)) {
    const o = build() || q; used = mean * .2;
    for (let i = 0; i < 4; i++) if (!S[i] || S[i].agree < .6) { const r = snapSide(im, o[i], o[(i + 1) % 4], used, Math.max(step, used / 60)); if (r && good(r) > good(S[i]) * 1.15) S[i] = r; }
  }
  // the paper runs out of the photo: then the border of the photo is the side
  const near = Math.max(im.w, im.h) * .05, e = [p => p[1], p => im.w - 1 - p[0], p => im.h - 1 - p[1], p => p[0]];
  if (frac < .12) for (let i = 0; i < 4; i++) if (!S[i] || S[i].agree < .6) { const a = q[i], b = q[(i + 1) % 4], k = e.findIndex(f => f(a) < near && f(b) < near); if (k >= 0) { const W = im.w - 1, H = im.h - 1, L = [[[0, 0], [W, 0]], [[W, 0], [W, H]], [[W, H], [0, H]], [[0, H], [0, 0]]][k]; S[i] = { p: L[0], q: L[1], s: .4, agree: .75, border: 1 }; } }
  const out = build(); if (!out) return null;
  const v = S.map(good), lo = Math.min(...v);
  return { q: out, agree: S.map(r => r ? r.agree : 0), s: S.map(r => r ? r.s : 0), score: (v[0] + v[1] + v[2] + v[3]) / 4 * .5 + lo * .5, border: S.map(r => r && r.border ? 1 : 0) };
}

/* ---------- a second opinion from straight lines ----------
   The model below can be fooled (a keyboard next to the paper). This part knows nothing about documents: it collects the strongest straight lines of the photo, builds four-sided shapes from them and keeps those whose sides are really there. */
function shapes(sm, want) {
  const im = fit(sm, 420), { data, w, h } = im, k = w / sm.w, n = w * h, mag = new Float32Array(n), ang = new Float32Array(n);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    let best = 0, gx = 0, gy = 0, lum = 0; const o = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) { const v = (a, b) => data[o + (b * w + a) * 4 + c], X = (v(1, 0) + v(2, 0) - v(-1, 0) - v(-2, 0)) * 2 + v(1, 1) + v(1, -1) - v(-1, 1) - v(-1, -1), Y = (v(0, 1) + v(0, 2) - v(0, -1) - v(0, -2)) * 2 + v(1, 1) + v(-1, 1) - v(1, -1) - v(-1, -1), m = X * X + Y * Y; lum += data[o + c]; if (m > best) { best = m; gx = X; gy = Y; } }
    const m = Math.sqrt(best) / 6 / Math.max(40, lum / 3); if (m > .035) { mag[y * w + x] = Math.min(.25, m); ang[y * w + x] = Math.atan2(gy, gx); }
  }
  const A = 180, D = Math.ceil(Math.hypot(w, h)), acc = new Float32Array(A * (2 * D + 1)), cs = [], sn = []; for (let a = 0; a < A; a++) { cs.push(Math.cos(a * Math.PI / A)); sn.push(Math.sin(a * Math.PI / A)); }
  for (let y = 2, i; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { i = y * w + x; if (!mag[i]) continue; const a0 = Math.round(ang[i] * A / Math.PI), v = Math.sqrt(mag[i]); for (let e = -3; e <= 3; e++) { const a = ((a0 + e) % A + A) % A; acc[a * (2 * D + 1) + Math.round(x * cs[a] + y * sn[a]) + D] += v; } }
  const L = [], W2 = 2 * D + 1; for (let t = 0; t < 30; t++) { let b = 0, bi = 0; for (let i = 0; i < acc.length; i++) if (acc[i] > b) { b = acc[i]; bi = i; } if (b < Math.min(w, h) * .05) break; const a = bi / W2 | 0, r = bi % W2 - D; L.push([cs[a], sn[a], -r, a]); for (let e = -4; e <= 4; e++) { const q = a + e, f = q < 0 || q >= A ? -1 : 1, aa = (q + A) % A; for (let d = -4; d <= 4; d++) { const c = f * r + d + D; if (c >= 0 && c < W2) acc[aa * W2 + c] = 0; } } }
  for (const [a, b, c, g] of [[0, 1, -1, 90], [0, 1, -(h - 2), 90], [1, 0, -1, 0], [1, 0, -(w - 2), 0]]) L.push([a, b, c, g, 1]);     // the borders of the photo, for a paper that runs out of it
  const turn = (a, b) => { const d = Math.abs(a - b) % A; return Math.min(d, A - d); };
  const seen = (l, p, q) => {                          // part of this side where the photo really changes across it
    if (l[4]) return .62; const len = dist(p, q), m = Math.max(12, Math.min(70, len / 4 | 0)); let hit = 0, tot = 0;
    for (let i = 0; i < m; i++) { const s = (i + .5) / m, x = p[0] + (q[0] - p[0]) * s, y = p[1] + (q[1] - p[1]) * s; if (x < 2 || y < 2 || x > w - 3 || y > h - 3) continue; tot++; for (let e = -2; e <= 2; e++) { const j = Math.round(y + l[1] * e) * w + Math.round(x + l[0] * e); if (mag[j] && turn(ang[j] * A / Math.PI + A * 2, l[3]) < 12) { hit++; break; } } }
    return tot < m * .5 ? 0 : hit / tot;
  };
  const pairs = []; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (turn(L[i][3], L[j][3]) < 28 && !(L[i][4] && L[j][4])) pairs.push([i, j]);
  const out = [];
  for (let a = 0; a < pairs.length; a++) for (let b = a + 1; b < pairs.length; b++) {
    const [i, j] = pairs[a], [m, o] = pairs[b]; if (i === m || i === o || j === m || j === o || turn(L[i][3], L[m][3]) < 50 || turn(L[j][3], L[o][3]) < 50 || (L[i][4] || 0) + (L[j][4] || 0) + (L[m][4] || 0) + (L[o][4] || 0) > 2) continue;
    const c = [cross(L[i], L[m]), cross(L[m], L[j]), cross(L[j], L[o]), cross(L[o], L[i])]; if (c.some(p => !p || p[0] < -w * .15 || p[1] < -h * .15 || p[0] > w * 1.15 || p[1] > h * 1.15)) continue;
    const sz = Math.abs(area(c)) / n; if (sz < .06 || !convex(c)) continue; const e = [dist(c[0], c[1]), dist(c[1], c[2]), dist(c[2], c[3]), dist(c[3], c[0])]; if (Math.min(...e) < Math.min(w, h) * .14 || Math.max(e[0], e[2]) > Math.min(e[0], e[2]) * 1.9 || Math.max(e[1], e[3]) > Math.min(e[1], e[3]) * 1.9) continue;
    const v1 = seen(L[m], c[0], c[1]); if (v1 < .45) continue; const v2 = seen(L[j], c[1], c[2]); if (v2 < .45) continue; const v3 = seen(L[o], c[2], c[3]); if (v3 < .45) continue; const v4 = seen(L[i], c[3], c[0]); if (v4 < .45) continue;
    out.push({ v: (v1 + v2 + v3 + v4) / 4 * .5 + Math.min(v1, v2, v3, v4) * .5 + .18 * Math.sqrt(sz), q: order(c) });
  }
  out.sort((a, b) => b.v - a.v); const keep = []; for (const c of out) { if (keep.length >= want) break; if (!keep.some(x => x.q.every((p, i) => dist(p, c.q[i]) < 9))) keep.push(c); }
  return keep.map(c => scaleQ(c.q, 1 / k));
}
/* Where does the paper end? If, beyond a side, both neighbouring sides go on in the same line, that side was only a line on the paper (a table, a dark header or footer). Go on to the last edge that closes it, or to the border of the photo. */
function grow(im, r) {
  const W = im.w - 1, H = im.h - 1, border = (r.border || [0, 0, 0, 0]).slice(), inside = p => p[0] > 1 && p[1] > 1 && p[0] < W - 1 && p[1] < H - 1; let q = r.q.map(p => [...p]), changed = false;
  for (const i of [0, 1, 2, 3]) {
    if (border[i]) continue;
    const a = q[i], b = q[(i + 1) % 4], z = q[(i + 3) % 4], c = q[(i + 2) % 4], la = dist(a, z), lb = dist(b, c), base = dist(a, b), S = Math.max(6, base * .025);
    const inner = (p, e, nx, ny, o) => { let v = 0, n = 0; for (let s = 0; s < 24; s++) { const x = Math.round(p[0] + (e[0] - p[0]) * s / 24 + nx * ((o || 0) + 5)), y = Math.round(p[1] + (e[1] - p[1]) * s / 24 + ny * ((o || 0) + 5)); if (x < 0 || y < 0 || x > W || y > H) continue; const k = (y * im.w + x) * 4; v += im.data[k] + im.data[k + 1] + im.data[k + 2]; n++; } return n ? v / n : 0; };      // how light it is just inside a side
    // walk along both neighbours in short steps and look whether their edge is still there, with the same change of colour as on the known part
    const walk = (from, to, side) => { const L = dist(from, to), ux = (to[0] - from[0]) / L, uy = (to[1] - from[1]) / L, ok = []; const know = side === 0 ? snapSide(im, from, to, 3, 1) : snapSide(im, to, from, 3, 1); if (!know) return ok; const m = Math.hypot(...know.dir) || 1, d = know.dir.map(v => v / m);
      const nx = side === 0 ? -uy : uy, ny = side === 0 ? ux : -ux, Q = 10; let off = 0; const paper = inner(from, to, nx, ny);
      for (let k = 0; k < 90; k++) { const p = [to[0] + ux * S * (k + .15), to[1] + uy * S * (k + .15)], e = [p[0] + ux * S * 1.7, p[1] + uy * S * 1.7]; if (!inside(p) || !inside(e)) break; let top = 0, topO = off; const dark = inner(p, e, nx, ny, off) < paper * .55;
        for (let o = off - 2; o <= off + 2; o += .5) { let vx = 0, vy = 0, vz = 0, sq = 0; for (let s = 0; s < Q; s++) { const x = p[0] + (e[0] - p[0]) * s / Q, y = p[1] + (e[1] - p[1]) * s / Q; let lum = 0; const v = [0, 0, 0]; for (let n = 1; n <= 4; n++) { const X1 = Math.round(x + nx * (o - n)), Y1 = Math.round(y + ny * (o - n)), X2 = Math.round(x + nx * (o + n)), Y2 = Math.round(y + ny * (o + n)); if (X1 < 0 || X2 < 0 || Y1 < 0 || Y2 < 0 || X1 > W || X2 > W || Y1 > H || Y2 > H) continue; const A = (Y1 * im.w + X1) * 4, B = (Y2 * im.w + X2) * 4; for (let t = 0; t < 3; t++) { const u = im.data[A + t], w = im.data[B + t]; v[t] += (w - u) / 4; lum += u + w; } } const c = 1 / Math.max(30, lum / 24); let m = Math.hypot(...v) * c; m = m > .3 ? .3 / m : 1; vx += v[0] * c * m; vy += v[1] * c * m; vz += v[2] * c * m; sq += (Math.hypot(...v) * c * m) ** 2; }
          const m = Math.hypot(vx, vy, vz) / Q, sd = Math.sqrt(Math.max(0, sq / Q - m * m)), g = m * m / (m + sd * .8 + 1e-6); if (g > top) { top = g; topO = o; } }
        if (top > Math.max(P.go, Math.min(.28, m) * P.rel)) { off = topO; ok.push(dark ? .9 : 1); } else ok.push(0); }
      return ok; };
    const A = walk(z, a, 0), B = walk(c, b, 1), far = Math.min(A.length, B.length); if (api.trace) api.trace(i, A.join(''), B.join('')); let reach = 0, sum = 0, miss = 0, run = -1;
    for (let k = 0; k < far; k++) { const v = Math.min(A[k], B[k]); sum += v; if (v === .9) { if (run < 0) run = k; } else if (v === 1) run = -1; if (run >= 0 && (k - run) * S > la * .16) break; if (v < .5) { if (++miss > 2) break; } else { miss = 0; if (sum / (k + 1) > .8) reach = k + 1; } }
    if (run >= 0) reach = Math.min(reach, run);                                                                                           // the last stretch is dark inside: a printed band or somebody else's keys, decided below
    const len = reach * S; if (len < Math.max(8, (la + lb) * .012)) continue;
    const at = t => [[a[0] + (a[0] - z[0]) / la * t, a[1] + (a[1] - z[1]) / la * t], [b[0] + (b[0] - c[0]) / lb * t, b[1] + (b[1] - c[1]) / lb * t]];
    let end = null; for (let t = len + S * 1.5; t > Math.max(S * .8, len - S * 3); t -= S * .5) { const [p, o] = at(t), e = snapSide(im, p, o, Math.max(5, S * .8), 1); if (!e || e.agree < .75 || e.seen < .7) continue; const d1 = dist(a, e.p), d2 = dist(b, e.q); if (d1 < S * .6 || d2 < S * .6) continue; end = { p: e.p, q: e.q, b: 0 }; break; }
    // the sides reach the border of the photo and nothing closes them before it: the paper runs out of the photo
    const toEdge = reach >= 4 && reach >= far - 2; if (toEdge && (!end || dist(a, end.p) < len - S * 1.5)) { let t = len; while (t < len + 200 && (inside(at(t)[0]) || inside(at(t)[1]))) t += 2; const [p, o] = at(t), hor = Math.abs(o[0] - p[0]) > Math.abs(o[1] - p[1]), mid = [(p[0] + o[0]) / 2, (p[1] + o[1]) / 2]; const l = hor ? line([0, mid[1] < im.h / 2 ? 0 : H], [W, mid[1] < im.h / 2 ? 0 : H]) : line([mid[0] < im.w / 2 ? 0 : W, 0], [mid[0] < im.w / 2 ? 0 : W, H]), x = cross(l, line(z, a)), y = cross(l, line(c, b)); if (x && y) end = { p: x, q: y, b: 1 }; }
    if (end) { const n = q.map(p => [...p]); n[i] = end.p; n[(i + 1) % 4] = end.q; if (convex(n)) { q = n; border[i] = end.b; changed = true; } }
  }
  // a dark band right behind a side (a printed header or footer) that ends where the paper ends, left and right
  for (const i of [0, 1, 2, 3]) {
    if (border[i]) continue; const a = q[i], b = q[(i + 1) % 4], z = q[(i + 3) % 4], c = q[(i + 2) % 4], la = dist(a, z), lb = dist(b, c), lum = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x > W || y > H) return -1; const k = (y * im.w + x) * 4; return im.data[k] + im.data[k + 1] + im.data[k + 2]; };
    const row = t => { const p = [a[0] + (a[0] - z[0]) / la * t, a[1] + (a[1] - z[1]) / la * t], o = [b[0] + (b[0] - c[0]) / lb * t, b[1] + (b[1] - c[1]) / lb * t]; return f => lum(p[0] + (o[0] - p[0]) * f, p[1] + (o[1] - p[1]) * f); }, med = (g, u, v) => { const r = []; for (let f = u; f <= v; f += (v - u) / 24) { const l = g(f); if (l >= 0) r.push(l); } r.sort((x, y) => x - y); return r.length > 8 ? r[r.length >> 1] : -1; };
    const paper = med(row(-la * .03), .1, .9), lim = paper * .52; let first = -1, last = -1, rows = 0; const lit = [0, 0, 0, 0], cnt = [1, 1, 1, 1];
    // separate dark things (keys) show several light gaps that run right through; a printed band has none, its letters are small
    const split = t => { const R = [0, 2, 4, 6].map(e => row(t + e)); let runs = 0, len = 0; for (let k = 0; k <= 130; k++) { const f = .02 + .96 * k / 130, on = k < 130 && R.every(g => g(f) > lim); if (on) len++; else { if (len >= 2) runs++; len = 0; } } return runs >= 3; };
    for (let t = 1; t < la * .2; t++) { const g = row(t), l = [.08, .22, .36, .5, .64, .78].map(f => med(g, f, f + .14)), d = l.filter(v => v >= 0 && v < lim).length, known = l.filter(v => v >= 0).length; if (known < 4) break; if (d >= known * .8 && !split(t)) { if (first < 0) first = t; last = t; rows++; for (let e = 0; e < 14; e++) { const f = .012 + e * .0065; [g(-f - .012), g(f), g(1 + f + .012), g(1 - f)].forEach((l, j) => { if (l >= 0) { cnt[j]++; if (l > lim * 1.15) lit[j]++; } }); } } else if (first < 0 ? t > Math.max(6, la * .02) : t - last > 2) break; }
    if (api.trace) api.trace('band', i, first, last, (la * .18).toFixed(0), lit.map((v, j) => (v / cnt[j]).toFixed(2)).join());
    if (first < 0 || last - first < la * .02 || last > la * .18 ) continue;
    // solid inside, lighter or broken up outside (the gaps between keys): that is where the paper ends
    const e1 = lit[0] / cnt[0] - lit[1] / cnt[1], e2 = lit[2] / cnt[2] - lit[3] / cnt[3]; if (lit[1] / cnt[1] > .2 || lit[3] / cnt[3] > .2 || Math.max(e1, e2) < .12 || Math.min(e1, e2) < -.05) continue;
    const p = [a[0] + (a[0] - z[0]) / la * last, a[1] + (a[1] - z[1]) / la * last], o = [b[0] + (b[0] - c[0]) / lb * last, b[1] + (b[1] - c[1]) / lb * last], e = snapSide(im, p, o, Math.max(5, la * .02), 1), n = q.map(v => [...v]); n[i] = e && e.agree > .6 ? e.p : p; n[(i + 1) % 4] = e && e.agree > .6 ? e.q : o; if (convex(n)) { q = n; changed = true; }
  }
  return changed ? { q, border } : null;
}

/* A side that lies close to the border of the photo, with the same paper on both sides of it, is no side: the paper runs out of the photo there. Move it to the border. The lightest point on each side is compared, so a line of text does not look like an edge. */
function toBorder(im, q, agree) {
  const W = im.w, H = im.h, near = Math.min(W, H) * .055, on = [0, 0, 0, 0], B = [p => p[1], p => W - p[0], p => H - p[1], p => p[0]], L = [[[0, 0], [W, 0]], [[W, 0], [W, H]], [[W, H], [0, H]], [[0, H], [0, 0]]]; let out = q;
  const px = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return null; const k = (y * W + x) * 4; return [im.data[k], im.data[k + 1], im.data[k + 2]]; };
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], e = B.findIndex(f => f(a) < near && f(b) < near); if (e < 0) continue; const len = dist(a, b), nx = (b[1] - a[1]) / len, ny = -(b[0] - a[0]) / len, d = []; let far = 0;
    for (let s = 0; s < 60; s++) { const t = .06 + .88 * s / 59, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, gap = B[e]([x, y]); far = Math.max(far, gap); if (gap < 4) continue; const best = sg => { let v = null, m = -1; for (let r = 3; r <= 15; r++) { const c = px(x + nx * r * sg, y + ny * r * sg); if (c && c[0] + c[1] + c[2] > m) { m = c[0] + c[1] + c[2]; v = c; } } return v; }, u = best(1), v = best(-1); if (u && v) d.push((Math.abs(u[0] - v[0]) + Math.abs(u[1] - v[1]) + Math.abs(u[2] - v[2])) / Math.max(60, u[0] + u[1] + u[2], v[0] + v[1] + v[2])); }
    d.sort((x, y) => x - y); if (api.trace) api.trace('border', i, e, far.toFixed(0), d.length, d.length && d[d.length * .7 | 0].toFixed(3)); if (far > 3 && (agree && agree[i] > .9 || d.length < 12 || d[d.length * .7 | 0] > .08)) continue;
    const l = line(...L[e]), x = cross(l, line(q[(i + 3) % 4], a)), y = cross(l, line(q[(i + 2) % 4], b)); if (!x || !y) continue; const n = out.map(p => [...p]); n[i] = x; n[(i + 1) % 4] = y; if (convex(n)) { out = n; on[i] = 1; }
  }
  return on.some(Boolean) ? { q: out, on } : null;
}

/* ---------- find the page ----------
   net(rgba224) is the small corner model (DocCornerNet, MIT). It looks at the whole photo, then closer, then mirrored; every answer is measured on the photo itself and the best measured one wins. */
const SIDE = 900;
function find(img, net) {
  const sm = fit(img, SIDE), k = sm.w / img.w, W = sm.w, H = sm.h, full = [0, 0, W, H], tried = [];
  const look = (box, mirror) => {
    const t = shrink(sm, 224, 224, box); if (mirror) { const d = t.data; for (let y = 0; y < 224; y++) for (let x = 0; x < 112; x++) { const a = (y * 224 + x) * 4, b = (y * 224 + 223 - x) * 4; for (let c = 0; c < 3; c++) { const v = d[a + c]; d[a + c] = d[b + c]; d[b + c] = v; } } }
    const o = net(t.data); let q = [0, 1, 2, 3].map(i => [box[0] + (mirror ? 1 - o[i * 2] : o[i * 2]) * box[2], box[1] + o[i * 2 + 1] * box[3]]); if (mirror) q = [q[1], q[0], q[3], q[2]];
    return { q, p: 1 / (1 + Math.exp(-o[8])) };
  };
  const around = (q, m) => { const xs = q.map(p => p[0]), ys = q.map(p => p[1]), g = m * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), x = Math.max(0, Math.min(...xs) - g), y = Math.max(0, Math.min(...ys) - g); return [x, y, Math.max(24, Math.min(W, Math.max(...xs) + g) - x), Math.max(24, Math.min(H, Math.max(...ys) + g) - y)]; };
  const add = c => { if (!convex(c.q) || Math.abs(area(c.q)) < W * H * .008) return null; const r = snap(sm, c.q, P.band, 1); if (!r || Math.abs(area(r.q)) < W * H * .008) return null; const a = Math.abs(area(r.q)) / (W * H); r.p = c.p; r.total = r.score * (.6 + .4 * c.p) * (.9 + .1 * Math.min(1, a * 4)); tried.push(r); return r; };
  const first = look(full), near = look(around(first.q, .22)); add(near);
  const best = () => tried.reduce((a, b) => !a || b.total > a.total ? b : a, null);
  const clear = r => r && Math.min(...r.agree) > .8 && r.p > .8;
  if (!clear(best())) { add(first); const m = look(full, true); add(m); add(look(around(m.q, .22), true)); add(look(around(near.q, .1))); add(look(around(near.q, .45))); }
  const model = best(), lines = []; if (!model || model.score < .6) for (const q of shapes(sm, 14)) { const r = add({ q, p: .85 }); if (r) { r.own = 1; lines.push(r); } }
  let r = best(); if (!r) return { q: null, sure: false, p: first.p };
  if (r.own && model && r.total < model.total * (model.score < .45 ? 1.05 : P.over)) r = model;                                                                         // the lines overrule the model only when the model's sides are clearly weak
  for (let t = 0; t < 2; t++) { const g = grow(sm, r); if (!g) break; r = { ...r, q: g.q, border: g.border, grown: 1 }; }
  const b = toBorder(sm, r.q, r.agree); if (b) r = { ...r, q: b.q, border: (r.border || [0, 0, 0, 0]).map((v, i) => v || b.on[i]) };
  let q = scaleQ(r.q, 1 / k);
  if (k < .75) {                                        // once more on a sharper copy, only a few pixels to each side
    const f = fit(img, 2000), g = f.w / img.w, z = snap(f, scaleQ(q, g), .006, 1);
    if (z) q = q.map((p, i) => { const n = [z.q[i][0] / g, z.q[i][1] / g], a = (i + 3) % 4; return z.agree[i] > .6 && z.agree[a] > .6 && !r.border[i] && !r.border[a] ? n : p; });
  }
  q = q.map(p => [clamp(p[0], -img.w * .2, img.w * 1.2), clamp(p[1], -img.h * .2, img.h * 1.2)]);                                       // a corner may lie outside the photo; the missing bit stays white
  return { q, sure: Math.min(...r.agree) > .55 && r.p > .6 && r.score > .2, p: r.p, agree: r.agree, score: r.score, tried: tried.length, own: r.own, grown: r.grown };
}

/* ---------- sides that are not straight ----------
   Paper bows. For each side: how far does the edge leave the straight line? d(s) = 4s(1-s)(a + b(2s-1)), in parts of the side length. */
function bows(img, q) {
  const f = fit(img, 1400), g = f.w / img.w, Q = scaleQ(q, g), out = [];
  for (let i = 0; i < 4; i++) out.push(bow(f, Q[i], Q[(i + 1) % 4]));
  return out;
}
function bow(im, p, q) {
  const len = dist(p, q), none = [0, 0]; if (len < 80) return none;
  const ux = (q[0] - p[0]) / len, uy = (q[1] - p[1]) / len, nx = -uy, ny = ux, M = 72, T = Math.min(60, Math.ceil(len * .03)), N = 2 * T + 1, G = new Float32Array(M * N * 3), { data, w, h } = im;
  const px = (x, y, c) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? -1 : data[(y * w + x) * 4 + c]; };
  for (let i = 0; i < M; i++) { const s = len * (.02 + .96 * (i + .5) / M), x0 = p[0] + ux * s, y0 = p[1] + uy * s;
    for (let t = 0; t < N; t++) { const d = t - T, g = [0, 0, 0]; let lum = 0, ok = 1;
      for (let c = 0; c < 3; c++) { let a = 0, z = 0; for (let e = 1; e <= 5; e++) { const A = px(x0 + nx * (d - e), y0 + ny * (d - e), c), Z = px(x0 + nx * (d + e), y0 + ny * (d + e), c); if (A < 0 || Z < 0) { ok = 0; break; } a += A; z += Z; } g[c] = (z - a) / 5; lum += a + z; }
      if (!ok) continue; lum = Math.max(24, lum / 30); const v = Math.hypot(...g) / lum, k = (v > .28 ? .28 / v : 1) / lum; for (let c = 0; c < 3; c++) G[(i * N + t) * 3 + c] = g[c] * k; } }
  const val = (a, b) => { let x = 0, y = 0, z = 0, sq = 0; for (let i = 0; i < M; i++) { const s = .02 + .96 * (i + .5) / M, t = Math.round(T + len * 4 * s * (1 - s) * (a + b * (2 * s - 1))); if (t < 0 || t >= N) return 0; const o = (i * N + t) * 3; x += G[o]; y += G[o + 1]; z += G[o + 2]; sq += G[o] ** 2 + G[o + 1] ** 2 + G[o + 2] ** 2; } const m = Math.hypot(x, y, z) / M; return m * m / (m + Math.sqrt(Math.max(0, sq / M - m * m)) + P.floor); };
  const base = val(0, 0); let best = [base, 0, 0], st = .028 / 8;
  for (let a = -8; a <= 8; a++) for (let b = -5; b <= 5; b++) { const v = val(a * st, b * st) * (1 - .1 * (Math.abs(a) / 8 + Math.abs(b) / 5) / 2); if (v > best[0]) best = [v, a * st, b * st]; }
  for (let r = 0; r < 2; r++) { st /= 3; const [, A, B] = best; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const v = val(A + a * st, B + b * st); if (v > best[0]) best = [v, A + a * st, B + b * st]; } }
  return best[0] > base * 1.12 + .002 ? [best[1], best[2]] : none;
}

/* ---------- flatten ---------- */
function homography(W, H, q) {                          // (x, y) on the flat page -> place in the photo
  const [a, b, c, d] = q, dx1 = b[0] - c[0], dx2 = d[0] - c[0], dx3 = a[0] - b[0] + c[0] - d[0], dy1 = b[1] - c[1], dy2 = d[1] - c[1], dy3 = a[1] - b[1] + c[1] - d[1], D = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (dx3 * dy2 - dx2 * dy3) / D, h = (dx1 * dy3 - dx3 * dy1) / D;
  return [(b[0] - a[0] + g * b[0]) / W, (d[0] - a[0] + h * d[0]) / H, a[0], (b[1] - a[1] + g * b[1]) / W, (d[1] - a[1] + h * d[1]) / H, a[1], g / W, h / H];
}
const PAPERS = [['A4', 1.4142, 1.352, 1.5], ['Letter', 1.2941, 1.262, 1.33], ['Card', 1.5858, 1.53, 1.65], ['Square', 1, .97, 1.03]];
function shape(q, w, h) {                               // true width : height of the page, worked out from the slant (camera looks at the middle of the photo)
  const cx = w / 2, cy = h / 2, m = q.map(p => [p[0] - cx, p[1] - cy, 1]), [m1, m2, m4, m3] = m;
  const X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const sw = (dist(q[0], q[1]) + dist(q[2], q[3])) / 2, sh = (dist(q[1], q[2]) + dist(q[3], q[0])) / 2; let r = sw / sh;
  const k2 = dot(X(m1, m4), m3) / dot(X(m2, m4), m3), k3 = dot(X(m1, m4), m2) / dot(X(m3, m4), m2);
  const n2 = [k2 * m2[0] - m1[0], k2 * m2[1] - m1[1], k2 - 1], n3 = [k3 * m3[0] - m1[0], k3 * m3[1] - m1[1], k3 - 1], big = Math.max(w, h);
  let f2 = Math.abs(n2[2] * n3[2]) > 1e-6 ? -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]) : 0;
  if (!(f2 > (big * .55) ** 2 && f2 < (big * 2.2) ** 2)) f2 = (big * .8) ** 2;                                                           // a phone camera, when the photo gives no clear answer
  const t = Math.sqrt(((n2[0] ** 2 + n2[1] ** 2) / f2 + n2[2] ** 2) / ((n3[0] ** 2 + n3[1] ** 2) / f2 + n3[2] ** 2));
  if (isFinite(t) && t / r > .6 && t / r < 1.67) r = t;
  const tall = r < 1, v = tall ? 1 / r : r, hit = PAPERS.find(s => v >= s[2] && v <= s[3]);
  return hit ? { r: tall ? 1 / hit[1] : hit[1], paper: hit[0] } : { r, paper: '' };
}
/* which sides of the paper lie on the border of the photo (or beyond it)? There the paper goes on where nobody can see it */
function cutSides(q, w, h) {
  const m = Math.max(2, Math.min(w, h) * .005), on = [p => p[1] <= m, p => p[0] >= w - m, p => p[1] >= h - m, p => p[0] <= m], far = Math.min(w, h) * .02, out = [p => p[1] < -far, p => p[0] > w + far, p => p[1] > h + far, p => p[0] < -far];
  return [0, 1, 2, 3].map(i => { const a = q[i], b = q[(i + 1) % 4]; return on.some(f => f(a) && f(b)) || out.some((f, k) => k === i && (f(a) || f(b))); });
}
function flatten(img, q, opt) {
  opt = opt || {}; const { data, w, h } = img, sh = opt.shape || shape(q, w, h), r = sh.r;
  const lw = Math.max(dist(q[0], q[1]), dist(q[3], q[2])), lh = Math.max(dist(q[0], q[3]), dist(q[1], q[2])); let W = Math.max(lw, lh * r), H = W / r; const k = Math.min(1, (opt.max || 3300) / Math.max(W, H)); W = Math.max(16, Math.round(W * k)); H = Math.max(16, Math.round(H * k));
  const m = homography(W, H, q), out = new Uint8ClampedArray(W * H * 4), B = opt.bows, bent = B && B.some(b => b[0] || b[1]);
  let top, bot, lef, rig;
  if (bent) {                                           // the bow of each side, faded out towards the opposite side
    const side = (i, n, at, turn) => { const p = q[i], z = q[(i + 1) % 4], L = dist(p, z), ux = (z[0] - p[0]) / L, uy = (z[1] - p[1]) / L, o = new Float32Array(n * 2); for (let j = 0; j < n; j++) { const [x, y] = at(j + .5), D = m[6] * x + m[7] * y + 1, X = (m[0] * x + m[1] * y + m[2]) / D, Y = (m[3] * x + m[4] * y + m[5]) / D, s = clamp(((X - p[0]) * ux + (Y - p[1]) * uy) / L, 0, 1), d = L * 4 * s * (1 - s) * (B[i][0] + B[i][1] * (2 * s - 1)); o[j * 2] = -uy * d; o[j * 2 + 1] = ux * d; } return o; };
    top = side(0, W, x => [x, 0]); rig = side(1, H, y => [W, y]); bot = side(2, W, x => [x, H]); lef = side(3, H, y => [0, y]);
  }
  const w1 = w - 1, h1 = h - 1;
  for (let y = 0, o = 0; y < H; y++) {
    const Y = y + .5, v = Y / H, bx = m[1] * Y + m[2], by = m[4] * Y + m[5], bw = m[7] * Y + 1;
    for (let x = 0; x < W; x++, o += 4) {
      const X = x + .5, D = 1 / (m[6] * X + bw); let sx = (m[0] * X + bx) * D, sy = (m[3] * X + by) * D;
      if (bent) { const u = X / W; sx += top[x * 2] * (1 - v) + bot[x * 2] * v + lef[y * 2] * (1 - u) + rig[y * 2] * u; sy += top[x * 2 + 1] * (1 - v) + bot[x * 2 + 1] * v + lef[y * 2 + 1] * (1 - u) + rig[y * 2 + 1] * u; }
      sx -= .5; sy -= .5; if (sx < -3 || sy < -3 || sx > w1 + 3 || sy > h1 + 3) { out[o] = out[o + 1] = out[o + 2] = 255; out[o + 3] = 0; continue; }
      if (sx < 0) sx = 0; else if (sx > w1) sx = w1; if (sy < 0) sy = 0; else if (sy > h1) sy = h1;
      const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, p = (iy * w + ix) * 4, px = ix < w1 ? 4 : 0, py = iy < h1 ? w * 4 : 0, a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy;
      out[o] = data[p] * a + data[p + px] * b + data[p + py] * c + data[p + px + py] * d; out[o + 1] = data[p + 1] * a + data[p + px + 1] * b + data[p + py + 1] * c + data[p + px + py + 1] * d; out[o + 2] = data[p + 2] * a + data[p + px + 2] * b + data[p + py + 2] * c + data[p + px + py + 2] * d; out[o + 3] = 255;
    }
  }
  return { data: out, w: W, h: H, paper: sh.paper, cut: cutSides(q, w, h) };
}
function turn(img, deg) {
  deg = ((deg % 360) + 360) % 360; if (!deg) return img; const { data, w, h } = img, s = new Uint32Array(data.buffer, data.byteOffset, w * h), W = deg === 180 ? w : h, H = deg === 180 ? h : w, d = new Uint32Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[deg === 90 ? x * W + (W - 1 - y) : deg === 180 ? (h - 1 - y) * W + (W - 1 - x) : (H - 1 - x) * W + y] = s[y * w + x];
  return { data: new Uint8ClampedArray(d.buffer), w: W, h: H };
}

/* ---------- clean ----------
   1. How bright is the paper at every place (a coarse map, shadows included)?  2. Divide by it: the shadow is gone, the paper is even.
   3. Paper to white, ink darker, colours kept.  Pictures and dark areas are not paper, so they are left out of the map. */
function paperMap(img) {
  const { data, w, h } = img, cell = Math.max(6, Math.round(Math.max(w, h) / 110)), cw = Math.ceil(w / cell), ch = Math.ceil(h / cell), n = cw * ch, m = new Float32Array(n * 3), L = new Float32Array(n), ink = new Uint8Array(n), st = Math.max(1, Math.floor(cell / 10));
  for (let cy = 0, i = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++, i++) {
    const hist = new Uint16Array(64), X = Math.min(w, (cx + 1) * cell), Y = Math.min(h, (cy + 1) * cell); let c = 0;
    for (let y = cy * cell; y < Y; y += st) for (let x = cx * cell; x < X; x += st) { const p = (y * w + x) * 4; if (!data[p + 3]) continue; hist[(data[p] * 2 + data[p + 1] * 5 + data[p + 2]) >> 5]++; c++; }
    if (!c) { ink[i] = 1; L[i] = 0; continue; }                                                                                          // outside the photo
    let k = 63, a = 0; while (k > 0 && (a += hist[k]) < c * .3) k--;                                                                     // the lighter part of the cell is paper, the darker part ink
    let r = 0, g = 0, b = 0, e = 0; for (let y = cy * cell; y < Y; y += st) for (let x = cx * cell; x < X; x += st) { const p = (y * w + x) * 4; if (data[p + 3] && (data[p] * 2 + data[p + 1] * 5 + data[p + 2]) >> 5 >= k) { r += data[p]; g += data[p + 1]; b += data[p + 2]; e++; } }
    m[i * 3] = r / e; m[i * 3 + 1] = g / e; m[i * 3 + 2] = b / e; L[i] = (r * 2 + g * 5 + b) / 8 / e;
  }
  const so = Float32Array.from(L).sort(), white = so[Math.floor(n * .9)], off = new Float32Array(n);
  // colour of the paper itself: the middle of the bright cells
  const br = []; for (let i = 0; i < n; i++) if (L[i] > white * .8) br.push(i); const mid = c => { const v = br.map(i => m[i * 3 + c] / L[i]).sort((a, b) => a - b); return v[v.length >> 1] || 1; }, tone = [mid(0), mid(1), mid(2)];
  for (let i = 0; i < n; i++) { const l = L[i]; let d = 0; for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(m[i * 3 + c] / Math.max(1, l) - tone[c])); off[i] = d; if (l < white * .3 || d > .085) ink[i] = 1; }
  // a coloured field (a table row, a stamp) is one field: grow from its clear cells into the paler ones next to them
  for (let r = 0; r < 40; r++) { let k = 0; for (let y = 0, i = 0; y < ch; y++) for (let x = 0; x < cw; x++, i++) if (!ink[i] && off[i] > .04 && ((x && ink[i - 1]) || (x < cw - 1 && ink[i + 1]) || (y && ink[i - cw]) || (y < ch - 1 && ink[i + cw]))) { ink[i] = 1; k++; } if (!k) break; }
  // a jump down between two neighbours that is too steep for a shadow, on a small area: a picture or a dark bar. Closing (lightest, then darkest neighbour) lifts what is smaller than the window
  const R = Math.max(2, Math.round(Math.max(cw, ch) * .035));
  const run = (src, better) => { const t = new Float32Array(n), o = new Float32Array(n); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { let v = src[y * cw + x]; for (let e = Math.max(0, x - R); e <= Math.min(cw - 1, x + R); e++) v = better(v, src[y * cw + e]); t[y * cw + x] = v; } for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { let v = t[y * cw + x]; for (let e = Math.max(0, y - R); e <= Math.min(ch - 1, y + R); e++) v = better(v, t[e * cw + x]); o[y * cw + x] = v; } return o; };
  const closed = run(run(L, Math.max), Math.min); for (let i = 0; i < n; i++) if (L[i] < closed[i] * .82) ink[i] = 1;
  // is each marked field really printed? A printed field, a picture or a stamp has a hard border: the change happens at once and is over. A shadow, even a coloured one, goes on changing outside. Shadows go back to being paper; large printed fields are kept as pictures (pic).
  const pic = new Float32Array(n);
  { const id = new Int32Array(n), q = new Int32Array(n), diff = (a, b) => { let d = Math.abs(L[a] - L[b]) / Math.max(L[a], L[b], 1); for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(m[a * 3 + k] / Math.max(1, L[a]) - m[b * 3 + k] / Math.max(1, L[b])) * 1.6); return d; }; let c = 0;
    for (let s = 0; s < n; s++) { if (!ink[s] || id[s] || !L[s]) continue; let a = 0, b = 0, hard = 0, soft = 0; q[b++] = s; id[s] = ++c; while (a < b) { const i = q[a++], x = i % cw, y = (i - x) / cw; for (const [e, f] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + e, Y = y + f; if (X < 0 || Y < 0 || X >= cw || Y >= ch) continue; const j = Y * cw + X; if (!L[j]) continue; if (ink[j]) { if (!id[j]) { id[j] = c; q[b++] = j; } continue; } const at = (u, v) => clamp(v, 0, ch - 1) * cw + clamp(u, 0, cw - 1), i2 = at(x - e, y - f), j2 = at(X + e, Y + f), j4 = at(X + 3 * e, Y + 3 * f); if (!L[i2] || !L[j2] || !L[j4]) continue; const d = diff(i2, j2), after = ink[j4] ? 0 : diff(j2, j4); if (d > .045 && after < d * .4) hard++; else soft++; } }
      if (hard + soft && hard < soft && b > 5) { const R = 7; for (let k = 0; k < b; k++) { const x = q[k] % cw, y = (q[k] - x) / cw; let hi = 0; for (let e = -R; e <= R; e++) { if (y + e >= 0 && y + e < ch) hi = Math.max(hi, L[q[k] + e * cw]); if (x + e >= 0 && x + e < cw) hi = Math.max(hi, L[q[k] + e]); } if (L[q[k]] < hi * .42) pic[q[k]] = 1; else ink[q[k]] = 0; } } else if (b >= 24) for (let k = 0; k < b; k++) pic[q[k]] = 1; } }
  // light spots inside a picture belong to the picture
  { const id = new Uint8Array(n), q = new Int32Array(n); for (let s = 0; s < n; s++) { if (ink[s] || id[s]) continue; let a = 0, b = 0, out = false, p = 0, all = 0; q[b++] = s; id[s] = 1; while (a < b) { const i = q[a++], x = i % cw, y = (i - x) / cw; if (!x || !y || x === cw - 1 || y === ch - 1) out = true; for (const j of [x ? i - 1 : -1, x < cw - 1 ? i + 1 : -1, y ? i - cw : -1, y < ch - 1 ? i + cw : -1]) { if (j < 0) continue; if (ink[j]) { all++; if (pic[j]) p++; } else if (!id[j]) { id[j] = 1; q[b++] = j; } } } if (!out && b < n * .03 && p > all * .7) for (let k = 0; k < b; k++) { ink[q[k]] = 1; pic[q[k]] = 1; } } }
  // fill what is not paper from around it
  let left = 0; for (let i = 0; i < n; i++) if (ink[i]) left++;
  if (left > n * .85) { for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) m[i * 3 + c] = white * tone[c]; } else {
    const ok = Uint8Array.from(ink, v => v ? 0 : 1); let guard = 400;
    while (left && guard--) { const add = []; for (let y = 0, i = 0; y < ch; y++) for (let x = 0; x < cw; x++, i++) { if (ok[i]) continue; let r = 0, g = 0, b = 0, c = 0; for (let e = -1; e <= 1; e++) for (let f = -1; f <= 1; f++) { const X = x + f, Y = y + e; if (X < 0 || Y < 0 || X >= cw || Y >= ch) continue; const j = Y * cw + X; if (ok[j]) { r += m[j * 3]; g += m[j * 3 + 1]; b += m[j * 3 + 2]; c++; } } if (c) add.push(i, r / c, g / c, b / c); } for (let k = 0; k < add.length; k += 4) { const i = add[k]; m[i * 3] = add[k + 1]; m[i * 3 + 1] = add[k + 2]; m[i * 3 + 2] = add[k + 3]; ok[i] = 1; left--; } if (!add.length) break; }
  }
  for (let r = 0; r < 2; r++) { const o = m.slice(); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) for (let c = 0; c < 3; c++) { let v = 0, k = 0; for (let e = -1; e <= 1; e++) for (let f = -1; f <= 1; f++) { const X = clamp(x + f, 0, cw - 1), Y = clamp(y + e, 0, ch - 1), W = (2 - Math.abs(e)) * (2 - Math.abs(f)); v += o[(Y * cw + X) * 3 + c] * W; k += W; } m[(y * cw + x) * 3 + c] = v / k; } }
  { const o = pic.slice(); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { let v = 0; for (let e = -1; e <= 1; e++) for (let f = -1; f <= 1; f++) v += o[clamp(y + e, 0, ch - 1) * cw + clamp(x + f, 0, cw - 1)]; pic[y * cw + x] = v / 9; } }
  return { m, cw, ch, cell, white, tone, pic };
}
const LOOKS = ['auto', 'bw', 'grey', 'light', 'photo', 'screen'];
function descreen(img) {                                // a photo of a screen: its dots and rainbow stripes are finer than print, and mostly colour. Brightness is softened a little, colour a lot
  const { data, w, h } = img, n = w * h, px = Math.max(w, h), Y = new Float32Array(n), R = new Float32Array(n), B = new Float32Array(n); for (let i = 0, p = 0; i < n; i++, p += 4) { const l = data[p] * .299 + data[p + 1] * .587 + data[p + 2] * .114; Y[i] = l; R[i] = data[p] - l; B[i] = data[p + 2] - l; }
  const q = Math.max(1, Math.round(px / 1700)), y1 = blur(Y, w, h, q), y2 = blur(y1, w, h, q * 2), r = Math.max(3, Math.round(px / 130)), r1 = blur(R, w, h, r), b1 = blur(B, w, h, r), o = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) y1[i] += (y1[i] - y2[i]) * .8; for (let i = 0, p = 0; i < n; i++, p += 4) { const g = -(r1[i] * .299 + b1[i] * .114) / .587; o[p] = y1[i] + r1[i]; o[p + 1] = y1[i] + g; o[p + 2] = y1[i] + b1[i]; o[p + 3] = data[p + 3]; } return { ...img, data: o };
}
function clean(img, look, opt) {
  if (look === 'photo') return img; if (look === 'screen') { img = descreen(img); look = 'auto'; }
  const { data, w, h } = img, map = paperMap(img), { m, cw, ch, cell, pic } = map, n = w * h, Yv = new Float32Array(n), out = new Uint8ClampedArray(n * 4), rg = new Float32Array(n), bg = new Float32Array(n);
  const row = new Float32Array(cw * 3), fx = new Float32Array(w), ix = new Int32Array(w); for (let x = 0; x < w; x++) { const g = clamp((x + .5) / cell - .5, 0, cw - 1.001); ix[x] = Math.min(cw - 2, g | 0); if (cw < 2) ix[x] = 0; fx[x] = cw < 2 ? 0 : g - ix[x]; }
  const hist = new Uint32Array(256);
  for (let y = 0, i = 0; y < h; y++) {
    const g = clamp((y + .5) / cell - .5, 0, ch - 1), iy = Math.min(Math.max(0, ch - 2), g | 0), fy = g - iy, ny = Math.min(ch - 1, iy + 1); for (let k = 0; k < cw * 3; k++) row[k] = m[iy * cw * 3 + k] * (1 - fy) + m[ny * cw * 3 + k] * fy;
    for (let x = 0; x < w; x++, i++) {
      const a = ix[x] * 3, b = cw < 2 ? a : a + 3, t = fx[x], p = i * 4, r = data[p] / Math.max(12, row[a] * (1 - t) + row[b] * t), gg = data[p + 1] / Math.max(12, row[a + 1] * (1 - t) + row[b + 1] * t), bb = data[p + 2] / Math.max(12, row[a + 2] * (1 - t) + row[b + 2] * t);
      const l = r * .299 + gg * .587 + bb * .114; if (!data[p + 3]) { Yv[i] = 1.2; continue; } Yv[i] = l; rg[i] = r - l; bg[i] = bb - l; hist[l >= 1.6 ? 255 : l * 159.375 | 0]++;
    }
  }
  // the paper sits at 1. Its grain is measured on a softened copy, where strokes and lines stay but grain almost disappears
  let peak = 100; for (let v = 100; v < 230; v++) if (hist[v] > hist[peak]) peak = v; const top = clamp(peak / 159.375, .8, 1.15);
  const px = Math.max(w, h), S = blur(Yv, w, h, Math.max(1, Math.round(px / 1500))), F = blur(Yv, w, h, Math.max(1, Math.round(px / 2600)));
  folds(Yv, S, F, rg, bg, pic, map, w, h, top, px);
  const gh = new Uint32Array(200); let gn = 0; for (let i = 0; i < n; i += 7) { const d = top - F[i]; if (d > 0 && data[i * 4 + 3]) { gh[Math.min(199, d * 400 | 0)]++; gn++; } } let g50 = 0; for (let v = 0, a = 0; v < 200; v++) { a += gh[v]; if (a >= gn * .5) { g50 = v / 400; break; } }
  const grain = clamp(g50 * 1.5, .012, .06), n1 = grain * .85, n2 = grain * 2.2;                                                             // below n1 it is paper, above n2 it is ink
  const sp = specks(F, data, top, w, h, n1, n2, px);
  let dk = 0; { const need = n * .012; for (let v = 0, a = 0; v < 256; v++) { a += hist[v]; if (a >= need) { dk = v / 159.375; break; } } } const lo = clamp(dk, .12, .5), k = 1 / (top - lo), light = look === 'light', amt = light ? .5 : 1.1, POW = light ? .95 : .66;
  const lp = Math.min(lo, .14), kp = 1 / (top - lp), tone = d => { d = d < 0 ? 0 : d > 1 ? 1 : d; return Math.pow(d, POW); };
  for (let y = 0, i = 0, p = 0; y < h; y++) {
    const gy = clamp((y + .5) / cell - .5, 0, ch - 1), iy = Math.min(Math.max(0, ch - 2), gy | 0), fy = gy - iy, r0 = iy * cw, r1 = Math.min(ch - 1, iy + 1) * cw;
    for (let x = 0; x < w; x++, i++, p += 4) {
      out[p + 3] = 255; const xa = ix[x], xb = cw < 2 ? xa : xa + 1, t = fx[x], P0 = (pic[r0 + xa] * (1 - t) + pic[r0 + xb] * t) * (1 - fy) + (pic[r1 + xa] * (1 - t) + pic[r1 + xb] * t) * fy, soft = top - F[i];
      let g = sp[i] ? 0 : (soft - n1) / (n2 - n1); if (g <= 0 && !P0) { out[p] = out[p + 1] = out[p + 2] = 255; continue; } g = g < 0 ? 0 : g > 1 ? 1 : g; g = g * g * (3 - 2 * g);
      const Y = Yv[i] + (Yv[i] - S[i]) * amt, a = g * (1 - P0); let l = 1 - tone((top - Y) * k) * a - P0 * clamp((top - Yv[i] - (Yv[i] - S[i]) * .5) * kp, 0, 1);                       // ink: pale pen strokes are lifted, not lost; pictures: as they are
      if (l < 0) l = 0;
      if (look === 'bw') { l = (l - .4) / .36; l = l < 0 ? 0 : l > 1 ? 1 : l; out[p] = out[p + 1] = out[p + 2] = l * l * (3 - 2 * l) * 255; continue; }
      const cr = rg[i], cb = bg[i], cm = Math.abs(cr) + Math.abs(cb), keep = look === 'grey' ? 0 : cm < .05 ? 0 : cm < .11 ? (cm - .05) / .06 : 1; if (!keep) { out[p] = out[p + 1] = out[p + 2] = l * 255; continue; }
      // the same curve for red, green and blue: the ink gets darker and its colour stays
      const u = 1.3 * keep, cg = -(cr * .299 + cb * .114) / .587, one = c => { const v = 1 - tone((top - Y - c * u) * k) * a - P0 * clamp((top - Yv[i] - c * u) * kp, 0, 1); return v < 0 ? 0 : v * 255; };
      out[p] = one(cr); out[p + 1] = one(cg); out[p + 2] = one(cb);
    }
  }
  edges(out, w, h, img.cut || []); for (let i = 0, p = 3; i < n; i++, p += 4) if (!data[p]) out[p - 3] = out[p - 2] = out[p - 1] = 255;
  return { data: out, w, h, paper: img.paper };
}
/* Folds and soft shade that the coarse map is too wide for. What stays dark over a width no pen has, only a little darker than the paper and without colour, is shade: lift it. Printed fields that are darker or coloured are left alone. */
function folds(Y, S, F, rg, bg, pic, map, w, h, top, px) {
  const s = 4, W = Math.ceil(w / s), H = Math.ceil(h / s), n = W * H, R = Math.max(2, Math.round(px / 150 / s)), { cw, ch, cell } = map; let a = new Float32Array(n), col = new Float32Array(n);
  for (let y = 0, k = 0; y < H; y++) for (let x = 0; x < W; x++, k++) { let m = 0, z = 0, c = 0, e = 0; for (let j = y * s; j < Math.min(h, y * s + s); j++) for (let i = x * s; i < Math.min(w, x * s + s); i++) { const p = j * w + i; if (F[p] > m) m = F[p]; z += F[p]; c += Math.abs(rg[p]) + Math.abs(bg[p]); e++; } a[k] = Math.min(m * .25 + z / e * .75, top); col[k] = c / e; }
  const run = (src, mx) => { const t = new Float32Array(n), o = new Float32Array(n), f = mx ? Math.max : Math.min; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = src[y * W + x]; for (let e = Math.max(0, x - R); e <= Math.min(W - 1, x + R); e++) v = f(v, src[y * W + e]); t[y * W + x] = v; } for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = t[y * W + x]; for (let e = Math.max(0, y - R); e <= Math.min(H - 1, y + R); e++) v = f(v, t[e * W + x]); o[y * W + x] = v; } return o; };
  const c = blur(run(run(a, 1), 0), W, H, Math.max(1, R >> 1)); col = blur(col, W, H, R);
  const g = new Float32Array(n); for (let k = 0; k < n; k++) { const v = c[k] / top, u = clamp((v - .74) / .08, 0, 1), z = clamp((.075 - col[k]) / .03, 0, 1), q = pic[Math.min(ch - 1, ((k / W | 0) + .5) * s / cell | 0) * cw + Math.min(cw - 1, (k % W + .5) * s / cell | 0)]; g[k] = 1 + (1 / Math.max(.5, v) - 1) * u * z * (1 - q); }
  for (let y = 0, i = 0; y < h; y++) { const fy = clamp((y + .5) / s - .5, 0, H - 1), iy = Math.min(H - 1, fy | 0), ny = Math.min(H - 1, iy + 1), ty = fy - iy; for (let x = 0; x < w; x++, i++) { const fx = clamp((x + .5) / s - .5, 0, W - 1), ix = fx | 0, nx = Math.min(W - 1, ix + 1), tx = fx - ix, m = (g[iy * W + ix] * (1 - tx) + g[iy * W + nx] * tx) * (1 - ty) + (g[ny * W + ix] * (1 - tx) + g[ny * W + nx] * tx) * ty; if (m > 1.0005) { Y[i] *= m; S[i] *= m; F[i] *= m; } } }
}
/* Grey specks come from rough paper and from print showing through. Ink has a dark heart: start there, follow the stroke as far as it goes, then take a thin rim for soft edges. A pale line without a heart stays when it runs on as a line, or when it lies next to ink: the middle bar of a pale E must never go. Returns 1 for every point that is a speck. */
function specks(F, data, top, w, h, n1, n2, px) {
  const n = w * h, st = new Uint8Array(n), q = new Int32Array(n), hi = n2 * 1.45, mid = n1 + (n2 - n1) * .55, rim = Math.max(2, Math.round(px / 700)), unit = Math.max(3, px / 520); let b = 0, a = 0;
  const near = (i, f) => { const x = i % w, y = (i - x) / w; for (let e = y ? -1 : 0; e <= (y < h - 1 ? 1 : 0); e++) for (let k = x ? -1 : 0; k <= (x < w - 1 ? 1 : 0); k++) if (e || k) f(i + e * w + k); };
  for (let i = 0; i < n; i++) { if (!data[i * 4 + 3]) { st[i] = 9; continue; } if (top - F[i] > hi) { st[i] = 3; q[b++] = i; } }
  while (a < b) near(q[a++], j => { if (!st[j] && top - F[j] > mid) { st[j] = 3; q[b++] = j; } });
  // how close is the next ink? A coarse map: every cell that holds ink, and its neighbours
  const cs = Math.max(4, Math.round(unit * 3)), gw = Math.ceil(w / cs), gh = Math.ceil(h / cs), G = new Uint8Array(gw * gh); for (let k = 0; k < b; k++) { const x = q[k] % w; G[((q[k] - x) / w / cs | 0) * gw + (x / cs | 0)] = 1; }
  const byInk = (x0, y0, x1, y1) => { for (let y = Math.max(0, (y0 / cs | 0) - 1); y <= Math.min(gh - 1, (y1 / cs | 0) + 1); y++) for (let x = Math.max(0, (x0 / cs | 0) - 1); x <= Math.min(gw - 1, (x1 / cs | 0) + 1); x++) if (G[y * gw + x]) return true; return false; };
  // pale lines with no dark heart: a pencil, a dry pen
  const L = new Int32Array(n - b); for (let s = 0; s < n; s++) { if (st[s] || top - F[s] <= mid) continue; let c = 0, d = 0, peak = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; L[d++] = s; st[s] = 1;
    while (c < d) { const i = L[c++], x = i % w, y = (i - x) / w; if (top - F[i] > peak) peak = top - F[i]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; near(i, j => { if (!st[j] && top - F[j] > mid) { st[j] = 1; L[d++] = j; } }); }
    const len = Math.hypot(x1 - x0 + 1, y1 - y0 + 1); if (len > unit * 9 && d / len < unit * 1.6 || peak > n2 * .85 && byInk(x0, y0, x1, y1)) for (let k = 0; k < d; k++) { st[L[k]] = 3; q[b++] = L[k]; } }
  let from = 0; for (let r = 0; r < rim; r++) { const to = b; for (let k = from; k < to; k++) near(q[k], j => { if (st[j] < 3 && top - F[j] > n1) { st[j] = 3; q[b++] = j; } }); from = to; }
  for (let i = 0; i < n; i++) st[i] = st[i] < 3 && top - F[i] > n1 ? 1 : 0; return st;
}
function blur(a, w, h, r) {                             // box blur, twice
  let s = a; for (let k = 0; k < 2; k++) { const t = new Float32Array(w * h), o = new Float32Array(w * h), d = 2 * r + 1;
    for (let y = 0; y < h; y++) { const b = y * w; let v = s[b] * r; for (let x = 0; x < r; x++) v += s[b + Math.min(w - 1, x)]; for (let x = 0; x < w; x++) { v += s[b + Math.min(w - 1, x + r)]; t[b + x] = v / d; v -= s[b + Math.max(0, x - r)]; } }
    const col = new Float32Array(w); for (let x = 0; x < w; x++) { col[x] = t[x] * r; for (let y = 0; y < r; y++) col[x] += t[Math.min(h - 1, y) * w + x]; }
    for (let y = 0; y < h; y++) { const A = Math.min(h - 1, y + r) * w, B = Math.max(0, y - r) * w, O = y * w; for (let x = 0; x < w; x++) { col[x] += t[A + x]; o[O + x] = col[x] / d; col[x] -= t[B + x]; } } s = o; }
  return s;
}
function edges(d, w, h, cut) {                          // a thin strip of table left along a side turns white; anything that reaches further into the page stays
  const D = Math.max(3, Math.round(Math.min(w, h) * .012));
  const go = (n, at) => { for (let i = 0; i < n; i++) { let e = 0; while (e <= D) { const p = at(i, e); if (d[p] + d[p + 1] + d[p + 2] > 660) break; e++; } if (e && e <= D) for (let k = 0; k < e; k++) { const p = at(i, k); d[p] = d[p + 1] = d[p + 2] = 255; } } };
  // a side on the border of the photo has no table behind it: what is dark there is printed on the paper
  if (!cut[0]) go(w, (i, e) => (e * w + i) * 4); if (!cut[2]) go(w, (i, e) => ((h - 1 - e) * w + i) * 4); if (!cut[3]) go(h, (i, e) => (i * w + e) * 4); if (!cut[1]) go(h, (i, e) => (i * w + w - 1 - e) * 4);
  // a bit of table or finger in a corner: a dark patch that starts at the corner and ends within a few percent of it
  const C = Math.round(Math.min(w, h) * .055), q = new Int32Array(C * C);
  for (const [X, Y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { if (cut[Y ? 2 : 0] || cut[X ? 1 : 3]) continue;
    const seen = new Uint8Array(C * C), at = (x, y) => ((Y ? h - 1 - y : y) * w + (X ? w - 1 - x : x)) * 4, dark = (x, y) => { const p = at(x, y); return d[p] + d[p + 1] + d[p + 2] < 690; }; let n = 0, i = 0, out = false;
    const push = (x, y) => { if (x < 0 || y < 0) return; if (x >= C || y >= C) { out = true; return; } const k = y * C + x; if (!seen[k] && dark(x, y)) { seen[k] = 1; q[n++] = k; } };
    for (let e = 0; e < C * .7; e++) { push(e, 0); push(0, e); push(e, 2); push(2, e); }
    while (i < n && !out) { const k = q[i++], x = k % C, y = (k - x) / C; push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1); }
    if (!out) for (let e = 0; e < n; e++) { const k = q[e], x = k % C, p = at(x, (k - x) / C); d[p] = d[p + 1] = d[p + 2] = 255; }
  }
}
function sharpness(img) {                               // 0 = blurred. Compares the strongest small changes with the strongest wide ones, across and down separately: a shaken photo is smeared one way only
  const { data, w, h } = img, st = Math.max(1, Math.floor(Math.max(w, h) / 1200)), g = (x, y) => { const p = (y * w + x) * 4; return data[p] * .3 + data[p + 1] * .59 + data[p + 2] * .11; }, res = [];
  for (const [dx, dy] of [[1, 0], [0, 1]]) { const a = [], b = []; for (let y = 8; y < h - 8; y += st * 2) for (let x = 8; x < w - 8; x += st * 2) { const c = g(x, y), z = Math.abs(c - g(x + 6 * dx, y + 6 * dy)); if (z > 24) { a.push(Math.max(Math.abs(c - g(x + dx, y + dy)), Math.abs(g(x + 6 * dx, y + 6 * dy) - g(x + 5 * dx, y + 5 * dy)))); b.push(z); } } if (a.length < 120) continue; const t = v => { v.sort((x, y) => x - y); return v[Math.floor(v.length * .93)]; }; res.push(t(a) / t(b)); }
  return res.length ? Math.min(...res) : null;
}

const api = { P, clamp, dist, shrink, fit, area, convex, order, cross, line, scaleQ, snapSide, snap, shapes, grow, toBorder, find, bows, homography, shape, flatten, cutSides, turn, paperMap, clean, sharpness, LOOKS };
root.ScanCore = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
