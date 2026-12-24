/* Dilia Scan engine: finds the page in generated photos with known corners, flattens and cleans them. node dev/tests/test-scancore.js [folder for pictures] */
const fs = require('fs'), path = require('path'), A = path.join(__dirname, '..', '..', 'assets'), S = require(path.join(A, 'scan-core.js'));
let ok = 0; const bad = [], T = (c, m) => { if (c) ok++; else { bad.push(m); console.log('FAIL', m); } };
let sd = 1; const R = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; }, rr = (a, b) => a + (b - a) * R();
async function net() { const { instance: { exports: x } } = await WebAssembly.instantiate(fs.readFileSync(path.join(A, 'vendor/scan/corners.wasm')), {}), p = x.init(); new Uint8Array(x.memory.buffer, p, x.weights_len() * 4).set(fs.readFileSync(path.join(A, 'vendor/scan/corners.bin'))); return d => { new Uint8Array(x.memory.buffer, x.rgba_ptr(), 224 * 224 * 4).set(d); x.run_rgba(); return Float32Array.from(new Float32Array(x.memory.buffer, x.output_ptr(), 9)); }; }
function noise(n) { const g = Float32Array.from({ length: n * n }, R); return (x, y) => { const X = Math.floor(x), Y = Math.floor(y), a = x - X, b = y - Y, at = (i, j) => g[(((j % n) + n) % n) * n + (((i % n) + n) % n)], u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (at(X, Y) * (1 - u) + at(X + 1, Y) * u) * (1 - v) + (at(X, Y + 1) * (1 - u) + at(X + 1, Y + 1) * u) * v; }; }
function sheet(W, H) {                                  // a printed page: lines of words, a red stamp, a blue table row; 1 = paper
  const d = new Float32Array(W * H * 3).fill(1), box = (x, y, w, h, c) => { for (let j = Math.max(0, y | 0); j < Math.min(H, y + h); j++) for (let i = Math.max(0, x | 0); i < Math.min(W, x + w); i++) for (let k = 0; k < 3; k++) d[(j * W + i) * 3 + k] = c[k]; };
  box(W * .12, H * .07, W * .4, H * .025, [.1, .1, .1]);
  for (let y = H * .14; y < H * .9; y += H * .022) { if (R() < .08) continue; let x = W * .12; const end = W * (R() < .2 ? .5 : .88); while (x < end) { const w = W * rr(.02, .09); for (let l = x; l < Math.min(end, x + w); l += W * .011) box(l, y + rr(0, H * .002), W * .0065, H * .0095, [.13, .13, .14]); x += w + W * .014; } }
  const cy = H * .8, cx = W * .72, r = W * .07; for (let j = cy - r | 0; j < cy + r; j++) for (let i = cx - r | 0; i < cx + r; i++) { const q = Math.hypot(i - cx, j - cy) / r; if (q < 1 && q > .78) { const o = (j * W + i) * 3; d[o] = .8; d[o + 1] = .15; d[o + 2] = .15; } }
  box(W * .12, H * .5, W * .76, H * .03, [.55, .74, .92]); return { d, W, H };
}
const TABLES = { dark: [[.16, .15, .17], .05, 6], wood: [[.62, .42, .25], .16, 60], cream: [[.80, .77, .72], .03, 9], grey: [[.45, .47, .5], .07, 20] };
function photo(kind, o) {
  // a real camera: the paper lies in space, turned three ways, and is seen through a lens
  const W = 900, H = 1200, r = o.r || 1.4142, F = 1050, t = o.tilt || .22, yaw = rr(-t, t), pitch = rr(-t, t), roll = rr(-.35, .35), hw = 210 / 2, hh = hw * r, z0 = F * Math.max(hw * 2 / W, hh * 2 / H) / (o.small ? .5 : rr(.72, .82)), cx = W / 2 + rr(-25, 25) + (o.out ? W * .2 : 0), cy = H / 2 + rr(-25, 25);
  const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { let x = a * hw, y = b * hh, z = 0; [x, y] = [x * Math.cos(roll) - y * Math.sin(roll), x * Math.sin(roll) + y * Math.cos(roll)]; [x, z] = [x * Math.cos(yaw), -x * Math.sin(yaw)]; [y, z] = [y * Math.cos(pitch) - z * Math.sin(pitch), y * Math.sin(pitch) + z * Math.cos(pitch)]; return [cx + F * x / (z + z0), cy + F * y / (z + z0)]; });
  const p = sheet(620, Math.round(620 * r)), inv = (() => { const m = S.homography(p.W, p.H, q), [a, b, c, d, e, f, g, h] = m, D = [e - f * h, c * h - b, b * f - c * e, f * g - d, a - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d]; return (x, y) => { const w = D[6] * x + D[7] * y + D[8]; return [(D[0] * x + D[1] * y + D[2]) / w, (D[3] * x + D[4] * y + D[5]) / w]; }; })();
  const n1 = noise(64), n2 = noise(16), [tc, ta, tf] = TABLES[kind], img = new Uint8ClampedArray(W * H * 4), lx = rr(-.35, .35), ly = rr(-.3, .3), lamp = o.dim || 1, pc = o.paper || [.97, .96, .93], sa = rr(.3, .7), sg = R() < .5 ? 1 : -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r1 = 0, g1 = 0, b1 = 0; for (const [ox, oy] of [[.25, .25], [.75, .75]]) {
      const [u, v] = inv(x + ox, y + oy); let c;
      if (u >= 0 && v >= 0 && u < p.W && v < p.H) { const k = ((v | 0) * p.W + (u | 0)) * 3, w = o.crumple ? 1 - o.crumple * Math.abs(n2(u / 90, v / 90) - .5) * 1.4 : 1; c = [p.d[k] * pc[0] * w, p.d[k + 1] * pc[1] * w, p.d[k + 2] * pc[2] * w]; }
      else { const w = kind === 'wood' ? n1(x / 9, y / 160) : n1(x / tf, y / tf), z = 1 + (w - .5) * ta * 2; const [u2, v2] = inv(x + ox - 7, y + oy - 9), under = u2 >= 0 && v2 >= 0 && u2 < p.W && v2 < p.H ? .8 : 1; c = tc.map(k => k * z * under); }
      r1 += c[0]; g1 += c[1]; b1 += c[2]; }
    let L = (1 + lx * (x / W - .5) + ly * (y / H - .5)) * lamp; if (o.shadow) { const e = (x / W + (y / H - .5) * .3 - sa) * sg, s = 1 / (1 + Math.exp(-e * 45)); L *= 1 - o.shadow * s; }
    const N = (R() - .5) * 7, k = (y * W + x) * 4; img[k] = r1 / 2 * L * 235 + N; img[k + 1] = g1 / 2 * L * 235 + N; img[k + 2] = b1 / 2 * L * 235 * (o.warm || 1) + N; img[k + 3] = 255;
  }
  return { im: { data: img, w: W, h: H }, q };
}
const far = (a, b) => { let m = 9; for (let r = 0; r < 4; r++) m = Math.min(m, Math.max(...a.map((p, i) => S.dist(p, b[(i + r) % 4]))) / S.dist(b[0], b[2])); return m; };
function ppm(f, im) { const b = Buffer.alloc(im.w * im.h * 3); for (let i = 0, k = 0; i < im.w * im.h; i++) { b[k++] = im.data[i * 4]; b[k++] = im.data[i * 4 + 1]; b[k++] = im.data[i * 4 + 2]; } fs.writeFileSync(f, Buffer.concat([Buffer.from(`P6 ${im.w} ${im.h} 255\n`), b])); }
(async () => {
  const E = await net(), dir = process.argv[2]; let easy = [0, 0], hard = [0, 0], lie = 0, all = 0, t0 = 0, one = null;
  const SETS = [['dark table', 'dark', {}, 0], ['wood', 'wood', {}, 0], ['grey desk', 'grey', { warm: .85 }, 0], ['small in the picture', 'wood', { small: 1 }, 0], ['strong slant', 'grey', { tilt: .55 }, 0], ['shadow across', 'wood', { shadow: .5 }, 1], ['white on cream', 'cream', {}, 1], ['crumpled', 'grey', { crumple: .55 }, 1], ['dim light', 'wood', { dim: .4, warm: .7 }, 1], ['kraft paper on cream', 'cream', { paper: [.72, .56, .38] }, 1], ['shadow on cream', 'cream', { shadow: .4 }, 1], ['one side outside', 'dark', { out: 1 }, 1]];
  for (const [name, kind, o, h] of SETS) { let good = 0; const N = 6; for (let i = 0; i < N; i++) { const { im, q } = photo(kind, o), a = performance.now(), r = S.find(im, E); t0 += performance.now() - a; const e = r.q ? far(r.q, o.out ? q.map(p => [Math.min(im.w, Math.max(0, p[0])), Math.min(im.h, Math.max(0, p[1]))]) : q) : 9, right = e < (o.out ? .06 : .02); if (right) good++; else if (r.sure) lie++; all++; if (name === 'shadow across' && right && !one) one = { im, q, r }; if (dir) ppm(`${dir}/${name.replace(/ /g, '_')}_${i}${right ? '' : r.sure ? '_WRONG' : '_unsure'}.ppm`, r.q ? S.clean(S.flatten(im, r.q, { bows: S.bows(im, r.q) }), 'auto') : im); } (h ? hard : easy)[0] += good; (h ? hard : easy)[1] += N; console.log(`  ${name}: ${good} of ${N}`); }
  console.log(`  normal ${easy.join(' of ')}, difficult ${hard.join(' of ')}, sure but wrong ${lie} of ${all}, ${(t0 / all).toFixed(0)} ms each`);
  T(easy[0] / easy[1] >= .95, 'normal photos: 95% or more'); T(hard[0] / hard[1] >= .85, 'difficult photos: 85% or more'); T(lie <= all * .04, 'wrong sides are almost always admitted');
  // flatten: right size and shape, straight content
  T(!!one, 'a shadow photo to work with'); if (one) {
    const f = S.flatten(one.im, one.q); T(f.paper === 'A4' && Math.abs(f.h / f.w - 1.4142) < .01, `A4 recognised (${f.paper} ${(f.h / f.w).toFixed(3)})`);
    const px = (im, x, y) => { const k = (Math.round(y * im.h) * im.w + Math.round(x * im.w)) * 4; return [...im.data.slice(k, k + 3)]; };
    const c = S.clean(f, 'auto'); let white = 0, n = 0; for (let y = .02; y < .98; y += .01) for (const x of [.03, .06, .94, .97]) { n++; if (Math.min(...px(c, x, y)) > 246) white++; } T(white / n > .97, `margins are white on both sides of the shadow (${white} of ${n})`);
    let ink = 255, inkN = 0; for (let y = .07; y < .095; y += .003) for (let x = .15; x < .5; x += .01) { ink += px(c, x, y)[0]; inkN++; } T(ink / inkN < 60, `the heading is dark (${(ink / inkN).toFixed(0)})`);
    const b = px(c, .1231, .515); let red = 0; for (let y = .74; y < .86; y += .002) for (let x = .64; x < .8; x += .002) { const v = px(c, x, y); if (v[0] > 150 && v[1] < 110) red++; } T(red > 120, `the stamp stays red (${red})`); T(b[2] > b[0] + 25, `the blue row stays blue (${b})`);
    const g = S.clean(f, 'grey'), w = S.clean(f, 'bw'), l = S.clean(f, 'light'), o = S.clean(f, 'photo'); T(o === f, 'Original changes nothing'); T([g, w].every(m => { for (let i = 0; i < m.data.length; i += 4004) if (m.data[i] !== m.data[i + 1] || m.data[i] !== m.data[i + 2]) return false; return true; }), 'grey and black and white have no colour'); T(l.w === f.w, 'soft look'); let mid = 0; for (let i = 0; i < w.data.length; i += 4) if (w.data[i] > 40 && w.data[i] < 215) mid++; T(mid / (w.w * w.h) < .12, 'black and white is mostly black or white');
    const t = S.turn(S.turn(S.turn(S.turn(f, 90), 90), 90), 90); T(t.w === f.w && Buffer.compare(Buffer.from(t.data.buffer), Buffer.from(f.data.buffer)) === 0, 'four turns give the same page'); const r9 = S.turn(f, 90); T(r9.w === f.h && r9.data[(r9.w - 1) * 4] === f.data[0], 'turning right moves the top left corner to the top right');
    T(S.flatten(one.im, one.q, { max: 500 }).h === 500, 'size limit');
  }
  // shapes from the slant alone, without a photo
  for (const [name, r] of [['A4', 1.4142], ['Letter', 1.2941], ['Card', 1 / 1.5858]]) for (const [ax, ay] of [[0, 0], [.35, .1], [-.3, .3], [.1, -.45]]) { const F = 1100, h = 400, w = h / r, P = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => { let z = -Math.sin(ax) * x, X = Math.cos(ax) * x, Y = Math.cos(ay) * y - Math.sin(ay) * z; z = Math.sin(ay) * y + Math.cos(ay) * z + 1500; return [450 + F * X / z, 600 + F * Y / z]; }); const s = S.shape(P, 900, 1200); T(s.paper === name, `${name} seen at ${ax}, ${ay}: ${s.paper || s.r.toFixed(3)}`); }
  { // a page whose lower side bows by 3% of its width: the line follows it
    const W = 900, H = 700, d = new Uint8ClampedArray(W * H * 4).fill(255); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = (x - 100) / 700, on = x >= 100 && x < 800 && y >= 100 && y < 560 + 21 * 4 * s * (1 - s), k = (y * W + x) * 4; d[k] = on ? 240 : 70; d[k + 1] = on ? 240 : 60; d[k + 2] = on ? 235 : 50; }
    const im = { data: d, w: W, h: H }, q = [[100, 100], [800, 100], [800, 560], [100, 560]], b = S.bows(im, q); T(Math.abs(Math.abs(b[2][0]) - .03) < .004 && b[0][0] === 0 && b[1][0] === 0 && b[3][0] === 0, `only the lower side is bowed (${b.map(v => v[0].toFixed(3))})`); const f = S.flatten(im, q, { bows: b }); let dark = 0; for (let x = 20; x < f.w - 20; x += 5) if (f.data[((f.h - 6) * f.w + x) * 4] < 150) dark++; T(dark === 0, 'no table left under the bowed side'); const g = S.flatten(im, q), rows = m => m.data[((m.h - 2) * m.w + (m.w >> 1)) * 4]; T(rows(g) > 200 && rows(f) > 200, 'paper in the last rows'); }
  // nonsense in: never throws, never claims to be sure
  for (const v of [0, 128, 255]) { const d = new Uint8ClampedArray(300 * 200 * 4).fill(v), im = { data: d, w: 300, h: 200 }, r = S.find(im, E); T(!r.sure, `empty picture ${v} is not a page`); const c = S.clean(im, 'auto'); T(c.w === 300, 'empty picture survives cleaning'); }
  { const im = { data: new Uint8ClampedArray(5 * 9 * 4).fill(200), w: 5, h: 9 }; T(S.clean(S.flatten(im, [[0, 0], [5, 0], [5, 9], [0, 9]]), 'bw').w >= 16, 'tiny picture'); }
  console.log(bad.length ? `${ok} ok, ${bad.length} FAILED` : `${ok} ok`); process.exit(bad.length ? 1 : 0);
})();
