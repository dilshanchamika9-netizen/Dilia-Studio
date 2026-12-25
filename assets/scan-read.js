/* Dilia Scan: reads the text of a page, on the device and away from the screen. Two small PaddleOCR models (PP-OCRv6 tiny, Apache 2.0): the first finds the lines, the second reads them. Loaded only when somebody asks for text; the picture never leaves this browser. */
'use strict';
importScripts('vendor/read/ort.wasm.min.js');
const V = new URL('vendor/read/', self.location.href).href; let ready = null;
ort.env.wasm.wasmPaths = V; ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error';
async function part(name, tell) {                       // a file of this site, with the amount that has arrived
  const r = await fetch(V + name); if (!r.ok) throw new Error('missing ' + name); if (!r.body || !r.body.getReader) { const b = await r.arrayBuffer(); tell(b.byteLength); return new Uint8Array(b); }
  const rd = r.body.getReader(), parts = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; tell(value.length); } const o = new Uint8Array(n); let at = 0; for (const p of parts) { o.set(p, at); at += p.length; } return o;
}
const load = say => ready || (ready = (async () => {
  let got = 0; const all = 21.1e6, tell = n => { got += n; say('load', Math.min(1, got / all)); }, [w, d, r, l] = await Promise.all([part('ort-wasm-simd-threaded.wasm', tell), part('find.onnx', tell), part('read.onnx', tell), part('letters.txt', tell)]);
  ort.env.wasm.wasmBinary = w; const o = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }, find = await ort.InferenceSession.create(d, o), read = await ort.InferenceSession.create(r, o); return { find, read, abc: ['', ...new TextDecoder().decode(l).split('\n'), ' '] };
})().catch(e => { ready = null; throw e; }));

