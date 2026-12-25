/* Dilia Scan: runs the engine (scan-core.js) away from the screen, so the page stays quick. Reads two files of this site (the corner model) and nothing else; pictures come in and go out by message only. */
'use strict';
importScripts('scan-core.js');
const C = self.ScanCore, N = 224 * 224 * 4;
let net = null, flat = null;                            // flat = the last flattened page, so changing the look does not need the photo again
async function load() {
  const [w, b] = await Promise.all(['vendor/scan/corners.wasm', 'vendor/scan/corners.bin'].map(async f => { const r = await fetch(f); if (!r.ok) throw new Error('missing ' + f); return r.arrayBuffer(); }));
  const { instance: { exports: x } } = await WebAssembly.instantiate(w, {}), p = x.init(); if (b.byteLength !== x.weights_len() * 4) throw new Error('model size');
  new Uint8Array(x.memory.buffer, p, b.byteLength).set(new Uint8Array(b));
  return d => { new Uint8Array(x.memory.buffer, x.rgba_ptr(), N).set(d); x.run_rgba(); return Float32Array.from(new Float32Array(x.memory.buffer, x.output_ptr(), 9)); };
}
const whole = m => [[0, 0], [m.w, 0], [m.w, m.h], [0, m.h]];
const send = (id, o, move) => self.postMessage({ id, ...o }, move || []);
const pack = m => ({ data: m.data.buffer, w: m.w, h: m.h });
function looks(key, look, rot) { const m = C.turn(C.clean(flat.img, look), rot); return m.data.buffer === flat.img.data.buffer ? { data: m.data.slice(), w: m.w, h: m.h } : m; }
self.onmessage = async e => {
  const m = e.data, id = m.id;
  try {
    if (m.op === 'warm') { if (!net) net = load(); await net; return send(id, { ok: 1 }); }
    if (m.op === 'page') {                              // a photo: find (or take the given sides), flatten, clean
      const img = { data: new Uint8ClampedArray(m.data), w: m.w, h: m.h }; let q = m.quad, sure = true, bows = null, found = null;
      if (!q) {
        let n = null; try { if (!net) net = load(); n = await net; } catch (err) { net = null; }
        found = n ? C.find(img, n) : { q: null, sure: false };
        q = found.q || whole(img); sure = !!(found.q && found.sure); if (sure) bows = C.bows(img, q);
        if (!found.q && m.ratio) { let W = img.w * .84, H = W / m.ratio; if (H > img.h * .84) { H = img.h * .84; W = H * m.ratio; } const x = (img.w - W) / 2, y = (img.h - H) / 2; q = [[x, y], [x + W, y], [x + W, y + H], [x, y + H]]; }      // nothing found: the frame shown in the camera
      }
      const g = m.ratio ? C.shape(q, img.w, img.h).r : 0, f = C.flatten(img, q, { bows, shape: g ? { r: g < 1 ? 1 / m.ratio : m.ratio, paper: '' } : null });      // cards and passports have a known shape
      flat = { key: m.key, img: f };
      const sharp = C.sharpness(f.w > 1300 ? C.shrink(f, 1240, Math.round(1240 * f.h / f.w)) : f), out = looks(m.key, m.look, m.rot || 0);
      return send(id, { quad: q, sure, sharp, cut: f.cut, paper: f.paper, img: pack(out) }, [out.data.buffer]);
    }
    if (m.op === 'look') { if (!flat || flat.key !== m.key) return send(id, { miss: 1 }); const out = looks(m.key, m.look, m.rot || 0); return send(id, { paper: flat.img.paper, img: pack(out) }, [out.data.buffer]); }
    if (m.op === 'tiles') {                             // small previews of every look
      if (!flat || flat.key !== m.key) return send(id, { miss: 1 });
      const f = flat.img, k = Math.min(1, 520 / Math.max(f.w, f.h)), s = C.shrink(f, Math.max(8, Math.round(f.w * k)), Math.max(8, Math.round(f.h * k))), t = C.LOOKS.map(l => { const o = C.turn(C.clean(s, l), m.rot || 0); return pack({ data: o.data.slice(), w: o.w, h: o.h }); });
      return send(id, { tiles: t }, t.map(x => x.data));
    }
    send(id, { error: 'unknown' });
  } catch (err) { send(id, { error: String(err && err.message || err) }); }
};
