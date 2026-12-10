/* Dilia HEIC reader. Runs the libheif decoder in a worker so a damaged or hostile picture cannot freeze or touch the page.
   Gets { buf } and answers { w, h, rgba } or { error }. Size limits are checked before any pixels are made. */
importScripts('vendor/img/libheif-bundle.js');
const MAX_BYTES = 120 * 1024 * 1024, MAX_PIXELS = 120e6;
let lib = null;
self.onmessage = async e => {
  try {
    if (!lib) lib = await libheif();
    const buf = e.data.buf; if (!buf || buf.byteLength > MAX_BYTES) throw new Error('This picture is too large to open here.');
    const dec = new lib.HeifDecoder(), imgs = dec.decode(new Uint8Array(buf));
    if (!imgs || !imgs.length) throw new Error('empty');
    const im = imgs[0], w = im.get_width(), h = im.get_height();
    if (!w || !h || w * h > MAX_PIXELS) throw new Error('This picture is too large to open here.');
    const out = { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
    im.display(out, r => { if (!r) { self.postMessage({ error: 'Could not read this HEIC picture.' }); return; } self.postMessage({ w, h, rgba: out.data.buffer }, [out.data.buffer]); });
  } catch (err) { self.postMessage({ error: String(err && err.message || err) }); }
};