/* ---------- where are the lines? ---------- */
function shrink(im, W, H) {                             // area average for smaller, soft for larger
  const { d, w, h } = im, o = new Uint8ClampedArray(W * H * 4), fx = w / W, fy = h / H;
  for (let y = 0, q = 0; y < H; y++) { const y0 = y * fy, y1 = Math.min(h, y0 + fy), a0 = y0 | 0, a1 = Math.max(a0 + 1, Math.ceil(y1 - 1e-6)); for (let x = 0; x < W; x++, q += 4) { const x0 = x * fx, x1 = Math.min(w, x0 + fx), b0 = x0 | 0, b1 = Math.max(b0 + 1, Math.ceil(x1 - 1e-6)); let r = 0, g = 0, b = 0, n = 0; for (let v = a0; v < a1 && v < h; v++) { const ky = Math.min(v + 1, y1) - Math.max(v, y0); for (let u = b0; u < b1 && u < w; u++) { const k = ky * (Math.min(u + 1, x1) - Math.max(u, x0)), p = (v * w + u) * 4; r += d[p] * k; g += d[p + 1] * k; b += d[p + 2] * k; n += k; } } o[q] = r / n; o[q + 1] = g / n; o[q + 2] = b / n; o[q + 3] = 255; } }
  return { d: o, w: W, h: H };
}
async function lines(m, im, way) {
  const k = Math.min(1, 2016 / Math.max(im.w, im.h)) * Math.max(1, Math.min(2016 / Math.max(im.w, im.h), 736 / Math.min(im.w, im.h))), W = Math.max(32, Math.round(im.w * k / 32) * 32), H = Math.max(32, Math.round(im.h * k / 32) * 32), s = shrink(im, W, H), N = W * H, t = new Float32Array(N * 3), M = [.485, .456, .406], S = [.229, .224, .225];
  for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) t[c * N + i] = (s.d[i * 4 + 2 - c] / 255 - M[c]) / S[c];
  const r = await m.find.run({ [m.find.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, H, W]) }), P = r[m.find.outputNames[0]].data, seen = new Uint8Array(N), st = new Int32Array(N), out = [];
  for (let i = 0; i < N; i++) {
    if (seen[i] || P[i] < .25) continue; let z = 0, a = 0; st[z++] = i; seen[i] = 1; let x0 = W, x1 = 0, y0 = H, y1 = 0, sum = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    while (a < z) { const q = st[a++], x = q % W, y = q / W | 0; sum += P[q]; sx += x; sy += y; sxx += x * x; sxy += x * y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; for (const n of [x ? q - 1 : -1, x < W - 1 ? q + 1 : -1, y ? q - W : -1, y < H - 1 ? q + W : -1]) if (n >= 0 && !seen[n] && P[n] >= .25) { seen[n] = 1; st[z++] = n; } }
    if (z < 12 || sum / z < .45) continue; const w = x1 - x0 + 1, h = y1 - y0 + 1, v = sxx - sx * sx / z, sl = w > h * 2.5 && v > 0 ? (sxy - sx * sy / z) / v : 0; let up = 1e9, dn = -1e9; for (let j = 0; j < z; j++) { const y = (st[j] / W | 0) - sl * (st[j] % W - sx / z); if (y < up) up = y; if (y > dn) dn = y; }
    const th = Math.abs(sl) < .12 ? dn - up + 1 : h, g = w * th / (2 * (w + th)) * 1.5; if (th < 3) continue; const cy = Math.abs(sl) < .12 ? (up + dn) / 2 : (y0 + y1) / 2, s1 = Math.abs(sl) < .12 ? sl : 0;
    if (way && w > W * .14 && w > h * 2) { const n = Math.ceil(w / 10), s = new Float64Array(n), c = new Uint32Array(n); for (let j = 0; j < z; j++) { const k = (st[j] % W - x0) / 10 | 0; s[k] += st[j] / W | 0; c[k]++; } const pts = []; for (let k = 0; k < n; k++) if (c[k] >= 8) pts.push([(x0 + k * 10 + 5) / W, (s[k] / c[k] + .5) / H]); if (pts.length > 6) way.push(pts.slice(1, -1)); }
    out.push({ x0: Math.max(0, (x0 - g) / W), x1: Math.min(1, (x1 + 1 + g) / W), h: (th + g * 2) / H, cy: (cy + .5) / H, cx: (sx / z + .5) / W, sl: s1 * W / H, tall: h > w * 2 });        // cy at cx; sl: rise over the full width, in parts of the page
  }
  return out;
}
/* ---------- what do they say? ---------- */
function strip(im, b, flip) {                           // one line, 48 dots high, straight
  const H = 48; let w = (b.x1 - b.x0) * im.w, h = b.h * im.h; if (b.tall) { const o = new Uint8ClampedArray(Math.max(1, Math.round(h)) * Math.max(1, Math.round(w)) * 4), OW = Math.max(1, Math.round(h)), OH = Math.max(1, Math.round(w)), X = b.x0 * im.w, Y = (b.cy - b.h / 2) * im.h; for (let y = 0; y < OH; y++) for (let x = 0; x < OW; x++) { const u = Math.min(im.w - 1, X + OH - 1 - y | 0), v = Math.max(0, Math.min(im.h - 1, Y + x | 0)), p = (v * im.w + u) * 4, q = (y * OW + x) * 4; for (let c = 0; c < 4; c++) o[q + c] = im.d[p + c]; } im = { d: o, w: OW, h: OH }; b = { x0: 0, x1: 1, h: 1, cy: .5, cx: .5, sl: 0 }; w = OW; h = OH; }
  const W = Math.max(16, Math.min(3200, Math.round(w / h * H))), PW = Math.max(160, Math.ceil(W / 32) * 32), t = new Float32Array(H * PW * 3), N = H * PW, { d } = im, ss = Math.max(1, Math.min(3, Math.round(h / H)));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let r = 0, g = 0, l = 0; for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) { const u = b.x0 + (b.x1 - b.x0) * (x + (i + .5) / ss) / W, v = b.cy + (u - b.cx) * b.sl + b.h * ((y + (j + .5) / ss) / H - .5), X = Math.max(0, Math.min(im.w - 1.001, u * im.w - .5)), Y = Math.max(0, Math.min(im.h - 1.001, v * im.h - .5)), ix = X | 0, iy = Y | 0, fx = X - ix, fy = Y - iy, p = (iy * im.w + ix) * 4, px = ix < im.w - 1 ? 4 : 0, py = iy < im.h - 1 ? im.w * 4 : 0, k0 = (1 - fx) * (1 - fy), k1 = fx * (1 - fy), k2 = (1 - fx) * fy, k3 = fx * fy; r += d[p] * k0 + d[p + px] * k1 + d[p + py] * k2 + d[p + px + py] * k3; g += d[p + 1] * k0 + d[p + px + 1] * k1 + d[p + py + 1] * k2 + d[p + px + py + 1] * k3; l += d[p + 2] * k0 + d[p + px + 2] * k1 + d[p + py + 2] * k2 + d[p + px + py + 2] * k3; } const n = ss * ss, q = flip ? (H - 1 - y) * PW + (W - 1 - x) : y * PW + x; t[q] = l / n / 127.5 - 1; t[N + q] = g / n / 127.5 - 1; t[2 * N + q] = r / n / 127.5 - 1; }
  return { t, W, PW };
}
async function say1(m, im, b, flip) {
  const s = strip(im, b, flip), r = await m.read.run({ [m.read.inputNames[0]]: new ort.Tensor('float32', s.t, [1, 3, 48, s.PW]) }), o = r[m.read.outputNames[0]], [, T, C] = o.dims, d = o.data, L = []; let last = 0, sum = 0;
  for (let t = 0; t < T; t++) { let best = 0, v = -1; for (let c = 0, p = t * C; c < C; c++) if (d[p + c] > v) { v = d[p + c]; best = c; } if (best && best !== last) { L.push({ c: m.abc[best] || '', x: (t + .5) / T * s.PW / s.W }); sum += v; } last = best; }
  return { L, sure: L.length ? sum / L.length : 0 };
}
function words(b, L) {                                  // letters with their places -> words with their places
  const span = b.x1 - b.x0, out = []; let w = null; L.forEach((l, i) => { if (l.c === ' ' || l.c === '\u3000') { w = null; return; } const half = Math.min(.5 / Math.max(1, L.length), .5), p = L[i - 1], n = L[i + 1], lo = p ? (p.x + l.x) / 2 : Math.max(0, l.x - half), hi = n ? (n.x + l.x) / 2 : Math.min(1, l.x + half); if (!w) out.push(w = { t: '', x0: lo, x1: hi }); w.t += l.c; w.x1 = hi; }); return out.map(q => ({ t: q.t, x0: b.x0 + q.x0 * span, x1: b.x0 + q.x1 * span }));
}
/* ---------- bent lines -> straight lines (books, wavy paper) ----------
   Every line of text says how far the paper is bent there. One smooth surface is fitted through all of them (up to the 6th power across, the 2nd down) and taken out. */
