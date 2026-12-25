/* Dilia Scan: the screens. Camera or photos in, clean pages out, one PDF to share. Everything stays on this device: pages are kept in the browser's own database (IndexedDB) until the visitor deletes them. */
(() => {
'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], { kb, esc } = Kit, root = $('#scan'), ROOT = new URL('../assets/', location.href).href;
const LOOK = { auto: 'Clean colour', bw: 'Black and white', grey: 'Grey', light: 'Soft', photo: 'Original' }, uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, today = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const toast = (m, bad) => { const d = $$('dialog[open]').pop(); (d || document.body).append($('#toasts')); Kit.toast(m, bad); };      // a message must also be seen above an open window

/* ---------- the database: one record per scan, one per page ---------- */
let db = null, mem = { docs: new Map(), pages: new Map() };          // mem is used when the browser refuses storage (private windows)
const open = new Promise(ok => { let r; try { r = indexedDB.open('dilia-scan', 1); } catch (e) { return ok(); } r.onupgradeneeded = () => { r.result.createObjectStore('docs', { keyPath: 'id' }); r.result.createObjectStore('pages', { keyPath: 'id' }); }; r.onsuccess = () => { db = r.result; db.onversionchange = () => db.close(); ok(); }; r.onerror = r.onblocked = () => ok(); });
const tx = (s, mode, f) => new Promise((ok, no) => { const t = db.transaction(s, mode), q = f(t.objectStore(s)); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error || new Error('storage')); });
let warned = false;
async function put(s, o) { await open; if (!db) { mem[s].set(o.id, o); return; } try { await tx(s, 'readwrite', x => x.put(o)); } catch (e) { mem[s].set(o.id, o); if (!warned) { warned = true; toast('This browser has no space left for scans. Save your PDF before you close the page.', true); } } }
async function get(s, id) { await open; if (mem[s].has(id)) return mem[s].get(id); return db ? tx(s, 'readonly', x => x.get(id)) : undefined; }
async function all(s) { await open; const a = db ? await tx(s, 'readonly', x => x.getAll()) : []; return a.filter(x => !mem[s].has(x.id)).concat([...mem[s].values()]); }
async function del(s, id) { await open; mem[s].delete(id); if (db) await tx(s, 'readwrite', x => x.delete(id)).catch(() => {}); }

/* ---------- engine ---------- */
let W = null, seq = 0; const waits = new Map();
function worker() {
  if (W) return W; W = new Worker(ROOT + 'scan-worker.js');
  W.onmessage = e => { const f = waits.get(e.data.id); if (f) { waits.delete(e.data.id); f(e.data); } };
  W.onerror = () => { for (const f of waits.values()) f({ error: 'stopped' }); waits.clear(); W = null; };
  return W;
}
const ask = (m, move) => new Promise((ok, no) => { const id = ++seq; waits.set(id, r => r.error ? no(new Error(r.error)) : ok(r)); worker().postMessage({ id, ...m }, move || []); });
const MAX = 4300;
async function pixels(blob) {                                        // photo -> pixels, turned the way it was taken
  let b; try { b = await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch (e) { b = await new Promise((ok, no) => { const u = URL.createObjectURL(blob), i = new Image(); i.onload = () => { ok(i); setTimeout(() => URL.revokeObjectURL(u), 1000); }; i.onerror = () => { URL.revokeObjectURL(u); no(new Error('type')); }; i.src = u; }); }
  const w0 = b.width || b.naturalWidth, h0 = b.height || b.naturalHeight, k = Math.min(1, MAX / Math.max(w0, h0), Math.sqrt(16e6 / (w0 * h0))), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
  const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height); if (b.close) b.close();
  const d = g.getImageData(0, 0, c.width, c.height), r = { data: d.data.buffer, w: c.width, h: c.height }; c.width = c.height = 0; return r;
}
function canvasOf(im, side) {
  const c = document.createElement('canvas'); c.width = im.w; c.height = im.h; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(im.data), im.w, im.h), 0, 0);
  if (!side || side >= Math.max(im.w, im.h)) return c; return scaled(c, im.w, im.h, side);
}
function scaled(src, w, h, side) {                                   // in halves, so small text stays readable
  const k = Math.min(1, side / Math.max(w, h)), tw = Math.max(1, Math.round(w * k)), th = Math.max(1, Math.round(h * k)); let s = src, sw = w, sh = h;
  do { const nw = Math.max(tw, Math.ceil(sw / 2)), nh = Math.max(th, Math.ceil(sh / 2)), c = document.createElement('canvas'); c.width = nw; c.height = nh; const g = c.getContext('2d', { willReadFrequently: nw === tw }); g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, sw, sh, 0, 0, nw, nh); if (s !== src) s.width = 0; s = c; sw = nw; sh = nh; } while (sw > tw || sh > th);
  return s;
}
const blobOf = (c, type, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('picture')), type, q));

