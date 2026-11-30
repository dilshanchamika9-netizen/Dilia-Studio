/* Dilia background remover: runs the BiRefNet model on this device (WebGPU when the browser has it, otherwise WebAssembly in a worker).
   Model files are this site's own copies under assets/vendor/bg1/ (MIT, see LICENSES.txt there). The visitor's photo never leaves the tab. */
'use strict';
window.DiliaBG = (() => {
  const ROOT = (window.DROOT || '') + 'assets/vendor/bg1/', S = 1024;
  const PARTS = ['model-0.bin', 'model-1.bin', 'model-2.bin', 'model-3.bin', 'model-4.bin'], MODEL_BYTES = 91658957;
  const WASM = ['ort-wasm-0.bin', 'ort-wasm-1.bin'], WASM_BYTES = 29520971;
  let ort = null, session = null, mode = '', starting = null, gpuFailed = false;
  async function grab(names, total, done0, all, onP) {   // fetch parts in order, report bytes, return one buffer
    const out = new Uint8Array(total); let o = 0;
    for (const n of names) {
      const r = await fetch(ROOT + n); if (!r.ok) throw new Error('The remover could not be downloaded (' + r.status + '). Check the connection and try again.');
      const rd = r.body.getReader();
      for (;;) { const { done, value } = await rd.read(); if (done) break; if (o + value.length > total) throw new Error('The remover download is damaged. Reload the page and try again.'); out.set(value, o); o += value.length; onP && onP((done0 + o) / all); }
    }
    if (o !== total) throw new Error('The remover download is incomplete. Reload the page and try again.');
    return out;
  }
  async function gpuOk() { try { return !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch (e) { return false; } }
  async function make(model, want) {
    session = await ort.InferenceSession.create(model, { executionProviders: [want], graphOptimizationLevel: 'all' }); mode = want;
  }
  function start(onP) {
    if (starting) return starting;
    starting = (async () => {
      const all = MODEL_BYTES + WASM_BYTES;
      ort = await import(ROOT + 'ort.webgpu.min.mjs');
      const gpu = await gpuOk();
      const wasm = await grab(WASM, WASM_BYTES, 0, all, onP);
      ort.env.wasm.wasmBinary = wasm; ort.env.wasm.wasmPaths = { mjs: new URL(ROOT + 'ort-wasm-simd-threaded.jsep.mjs', location.href).href };
      ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1;
      ort.env.wasm.proxy = !gpu;                          // without a graphics chip the work runs in a worker, so the page stays usable
      const model = await grab(PARTS, MODEL_BYTES, WASM_BYTES, all, onP);
      if (gpu) { try { await make(model, 'webgpu'); } catch (e) { gpuFailed = true; } }
      if (!session) await make(model, 'wasm');
      start.model = model;
    })().catch(e => { starting = null; session = null; throw e; });
    return starting;
  }
  function input(src) {                                    // drawable -> normalised 1x3x1024x1024
    const c = document.createElement('canvas'); c.width = S; c.height = S; const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, S, S);
    const d = x.getImageData(0, 0, S, S).data, f = new Float32Array(3 * S * S), M = [.485, .456, .406], D = [.229, .224, .225], P = S * S;
    for (let i = 0; i < P; i++) { const j = i * 4; f[i] = (d[j] / 255 - M[0]) / D[0]; f[P + i] = (d[j + 1] / 255 - M[1]) / D[1]; f[2 * P + i] = (d[j + 2] / 255 - M[2]) / D[2]; }
    c.width = c.height = 0; return f;
  }
  async function run(f) { const o = await session.run({ input: new ort.Tensor('float32', f, [1, 3, S, S]) }); return o.mask.data; }
  /* returns a canvas of w x h whose alpha channel is the subject (255) and background (0) */
  async function mask(src, w, h) {
    if (!session) throw new Error('not started');
    const f = input(src); let y = await run(f);
    let bad = false; for (let i = 0; i < y.length; i += 997) if (!(y[i] >= -0.01 && y[i] <= 1.01)) { bad = true; break; }
    if (bad && mode === 'webgpu') { gpuFailed = true; await make(start.model, 'wasm'); y = await run(f); }   // a faulty graphics driver: redo on the processor
    const m = document.createElement('canvas'); m.width = S; m.height = S; const mx = m.getContext('2d'), id = mx.createImageData(S, S), a = id.data;
    for (let i = 0; i < S * S; i++) { const v = y[i]; a[i * 4 + 3] = v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255); }
    mx.putImageData(id, 0, 0);
    const o = document.createElement('canvas'); o.width = w; o.height = h; const ox = o.getContext('2d'); ox.imageSmoothingQuality = 'high'; ox.drawImage(m, 0, 0, w, h); m.width = m.height = 0;
    return o;
  }
  return { start, mask, get mode() { return mode; }, get ready() { return !!session; }, get gpuFailed() { return gpuFailed; } };
})();