const IP = 6, JP = 3, MEAN = [0, 0, 1 / 3, 0, 1 / 5, 0, 1 / 7], basis = (x, y) => { const o = new Float64Array(IP * JP); let px = 1; for (let i = 1; i <= IP; i++) { px *= x; let py = 1; for (let j = 0; j < JP; j++) { o[(i - 1) * JP + j] = (px - MEAN[i]) * py; py *= y; } } return o; };
function surface(way) {
  const N = IP * JP; let c = null, use = way.map(p => p.map(q => [q[0] * 2 - 1, q[1]]));
  for (let round = 0; round < 3; round++) {
    const A = Array.from({ length: N }, () => new Float64Array(N)), B = new Float64Array(N); for (const l of use) { const my = l.reduce((s, q) => s + q[1], 0) / l.length, F = l.map(q => basis(q[0], my * 2 - 1)), mf = new Float64Array(N); for (const f of F) for (let i = 0; i < N; i++) mf[i] += f[i] / l.length; F.forEach((f, k) => { for (let i = 0; i < N; i++) { const a = f[i] - mf[i]; B[i] += a * (l[k][1] - my); for (let j = 0; j < N; j++) A[i][j] += a * (f[j] - mf[j]); } }); }
    const tr = A.reduce((s, r, i) => s + r[i], 0) / N; for (let i = 0; i < N; i++) A[i][i] += tr * (1e-4 + .002 * (i / JP | 0)); c = Float64Array.from(B); for (let i = 0; i < N; i++) { for (let j = i + 1; j < N; j++) { const k = A[j][i] / A[i][i]; for (let q = i; q < N; q++) A[j][q] -= k * A[i][q]; c[j] -= k * c[i]; } } for (let i = N - 1; i >= 0; i--) { for (let j = i + 1; j < N; j++) c[i] -= A[i][j] * c[j]; c[i] /= A[i][i]; }
    const at = (x, y) => { const f = basis(x, y * 2 - 1); let s = 0; for (let i = 0; i < N; i++) s += f[i] * c[i]; return s; }, off = use.map(l => { const my = l.reduce((s, q) => s + q[1], 0) / l.length, d = l.map(q => q[1] - my - at(q[0], my)), m = d.reduce((s, v) => s + v, 0) / d.length; return Math.sqrt(d.reduce((s, v) => s + (v - m) ** 2, 0) / d.length); }), lim = Math.max(.0008, [...off].sort((a, b) => a - b)[off.length >> 1] * 3); const next = use.filter((_, i) => off[i] <= lim); if (next.length === use.length || next.length < 5) return at; use = next;
  }
  const N2 = c; return (x, y) => { const f = basis(x, y * 2 - 1); let s = 0; for (let i = 0; i < N2.length; i++) s += f[i] * N2[i]; return s; };
}
const bend = way => { let s = 0, n = 0; for (const l of way) { const a = l[0], z = l[l.length - 1]; for (const q of l) { s = Math.max(s, Math.abs(q[1] - (a[1] + (z[1] - a[1]) * (q[0] - a[0]) / (z[0] - a[0])))); n++; } } return n ? s : 0; };
function unbend(im, at) {
  const { d, w, h } = im, o = new Uint8ClampedArray(d.length), G = 17, g = new Float64Array(G * 41); for (let j = 0; j < 41; j++) for (let i = 0; i < G; i++) g[j * G + i] = at(i / (G - 1) * 2 - 1, j / 40) * h;
  for (let y = 0; y < h; y++) { const v = y / (h - 1) * 40, j = Math.min(39, v | 0), fv = v - j; for (let x = 0; x < w; x++) { const u = x / (w - 1) * (G - 1), i = Math.min(G - 2, u | 0), fu = u - i, D = (g[j * G + i] * (1 - fu) + g[j * G + i + 1] * fu) * (1 - fv) + (g[(j + 1) * G + i] * (1 - fu) + g[(j + 1) * G + i + 1] * fu) * fv, Y = Math.max(0, Math.min(h - 1.001, y + D)), iy = Y | 0, f = Y - iy, p = (iy * w + x) * 4, r = p + (iy < h - 1 ? w * 4 : 0), q = (y * w + x) * 4; o[q] = d[p] * (1 - f) + d[r] * f; o[q + 1] = d[p + 1] * (1 - f) + d[r + 1] * f; o[q + 2] = d[p + 2] * (1 - f) + d[r + 2] * f; o[q + 3] = 255; } }
  return { d: o, w, h };
}
async function flat(m, im, say) { let first = 0, last = 0, done = 0; for (let k = 0; k < 2; k++) { const way = []; await lines(m, im, way); if (say) say('read', (k + 1) / 3); if (way.length < 5) break; const b = bend(way); if (!k) first = b; last = b; if (b < .0016) break; im = unbend(im, surface(way)); done++; } if (done) { const way = []; await lines(m, im, way); last = bend(way); } return { im, done, first, last }; }
function rows(l) { const o = [...l].sort((a, b) => a.y0 + a.y1 - b.y0 - b.y1), out = []; for (let i = 0; i < o.length;) { const c = (o[i].y0 + o[i].y1) / 2, h = o[i].y1 - o[i].y0; let j = i; while (j < o.length && (o[j].y0 + o[j].y1) / 2 - c < h * .35) j++; out.push(...o.slice(i, j).sort((a, b) => a.x0 - b.x0)); i = j; } return out; }
self.onmessage = async e => {
  const { id, data, w, h, op } = e.data, say = (k, v) => self.postMessage({ id, step: k, part: v });
  try {
    const m = await load(say), im = { d: new Uint8ClampedArray(data), w, h }; if (op === 'flat') { const r = await flat(m, im, say); return self.postMessage({ id, ok: 1, img: { data: r.im.d.buffer, w: r.im.w, h: r.im.h }, done: r.done, first: r.first, last: r.last }, [r.im.d.buffer]); } say('read', 0); const bx = (await lines(m, im)).sort((a, b) => a.cy - b.cy || a.x0 - b.x0), out = []; let turn = 0;
    const long = bx.filter(b => (b.x1 - b.x0) * w > b.h * h * 4).length, tall = bx.filter(b => b.tall && b.h * h > (b.x1 - b.x0) * w * 4).length; if (tall > 3 && tall > long * 2) return self.postMessage({ id, ok: 1, lines: [], turn: 90 });
    for (let i = 0; i < bx.length; i++) {
      const b = bx[i], r = await say1(m, im, b); if (i % 4 === 0) say('read', (i + 1) / bx.length); if (!r.L.some(l => /[\u3040-\u30ff\u3400-\u9fff]/.test(l.c))) for (const l of r.L) l.c = l.c.normalize('NFKC'); const t = r.L.map(l => l.c).join('').trim(); if (!t || r.sure < .5) { if (b.x1 - b.x0 > .08) turn++; continue; }
      const mid = b.cy + ((b.x0 + b.x1) / 2 - b.cx) * b.sl; out.push({ t, x0: b.x0, x1: b.x1, y0: mid - b.h / 2, y1: mid + b.h / 2, sure: +r.sure.toFixed(3), words: words(b, r.L) });
    }
    const weak = out.filter(l => l.x1 - l.x0 > .15).sort((a, b) => b.t.length - a.t.length).slice(0, 6), mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);
    if (turn > out.length || (weak.length > 2 && mean(weak.map(l => l.sure)) < .8)) { const t = bx.filter(b => !b.tall).sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0)).slice(0, 6), a = [], z = []; for (const b of t) { a.push((await say1(m, im, b)).sure); z.push((await say1(m, im, b, true)).sure); } if (mean(z) > mean(a) + .08) return self.postMessage({ id, ok: 1, lines: [], turn: 180 }); }
    self.postMessage({ id, ok: 1, lines: rows(out), turn: 0 });
  } catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); }
};