/* ---------- state ---------- */
let doc = null, pages = [], job = Promise.resolve(), pending = 0;    // pages: full records of the open scan
const urls = new Map(), url = (p, k) => { const id = p.id + k + (p.ver || 0); if (!urls.has(id)) { for (const o of [...urls.keys()]) if (o.startsWith(p.id + k)) { URL.revokeObjectURL(urls.get(o)); urls.delete(o); } urls.set(id, URL.createObjectURL(p[k])); } return urls.get(id); };
const queue = f => (job = job.then(f, f));
const saveDoc = () => { if (!doc) return Promise.resolve(); doc.updated = Date.now(); doc.pages = pages.map(p => p.id); return put('docs', { ...doc }); };
const clean = p => { const { busy, ...r } = p; return r; };
async function start() { doc = { id: uid(), name: 'Scan ' + today(), created: Date.now(), updated: Date.now(), pages: [], look: 'auto' }; pages = []; const used = new Set((await all('docs')).map(d => d.name)); let n = 2, b = doc.name; while (used.has(doc.name)) doc.name = b + ' (' + n++ + ')'; $('#scName').value = doc.name; if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); }

/* the paper runs out of the photo. A picture that is paper on all four sides was cropped before, so that is no mistake */
const cutSay = c => { if (!c || !c.some(Boolean) || c.every(Boolean)) return ''; const l = ['top', 'right side', 'bottom', 'left side'].filter((_, i) => c[i]); return l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0]; };
/* one photo -> one page. o: {quad, keep} */
async function render(p, o = {}) {
  const im = await pixels(p.orig), key = p.id + ':' + (p.ver = (p.ver || 0) + 1); p.key = key;
  const r = await ask({ op: 'page', key, data: im.data, w: im.w, h: im.h, quad: o.quad ? o.quad.map(q => [q[0] * im.w, q[1] * im.h]) : null, look: p.look, rot: p.rot || 0 }, [im.data]);
  p.quad = r.quad.map(q => [q[0] / im.w, q[1] / im.h]); p.sure = r.sure; p.hand = !!o.quad; p.paper = r.paper; p.soft = r.sharp !== null && r.sharp < .3; p.cut = o.quad ? '' : cutSay(r.cut); await finish(p, r.img);
}
async function relook(p) {
  let r = await ask({ op: 'look', key: p.key, look: p.look, rot: p.rot || 0 }); if (r.miss) return render(p, { quad: p.quad, }).then(() => {});
  p.ver++; await finish(p, r.img);
}
async function finish(p, im) {
  const c = canvasOf(im); p.w = im.w; p.h = im.h; p.out = await blobOf(c, 'image/jpeg', .92); const t = scaled(c, im.w, im.h, 560); p.thumb = await blobOf(t, 'image/jpeg', .85); if (t !== c) t.width = 0; c.width = 0;
  if (pages.includes(p) || !p.gone) await put('pages', clean(p));
}
async function add(files, at) {                                      // photos from the camera or the disk, in order
  const list = [...files].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif|bmp|gif|avif)$/i.test(f.name || '')); if (!list.length) { if (files.length) toast('Choose photos: JPG, PNG or WebP.', true); return; }
  if (!doc) await start(); show('doc'); const d = doc;
  for (const f of list) { const p = { id: uid(), doc: d.id, orig: f.slice(0, f.size, f.type), look: d.look || 'auto', rot: 0, busy: 1 }; if (at === undefined) pages.push(p); else pages.splice(at++, 0, p); pending++; draw();
    queue(async () => { try { if (p.gone) return; await render(p); p.busy = 0; await saveDoc(); if (cam.open && (p.cut || p.soft)) camSay(p.cut ? `Page ${pages.indexOf(p) + 1}: the ${p.cut} of the paper is cut off. Move back and take it again.` : `Page ${pages.indexOf(p) + 1} looks blurred. Hold still and take it again.`); } catch (e) { const heic = /heic|heif/i.test((f.type || '') + (f.name || '')); pages = pages.filter(x => x !== p); toast(heic ? 'This browser cannot open HEIC photos. Turn it into a JPG with HEIC to JPG first.' : `${f.name || 'The photo'} could not be read.`, true); } finally { pending--; draw(); camCount(); } }); }
}

