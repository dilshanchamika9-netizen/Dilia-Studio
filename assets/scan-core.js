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

const P = { floor: .02, pull: .35, band: .045, outer: .3 };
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
  let r = best(); if (!r) return { q: null, sure: false, p: first.p };
  let q = scaleQ(r.q, 1 / k);
  if (k < .75) {                                        // once more on a sharper copy, only a few pixels to each side
    const f = fit(img, 2000), g = f.w / img.w, z = snap(f, scaleQ(q, g), .006, 1);
    if (z) q = q.map((p, i) => { const n = [z.q[i][0] / g, z.q[i][1] / g], a = (i + 3) % 4; return z.agree[i] > .6 && z.agree[a] > .6 && !r.border[i] && !r.border[a] ? n : p; });
  }
  q = q.map(p => [clamp(p[0], -img.w * .2, img.w * 1.2), clamp(p[1], -img.h * .2, img.h * 1.2)]);                                       // a corner may lie outside the photo; the missing bit stays white
  return { q, sure: Math.min(...r.agree) > .55 && r.p > .6 && r.score > .2, p: r.p, agree: r.agree, score: r.score, tried: tried.length };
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
  return { data: out, w: W, h: H, paper: sh.paper };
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
  // fill what is not paper from around it
  let left = 0; for (let i = 0; i < n; i++) if (ink[i]) left++;
  if (left > n * .85) { for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) m[i * 3 + c] = white * tone[c]; } else {
    const ok = Uint8Array.from(ink, v => v ? 0 : 1); let guard = 400;
    while (left && guard--) { const add = []; for (let y = 0, i = 0; y < ch; y++) for (let x = 0; x < cw; x++, i++) { if (ok[i]) continue; let r = 0, g = 0, b = 0, c = 0; for (let e = -1; e <= 1; e++) for (let f = -1; f <= 1; f++) { const X = x + f, Y = y + e; if (X < 0 || Y < 0 || X >= cw || Y >= ch) continue; const j = Y * cw + X; if (ok[j]) { r += m[j * 3]; g += m[j * 3 + 1]; b += m[j * 3 + 2]; c++; } } if (c) add.push(i, r / c, g / c, b / c); } for (let k = 0; k < add.length; k += 4) { const i = add[k]; m[i * 3] = add[k + 1]; m[i * 3 + 1] = add[k + 2]; m[i * 3 + 2] = add[k + 3]; ok[i] = 1; left--; } if (!add.length) break; }
  }
  for (let r = 0; r < 2; r++) { const o = m.slice(); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) for (let c = 0; c < 3; c++) { let v = 0, k = 0; for (let e = -1; e <= 1; e++) for (let f = -1; f <= 1; f++) { const X = clamp(x + f, 0, cw - 1), Y = clamp(y + e, 0, ch - 1), W = (2 - Math.abs(e)) * (2 - Math.abs(f)); v += o[(Y * cw + X) * 3 + c] * W; k += W; } m[(y * cw + x) * 3 + c] = v / k; } }
  return { m, cw, ch, cell, white, tone };
}
const LOOKS = ['auto', 'bw', 'grey', 'light', 'photo'];
function clean(img, look, opt) {
  if (look === 'photo') return img;
  const { data, w, h } = img, map = paperMap(img), { m, cw, ch, cell } = map, n = w * h, Yv = new Float32Array(n), out = new Uint8ClampedArray(n * 4), rg = new Float32Array(n), bg = new Float32Array(n);
  const row = new Float32Array(cw * 3), fx = new Float32Array(w), ix = new Int32Array(w); for (let x = 0; x < w; x++) { const g = clamp((x + .5) / cell - .5, 0, cw - 1.001); ix[x] = Math.min(cw - 2, g | 0); if (cw < 2) ix[x] = 0; fx[x] = cw < 2 ? 0 : g - ix[x]; }
  const hist = new Uint32Array(256);
  for (let y = 0, i = 0; y < h; y++) {
    const g = clamp((y + .5) / cell - .5, 0, ch - 1), iy = Math.min(Math.max(0, ch - 2), g | 0), fy = g - iy, ny = Math.min(ch - 1, iy + 1); for (let k = 0; k < cw * 3; k++) row[k] = m[iy * cw * 3 + k] * (1 - fy) + m[ny * cw * 3 + k] * fy;
    for (let x = 0; x < w; x++, i++) {
      const a = ix[x] * 3, b = cw < 2 ? a : a + 3, t = fx[x], p = i * 4, r = data[p] / Math.max(12, row[a] * (1 - t) + row[b] * t), gg = data[p + 1] / Math.max(12, row[a + 1] * (1 - t) + row[b + 1] * t), bb = data[p + 2] / Math.max(12, row[a + 2] * (1 - t) + row[b + 2] * t);
      const l = r * .299 + gg * .587 + bb * .114; if (!data[p + 3]) { Yv[i] = 1.2; continue; } Yv[i] = l; rg[i] = r - l; bg[i] = bb - l; hist[l >= 1.6 ? 255 : l * 159.375 | 0]++;
    }
  }
  const pct = f => { let a = 0; for (let v = 0; v < 256; v++) { a += hist[v]; if (a >= n * f) return v / 159.375; } return 1; };
  // noise of the paper: the spread just around "1" tells how far down white may start
  let peak = 100; for (let v = 100; v < 230; v++) if (hist[v] > hist[peak]) peak = v; let lowSide = peak; while (lowSide > 40 && hist[lowSide] > hist[peak] * .12) lowSide--;
  const top = peak / 159.375, spread = (peak - lowSide) / 159.375, hi = clamp(top - Math.max(.05, spread * 1.3), .6, .95), lo = clamp(pct(.004) + .03, .06, .42);
  // sharper strokes before the levels
  const S = blur(Yv, w, h, Math.max(1, Math.round(Math.max(w, h) / 1500)));
  const amt = look === 'light' ? .5 : .9, k = 1 / (hi - lo);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    let l = Yv[i] + (Yv[i] - S[i]) * amt; l = (l - lo) * k; l = l < 0 ? 0 : l > 1 ? 1 : l;
    if (look === 'bw') { l = (l - .42) / .34; l = l < 0 ? 0 : l > 1 ? 1 : l; const v = l * l * (3 - 2 * l) * 255; out[p] = out[p + 1] = out[p + 2] = v; out[p + 3] = 255; continue; }
    if (look === 'grey') { const v = l * (.55 + .45 * l) * 255; out[p] = out[p + 1] = out[p + 2] = v; out[p + 3] = 255; continue; }
    // the same levels for red, green and blue keep a colour a colour; faint tints of the paper vanish into plain grey
    const cr = rg[i], cb = bg[i], cm = Math.abs(cr) + Math.abs(cb), keep = cm < .06 ? 0 : cm < .14 ? (cm - .06) / .08 : 1, sh = (Yv[i] - S[i]) * amt, L0 = look === 'light' ? Math.pow(l, .8) : l * (.55 + .45 * l);
    if (!keep) { out[p] = out[p + 1] = out[p + 2] = L0 * 255; out[p + 3] = 255; continue; }
    const lc = lo * .7, kc = 1 / (hi - lc), y = Yv[i] + sh, f = 1.12; let r = (y + cr * f - lc) * kc, g = (y - (cr * .299 + cb * .114) / .587 * f - lc) * kc, b = (y + cb * f - lc) * kc; r = r < 0 ? 0 : r > 1 ? 1 : r; g = g < 0 ? 0 : g > 1 ? 1 : g; b = b < 0 ? 0 : b > 1 ? 1 : b;
    out[p] = (L0 + (r - L0) * keep) * 255; out[p + 1] = (L0 + (g - L0) * keep) * 255; out[p + 2] = (L0 + (b - L0) * keep) * 255; out[p + 3] = 255;
  }
  edges(out, w, h); for (let i = 0, p = 3; i < n; i++, p += 4) if (!data[p]) out[p - 3] = out[p - 2] = out[p - 1] = 255;
  return { data: out, w, h, paper: img.paper };
}
function blur(a, w, h, r) {                             // box blur, twice
  let s = a; for (let k = 0; k < 2; k++) { const t = new Float32Array(w * h), o = new Float32Array(w * h), d = 2 * r + 1;
    for (let y = 0; y < h; y++) { const b = y * w; let v = s[b] * r; for (let x = 0; x < r; x++) v += s[b + Math.min(w - 1, x)]; for (let x = 0; x < w; x++) { v += s[b + Math.min(w - 1, x + r)]; t[b + x] = v / d; v -= s[b + Math.max(0, x - r)]; } }
    const col = new Float32Array(w); for (let x = 0; x < w; x++) { col[x] = t[x] * r; for (let y = 0; y < r; y++) col[x] += t[Math.min(h - 1, y) * w + x]; }
    for (let y = 0; y < h; y++) { const A = Math.min(h - 1, y + r) * w, B = Math.max(0, y - r) * w, O = y * w; for (let x = 0; x < w; x++) { col[x] += t[A + x]; o[O + x] = col[x] / d; col[x] -= t[B + x]; } } s = o; }
  return s;
}
function edges(d, w, h) {                               // a thin strip of table left along a side turns white; anything that reaches further into the page stays
  const D = Math.max(3, Math.round(Math.min(w, h) * .012));
  const go = (n, at) => { for (let i = 0; i < n; i++) { let e = 0; while (e <= D) { const p = at(i, e); if (d[p] + d[p + 1] + d[p + 2] > 660) break; e++; } if (e && e <= D) for (let k = 0; k < e; k++) { const p = at(i, k); d[p] = d[p + 1] = d[p + 2] = 255; } } };
  go(w, (i, e) => (e * w + i) * 4); go(w, (i, e) => ((h - 1 - e) * w + i) * 4); go(h, (i, e) => (i * w + e) * 4); go(h, (i, e) => (i * w + w - 1 - e) * 4);
  // a bit of table or finger in a corner: a dark patch that starts at the corner and ends within a few percent of it
  const C = Math.round(Math.min(w, h) * .055), q = new Int32Array(C * C);
  for (const [X, Y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const seen = new Uint8Array(C * C), at = (x, y) => ((Y ? h - 1 - y : y) * w + (X ? w - 1 - x : x)) * 4, dark = (x, y) => { const p = at(x, y); return d[p] + d[p + 1] + d[p + 2] < 690; }; let n = 0, i = 0, out = false;
    const push = (x, y) => { if (x < 0 || y < 0) return; if (x >= C || y >= C) { out = true; return; } const k = y * C + x; if (!seen[k] && dark(x, y)) { seen[k] = 1; q[n++] = k; } };
    for (let e = 0; e < C * .7; e++) { push(e, 0); push(0, e); push(e, 2); push(2, e); }
    while (i < n && !out) { const k = q[i++], x = k % C, y = (k - x) / C; push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1); }
    if (!out) for (let e = 0; e < n; e++) { const k = q[e], x = k % C, p = at(x, (k - x) / C); d[p] = d[p + 1] = d[p + 2] = 255; }
  }
}
function sharpness(img) {                               // 0 = blurred; compares the strongest small changes with the strongest wide ones
  const f = img, { data, w, h } = f, st = Math.max(1, Math.floor(Math.max(w, h) / 1200)), a = [], b = []; const g = (x, y) => { const p = (y * w + x) * 4; return data[p] * .3 + data[p + 1] * .59 + data[p + 2] * .11; };
  for (let y = 8; y < h - 8; y += st * 2) for (let x = 8; x < w - 8; x += st * 2) { const c = g(x, y), n = Math.max(Math.abs(c - g(x + 1, y)), Math.abs(c - g(x, y + 1))), z = Math.max(Math.abs(c - g(x + 6, y)), Math.abs(c - g(x, y + 6))); if (z > 24) { a.push(n); b.push(z); } }
  if (a.length < 200) return null; const t = v => { v.sort((x, y) => x - y); return v[Math.floor(v.length * .95)]; }; return t(a) / t(b);
}

const api = { P, clamp, dist, shrink, fit, area, convex, order, cross, line, scaleQ, snapSide, snap, find, bows, homography, shape, flatten, turn, paperMap, clean, sharpness, LOOKS };
root.ScanCore = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
