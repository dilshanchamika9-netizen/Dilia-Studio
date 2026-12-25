/* Dilia Scan: what is done to a finished page. Smart erase, pen, highlighter, cover, typed text. Places are parts of the page (0 to 1), widths are parts of its longer side, so everything fits any size of the page. */
(root => {
'use strict';
const seg = (g, s, w, h) => { const p = s.pts, L = Math.max(w, h); g.lineCap = g.lineJoin = 'round'; g.lineWidth = Math.max(1, s.r * 2 * L); g.beginPath(); g.moveTo(p[0][0] * w, p[0][1] * h); if (p.length < 2) g.lineTo(p[0][0] * w + .01, p[0][1] * h); for (let i = 1; i < p.length; i++) { const a = p[i], b = p[i + 1]; if (b) g.quadraticCurveTo(a[0] * w, a[1] * h, (a[0] + b[0]) / 2 * w, (a[1] + b[1]) / 2 * h); else g.lineTo(a[0] * w, a[1] * h); } g.stroke(); };
/* fill the hidden part (mask 0 to 255) of a picture from the paper around it. Ink next to the hole is not taken for paper: only the tone that most of the neighbourhood has counts */
function fill(d, m, w, h) {
  const C = 48, cw = Math.ceil(w / C), ch = Math.ceil(h / C), B = 32, hist = new Uint32Array(cw * ch * B), lum = i => (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (!m[i]) hist[((y / C | 0) * cw + (x / C | 0)) * B + (lum(i * 4) >> 3)]++;
  const tone = new Int16Array(cw * ch); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const s = new Float64Array(B); for (let v = Math.max(0, y - 1); v <= Math.min(ch - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(cw - 1, x + 1); u++) for (let b = 0; b < B; b++) s[b] += hist[(v * cw + u) * B + b]; let best = 0, at = -1; for (let b = 0; b < B; b++) { const n = s[b] + ((s[b - 1] || 0) + (s[b + 1] || 0)) * .9; if (n > best) { best = n; at = b; } } tone[y * cw + x] = at < 0 ? -1 : at * 8 + 4; }
  /* push and pull: average the known pixels in ever larger squares, then fill the holes from the coarse picture down */
  let lv = { w, h, a: new Float32Array(w * h * 4) }, known = 0, dev = 0; const A = [lv];
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { if (m[i]) continue; const t = tone[(y / C | 0) * cw + (x / C | 0)], q = i * 4, e = Math.abs(lum(q) - t); if (t < 0 || e > 26) continue; lv.a[q] = d[q]; lv.a[q + 1] = d[q + 1]; lv.a[q + 2] = d[q + 2]; lv.a[q + 3] = 1; known++; if (x && lv.a[q - 1]) dev += Math.abs(d[q + 1] - d[q - 3]); }
  if (!known) return false; dev = Math.min(8, dev / known * .85);
  while (lv.w > 1 || lv.h > 1) { const W = Math.ceil(lv.w / 2), H = Math.ceil(lv.h / 2), a = new Float32Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let r = 0, g = 0, b = 0, n = 0; for (let v = y * 2; v < Math.min(lv.h, y * 2 + 2); v++) for (let u = x * 2; u < Math.min(lv.w, x * 2 + 2); u++) { const q = (v * lv.w + u) * 4, k = lv.a[q + 3]; r += lv.a[q] * k; g += lv.a[q + 1] * k; b += lv.a[q + 2] * k; n += k; } if (n) { const q = (y * W + x) * 4; a[q] = r / n; a[q + 1] = g / n; a[q + 2] = b / n; a[q + 3] = Math.min(1, n); } } lv = { w: W, h: H, a }; A.push(lv); }
  for (let l = A.length - 2; l >= 0; l--) { const f = A[l], c = A[l + 1]; for (let y = 0, q = 0; y < f.h; y++) { const sy = Math.max(0, Math.min(c.h - 1, y / 2 - .25)), y0 = sy | 0, y1 = Math.min(c.h - 1, y0 + 1), fy = sy - y0; for (let x = 0; x < f.w; x++, q += 4) { const k = f.a[q + 3]; if (k >= 1) continue; const sx = Math.max(0, Math.min(c.w - 1, x / 2 - .25)), x0 = sx | 0, x1 = Math.min(c.w - 1, x0 + 1), fx = sx - x0, p = (y0 * c.w + x0) * 4, r = (y0 * c.w + x1) * 4, s = (y1 * c.w + x0) * 4, t = (y1 * c.w + x1) * 4; for (let z = 0; z < 3; z++) { const v = (c.a[p + z] * (1 - fx) + c.a[r + z] * fx) * (1 - fy) + (c.a[s + z] * (1 - fx) + c.a[t + z] * fx) * fy; f.a[q + z] = k ? f.a[q + z] * k + v * (1 - k) : v; } f.a[q + 3] = 1; } } }
  const a = A[0].a; let seed = 7; for (let i = 0, q = 0; i < w * h; i++, q += 4) { if (!m[i]) continue; seed = (seed * 1103515245 + 12345) & 0x7fffffff; const n = ((seed >> 8) % 1000 / 500 - 1) * dev, k = m[i] / 255; for (let z = 0; z < 3; z++) d[q + z] = d[q + z] * (1 - k) + (a[q + z] + n) * k; }
  return true;
}
function rub(c, s) {                                    // one stroke of the eraser on a canvas
  const g = c.getContext('2d'), w = c.width, h = c.height, R = s.r * Math.max(w, h), M = Math.max(40, R * 2.2), xs = s.pts.map(p => p[0] * w), ys = s.pts.map(p => p[1] * h), x = Math.max(0, Math.floor(Math.min(...xs) - R - M)), y = Math.max(0, Math.floor(Math.min(...ys) - R - M)), W = Math.min(w, Math.ceil(Math.max(...xs) + R + M)) - x, H = Math.min(h, Math.ceil(Math.max(...ys) + R + M)) - y; if (W < 2 || H < 2) return;
  const o = document.createElement('canvas'); o.width = W; o.height = H; const q = o.getContext('2d', { willReadFrequently: true }); q.translate(-x, -y); seg(q, s, w, h); const a = q.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H); for (let i = 0; i < m.length; i++) m[i] = a[i * 4 + 3]; o.width = 0;
  const im = g.getImageData(x, y, W, H); if (fill(im.data, m, W, H)) g.putImageData(im, x, y);
}
function draw(g, s, w, h) {                             // pen, highlighter or cover
  g.save(); if (s.t === 'box') { const a = s.pts[0], b = s.pts[s.pts.length - 1]; g.fillStyle = s.c; g.fillRect(Math.min(a[0], b[0]) * w, Math.min(a[1], b[1]) * h, Math.abs(a[0] - b[0]) * w, Math.abs(a[1] - b[1]) * h); }
  else { if (s.t === 'hi') g.globalCompositeOperation = 'multiply'; g.strokeStyle = s.c; seg(g, s, w, h); } g.restore();
}
const turn = (s, d) => ({ ...s, pts: s.pts.map(([x, y]) => d > 0 ? [1 - y, x] : [y, 1 - x]) });
/* typed text -> a see-through picture. 96 dots high letters, long lines wrap */
function text(str, col) {
  const S = 96, LH = 122, P = 14, c = document.createElement('canvas'), g = c.getContext('2d'), font = `500 ${S}px "Archivo","HubText",system-ui,sans-serif`, rtl = /[\u0590-\u08ff]/.test(str); g.font = font; const lines = [];
  for (const row of str.replace(/\s+$/, '').split('\n')) { let l = ''; for (const wd of row.split(' ')) { const n = l ? l + ' ' + wd : wd; if (l && g.measureText(n).width > 2600) { lines.push(l); l = wd; } else l = n; while (g.measureText(l).width > 2800) { let k = l.length - 1; while (k > 1 && g.measureText(l.slice(0, k)).width > 2800) k--; lines.push(l.slice(0, k)); l = l.slice(k); } } lines.push(l); }
  const W = Math.ceil(Math.max(24, ...lines.map(l => g.measureText(l).width))) + P * 2; c.width = W; c.height = lines.length * LH + P * 2; g.font = font; g.fillStyle = col; g.textBaseline = 'alphabetic'; g.direction = rtl ? 'rtl' : 'ltr'; g.textAlign = rtl ? 'right' : 'left'; lines.forEach((l, i) => g.fillText(l, rtl ? W - P : P, P + i * LH + 92)); return { canvas: c, lines: lines.length };
}
root.ScanEdit = { rub, draw, turn, text, fill };
})(typeof window === 'undefined' ? globalThis : window);