/* ---------- list of scans ---------- */
async function library() {
  const docs = (await all('docs')).filter(d => d.pages.length).sort((a, b) => b.updated - a.updated), ul = $('#scList'); $('#scLib').hidden = !docs.length || root.dataset.state !== 'start'; ul.textContent = '';
  for (const d of docs) { const first = await get('pages', d.pages[0]), li = document.createElement('li'); li.innerHTML = `<button type="button" class="lo"><i></i><b>${esc(d.name)}</b><span>${plural(d.pages.length, 'page')}, ${new Date(d.updated).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span></button><button type="button" class="ld" aria-label="Delete ${esc(d.name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
    if (first && first.thumb) { const i = document.createElement('img'); i.alt = ''; i.src = url(first, 'thumb'); li.querySelector('i').append(i); }
    li.querySelector('.lo').addEventListener('click', () => openDoc(d.id)); li.querySelector('.ld').addEventListener('click', async () => { if (!await sure('Delete this scan?', `“${d.name}” with ${plural(d.pages.length, 'page')} is removed from this device. This cannot be undone.`, 'Delete')) return; for (const id of d.pages) await del('pages', id); await del('docs', d.id); library(); }); ul.append(li); }
}
async function openDoc(id) { const d = await get('docs', id); if (!d) return; doc = d; pages = (await Promise.all(d.pages.map(i => get('pages', i)))).filter(p => p && p.out); $('#scName').value = d.name; show('doc'); draw(); $('#scName').focus({ preventScroll: true }); }
function show(s) { root.dataset.state = s; $('#scStart').hidden = $('#scText').hidden = s !== 'start'; $('#scDoc').hidden = s !== 'doc'; if (s === 'start') library(); else $('#scLib').hidden = true; scrollTo(0, 0); }
$('#scHome').addEventListener('click', async () => { await job; await saveDoc(); if (doc && !pages.length) await del('docs', doc.id); doc = null; pages = []; show('start'); });
$('#scName').addEventListener('change', e => { if (doc) { doc.name = e.target.value.trim() || doc.name; e.target.value = doc.name; saveDoc(); } });
function sure(h, p, yes) { return new Promise(ok => { const d = $('#dAsk'); $('#aH').textContent = h; $('#aP').textContent = p; $('#aY').textContent = yes; let v = false; $('#aY').onclick = () => { v = true; d.close(); }; $('#aN').onclick = () => d.close(); d.onclose = () => ok(v); d.showModal(); $('#aN').focus(); }); }

/* ---------- page grid ---------- */
const grid = $('#scGrid');
function draw() {
  if (!doc) return; const keep = document.activeElement && document.activeElement.closest('#scGrid li');
  pages.forEach((p, i) => { let li = document.getElementById('p-' + p.id); const sig = [p.busy, p.ver, i, pages.length, p.sure, p.soft, p.cut].join(); if (!li) { li = document.createElement('li'); li.id = 'p-' + p.id; li.dataset.id = p.id; } if (grid.children[i] !== li) grid.insertBefore(li, grid.children[i] || null); if (li.dataset.sig === sig) return; li.dataset.sig = sig;
    const note = p.busy ? '' : !p.sure ? 'Check the sides' : p.cut ? 'Cut off?' : p.soft ? 'Blurred?' : '';
    li.innerHTML = p.busy ? `<div class="pb"><i class="spin"></i><span>Working…</span></div><b>${i + 1}</b>` : `<button type="button" aria-label="Page ${i + 1}${note ? ', ' + note.replace('?', '') : ''}. Open"><img alt="" src="${url(p, 'thumb')}" width="${p.w}" height="${p.h}"></button>${note ? `<em>${note}</em>` : ''}<b>${i + 1}</b>`;
    const b = li.querySelector('button'); if (b) b.addEventListener('click', () => p.sure || p.hand ? edit(p) : sides(p)); });
  for (const li of [...grid.children]) if (!pages.some(p => p.id === li.dataset.id)) li.remove(); if (keep && !document.contains(keep) && grid.firstElementChild) (grid.querySelector('button') || $('#scMore')).focus();
  const bad = pages.filter(p => !p.busy && !p.sure).length; $('#scSum').textContent = !pages.length ? 'No pages yet.' : pending ? `Working on ${plural(pending, 'page')}…` : plural(pages.length, 'page') + (bad ? `. ${bad === 1 ? 'One page needs' : bad + ' pages need'} a look at the sides.` : ', in the order shown. Drag to move a page.');
  const ready = pages.length && !pending; $('#scOut').disabled = $('#scLook').disabled = $('#eSh').disabled = !ready;
}
Sortable.create(grid, { animation: 180, delay: 140, delayOnTouchOnly: true, ghostClass: 'ghost', onEnd() { const o = [...grid.children].map(l => l.dataset.id); pages.sort((a, b) => o.indexOf(a.id) - o.indexOf(b.id)); draw(); saveDoc(); } });

/* ---------- camera ---------- */
const cam = $('#dCam'), vid = $('#cV'), PHONE = matchMedia('(pointer: coarse)').matches; let stream = null, shots = 0, retake = null, starting = false, photo = null;
const camSay = t => { $('#cM').textContent = t; };
function camCount() { $('#cN').textContent = shots; $('#cD').disabled = !shots; const p = pages.filter(x => x.thumb && !x.busy).pop(), i = $('#cThumb'); if (shots && p) { i.src = url(p, 'thumb'); i.hidden = false; } else i.hidden = true; }
async function camera(re) {
  retake = re || null; shots = 0; camCount(); worker(); ask({ op: 'warm' }).catch(() => {});
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { snapApp(); return; }
  if (starting) return; starting = true; cam.showModal(); $('#cS').disabled = true; $('#cT').hidden = true; camSay('Starting the camera. Choose Allow if the browser asks.');
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 4032 }, height: { ideal: 3024 }, frameRate: { ideal: 30 } } }); if (!cam.open) { s.getTracks().forEach(t => t.stop()); return; }
    stream = s; vid.srcObject = s; await vid.play(); const t = s.getVideoTracks()[0], cap = t.getCapabilities ? t.getCapabilities() : {}; photo = null; if (typeof ImageCapture === 'function') try { photo = new ImageCapture(t); } catch (e) { photo = null; }
    if (Array.isArray(cap.focusMode) && cap.focusMode.includes('continuous')) t.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    if (!photo && cap.width && cap.width.max > vid.videoWidth * 1.2) try { await t.applyConstraints({ width: { ideal: cap.width.max }, height: { ideal: cap.height ? cap.height.max : 3024 } }); await new Promise(r => setTimeout(r, 250)); } catch (e) { /* stays as it is */ }
    frame(); $('#cT').hidden = !cap.torch; $('#cS').disabled = false; const big = Math.max(vid.videoWidth, vid.videoHeight); root.dataset.cam = vid.videoWidth + 'x' + vid.videoHeight + (photo ? '+photo' : '');
    camSay(PHONE && !photo && big < 2500 ? 'Hold the phone still. For the sharpest page press Camera app.' : 'Keep all four corners inside the frame'); $('#cS').focus({ preventScroll: true });
    t.addEventListener('ended', () => { if (stream === s) camSay('The camera stopped. Close and open it again, or press Camera app.'); });
  } catch (e) { camSay(e && e.name === 'NotAllowedError' ? 'The camera is blocked. Allow it in the browser settings, or press Camera app.' : e && e.name === 'NotFoundError' ? 'No camera found. Close this and choose photos instead.' : 'The camera did not start. Press Camera app instead.'); }
  finally { starting = false; }
}
function frame() {                                                     // the corners sit inside the picture itself, clear of the buttons
  const W = cam.clientWidth, H = cam.clientHeight, w = vid.videoWidth, h = vid.videoHeight; if (!w || !W) return; const k = Math.min(W / w, H / h), x = (W - w * k) / 2, y = (H - h * k) / 2, m = Math.min(w, h) * k * .05;
  $('.cframe').style.inset = `${Math.max(y + m, 80)}px ${x + m}px ${Math.max(y + m, 184)}px`;
}
vid.addEventListener('resize', frame); addEventListener('resize', frame);
function camOff() { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; photo = null; vid.srcObject = null; $('#cT').setAttribute('aria-pressed', 'false'); }
cam.addEventListener('close', camOff); addEventListener('pagehide', camOff);
document.addEventListener('visibilitychange', () => { if (document.hidden && stream) { camOff(); if (cam.open) camSay('The camera paused. Press the round button to go on.'); $('#cS').dataset.wake = 1; } });
let snapping = false;
/* no still photos in this browser: look at six frames in a row and keep the sharpest one, because a hand always shakes a little */
async function sharpest() {
  const w = vid.videoWidth, h = vid.videoHeight, c = document.createElement('canvas'), g = c.getContext('2d'), s = Math.min(560, w, h), t = document.createElement('canvas'), q = t.getContext('2d', { willReadFrequently: true }); c.width = w; c.height = h; t.width = t.height = s; let best = -1;
  for (let i = 0; i < 6; i++) {
    if (i) await new Promise(r => { let done = false; const f = () => { if (!done) { done = true; r(); } }; if (vid.requestVideoFrameCallback) vid.requestVideoFrameCallback(f); setTimeout(f, 90); });
    q.drawImage(vid, (w - s) / 2, (h - s) / 2, s, s, 0, 0, s, s); const d = q.getImageData(0, 0, s, s).data; let x = 0, y = 0; for (let v = 2; v < s - 2; v += 2) for (let u = 2; u < s - 2; u += 2) { const p = (v * s + u) * 4 + 1, a = d[p + 4] - d[p - 4], b = d[p + s * 4] - d[p - s * 4]; x += a * a; y += b * b; }
    const v = Math.min(x, y); if (v > best) { best = v; g.drawImage(vid, 0, 0); }
  }
  const b = await blobOf(c, 'image/jpeg', .95); c.width = t.width = 0; return b;
}
async function shoot() {
  if ($('#cS').dataset.wake) { delete $('#cS').dataset.wake; const n = shots; cam.close(); await camera(retake); shots = n; camCount(); return; }
  if (!stream || snapping) return; snapping = true; const f = $('#cFl'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); if (navigator.vibrate) navigator.vibrate(20);
  try {
    let b = null; if (photo) try { const o = {}, c = photo.getPhotoCapabilities ? await photo.getPhotoCapabilities() : null; if (c && c.imageWidth && c.imageWidth.max) { o.imageWidth = Math.min(4608, c.imageWidth.max); if (c.imageHeight) o.imageHeight = Math.round(o.imageWidth * c.imageHeight.max / c.imageWidth.max); } b = await Promise.race([photo.takePhoto(o), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]); } catch (e) { photo = null; b = null; }
    if (!b || !b.size) b = await sharpest();
    await took([b]);
  } catch (e) { camSay('That photo did not work. Try again.'); } finally { snapping = false; }
}
async function took(files) {
  if (retake) { const p = retake; retake = null; if (cam.open) cam.close(); await swap(p, files[0]); return; }
  shots += files.length; add(files); camCount(); if (cam.open) camSay(`Page ${shots} taken. Next page, or press Done.`);
}
$('#cS').addEventListener('click', shoot); $('#cX').addEventListener('click', () => cam.close()); $('#cD').addEventListener('click', () => cam.close());
$('#cT').addEventListener('click', async e => { const b = e.currentTarget, on = b.getAttribute('aria-pressed') !== 'true', t = stream && stream.getVideoTracks()[0]; if (!t) return; try { await t.applyConstraints({ advanced: [{ torch: on }] }); b.setAttribute('aria-pressed', on); } catch (x) { b.hidden = true; } });
const snapApp = () => { $('#scSnap').value = ''; $('#scSnap').click(); };
$('#cApp').addEventListener('click', () => { cam.close(); snapApp(); });
$('#scSnap').addEventListener('change', e => { const f = [...e.target.files]; if (f.length) took(f); });
$('#scCam').addEventListener('click', () => camera()); $('#scMore').addEventListener('click', () => camera());
const pick = () => { $('#scFile').value = ''; $('#scFile').click(); }; $('#scPick').addEventListener('click', pick); $('#scMoreP').addEventListener('click', pick);
$('#scFile').addEventListener('change', e => add([...e.target.files])); Kit.dropAnywhere(f => { if (!$('dialog[open]')) add([...f]); });

/* ---------- one page ---------- */
const ed = $('#dEd'); let cur = null, tick = 0;
const busy = v => { $('#eB').hidden = !v; $$('#dEd .ebar button, #dEd .elooks button, #eSh').forEach(b => { b.disabled = v; }); };
function edit(p) { cur = p; if (!ed.open) ed.showModal(); paint(); tiles(); }
function paint() {
  const p = cur, i = pages.indexOf(p); $('#eT').textContent = `Page ${i + 1} of ${pages.length}`; $('#eI').src = url(p, 'out'); $('#eI').alt = `Scanned page ${i + 1}, ${LOOK[p.look].toLowerCase()}`; $('#ePrev').disabled = i < 1; $('#eNext').disabled = i >= pages.length - 1;
  const w = $('#eW'); w.hidden = p.sure && !p.soft && !p.cut; w.textContent = !p.sure ? 'The sides are not certain. Press Sides to check them.' : p.cut ? `The ${p.cut} of the paper is outside the photo. Press Retake and hold the phone higher.` : 'This page looks blurred. Retake it for sharper text.';
  $$('.elooks button').forEach(b => { b.setAttribute('aria-checked', b.dataset.look === p.look); b.tabIndex = b.dataset.look === p.look ? 0 : -1; });
}
async function tiles() {                                             // the five looks as small pictures of this very page
  const p = cur, n = ++tick; await queue(async () => { try { let r = await ask({ op: 'tiles', key: p.key, rot: p.rot || 0 }); if (r.miss) { if (n !== tick) return; const im = await pixels(p.orig); p.key = p.id + ':t' + n; await ask({ op: 'page', key: p.key, data: im.data, w: im.w, h: im.h, quad: p.quad.map(q => [q[0] * im.w, q[1] * im.h]), look: 'photo', rot: 0 }, [im.data]); r = await ask({ op: 'tiles', key: p.key, rot: p.rot || 0 }); }
    if (n !== tick || r.miss) return; $$('.elooks canvas').forEach((c, i) => { const t = r.tiles[i], s = canvasOf(t), k = Math.max(90 / t.w, 110 / t.h), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, 90, 110); g.drawImage(s, 0, 0, t.w * k, t.h * k); s.width = 0; }); } catch (e) { /* the names stay */ } });
}
async function change(f) { const p = cur; if (!p || p.busy) return; busy(true); await queue(async () => { try { await f(p); await saveDoc(); } catch (e) { toast('That did not work. The page stays as it was.', true); } }); busy(false); if (cur === p && ed.open) paint(); draw(); }
$$('.elooks button').forEach((b, i, l) => { b.addEventListener('click', () => { if (cur.look !== b.dataset.look) change(p => { p.look = b.dataset.look; return relook(p); }); }); b.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const n = l[(i + d + l.length) % l.length]; n.focus(); n.click(); }); });
const rotate = d => change(async p => { p.rot = ((p.rot || 0) + d + 360) % 360; await relook(p); }).then(tiles);
$('#eL').addEventListener('click', () => rotate(-90)); $('#eR').addEventListener('click', () => rotate(90));
$('#ePrev').addEventListener('click', () => { const p = pages[pages.indexOf(cur) - 1]; if (p && !p.busy) edit(p); }); $('#eNext').addEventListener('click', () => { const p = pages[pages.indexOf(cur) + 1]; if (p && !p.busy) edit(p); });
$('#eX').addEventListener('click', () => ed.close()); ed.addEventListener('close', () => { tick++; const li = cur && document.getElementById('p-' + cur.id), b = li && li.querySelector('button'); if (b) b.focus(); });
$('#eCrop').addEventListener('click', () => sides(cur));
$('#eRe').addEventListener('click', () => { const p = cur; ed.close(); camera(p); });
$('#eDel').addEventListener('click', async () => { const p = cur; if (!await sure('Delete this page?', `Page ${pages.indexOf(p) + 1} is removed from this scan. This cannot be undone.`, 'Delete')) return; p.gone = 1; const i = pages.indexOf(p); pages = pages.filter(x => x !== p); ed.close(); draw(); await del('pages', p.id); await saveDoc(); if (pages.length) edit(pages[Math.min(i, pages.length - 1)]); });
async function swap(p, file) { p.orig = file.slice(0, file.size, file.type); p.busy = 1; p.rot = 0; pending++; draw(); await queue(async () => { try { await render(p); } catch (e) { toast('The photo could not be read.', true); } p.busy = 0; pending--; await saveDoc(); draw(); }); edit(p); }

/* ---------- sides ---------- */
const sd = $('#dSd'), sc = $('#sC'), sz = $('#sZ'), sh = $('#sH'); let sp = null, sq = null, sb = null, sk = 1, drag = null;
const NAMES = ['Top left corner', 'Top right corner', 'Bottom right corner', 'Bottom left corner', 'Top side', 'Right side', 'Bottom side', 'Left side'];
sh.innerHTML = NAMES.map((n, i) => `<button type="button" class="${i < 4 ? 'hc' : 'hs'}" data-h="${i}" aria-label="${n}. Move with the arrow keys"></button>`).join('');
async function sides(p) {
  sp = p; cur = p; sq = p.quad.map(q => [...q]); if (!sd.open) sd.showModal(); if (sb && sb.close) sb.close(); sb = null;
  try { sb = await createImageBitmap(p.orig, { imageOrientation: 'from-image' }); } catch (e) { sb = await new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.src = URL.createObjectURL(p.orig); }); } layout();
}
function layout() {
  if (!sb || !sd.open) return; const v = $('#sV').getBoundingClientRect(), w = sb.width || sb.naturalWidth, h = sb.height || sb.naturalHeight, pad = 26, lo = c => Math.min(0, ...sq.map(q => q[c])), hi = c => Math.max(1, ...sq.map(q => q[c])), x0 = lo(0), y0 = lo(1), sw = hi(0) - x0, sv = hi(1) - y0, k = Math.min((v.width - pad * 2) / w / sw, (v.height - pad * 2) / h / sv), d = Math.min(2, devicePixelRatio || 1); sk = k; const cw = Math.round(w * k), ch = Math.round(h * k);
  sc.width = cw * d; sc.height = ch * d; for (const e of [sc, sh]) { e.style.width = cw + 'px'; e.style.height = ch + 'px'; e.style.left = (v.width - cw * sw) / 2 - x0 * cw + 'px'; e.style.top = (v.height - ch * sv) / 2 - y0 * ch + 'px'; } lines();
}
function lines(at) {
  const g = sc.getContext('2d'), W = sc.width, H = sc.height, P = sq.map(q => [q[0] * W, q[1] * H]), d = W / sc.clientWidth || 1; g.imageSmoothingQuality = 'high'; g.drawImage(sb, 0, 0, W, H);
  g.fillStyle = 'rgba(11,18,32,.55)'; g.beginPath(); g.rect(0, 0, W, H); P.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.closePath(); g.fill('evenodd'); g.strokeStyle = '#fff'; g.lineWidth = 4 * d; const o = () => { g.beginPath(); P.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.closePath(); g.stroke(); }; o(); g.strokeStyle = '#e5007d'; g.lineWidth = 2.5 * d; o();
  [...sh.children].forEach((b, i) => { const p = i < 4 ? sq[i] : [(sq[i - 4][0] + sq[(i - 3) % 4][0]) / 2, (sq[i - 4][1] + sq[(i - 3) % 4][1]) / 2]; b.style.left = p[0] * 100 + '%'; b.style.top = p[1] * 100 + '%'; if (i > 3) { const a = sq[i - 4], z = sq[(i - 3) % 4]; b.style.setProperty('--a', Math.atan2((z[1] - a[1]) * H, (z[0] - a[0]) * W) + 'rad'); } });
  if (!at) { sz.hidden = true; return; }
  const w = sb.width || sb.naturalWidth, h = sb.height || sb.naturalHeight, z = sz.getContext('2d'), r = 44 / sk; sz.hidden = false; z.fillStyle = '#0b1220'; z.fillRect(0, 0, 132, 132); z.drawImage(sb, at[0] * w - r / 2, at[1] * h - r / 2, r, r, 0, 0, 132, 132); z.strokeStyle = '#e5007d'; z.lineWidth = 2; z.beginPath(); sq.forEach((q, i) => { const x = (q[0] - at[0]) * w / r * 132 + 66, y = (q[1] - at[1]) * h / r * 132 + 66; i ? z.lineTo(x, y) : z.moveTo(x, y); }); z.closePath(); z.stroke();
  const x = at[0] * sc.clientWidth + sc.offsetLeft, v = $('#sV').clientWidth; sz.style.left = x < v / 2 ? v - 144 + 'px' : '12px';
}
const okQuad = q => { let s = 0; for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4], z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (z < .002) return false; s += z; } return s > .02; };
function move(h, dx, dy) { const n = sq.map(q => [...q]), t = v => Math.max(-.2, Math.min(1.2, v)); for (const i of h < 4 ? [h] : [h - 4, (h - 3) % 4]) { n[i][0] = t(n[i][0] + dx); n[i][1] = t(n[i][1] + dy); } if (okQuad(n)) sq = n; const p = h < 4 ? sq[h] : [(sq[h - 4][0] + sq[(h - 3) % 4][0]) / 2, (sq[h - 4][1] + sq[(h - 3) % 4][1]) / 2]; lines(p); }
sh.addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); b.focus({ preventScroll: true }); drag = { h: +b.dataset.h, x: e.clientX, y: e.clientY, id: e.pointerId }; try { b.setPointerCapture(e.pointerId); } catch (x) { /* the window listeners do it */ } move(drag.h, 0, 0); });
addEventListener('pointermove', e => { if (!drag || e.pointerId !== drag.id) return; move(drag.h, (e.clientX - drag.x) / sc.clientWidth, (e.clientY - drag.y) / sc.clientHeight); drag.x = e.clientX; drag.y = e.clientY; });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => { if (drag && e.pointerId === drag.id) { drag = null; lines(); } });
sh.addEventListener('keydown', e => { const b = e.target.closest('button'), d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!b || !d) return; e.preventDefault(); const s = e.shiftKey ? 12 : 2; move(+b.dataset.h, d[0] * s / sc.clientWidth, d[1] * s / sc.clientHeight); });
sh.addEventListener('focusout', () => { if (!drag) sz.hidden = true; });
new ResizeObserver(layout).observe($('#sV'));
$('#sX').addEventListener('click', () => sd.close());
const redo = q => { const p = sp; sd.close(); if (!ed.open) edit(p); change(x => render(x, q ? { quad: q } : {})).then(tiles); };
$('#sOk').addEventListener('click', () => { const same = sq.every((q, i) => Math.abs(q[0] - sp.quad[i][0]) + Math.abs(q[1] - sp.quad[i][1]) < 1e-6); if (same && sp.sure) { sd.close(); if (!ed.open) edit(sp); return; } redo(sq); });
$('#sAll').addEventListener('click', () => { sq = [[0, 0], [1, 0], [1, 1], [0, 1]]; layout(); }); $('#sAuto').addEventListener('click', () => redo(null));

/* ---------- look for all pages ---------- */
const lk = $('#dLk'); $('#scLook').addEventListener('click', () => lk.showModal()); $$('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
$$('[data-all]').forEach(b => b.addEventListener('click', () => { lk.close(); doc.look = b.dataset.all; const l = pages.filter(p => p.look !== doc.look); if (!l.length) return; for (const p of l) { p.busy = 1; pending++; queue(async () => { try { p.look = b.dataset.all; await relook(p); } catch (e) { toast('One page could not be changed.', true); } p.busy = 0; pending--; draw(); }); } draw(); queue(saveDoc); }));

/* ---------- share and save ---------- */
const out = $('#dOut'), Q = { small: [1500, .6], normal: [2340, .74], best: [3300, .86] }; let made = null, making = 0, only = null;
function share(p) { only = p || null; $('#oWw').hidden = !p || pages.length < 2; $('#oW').value = 'all'; if (p) { $('#oW').options[0].textContent = `All ${pages.length} pages`; $('#oW').options[1].textContent = `Only page ${pages.indexOf(p) + 1}`; } $('#oN').value = doc.name; out.showModal(); make(); }
$('#scOut').addEventListener('click', () => share()); $('#eSh').addEventListener('click', () => share(cur));
['oF', 'oP', 'oQ', 'oW'].forEach(i => $('#' + i).addEventListener('change', make)); $('#oN').addEventListener('change', make);
async function make() {                                              // made before the button is pressed: phones only allow sharing straight after a tap
  const n = ++making, type = $('#oF').value, mode = $('#oP').value, [side, q] = Q[$('#oQ').value], base = Kit.cleanName($('#oN').value, 'scan', 'pdf').replace(/\.pdf$/i, ''); $('#oPw').hidden = type !== 'pdf'; made = null; $('#oShare').disabled = $('#oSave').disabled = true; $('#oS').textContent = 'Making the file…';
  try {
    const list = only && $('#oW').value === 'one' ? [only] : [...pages], res = []; for (let i = 0; i < list.length; i++) {
      const p = list[i]; if (list.length > 1) $('#oS').textContent = `Making page ${i + 1} of ${list.length}…`;
      const b = await createImageBitmap(p.out); if (n !== making) return; const c = scaled(b, b.width, b.height, side); if (b.close) b.close(); const w = c.width, h = c.height;
      if (type === 'pdf' && p.look === 'bw' && ScanPDF.canPack()) res.push({ bytes: await ScanPDF.grey2(c.getContext('2d').getImageData(0, 0, w, h)), kind: 'grey2', w, h, paper: p.paper }); else { const j = await blobOf(c, 'image/jpeg', q); res.push(type === 'pdf' ? { bytes: new Uint8Array(await j.arrayBuffer()), kind: 'jpeg', w, h, paper: p.paper } : j); } c.width = 0; if (n !== making) return;
    }
    const files = type === 'pdf' ? [new File([ScanPDF.write(res, base, mode)], base + '.pdf', { type: 'application/pdf' })] : res.map((j, i) => new File([j], res.length > 1 ? `${base} ${i + 1}.jpg` : base + '.jpg', { type: 'image/jpeg' }));
    made = files; const total = files.reduce((a, f) => a + f.size, 0), can = !!(navigator.canShare && navigator.canShare({ files })); $('#oS').textContent = `${plural(list.length, 'page')}, ${kb(total)}.` + (can ? '' : ' This browser has no share menu. Save the file, then send it.'); $('#oShare').hidden = !can; $('#oShare').disabled = !can; $('#oSave').disabled = false; $('#oSave').className = can ? 'sc2' : 'hbgo';
  } catch (e) { if (n === making) $('#oS').textContent = 'The file could not be made. Choose a smaller quality and try again.'; }
}
$('#oShare').addEventListener('click', async () => { if (!made) return; try { await navigator.share({ files: made, title: made[0].name }); out.close(); } catch (e) { if (e.name !== 'AbortError') $('#oS').textContent = 'Sharing did not open. Save the file, then send it.'; } });
$('#oSave').addEventListener('click', () => { if (!made) return; made.forEach((f, i) => setTimeout(() => { const u = URL.createObjectURL(f); Kit.save(u, f.name); setTimeout(() => URL.revokeObjectURL(u), 60000); }, i * 350)); $('#oS').textContent = made.length > 1 ? `${made.length} files saved in your downloads.` : `“${made[0].name}” is in your downloads.`; });
out.addEventListener('close', () => { making++; });

addEventListener('beforeunload', e => { if (pending) e.preventDefault(); });
if (location.hash === '#camera') { history.replaceState(null, '', location.pathname + location.search); camera(); }                     // the home page button leads straight to the camera
library(); const idle = window.requestIdleCallback || (f => setTimeout(f, 1500)); $('#scCam').addEventListener('pointerenter', () => worker(), { once: true });
/* keep the engine files for a lost connection (sw.js saves files under assets/) */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) addEventListener('load', () => idle(() => navigator.serviceWorker.register(new URL('../sw.js', location.href).href, { scope: new URL('../', location.href).href }).then(() => navigator.serviceWorker.ready).then(r => r.active && r.active.postMessage({ keep: ['scan-worker.js', 'scan-core.js', 'vendor/scan/corners.wasm', 'vendor/scan/corners.bin'].map(f => ROOT + f) })).catch(() => {})));
window.__scan = { get pages() { return pages; }, get doc() { return doc; }, get made() { return made; }, idle: () => job, add };
})();
