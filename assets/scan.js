/* Dilia Scan: the screens. Camera or photos in, clean pages out, one PDF to share. Everything stays on this device: pages are kept in the browser's own database (IndexedDB) until the visitor deletes them. */
(() => {
'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], { kb, esc } = Kit, root = $('#scan'), E = ScanEdit, ROOT = new URL('../assets/', location.href).href;
const LOOK = { auto: 'Clean colour', bw: 'Black and white', grey: 'Grey', light: 'Soft', photo: 'Original', screen: 'Screen photo' }, uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, today = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const toast = (m, bad) => { const d = $$('dialog[open]').pop(); (d || document.body).append($('#toasts')); Kit.toast(m, bad); };      // a message must also be seen above an open window

/* ---------- the database: one record per scan, one per page ---------- */
let db = null, mem = { docs: new Map(), pages: new Map(), signs: new Map(), meta: new Map() };          // mem is used when the browser refuses storage (private windows)
const open = new Promise(ok => { let r; try { r = indexedDB.open('dilia-scan', 3); } catch (e) { return ok(); } r.onupgradeneeded = () => { for (const n of ['docs', 'pages', 'signs', 'meta']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath: 'id' }); }; r.onsuccess = () => { db = r.result; db.onversionchange = () => db.close(); ok(); }; r.onerror = r.onblocked = () => ok(); });
const tx = (s, mode, f) => new Promise((ok, no) => { const t = db.transaction(s, mode), q = f(t.objectStore(s)); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error || new Error('storage')); });
let warned = false;
/* a password on the library: every record is sealed before it is stored (scan-vault.js). The key lives in this page only */
let lock = null, vkey = null; const locked = () => !!lock && !vkey, wrap = async (s, o) => vkey && s !== 'meta' ? ScanVault.seal(vkey, s, o) : o, bare = async (s, o) => !o || !o.sealed ? o : vkey ? ScanVault.unseal(vkey, s, o) : undefined;
const begun = open.then(async () => { if (db) lock = (await tx('meta', 'readonly', x => x.get('lock')).catch(() => null)) || null; });
async function put(s, o) { await open; o = db ? await wrap(s, o) : o; if (!db) { mem[s].set(o.id, o); return; } try { await tx(s, 'readwrite', x => x.put(o)); } catch (e) { mem[s].set(o.id, o); if (!warned) { warned = true; toast('This browser has no space left for scans. Save your PDF before you close the page.', true); } } }
async function get(s, id) { await open; if (mem[s].has(id)) return mem[s].get(id); return db ? bare(s, await tx(s, 'readonly', x => x.get(id))) : undefined; }
async function all(s) { await open; const a = db ? await tx(s, 'readonly', x => x.getAll()) : []; return (await Promise.all(a.filter(x => !mem[s].has(x.id)).map(x => bare(s, x)))).filter(Boolean).concat([...mem[s].values()]); }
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
const clean = p => { const { busy, reading, tell, ...r } = p; return r; };
async function start() { doc = { id: uid(), name: 'Scan ' + today(), created: Date.now(), updated: Date.now(), pages: [], look: 'auto', auto: 1 }; if (fold && fold !== '*') doc.folder = fold; pages = []; folderSay(); const used = new Set((await all('docs')).map(d => d.name)); let n = 2, b = doc.name; while (used.has(doc.name)) doc.name = b + ' (' + n++ + ')'; $('#scName').value = doc.name; if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); }

/* the paper runs out of the photo. A picture that is paper on all four sides was cropped before, so that is no mistake */
const cutSay = c => { if (!c || !c.some(Boolean) || c.every(Boolean)) return ''; const l = ['top', 'right side', 'bottom', 'left side'].filter((_, i) => c[i]); return l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0]; };
/* cards and passports: one or two photos on one A4 page, printed in their real size (ISO 7810: ID-1 cards, ID-3 passports) */
const KIND = { id: { ratio: 85.6 / 54, faces: ['Front', 'Back'] }, pass: { ratio: 125 / 88, faces: ['Page'] } };
const mmOf = (k, f) => { const wide = f.w >= f.h; return k === 'id' ? wide ? [85.6, 54] : [54, 85.6] : wide ? [125, 88] : [125, 176]; };      // an upright passport is wide with one page and tall with both
/* one photo -> one page (or one face of a card). o: {quad} */
async function render(p, o = {}) {
  const im = await pixels(p.orig), key = p.id + ':' + (p.ver = (p.ver || 0) + 1); p.key = key;
  const r = await ask({ op: 'page', key, data: im.data, w: im.w, h: im.h, quad: o.quad ? o.quad.map(q => [q[0] * im.w, q[1] * im.h]) : null, look: p.look, rot: p.rot || 0, ratio: p.face ? KIND[p.face].ratio : 0 }, [im.data]);
  p.quad = r.quad.map(q => [q[0] / im.w, q[1] / im.h]); p.sure = r.sure; p.hand = !!o.quad; p.paper = r.paper; p.soft = r.sharp !== null && r.sharp < .3; p.cut = o.quad ? '' : cutSay(r.cut); await finish(p, r.img);
}
async function look1(p) {
  const r = await ask({ op: 'look', key: p.key, look: p.look, rot: p.rot || 0 }); if (r.miss) { const { sure, hand, cut } = p; await render(p, { quad: p.quad }); Object.assign(p, { sure, hand, cut }); return; }
  p.ver++; await finish(p, r.img);
}
async function relook(p) { if (!p.parts) return look1(p); for (const f of p.parts) { f.look = p.look; await look1(f); } await compose(p); }
async function finish(p, im) {
  const c = canvasOf(im); if (p.face) { p.w = im.w; p.h = im.h; p.out = await blobOf(c, 'image/jpeg', .95); c.width = 0; return; }
  await done(p, c);
}
async function compose(p) {                                          // the faces of a card on one white A4 page, 300 dots per inch
  const mm = 300 / 25.4, c = document.createElement('canvas'); c.width = 2480; c.height = 3508; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 2480, 3508); g.imageSmoothingQuality = 'high'; let y = 50;
  for (const f of p.parts) {
    const [w, h] = mmOf(p.kind, f), X = (210 - w) / 2 * mm, Y = y * mm, W = w * mm, H = h * mm, R = 3.2 * mm, b = await createImageBitmap(f.out), s = scaled(b, b.width, b.height, Math.max(W, H)); if (b.close) b.close();
    g.save(); g.beginPath(); g.moveTo(X + R, Y); g.arcTo(X + W, Y, X + W, Y + H, R); g.arcTo(X + W, Y + H, X, Y + H, R); g.arcTo(X, Y + H, X, Y, R); g.arcTo(X, Y, X + W, Y, R); g.clip(); g.drawImage(s, X - W * .004, Y - H * .004, W * 1.008, H * 1.008); g.restore(); s.width = 0; y += h + 16;
  }
  p.ver = (p.ver || 0) + 1; p.paper = 'A4'; p.sure = p.parts.every(f => f.sure || f.hand); p.hand = false; p.soft = p.parts.some(f => f.soft); p.cut = (p.parts.find(f => f.cut) || { cut: '' }).cut; await done(p, c);
}
const some = a => !!(a && a.length);
async function done(p, c, base) {                                    // erased spots, drawings, then text and signatures on top; the clean page underneath is kept, so all of it can be changed later
  if (p.ink || some(p.rub) || some(p.draw) || some(p.marks)) { p.base = base || await blobOf(c, 'image/jpeg', .95); ground(c, p); await stamp(c, p.marks || []); } else delete p.base;
  if (doc && doc.words) delete doc.words[p.id]; p.w = c.width; p.h = c.height; p.out = base && !p.base ? base : await blobOf(c, 'image/jpeg', .92); const t = scaled(c, p.w, p.h, 560); p.thumb = await blobOf(t, 'image/jpeg', .85); if (t !== c) t.width = 0; c.width = 0;
  if (pages.includes(p) || !p.gone) await put('pages', clean(p));
}
function ground(c, p) { if (p.ink) E.unInk(c, p.ink); for (const s of p.rub || []) E.rub(c, s); const g = c.getContext('2d'); for (const s of p.draw || []) E.draw(g, s, c.width, c.height); }
async function baseOf(p) { const b = await createImageBitmap(p.base || p.out), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d', { willReadFrequently: some(p.rub) || !!p.ink }).drawImage(b, 0, 0); if (b.close) b.close(); return c; }
async function again(p) { const base = p.base || p.out, c = await baseOf(p); p.ver++; await done(p, c, base); }                    // after a change on top of the page
/* the page gets another shape: erased and drawn places would sit on the wrong words, so they go, and the visitor is told */
function moved(p) { if (!some(p.rub) && !some(p.draw)) return; p.rub = []; p.draw = []; toast('The page changed its shape, so erased and drawn places were removed. Do them again.', true); }
/* a mark: {cx, cy: middle, parts of the page; s: width as a part of the longer side; ar: height / width; rot: degrees; img: PNG; ink} */
const WM = .2;                                                       // how strong text across the page is
async function stamp(c, marks) {
  const g = c.getContext('2d'), L = Math.max(c.width, c.height); g.imageSmoothingQuality = 'high';
  for (const m of marks) { const b = await createImageBitmap(m.img), w = m.s * L; g.save(); g.translate(m.cx * c.width, m.cy * c.height); g.rotate(m.rot * Math.PI / 180); if (m.wm) g.globalAlpha = WM; g.drawImage(b, -w / 2, -w * m.ar / 2, w, w * m.ar); g.restore(); if (b.close) b.close(); }
}
const photosIn = files => { const list = [...files].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif|bmp|gif|avif)$/i.test(f.name || '')); if (!list.length && files.length) toast('Choose photos: JPG, PNG or WebP.', true); return list; };
const failed = f => toast(/heic|heif/i.test((f.type || '') + (f.name || '')) ? 'This browser cannot open HEIC photos. Turn it into a JPG with HEIC to JPG first.' : `${f.name || 'The photo'} could not be read.`, true);
const newFace = (kind, f, look) => ({ id: uid(), face: kind, orig: f.slice(0, f.size, f.type), look, rot: 0 });
async function addCard(files, kind) {                                // photos become faces: two for each card, one for each passport
  const list = photosIn(files), n = KIND[kind].faces.length; if (!list.length || !free()) return []; if (!doc) await start(); show('doc'); const got = [];
  for (let i = 0; i < list.length; i += n) { const p = { id: uid(), doc: doc.id, kind, parts: [], look: 'photo', rot: 0, busy: 1 }; pages.push(p); got.push(p); faces(p, list.slice(i, i + n)); } return got;
}
function faces(p, files, at) {                                       // at: replace this face; without it the photos are added
  p.busy = 1; pending++; draw();
  return queue(async () => {
    for (const file of files) { if (p.gone) break; const f = newFace(p.kind, file, p.look); try { await render(f); if (at === undefined) p.parts.push(f); else { if (p.parts[at]) moved(p); p.parts[at] = f; } if (cam.open && !retake) { const nm = KIND[p.kind].faces[p.parts.indexOf(f)].toLowerCase(); if (f.cut || f.soft || !f.sure || small(f)) camSay(!f.sure ? `The edges of the ${nm} are hard to see. Use a table with another colour.` : f.cut ? `The ${nm} is cut off. Move back and take it again later with Retake.` : small(f) ? `The ${nm} is small in the photo. Go closer next time.` : `The ${nm} looks blurred. Hold still.`); } } catch (e) { failed(file); } }
    try { if (p.parts.length && !p.gone) await compose(p); else pages = pages.filter(x => x !== p); await saveDoc(); } catch (e) { toast('The page could not be made.', true); if (!p.out) pages = pages.filter(x => x !== p); }
    p.busy = 0; pending--; draw(); camCount();
  });
}
const small = f => Math.max(f.w, f.h) < 640;
async function add(files, at) {                                      // photos from the camera or the disk, in order
  if (!free()) return; const list = photosIn(files); if (!list.length) return;
  if (!doc) await start(); show('doc'); const d = doc;
  for (const f of list) { const p = { id: uid(), doc: d.id, orig: f.slice(0, f.size, f.type), look: d.look || 'auto', rot: 0, busy: 1 }; if (at === undefined) pages.push(p); else pages.splice(at++, 0, p); pending++; draw();
    queue(async () => { try { if (p.gone) return; await render(p); p.busy = 0; await saveDoc(); if (cam.open && (p.cut || p.soft)) camSay(p.cut ? `Page ${pages.indexOf(p) + 1}: the ${p.cut} of the paper is cut off. Move back and take it again.` : `Page ${pages.indexOf(p) + 1} looks blurred. Hold still and take it again.`); } catch (e) { pages = pages.filter(x => x !== p); failed(f); } finally { pending--; draw(); camCount(); } }); }
}

/* ---------- list of scans ---------- */
let fold = '*', drawn = 0; const low = t => String(t).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, ''), dayOf = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const BIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/* where the searched words stand: in the name, the folder, or the text of a page. All words must be there */
function hit(d, ws) {
  if (!ws.length) return ''; const name = low(d.name + ' ' + (d.folder || '')); if (ws.every(w => name.includes(w))) return '';
  for (let i = 0; i < d.pages.length; i++) { const t = d.words && d.words[d.pages[i]]; if (!t) continue; const l = low(t); if (!ws.every(w => l.includes(w) || name.includes(w))) continue; const w = ws.find(w => l.includes(w)), at = l.indexOf(w), k = l.length === t.length ? at : 0; return `Page ${i + 1}: ${k > 24 ? '…' : ''}${t.slice(Math.max(0, k - 24), k + 50).trim()}…`; }
  return null;
}
async function library() {
  await begun; const n = ++drawn, box = $('#scLib'); if (root.dataset.state !== 'start') { box.hidden = true; return; } box.hidden = false; const shut = locked(), docs = shut ? [] : (await all('docs')).filter(d => d.pages && d.pages.length).sort((a, b) => b.updated - a.updated); if (n !== drawn) return;
  const folders = [...new Set(docs.map(d => d.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b)); if (fold !== '*' && !folders.includes(fold)) fold = '*'; const ws = low($('#scQ').value).split(/\s+/).filter(Boolean), ul = $('#scList');
  $('#scShut').hidden = !shut; $('#scFind').hidden = shut || docs.length < 2; $('#scNone').hidden = shut || docs.length > 0; $('#scSafe').hidden = shut; $('#vMk').hidden = !docs.length; $('#vPw').hidden = !docs.length && !lock; $('#vPw').querySelector('span').textContent = lock ? 'Remove the password' : 'Set a password'; $('#vNow').hidden = !lock;
  const fs = $('#scFolds'); fs.hidden = !folders.length; fs.textContent = ''; for (const f of ['*', ...folders]) { const b = document.createElement('button'); b.type = 'button'; b.textContent = f === '*' ? 'All scans' : f; b.setAttribute('aria-pressed', f === fold); b.addEventListener('click', async () => { fold = f; await library(); const x = [...fs.children].find(c => c.getAttribute('aria-pressed') === 'true'); if (x) x.focus(); }); fs.append(b); }
  const unread = docs.reduce((a, d) => a + d.pages.filter(i => !d.words || d.words[i] === undefined).length, 0); $('#scRead').hidden = !unread || $('#scFind').hidden; if (!reading) $('#scRead').textContent = `Find words inside: read ${plural(unread, 'page')}`;
  const list = docs.filter(d => fold === '*' || d.folder === fold).map(d => [d, hit(d, ws)]).filter(x => x[1] !== null), old = document.createDocumentFragment();
  for (const [d, where] of list) { const first = await get('pages', d.pages[0]), li = document.createElement('li'); if (n !== drawn) return; li.innerHTML = `<button type="button" class="lo"><i></i><b>${esc(d.name)}</b><span>${where ? esc(where) : `${plural(d.pages.length, 'page')}, ${dayOf(d.updated)}${d.folder && fold === '*' ? ', ' + esc(d.folder) : ''}`}</span></button><button type="button" class="ld" aria-label="Delete ${esc(d.name)}">${BIN}</button>`;
    if (first && first.thumb) { const i = document.createElement('img'); i.alt = ''; i.src = url(first, 'thumb'); li.querySelector('i').append(i); }
    li.querySelector('.lo').addEventListener('click', () => openDoc(d.id)); li.querySelector('.ld').addEventListener('click', async () => { if (!await sure('Delete this scan?', `“${d.name}” with ${plural(d.pages.length, 'page')} is removed from this device. This cannot be undone.`, 'Delete')) return; for (const id of d.pages) await del('pages', id); await del('docs', d.id); library(); }); old.append(li); }
  ul.textContent = ''; ul.append(old); $('#scHits').textContent = !docs.length ? '' : ws.length ? list.length ? plural(list.length, 'scan') + ' found.' : `Nothing found.${unread ? ' Some pages were not read yet.' : ''}` : '';
}
let qt = 0; $('#scQ').addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(library, 180); });
/* read every page that was not read yet, so its words can be found */
let reading = false; $('#scRead').addEventListener('click', async () => {
  const b = $('#scRead'); if (reading) { reading = false; return; } reading = true; let bad = 0;
  try { for (const d0 of await all('docs')) for (const id of d0.pages) { if (!reading) return; const d = await get('docs', d0.id); if (!d || (d.words && d.words[id] !== undefined)) continue; const p = doc && doc.id === d.id ? pages.find(x => x.id === id) : await get('pages', id); if (!p || !p.out) continue; const say = (k, v) => { b.textContent = `Stop. ${d.name}: ${k === 'load' ? 'getting the reader ' : 'page ' + (d.pages.indexOf(id) + 1) + ' '}${Math.round(v * 100)}%`; }; say('read', 0); try { await readPage(p, say); await learn(p); } catch (e) { if (++bad > 1) throw e; } } }
  catch (e) { toast(navigator.onLine === false ? 'The text reader needs the internet the first time.' : 'The pages could not be read. Try again.', true); } finally { reading = false; library(); }
});
/* the words of a page go to its scan, and a scan without a name of its own gets one from its first page */
async function learn(p) {
  if (!hasText(p)) return; const own = doc && doc.id === p.doc, d = own ? doc : await get('docs', p.doc); if (!d) return; const L = p.said.lines; (d.words = d.words || {})[p.id] = L.map(l => l.t).join(' ').slice(0, 20000);
  if (d.auto && d.pages[0] === p.id || (d.auto && own && pages[0] === p)) { const top = L.filter(l => l.y0 < .45 && l.sure > .85 && /\p{L}{3}/u.test(l.t) && l.t.length > 3), big = Math.max(0, ...top.map(l => l.y1 - l.y0)), t = top.find(l => l.y1 - l.y0 > big * .8); if (t) { d.name = `${t.t.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 44).trim()} ${dayOf(d.created)}`; delete d.auto; if (own) $('#scName').value = d.name; } }
  if (own) await saveDoc(); else await put('docs', d);
}

/* ---------- folders ---------- */
const fd = $('#dFo'); const folderSay = () => { $('#scFo').querySelector('span').textContent = doc && doc.folder ? doc.folder : 'No folder'; };
$('#scFo').addEventListener('click', async () => { const l = [...new Set((await all('docs')).map(d => d.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b)), box = $('#fL'); box.textContent = ''; for (const f of ['', ...l]) { const b = document.createElement('button'); b.type = 'button'; b.textContent = f || 'No folder'; b.setAttribute('aria-pressed', (doc.folder || '') === f); b.addEventListener('click', () => toFolder(f)); box.append(b); } $('#fN').value = ''; fd.showModal(); });
const toFolder = f => { if (f) doc.folder = f; else delete doc.folder; fd.close(); folderSay(); saveDoc(); };
$('#fOk').addEventListener('click', () => { const v = $('#fN').value.replace(/\s+/g, ' ').trim().slice(0, 40); if (v) toFolder(v); else $('#fN').focus(); }); $('#fN').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#fOk').click(); } });

/* ---------- password, backup, restore ---------- */
const vd = $('#dVa'); let vm = '', vfile = null, vbusy = false;
const VT = { set: ['Set a password', 'Your scans are encrypted on this device. If you forget the password, nobody can open them again, and we cannot help. Save a backup first.', 'Set the password'], open: ['Your scans are locked', 'Enter your password to open them.', 'Unlock'], off: ['Remove the password', 'Enter it once more. Your scans are then stored without encryption.', 'Remove it'], back: ['Save a backup', 'One file with all your scans and folders. Keep it in your cloud or on a computer. A password is optional, but without one anybody with the file can open it.', 'Save the backup'], rest: ['This backup has a password', 'Enter the password it was saved with.', 'Open the backup'] };
function vault(m) { vm = m; const [h, p, y] = VT[m], two = m === 'set'; $('#vH').textContent = h; $('#vP').textContent = p; $('#vGo').textContent = y; $('#vA').value = $('#vB').value = ''; $('#vBw').hidden = !two; $('#vAl').textContent = m === 'back' ? 'Password (optional)' : 'Password'; $('#vA').autocomplete = $('#vB').autocomplete = two || m === 'back' ? 'new-password' : 'current-password'; $('#vS').textContent = ''; $('#vWipe').hidden = m !== 'open'; if (!vd.open) vd.showModal(); $('#vA').focus(); }
const ALL = ['docs', 'pages', 'signs'];
async function reseal(k, say) { const old = vkey, todo = []; for (const s of ALL) for (const id of await tx(s, 'readonly', x => x.getAllKeys())) todo.push([s, id]); let n = 0; for (const [s, id] of todo) { vkey = old || k; const o = await get(s, id); vkey = k; if (o) await put(s, o); say(++n, todo.length); } vkey = k; }
async function* everything() { for (const s of ['docs', 'pages', 'signs']) for (const id of db ? await tx(s, 'readonly', x => x.getAllKeys()) : [...mem[s].keys()]) { const rec = await get(s, id); if (rec) yield { store: s, rec: s === 'pages' ? clean(rec) : rec }; } }
$('#vF').addEventListener('submit', async e => {
  e.preventDefault(); if (vbusy) return; const a = $('#vA').value, s = $('#vS'), pc = (n, t) => { s.textContent = `Working: ${n} of ${t}`; }; if (vm === 'set' && a.length < 6) { s.textContent = 'Use at least 6 characters.'; return $('#vA').focus(); } if (vm === 'set' && a !== $('#vB').value) { s.textContent = 'The two passwords are not the same.'; return $('#vB').focus(); } if (vm !== 'back' && !a) return $('#vA').focus();
  vbusy = true; $('#vGo').disabled = true; s.textContent = 'Working…';
  try {
    if (vm === 'set') { if (!db || !window.crypto || !crypto.subtle) { s.textContent = 'This browser keeps no scans, so there is nothing to lock.'; return; } const n = await ScanVault.newLock(a); await tx('meta', 'readwrite', x => x.put(n.meta)); lock = n.meta; await reseal(n.k, pc); vd.close(); toast('Password set. Your scans are locked when you close this page.'); }
    else if (vm === 'open') { const k = await ScanVault.tryLock(a, lock); if (!k) { s.textContent = 'That password is not right.'; $('#vA').select(); return; } vkey = k; vd.close(); }
    else if (vm === 'off') { const k = await ScanVault.tryLock(a, lock); if (!k) { s.textContent = 'That password is not right.'; $('#vA').select(); return; } vkey = k; const todo = []; for (const x of ALL) for (const id of await tx(x, 'readonly', y => y.getAllKeys())) todo.push([x, id]); let n = 0; for (const [x, id] of todo) { vkey = k; const o = await get(x, id); if (o) await tx(x, 'readwrite', y => y.put(o)); pc(++n, todo.length); } await tx('meta', 'readwrite', x => x.delete('lock')); lock = vkey = null; vd.close(); toast('The password is removed.'); }
    else if (vm === 'back') { const b = await ScanVault.backup(everything(), a, n => { s.textContent = `Working: ${n}`; }), u = URL.createObjectURL(b); Kit.save(u, `Dilia Scan backup ${new Date().toISOString().slice(0, 10)}.diliascan`); setTimeout(() => URL.revokeObjectURL(u), 60000); window.__scan.backup = b; vd.close(); toast(`Backup saved in your downloads, ${kb(b.size)}.`); }
    else if (vm === 'rest') await bring(vfile, a);
  } catch (x) { s.textContent = x && x.message === 'password' ? 'That password is not right.' : 'That did not work. Your scans were not deleted. Try again.'; } finally { vbusy = false; $('#vGo').disabled = false; library(); }
});
/* only what the app itself would have written is taken from a file */
const sane = { id: v => typeof v === 'string' && /^[a-z0-9]{6,40}$/.test(v), pic: b => b instanceof Blob && /^image\/(jpeg|png|webp|heic|heif|bmp|gif|avif)$|^$/.test(b.type), quad: q => Array.isArray(q) && q.length === 4 && q.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) };
function trust(store, r) {
  if (!r || !sane.id(r.id)) return null; const txt = (v, n) => typeof v === 'string' ? v.slice(0, n) : '', num = v => Number.isFinite(v) ? v : 0, look = v => LOOK[v] ? v : 'auto', pt = a => (Array.isArray(a) ? a : []).filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map(p => [p[0], p[1]]), hue = v => /^#[0-9a-f]{6}$/i.test(v) ? v : INK.black;
  if (store === 'docs') { const o = { id: r.id, name: txt(r.name, 80) || 'Scan', created: num(r.created), updated: num(r.updated), pages: (Array.isArray(r.pages) ? r.pages : []).filter(sane.id), look: look(r.look) }; if (r.folder) o.folder = txt(r.folder, 40); if (r.words && typeof r.words === 'object') { o.words = {}; for (const i of o.pages) if (typeof r.words[i] === 'string') o.words[i] = r.words[i].slice(0, 20000); } return o; }
  if (store === 'signs') return sane.pic(r.img) ? { id: r.id, img: r.img, ar: num(r.ar) || .4, ink: INK[r.ink] ? r.ink : 'black', made: num(r.made) } : null;
  if (store !== 'pages' || !sane.id(r.doc) || !sane.pic(r.out) || !sane.pic(r.thumb)) return null;
  const base = x => ({ id: x.id, look: look(x.look), rot: [0, 90, 180, 270].includes(x.rot) ? x.rot : 0, ver: num(x.ver), w: Math.max(1, num(x.w)), h: Math.max(1, num(x.h)), sure: !!x.sure, hand: !!x.hand, soft: !!x.soft, cut: txt(x.cut, 60), paper: txt(x.paper, 10), out: x.out, ...(sane.quad(x.quad) ? { quad: x.quad } : { quad: [[0, 0], [1, 0], [1, 1], [0, 1]] }), ...(sane.pic(x.orig) ? { orig: x.orig } : {}) }), o = { ...base(r), doc: r.doc, thumb: r.thumb };
  if (KIND[r.kind]) { o.kind = r.kind; o.parts = (Array.isArray(r.parts) ? r.parts : []).filter(f => f && sane.id(f.id) && sane.pic(f.out) && sane.pic(f.orig)).slice(0, 2).map(f => ({ ...base(f), face: r.kind })); if (!o.parts.length) return null; } else if (!o.orig) return null;
  if (sane.pic(r.base) && r.base) o.base = r.base; if (['blue', 'red', 'both'].includes(r.ink)) o.ink = r.ink; o.rub = (Array.isArray(r.rub) ? r.rub : []).map(s => ({ t: 'rub', r: num(s && s.r), pts: pt(s && s.pts) })).filter(s => s.pts.length); o.draw = (Array.isArray(r.draw) ? r.draw : []).filter(s => s && ['pen', 'hi', 'box'].includes(s.t)).map(s => ({ t: s.t, r: num(s.r), c: hue(s.c), pts: pt(s.pts) })).filter(s => s.pts.length);
  o.marks = (Array.isArray(r.marks) ? r.marks : []).filter(m => m && sane.pic(m.img)).map(m => ({ img: m.img, ar: num(m.ar) || .3, cx: num(m.cx), cy: num(m.cy), s: num(m.s) || .2, rot: num(m.rot), ink: INK[m.ink] ? m.ink : 'black', ...(m.kind === 'text' ? { kind: 'text', text: txt(m.text, 600), w0: num(m.w0) || 100, ...(m.wm ? { wm: 1 } : {}) } : {}) })); return o;
}
async function bring(f, pw) {
  let docs = 0, same = 0; const skip = new Set(), take = new Map(), got = new Set();
  for await (const { store, rec } of ScanVault.restore(f, pw)) { const r = trust(store, rec); if (!r) continue; if (store === 'docs') { const old = await get('docs', r.id); if (old && old.updated >= r.updated) { skip.add(r.id); same++; } else take.set(r.id, r); } else if (store === 'pages') { if (take.has(r.doc)) { await put('pages', r); got.add(r.id); } } else if (!await get('signs', r.id)) await put('signs', r); $('#vS').textContent = `Working: ${got.size} pages`; }
  for (const d of take.values()) { d.pages = d.pages.filter(i => got.has(i)); if (d.pages.length) { await put('docs', d); docs++; } }
  if (vd.open) vd.close(); toast(`${plural(docs, 'scan')} added.${same ? ` ${plural(same, 'scan')} ${same === 1 ? 'was' : 'were'} here already.` : ''}`); library();
}
$('#vMk').addEventListener('click', () => vault('back')); $('#vPw').addEventListener('click', () => vault(lock ? 'off' : 'set')); $('#vUn').addEventListener('click', () => vault('open')); $('#vNow').addEventListener('click', () => shutNow()); $('#vNo').addEventListener('click', () => { if (!vbusy) vd.close(); }); vd.addEventListener('cancel', e => { if (vbusy) e.preventDefault(); });
$('#vGet').addEventListener('click', () => { $('#vPick').value = ''; $('#vPick').click(); });
$('#vPick').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; try { const h = await ScanVault.head(f); vfile = f; if (h.locked) vault('rest'); else { toast('Opening the backup…'); await bring(f, ''); } } catch (x) { toast(x.message === 'type' ? 'This is not a Dilia Scan backup.' : 'The backup is damaged or not complete. What could be read was added.', true); library(); } });
$('#vWipe').addEventListener('click', async () => { vd.close(); if (!await sure('Delete all locked scans?', 'Without the password they cannot be opened. This removes every scan on this device, and it cannot be undone.', 'Delete all')) return; for (const s of ALL) await tx(s, 'readwrite', x => x.clear()); await tx('meta', 'readwrite', x => x.delete('lock')); lock = vkey = null; library(); });
/* nothing is taken or added while the library is locked */
const free = () => { if (!locked()) return true; vault('open'); return false; };
async function shutNow() { if (!lock || pending) return; await job; if (doc) { await saveDoc(); doc = null; pages = []; } for (const u of urls.values()) URL.revokeObjectURL(u); urls.clear(); grid.textContent = ''; vkey = null; $$('dialog[open]').forEach(d => d.close()); $('#scQ').value = ''; show('start'); }
let away = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) away = Date.now(); else if (lock && vkey && away && Date.now() - away > 600000) shutNow(); });
async function openDoc(id) { const d = await get('docs', id); if (!d) return; doc = d; pages = (await Promise.all(d.pages.map(i => get('pages', i)))).filter(p => p && p.out); $('#scName').value = d.name; folderSay(); show('doc'); draw(); $('#scName').focus({ preventScroll: true }); }
function show(s) { root.dataset.state = s; $('#scStart').hidden = $('#scText').hidden = s !== 'start'; $('#scDoc').hidden = s !== 'doc'; library(); scrollTo(0, 0); }
$('#scHome').addEventListener('click', async () => { await job; await saveDoc(); if (doc && !pages.length) await del('docs', doc.id); doc = null; pages = []; show('start'); });
$('#scName').addEventListener('change', e => { if (doc) { doc.name = e.target.value.trim() || doc.name; delete doc.auto; e.target.value = doc.name; saveDoc(); } });
function sure(h, p, yes, no) { return new Promise(ok => { const d = $('#dAsk'); $('#aN').textContent = no || 'Keep'; $('#aH').textContent = h; $('#aP').textContent = p; $('#aY').textContent = yes; let v = false; $('#aY').onclick = () => { v = true; d.close(); }; $('#aN').onclick = () => d.close(); d.onclose = () => ok(v); d.showModal(); $('#aN').focus(); }); }

/* ---------- page grid ---------- */
const grid = $('#scGrid');
function draw() {
  if (!doc) return; const keep = document.activeElement && document.activeElement.closest('#scGrid li');
  pages.forEach((p, i) => { let li = document.getElementById('p-' + p.id); const sig = [p.busy, p.ver, i, pages.length, p.sure, p.soft, p.cut].join(); if (!li) { li = document.createElement('li'); li.id = 'p-' + p.id; li.dataset.id = p.id; } if (grid.children[i] !== li) grid.insertBefore(li, grid.children[i] || null); if (li.dataset.sig === sig) return; li.dataset.sig = sig;
    const note = p.busy ? '' : !p.sure ? 'Check the sides' : p.cut ? 'Cut off?' : p.soft ? 'Blurred?' : '';
    li.innerHTML = p.busy ? `<div class="pb"><i class="spin"></i><span>Working…</span></div><b>${i + 1}</b>` : `<button type="button" aria-label="Page ${i + 1}${note ? ', ' + note.replace('?', '') : ''}. Open"><img alt="" src="${url(p, 'thumb')}" width="${p.w}" height="${p.h}"></button>${note ? `<em>${note}</em>` : ''}<b>${i + 1}</b>`;
    const b = li.querySelector('button'); if (b) b.addEventListener('click', () => { if (p.sure || p.hand) return edit(p); if (p.parts) face = Math.max(0, p.parts.findIndex(f => !f.sure && !f.hand)); sides(p); }); });
  for (const li of [...grid.children]) if (!pages.some(p => p.id === li.dataset.id)) li.remove(); if (keep && !document.contains(keep) && grid.firstElementChild) (grid.querySelector('button') || $('#scMore')).focus();
  const bad = pages.filter(p => !p.busy && !p.sure).length; $('#scSum').textContent = !pages.length ? 'No pages yet.' : pending ? `Working on ${plural(pending, 'page')}…` : plural(pages.length, 'page') + (bad ? `. ${bad === 1 ? 'One page needs' : bad + ' pages need'} a look at the sides.` : ', in the order shown. Drag to move a page.');
  const ready = pages.length && !pending; $('#scOut').disabled = $('#scLook').disabled = $('#eSh').disabled = !ready;
}
Sortable.create(grid, { animation: 180, delay: 140, delayOnTouchOnly: true, ghostClass: 'ghost', onEnd() { const o = [...grid.children].map(l => l.dataset.id); pages.sort((a, b) => o.indexOf(a.id) - o.indexOf(b.id)); draw(); saveDoc(); } });

/* ---------- camera ---------- */
const cam = $('#dCam'), vid = $('#cV'), PHONE = matchMedia('(pointer: coarse)').matches; let stream = null, shots = 0, mode = 'doc', half = null, retake = null, starting = false, photo = null;
const camSay = t => { $('#cM').textContent = t; };
const ASK = { book: 'Both pages of the book inside the frame', doc: 'Keep all four corners inside the frame', id: 'Front of the card inside the frame', pass: 'The page with the photo inside the frame' };
function setMode(m) { mode = m; cam.dataset.mode = m; $$('#cK button').forEach(b => { const on = b.dataset.kind === m; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }); frame(); }
const askNow = () => retake && retake.i ? 'Back of the card inside the frame' : half ? 'Now the back of the card' : ASK[mode];
$$('#cK button').forEach((b, i, l) => { b.addEventListener('click', () => { if (b.dataset.kind === mode) return; half = null; setMode(b.dataset.kind); if (stream) camSay(askNow()); }); b.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const n = l[(i + d + l.length) % l.length]; n.focus(); n.click(); }); });
function camCount() { $('#cN').textContent = shots; $('#cD').disabled = !shots; const p = pages.filter(x => x.thumb && !x.busy).pop(), i = $('#cThumb'); if (shots && p) { i.src = url(p, 'thumb'); i.hidden = false; } else i.hidden = true; }
async function camera(re, kind) {                                     // re: {p, i} takes that page (or that face of a card) again
  await begun; if (!free()) return; retake = re || null; half = null; shots = 0; setMode(re ? re.p.kind || 'doc' : kind || 'doc'); $('#cK').hidden = !!re; camCount(); worker(); ask({ op: 'warm' }).catch(() => {});
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { snapApp(); return; }
  if (starting) return; starting = true; cam.showModal(); $('#cS').disabled = true; $('#cT').hidden = true; camSay('Starting the camera. Choose Allow if the browser asks.');
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 4032 }, height: { ideal: 3024 }, frameRate: { ideal: 30 } } }); if (!cam.open) { s.getTracks().forEach(t => t.stop()); return; }
    stream = s; vid.srcObject = s; await vid.play(); const t = s.getVideoTracks()[0], cap = t.getCapabilities ? t.getCapabilities() : {}; photo = null; if (typeof ImageCapture === 'function') try { photo = new ImageCapture(t); } catch (e) { photo = null; }
    if (Array.isArray(cap.focusMode) && cap.focusMode.includes('continuous')) t.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    if (!photo && cap.width && cap.width.max > vid.videoWidth * 1.2) try { await t.applyConstraints({ width: { ideal: cap.width.max }, height: { ideal: cap.height ? cap.height.max : 3024 } }); await new Promise(r => setTimeout(r, 250)); } catch (e) { /* stays as it is */ }
    frame(); $('#cT').hidden = !cap.torch; $('#cS').disabled = false; const big = Math.max(vid.videoWidth, vid.videoHeight); root.dataset.cam = vid.videoWidth + 'x' + vid.videoHeight + (photo ? '+photo' : '');
    camSay(PHONE && !photo && big < 2500 && mode === 'doc' ? 'Hold the phone still. For the sharpest page press Camera app.' : askNow()); $('#cS').focus({ preventScroll: true });
    t.addEventListener('ended', () => { if (stream === s) camSay('The camera stopped. Close and open it again, or press Camera app.'); });
  } catch (e) { camSay(e && e.name === 'NotAllowedError' ? 'The camera is blocked. Allow it in the browser settings, or press Camera app.' : e && e.name === 'NotFoundError' ? 'No camera found. Close this and choose photos instead.' : 'The camera did not start. Press Camera app instead.'); }
  finally { starting = false; }
}
function frame() {                                                     // the corners sit inside the picture itself, clear of the buttons
  const W = cam.clientWidth, H = cam.clientHeight, w = vid.videoWidth, h = vid.videoHeight; if (!w || !W) return; const k = Math.min(W / w, H / h), x = (W - w * k) / 2, y = (H - h * k) / 2, m = Math.min(w, h) * k * .05;
  let t = Math.max(y + m, 80), b = Math.max(y + m, 236), l = x + m; const K = KIND[mode]; if (K) { const fw = Math.min(W - 2 * l, (H - t - b) * K.ratio), fh = fw / K.ratio; l = (W - fw) / 2; t += (H - t - b - fh) / 2; b = H - t - fh; }
  $('.cframe').style.inset = `${t}px ${l}px ${b}px`;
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
  if ($('#cS').dataset.wake) { delete $('#cS').dataset.wake; const n = shots, h = half; cam.close(); await camera(retake, mode); shots = n; half = h; camCount(); camSay(askNow()); return; }
  if (!stream || snapping) return; snapping = true; const m = mode, h = half; const f = $('#cFl'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); if (navigator.vibrate) navigator.vibrate(20);
  try {
    let b = null; if (photo) try { const o = {}, c = photo.getPhotoCapabilities ? await photo.getPhotoCapabilities() : null; if (c && c.imageWidth && c.imageWidth.max) { o.imageWidth = Math.min(4608, c.imageWidth.max); if (c.imageHeight) o.imageHeight = Math.round(o.imageWidth * c.imageHeight.max / c.imageWidth.max); } b = await Promise.race([photo.takePhoto(o), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]); } catch (e) { photo = null; b = null; }
    if (!b || !b.size) b = await sharpest();
    await took([b], m, h);
  } catch (e) { camSay('That photo did not work. Try again.'); } finally { snapping = false; }
}
async function took(files, m = mode, h = half) {                  // m, h: what was chosen when the button was pressed
  if (retake) { const { p, i } = retake; retake = null; if (cam.open) cam.close(); await swap(p, files[0], i); return; }
  if (m === 'book') { addBook(files); shots += files.length; camCount(); camSay('Two pages taken. Turn the page, or press Done.'); return; }
  if (m !== 'doc') {
    if (h) { const p = h; half = null; faces(p, files); camSay('Both sides taken. Next card, or press Done.'); return; }
    const l = await addCard(files, m); if (!l.length) return; shots += l.length; if (m === 'id' && mode === 'id' && files.length === 1) half = l[0]; camCount(); camSay(mode !== m ? askNow() : half ? 'Now the back of the card. No back? Press Done.' : 'Passport taken. Next one, or press Done.'); return;
  }
  shots += files.length; add(files); camCount(); if (cam.open) camSay(`Page ${shots} taken. Next page, or press Done.`);
}
$('#cS').addEventListener('click', shoot); $('#cX').addEventListener('click', () => cam.close()); $('#cD').addEventListener('click', () => cam.close());
$('#cT').addEventListener('click', async e => { const b = e.currentTarget, on = b.getAttribute('aria-pressed') !== 'true', t = stream && stream.getVideoTracks()[0]; if (!t) return; try { await t.applyConstraints({ advanced: [{ torch: on }] }); b.setAttribute('aria-pressed', on); } catch (x) { b.hidden = true; } });
let handing = false; cam.addEventListener('close', () => { if (!handing) half = null; handing = false; });
const snapApp = () => { $('#scSnap').value = ''; $('#scSnap').click(); };
$('#cApp').addEventListener('click', () => { handing = true; cam.close(); snapApp(); });
$('#scSnap').addEventListener('change', async e => { const f = [...e.target.files]; if (!f.length) return; await took(f); if (half) backAsk(half); });
$('#scCam').addEventListener('click', () => camera()); $('#scMore').addEventListener('click', () => camera());
let want = 'doc'; const pick = k => { if (!free()) return; want = k; $('#scFile').value = ''; $('#scFile').click(); }; $('#scPick').addEventListener('click', () => pick('doc')); $('#scMoreP').addEventListener('click', () => pick('doc'));
$('#scFile').addEventListener('change', e => { const f = [...e.target.files]; want === 'doc' ? add(f) : want === 'book' ? addBook(f) : addCard(f, want); });
/* ID card and passport: camera or photos */
const kd = $('#dKd'); let kk = 'id'; const kind = k => { kk = k; $('#kH').textContent = { id: 'ID card', pass: 'Passport', book: 'Book' }[k]; $('#kP').textContent = k === 'book' ? 'Photograph the open book from above, both pages in one photo. They become two pages, and bent lines are made straight.' : k === 'id' ? 'Front and back come on one A4 page, in the real size of the card. Choosing photos? Take the front first, then the back.' : 'The page with your photo comes on one A4 page, in its real size.'; kd.showModal(); };
$('#scId').addEventListener('click', () => kind('id')); $('#scPass').addEventListener('click', () => kind('pass')); $('#scBook').addEventListener('click', () => kind('book')); $('#kC').addEventListener('click', () => { kd.close(); camera(null, kk); }); $('#kF').addEventListener('click', () => { kd.close(); pick(kk); });
async function backAsk(p) { half = null; if (await sure('Now the back?', 'Take a photo of the back of the card. It comes on the same page.', 'Take the back', 'Not needed')) { half = p; mode = 'id'; snapApp(); } }
 Kit.dropAnywhere(f => { if (!$('dialog[open]')) add([...f]); });

/* ---------- one page ---------- */
const ed = $('#dEd'); let cur = null, tick = 0, face = 0;                // face: which side of a card the tools work on
const src = () => cur.parts ? cur.parts[face] || cur.parts[0] : cur;
const busy = v => { $('#eB').hidden = !v; $$('#dEd .ebar button, #dEd .elooks button, #eSh, #eCb').forEach(b => { b.disabled = v; }); };
function edit(p) { if (cur !== p) face = 0; cur = p; if (p.parts && face >= p.parts.length) face = 0; if (!ed.open) ed.showModal(); paint(); tiles(); }
function paint() {
  cpOff(); const p = cur, i = pages.indexOf(p); $('#eCb').hidden = !!p.parts; $('#eT').textContent = `Page ${i + 1} of ${pages.length}`; $('#eI').src = url(p, 'out'); $('#eI').alt = `Scanned page ${i + 1}, ${LOOK[p.look].toLowerCase()}`; $('#ePrev').disabled = i < 1; $('#eNext').disabled = i >= pages.length - 1;
  $('#eFl').hidden = $('#eIk').hidden = !!p.parts; $('#eFl').querySelector('span').textContent = p.before ? 'Undo flatten' : 'Flatten'; const w = $('#eW'), q = src(), okay = q.sure || (p.parts && q.hand), tiny = p.parts && small(q); w.hidden = okay && !q.soft && !q.cut && !tiny; w.textContent = !okay ? 'The sides are not certain. Press Sides to check them.' : q.cut ? `The ${q.cut} of the ${p.kind === 'id' ? 'card' : p.kind ? 'passport' : 'paper'} is outside the photo. Press Retake and hold the phone higher.` : tiny ? 'This side is small in the photo. Retake it from closer for sharper text.' : 'This page looks blurred. Retake it for sharper text.';
  $('#eF').hidden = p.kind !== 'id'; $$('#eF button').forEach((b, i) => { const has = p.parts && p.parts[i]; b.textContent = has ? KIND.id.faces[i] : 'Add the back'; b.setAttribute('aria-pressed', !!has && i === face); });
  $$('.elooks button').forEach(b => { b.setAttribute('aria-checked', b.dataset.look === p.look); b.tabIndex = b.dataset.look === p.look ? 0 : -1; if (b.dataset.look === p.look) { const l = b.parentNode; if (b.offsetLeft < l.scrollLeft || b.offsetLeft + b.offsetWidth > l.scrollLeft + l.clientWidth) l.scrollLeft = b.offsetLeft - (l.clientWidth - b.offsetWidth) / 2; } });
}
async function tiles() {                                             // the five looks as small pictures of this very page
  const p = src(), n = ++tick; await queue(async () => { try { let r = await ask({ op: 'tiles', key: p.key, rot: p.rot || 0 }); if (r.miss) { if (n !== tick) return; const im = await pixels(p.orig); p.key = p.id + ':t' + n; await ask({ op: 'page', key: p.key, data: im.data, w: im.w, h: im.h, quad: p.quad.map(q => [q[0] * im.w, q[1] * im.h]), look: 'photo', rot: 0, ratio: p.face ? KIND[p.face].ratio : 0 }, [im.data]); r = await ask({ op: 'tiles', key: p.key, rot: p.rot || 0 }); }
    if (n !== tick || r.miss) return; $$('.elooks canvas').forEach((c, i) => { const t = r.tiles[i], s = canvasOf(t), k = Math.max(90 / t.w, 110 / t.h), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, 90, 110); g.drawImage(s, 0, 0, t.w * k, t.h * k); s.width = 0; }); } catch (e) { /* the names stay */ } });
}
async function change(f) { const p = cur; if (!p || p.busy) return; busy(true); await queue(async () => { try { await f(p); await saveDoc(); } catch (e) { toast('That did not work. The page stays as it was.', true); } }); busy(false); if (cur === p && ed.open) paint(); draw(); }
$$('.elooks button').forEach((b, i, l) => { b.addEventListener('click', () => { if (cur.look !== b.dataset.look) change(p => { p.look = b.dataset.look; return relook(p); }); }); b.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const n = l[(i + d + l.length) % l.length]; n.focus(); n.click(); }); });
const rotate = d => change(async p => {
  const f = src(); f.rot = ((f.rot || 0) + d + 360) % 360; if (p.parts) { moved(p); await look1(f); await compose(p); return; }
  p.rub = (p.rub || []).map(s => E.turn(s, d)); p.draw = (p.draw || []).map(s => E.turn(s, d)); for (const m of p.marks || []) { const { cx, cy } = m; m.cx = d > 0 ? 1 - cy : cy; m.cy = d > 0 ? cx : 1 - cx; m.rot = (m.rot + d + 360) % 360; } await relook(p);
}).then(tiles);
$$('#eF button').forEach((b, i) => b.addEventListener('click', () => { if (cur.parts[i]) { face = i; paint(); tiles(); } else { const p = cur; ed.close(); camera({ p, i }); } }));
$('#eL').addEventListener('click', () => rotate(-90)); $('#eR').addEventListener('click', () => rotate(90));
$('#ePrev').addEventListener('click', () => { const p = pages[pages.indexOf(cur) - 1]; if (p && !p.busy) edit(p); }); $('#eNext').addEventListener('click', () => { const p = pages[pages.indexOf(cur) + 1]; if (p && !p.busy) edit(p); });
$('#eX').addEventListener('click', () => ed.close()); ed.addEventListener('close', () => { tick++; const li = cur && document.getElementById('p-' + cur.id), b = li && li.querySelector('button'); if (b) b.focus(); });
$('#eCrop').addEventListener('click', () => sides(cur));
$('#eRe').addEventListener('click', () => { const p = cur, i = p.parts ? face : undefined; ed.close(); camera({ p, i }); });
$('#eDel').addEventListener('click', async () => { const p = cur; if (!await sure('Delete this page?', `Page ${pages.indexOf(p) + 1} is removed from this scan. This cannot be undone.`, 'Delete')) return; p.gone = 1; const i = pages.indexOf(p); pages = pages.filter(x => x !== p); ed.close(); draw(); await del('pages', p.id); await saveDoc(); if (pages.length) edit(pages[Math.min(i, pages.length - 1)]); });
async function swap(p, file, i) { if (p.parts) { face = i; await faces(p, [file], i); edit(p); return; } p.marks = []; p.rub = []; p.draw = []; delete p.ink; delete p.before; p.orig = file.slice(0, file.size, file.type); p.busy = 1; p.rot = 0; pending++; draw(); await queue(async () => { try { await render(p); } catch (e) { toast('The photo could not be read.', true); } p.busy = 0; pending--; await saveDoc(); draw(); }); edit(p); }

/* ---------- sides ---------- */
const sd = $('#dSd'), sc = $('#sC'), sz = $('#sZ'), sh = $('#sH'); let sp = null, sq = null, sb = null, sk = 1, drag = null;
const NAMES = ['Top left corner', 'Top right corner', 'Bottom right corner', 'Bottom left corner', 'Top side', 'Right side', 'Bottom side', 'Left side'];
sh.innerHTML = NAMES.map((n, i) => `<button type="button" class="${i < 4 ? 'hc' : 'hs'}" data-h="${i}" aria-label="${n}. Move with the arrow keys"></button>`).join('');
async function sides(p) {
  cur = p; p = sp = src(); sq = p.quad.map(q => [...q]); if (!sd.open) sd.showModal(); if (sb && sb.close) sb.close(); sb = null;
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
const redo = q => { const f = sp, p = cur; sd.close(); if (!ed.open) edit(p); change(async x => { moved(x); await render(f, q ? { quad: q } : {}); if (x.parts) await compose(x); }).then(tiles); };
$('#sOk').addEventListener('click', () => { const same = sq.every((q, i) => Math.abs(q[0] - sp.quad[i][0]) + Math.abs(q[1] - sp.quad[i][1]) < 1e-6); if (same && sp.sure) { sd.close(); if (!ed.open) edit(cur); return; } redo(sq); });
$('#sAll').addEventListener('click', () => { sq = [[0, 0], [1, 0], [1, 1], [0, 1]]; layout(); }); $('#sAuto').addEventListener('click', () => redo(null));

/* ---------- signature ---------- */
const sg = $('#dSg'), pad = $('#gC'), pg = pad.getContext('2d'), INK = { black: '#10131a', blue: '#1636b8', red: '#c4122f' }; let strokes = [], pen = null, ink = 'black';
const line = (g, k) => { g.strokeStyle = g.fillStyle = INK[ink]; g.lineCap = g.lineJoin = 'round'; for (const s of strokes) { if (s.length < 2) { g.beginPath(); g.arc(s[0][0] * k, s[0][1] * k, 1.7 * k, 0, 7); g.fill(); continue; } let a = s[0]; for (let i = 1; i < s.length; i++) { const p = s[i - 1], q = s[i], m = i === s.length - 1 ? q : [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; g.lineWidth = (p[2] + q[2]) / 2 * k; g.beginPath(); g.moveTo(a[0] * k, a[1] * k); g.quadraticCurveTo(p[0] * k, p[1] * k, m[0] * k, m[1] * k); g.stroke(); a = m; } } };
function ink1() { const d = Math.min(3, devicePixelRatio || 1), w = pad.clientWidth, h = pad.clientHeight; if (!w) return; pad.width = w * d; pad.height = h * d; line(pg, d); $('#gHint').hidden = strokes.length > 0; $('#gUse').disabled = $('#gClr').disabled = !strokes.length; }
pad.addEventListener('pointerdown', e => { if (pen) return; e.preventDefault(); const r = pad.getBoundingClientRect(); pen = { id: e.pointerId, r, t: e.timeStamp }; strokes.push([[e.clientX - r.left, e.clientY - r.top, 2.8]]); try { pad.setPointerCapture(e.pointerId); } catch (x) { /* fine without */ } ink1(); });
pad.addEventListener('pointermove', e => { if (!pen || e.pointerId !== pen.id) return; const s = strokes[strokes.length - 1]; for (const v of e.getCoalescedEvents ? e.getCoalescedEvents().concat(e) : [e]) { const x = v.clientX - pen.r.left, y = v.clientY - pen.r.top, l = s[s.length - 1], d = Math.hypot(x - l[0], y - l[1]); if (d < 1.5) continue; const sp = d / Math.max(1, v.timeStamp - pen.t), w = Math.max(1.5, 3.6 - sp * 1.1); s.push([x, y, l[2] * .7 + w * .3]); pen.t = v.timeStamp; } ink1(); });
for (const n of ['pointerup', 'pointercancel']) pad.addEventListener(n, e => { if (pen && e.pointerId === pen.id) { pen = null; ink1(); } });
$$('[data-ink]').forEach(b => b.addEventListener('click', () => { ink = b.dataset.ink; $$('[data-ink]').forEach(x => x.setAttribute('aria-pressed', x === b)); ink1(); }));
$('#gClr').addEventListener('click', () => { strokes = []; ink1(); }); new ResizeObserver(() => { if (sg.open) ink1(); }).observe(pad);
const trim = (c, min = 1) => {                                       // cut the empty space away; null when there is nothing
  const g = c.getContext('2d', { willReadFrequently: true }), { width: w, height: h } = c, d = g.getImageData(0, 0, w, h).data, X = new Uint32Array(w), Y = new Uint32Array(h); for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (d[i] > 90) { X[x]++; Y[y]++; }
  const a = X.findIndex(v => v >= min), b = X.findLastIndex ? X.findLastIndex(v => v >= min) : w - 1 - [...X].reverse().findIndex(v => v >= min), t = Y.findIndex(v => v >= min), u = Y.findLastIndex ? Y.findLastIndex(v => v >= min) : h - 1 - [...Y].reverse().findIndex(v => v >= min); if (a < 0 || t < 0) return null;
  const m = 6, x = Math.max(0, a - m), y = Math.max(0, t - m), W = Math.min(w, b + m + 1) - x, H = Math.min(h, u + m + 1) - y, o = document.createElement('canvas'); o.width = W; o.height = H; o.getContext('2d').drawImage(c, x, y, W, H, 0, 0, W, H); return o;
};
function offEdge(v, w, h) {                                          // table and paper edges reach the border of the photo, a signature does not. Single dots go too
  const seen = new Uint8Array(w * h), st = new Int32Array(w * h); let big = 0; const parts = [];
  for (let i = 0; i < w * h; i++) { if (seen[i] || v[i * 4 + 3] < 40) continue; let a = 0, z = 0, edge = false; st[z++] = i; seen[i] = 1; while (a < z) { const q = st[a++], x = q % w, y = q / w | 0; if (!x || !y || x === w - 1 || y === h - 1) edge = true; for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { const X = x + dx, Y = y + dy, n = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && !seen[n] && v[n * 4 + 3] >= 40) { seen[n] = 1; st[z++] = n; } } } if (!edge) big = Math.max(big, z); parts.push([i, z, edge]); }
  const keep = new Uint8Array(w * h); for (const [i, z, edge] of parts) { if (edge || z < big * .004) continue; let a = 0, e = 0; st[e++] = i; keep[i] = 1; while (a < e) { const q = st[a++], x = q % w, y = q / w | 0; for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { const X = x + dx, Y = y + dy, n = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && !keep[n] && v[n * 4 + 3] >= 40) { keep[n] = 1; st[e++] = n; } } } }
  for (let i = 0; i < w * h; i++) if (!keep[i]) v[i * 4 + 3] = 0;
}
async function signs() {
  const l = (await all('signs')).sort((a, b) => b.made - a.made), ul = $('#gL'); ul.hidden = !l.length; ul.textContent = '';
  for (const [i, s] of l.entries()) { const li = document.createElement('li'); li.innerHTML = `<button type="button" class="gs" aria-label="Use saved signature ${i + 1}"><img alt=""></button><button type="button" class="ld" aria-label="Delete saved signature ${i + 1}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`; const im = li.querySelector('img'), u = URL.createObjectURL(s.img); im.onload = () => URL.revokeObjectURL(u); im.src = u; li.querySelector('.gs').addEventListener('click', () => { sg.close(); lay({ img: s.img, ar: s.ar, ink: s.ink }); }); li.querySelector('.ld').addEventListener('click', async () => { if (!await sure('Delete this signature?', 'It is removed from this device. Pages that are signed already stay as they are.', 'Delete')) return; await del('signs', s.id); signs(); }); ul.append(li); }
}
function signNew() { strokes = []; sg.showModal(); ink1(); signs(); }
async function useSign(c, col) { const t = trim(c, 1); if (!t || t.width < 12) return false; const s = { id: uid(), img: await blobOf(t, 'image/png'), ar: t.height / t.width, ink: col, made: Date.now() }; if ($('#gKeep').checked) await put('signs', s); sg.close(); lay(s); return true; }
$('#gUse').addEventListener('click', async () => { const k = 1600 / pad.clientWidth, c = document.createElement('canvas'); c.width = 1600; c.height = Math.round(pad.clientHeight * k); line(c.getContext('2d'), k); await useSign(c, ink); });
$('#gPh').addEventListener('click', () => { $('#gFile').value = ''; $('#gFile').click(); });
$('#gFile').addEventListener('change', async e => {                  // a signature on paper: the scan engine whitens the paper, the ink stays
  const f = photosIn(e.target.files)[0]; if (!f) return; $('#gS').textContent = 'Reading the photo…';
  try {
    const good = await queue(async () => { const im = await pixels(f), r = await ask({ op: 'page', key: 'sign' + uid(), data: im.data, w: im.w, h: im.h, quad: [[0, 0], [im.w, 0], [im.w, im.h], [0, im.h]], look: 'bw', rot: 0 }, [im.data]), m = r.img, whole = canvasOf(m), s = scaled(whole, m.w, m.h, 1600), b = Math.round(Math.min(s.width, s.height) * .02), c = document.createElement('canvas'); c.width = s.width - 2 * b; c.height = s.height - 2 * b; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(s, -b, -b); const d = g.getImageData(0, 0, c.width, c.height), v = d.data, C = [1, 3, 5].map(i => parseInt(INK[ink].slice(i, i + 2), 16)); let n = 0; for (let i = 0; i < v.length; i += 4) { const a = Math.max(0, Math.min(255, (225 - v[i + 1]) * 1.45)); v[i] = C[0]; v[i + 1] = C[1]; v[i + 2] = C[2]; v[i + 3] = a; } offEdge(v, c.width, c.height); for (let i = 3; i < v.length; i += 4) if (v[i] > 90) n++; g.putImageData(d, 0, 0); const part = n / (c.width * c.height); return part > .0004 && part < .3 ? c : null; });
    $('#gS').textContent = ''; if (!good || !await useSign(good, ink)) $('#gS').textContent = 'No signature found. Sign with a dark pen on white paper and fill the photo with it.';
  } catch (x) { $('#gS').textContent = ''; failed(f); }
});
/* place it on the page: drag to move, the round handle turns and resizes */
const pl = $('#dPl'), ps = $('#pS'), pv = $('#pV'); let list = [], act = -1, grab = null;
const size0 = () => [ps.clientWidth, ps.clientHeight, Math.max(ps.clientWidth, ps.clientHeight)];
async function lay(m, at) { const p = cur; if (!pl.open) $('#pI').src = await under(p); if (cur !== p) return; if (!pl.open) list = (p.marks || []).map(x => ({ ...x })); if (m && m.kind === 'text') { const n = list.filter(x => x.kind).length; list.push({ rot: 0, cx: .5, cy: .3 + n % 8 * .06, ...m, s: m.wm ? m.s : Math.min(m.s, .9 * p.w / Math.max(p.w, p.h)) }); } else if (m) { const n = list.length; list.push({ img: m.img, ar: m.ar, ink: m.ink, cx: .7, cy: Math.max(.2, .84 - n % 5 * .12), s: Math.min(.3 * p.w, .16 * p.h / m.ar) / Math.max(p.w, p.h), rot: 0 }); } act = at === undefined ? list.length - 1 : at; if (!pl.open) pl.showModal(); fit(); const b = ps.querySelectorAll('.mk')[act]; if (b) b.focus({ preventScroll: true }); }
function fit() { if (!pl.open || !cur) return; const r = pv.getBoundingClientRect(), k = Math.min((r.width - 28) / cur.w, (r.height - 28) / cur.h); ps.style.width = Math.round(cur.w * k) + 'px'; ps.style.height = Math.round(cur.h * k) + 'px'; marks(true); }
new ResizeObserver(fit).observe(pv);
function marks(fresh) {
  if (fresh) { const f = document.activeElement && ps.contains(document.activeElement); ps.querySelectorAll('.mk').forEach(b => { URL.revokeObjectURL(b.firstChild.src); b.remove(); }); list.forEach((m, i) => { const b = document.createElement('div'); b.className = m.wm ? 'mk wm' : 'mk'; b.tabIndex = 0; b.setAttribute('role', 'group'); b.setAttribute('aria-label', `${m.kind ? 'Text: ' + m.text.slice(0, 40) : 'Signature'}. Arrow keys move it, plus and minus change the size, Delete removes it`); b.dataset.i = i; const im = document.createElement('img'); im.alt = ''; im.draggable = false; im.src = URL.createObjectURL(m.img); const h = document.createElement('i'); b.append(im, h); ps.append(b); }); if (f && act >= 0) ps.querySelectorAll('.mk')[act].focus({ preventScroll: true }); }
  const [W, H, L] = size0(); ps.querySelectorAll('.mk').forEach((b, i) => { const m = list[i], w = m.s * L; b.style.cssText = `width:${w}px;height:${w * m.ar}px;left:${m.cx * W}px;top:${m.cy * H}px;transform:translate(-50%,-50%) rotate(${m.rot}deg)`; b.classList.toggle('on', i === act); }); $('#pDel').disabled = act < 0; $('#pEd').hidden = !(list[act] && list[act].kind);
}
ps.addEventListener('pointerdown', e => { const b = e.target.closest('.mk'); if (!b) { act = -1; marks(); return; } e.preventDefault(); act = +b.dataset.i; b.focus({ preventScroll: true }); const m = list[act], r = ps.getBoundingClientRect(), [W, H] = size0(), X = r.left + m.cx * W, Y = r.top + m.cy * H; grab = { id: e.pointerId, m, x: e.clientX, y: e.clientY, cx: m.cx, cy: m.cy, s: m.s, rot: m.rot, X, Y, turn: e.target.tagName === 'I', d: Math.hypot(e.clientX - X, e.clientY - Y) || 1, a: Math.atan2(e.clientY - Y, e.clientX - X) }; marks(); });
const lim = (v, a, b) => Math.max(a, Math.min(b, v));
pl.addEventListener('pointermove', e => { const g = grab; if (!g || e.pointerId !== g.id) return; const [W, H] = size0(), m = g.m; if (g.turn) { m.s = lim(g.s * Math.hypot(e.clientX - g.X, e.clientY - g.Y) / g.d, .015, 1); let a = g.rot + (Math.atan2(e.clientY - g.Y, e.clientX - g.X) - g.a) * 180 / Math.PI; a = (a % 360 + 360) % 360; const q = Math.round(a / 90) * 90; m.rot = Math.abs(a - q) < 5 ? q % 360 : a; } else { m.cx = lim(g.cx + (e.clientX - g.x) / W, 0, 1); m.cy = lim(g.cy + (e.clientY - g.y) / H, 0, 1); } marks(); });
for (const n of ['pointerup', 'pointercancel']) pl.addEventListener(n, () => { grab = null; });
ps.addEventListener('focusin', e => { const b = e.target.closest('.mk'); if (b && +b.dataset.i !== act) { act = +b.dataset.i; marks(); } });
const drop = () => { if (act < 0) return; list.splice(act, 1); act = list.length - 1; marks(true); $('#pOk').focus(); };
ps.addEventListener('keydown', e => { const m = list[act]; if (!m) return; const s = e.shiftKey ? .05 : .01, d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key]; if (d) { m.cx = lim(m.cx + d[0], 0, 1); m.cy = lim(m.cy + d[1], 0, 1); } else if (e.key === '+' || e.key === '=') m.s = lim(m.s * 1.08, .015, 1); else if (e.key === '-') m.s = lim(m.s / 1.08, .015, 1); else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return drop(); } else return; e.preventDefault(); marks(); });
$('#eSg').addEventListener('click', () => { const i = (cur.marks || []).findLastIndex ? (cur.marks || []).findLastIndex(m => !m.kind) : (cur.marks || []).map(m => !m.kind).lastIndexOf(true); i >= 0 ? lay(null, i) : signNew(); }); $('#pAdd').addEventListener('click', signNew); $('#pDel').addEventListener('click', drop); $('#pX').addEventListener('click', () => pl.close());
$('#pOk').addEventListener('click', () => { const l = list; pl.close(); change(p => { p.marks = l; return again(p); }); });

let underUrl = ''; async function under(p) {                       // the page as it looks below the text and signatures
  if (!p.ink && !some(p.rub) && !some(p.draw)) return url(p, p.base ? 'base' : 'out'); const c = await baseOf(p); ground(c, p); const b = await blobOf(c, 'image/jpeg', .9); c.width = 0; if (underUrl) URL.revokeObjectURL(underUrl); return underUrl = URL.createObjectURL(b);
}

/* ---------- typed text ---------- */
const txd = $('#dTx'); let col = 'black', old = -1;
const paintCol = () => $$('[data-tc]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tc === col));
function textNew(i = -1) { old = i; const m = i < 0 ? null : list[i]; $('#xT').value = m ? m.text : ''; $('#xWm').checked = !!(m && m.wm); col = m ? m.ink : col; paintCol(); $('#xUse').textContent = m ? 'Change text' : 'Add text'; $('#xUse').disabled = !m; txd.showModal(); $('#xT').focus(); }
$$('[data-tc]').forEach(b => b.addEventListener('click', () => { col = b.dataset.tc; paintCol(); })); $('#xT').addEventListener('input', () => { $('#xUse').disabled = !$('#xT').value.trim(); });
$('#xDay').addEventListener('click', () => { const t = $('#xT'); t.setRangeText(today(), t.selectionStart, t.selectionEnd, 'end'); $('#xUse').disabled = false; t.focus(); });
$('#xUse').addEventListener('click', async () => {
  const v = $('#xT').value.replace(/^\n+|\s+$/g, ''); if (!v) return; if (document.fonts) await document.fonts.load('500 96px "Archivo"').catch(() => {}); const { canvas: c } = E.text(v, INK[col]), m = { kind: 'text', text: v, ink: col, w0: c.width, ar: c.height / c.width, s: c.width / 122 * .022, img: await blobOf(c, 'image/png') }; c.width = 0; txd.close(); const P = cur, L = Math.max(P.w, P.h), D = Math.hypot(P.w, P.h) / L * .72, across = $('#xWm').checked ? { wm: 1, cx: .5, cy: .5, rot: 360 - Math.round(Math.atan2(P.h, P.w) * 180 / Math.PI), s: Math.min(1, D, .16 / m.ar) } : null;
  if (old >= 0 && list[old]) { const o = list[old], was = o.wm, size = o.s * m.w0 / o.w0; Object.assign(o, m, { s: lim(size, .015, 1) }); if (across) Object.assign(o, across); else if (was) { delete o.wm; Object.assign(o, { s: m.s, rot: 0 }); } marks(true); ps.querySelectorAll('.mk')[old].focus({ preventScroll: true }); } else lay(across ? { ...m, ...across } : m);
});
$('#eTx').addEventListener('click', () => { const i = (cur.marks || []).map(m => !!m.kind).lastIndexOf(true); i >= 0 ? lay(null, i) : textNew(); }); $('#pTx').addEventListener('click', () => textNew()); $('#pEd').addEventListener('click', () => textNew(act)); ps.addEventListener('dblclick', () => { if (list[act] && list[act].kind) textNew(act); });

/* ---------- erase and draw: one finger works, two fingers zoom and move ---------- */
const dw = $('#dDw'), dv = $('#dV'), dc = $('#dC'), SW = { pen: [['Blue', INK.blue], ['Red', INK.red], ['Black', INK.black]], hi: [['Yellow', '#ffe94a'], ['Green', '#a5f28a'], ['Pink', '#ffb0d8']], box: [['Black', INK.black], ['White', '#ffffff']] }, WD = { pen: [.0012, .0022, .004], hi: [.006, .01, .017], rub: [8, 16, 30] };
let dm = 'rub', dt = 'pen', dl = [], di = 1, dz = 1, stroke = null, work = null, plate = null, tops = [], pinch = null; const dcol = { pen: 0, hi: 0, box: 0 }, fing = new Map();
async function openDraw(m) {
  dm = m; const p = cur; busy(true); try { dl = [...(m === 'rub' ? p.rub : p.draw) || []]; work = await baseOf(p); if (p.ink) E.unInk(work, p.ink); for (const s of p.rub || []) E.rub(work, s); tops = await Promise.all((p.marks || []).map(async x => ({ ...x, b: await createImageBitmap(x.img) }))); } finally { busy(false); }
  dz = 1; fing.clear(); stroke = pinch = null; $('#dH').textContent = m === 'rub' ? 'Erase' : 'Draw'; dc.setAttribute('aria-label', m === 'rub' ? 'The page. Rub over what should disappear' : 'The page. Draw on it'); $('#dTl').hidden = $('#dCo').hidden = m === 'rub'; $('#dHint').textContent = m === 'rub' ? 'Rub over a mark or a word. The paper around it fills the place.' : 'One finger draws, two fingers zoom.'; dw.showModal(); opts(); sizeD();
}
function opts() {
  $$('#dTl button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === dt)); $$('#dWd button').forEach((b, i) => b.setAttribute('aria-pressed', i === di)); $('#dWd').hidden = dm === 'draw' && dt === 'box';
  $('#dCo').innerHTML = SW[dt].map(([n], i) => `<button type="button" aria-label="${n}" aria-pressed="${i === dcol[dt]}"><i></i></button>`).join(''); $$('#dCo button').forEach((b, i) => { b.firstChild.style.background = SW[dt][i][1]; b.addEventListener('click', () => { dcol[dt] = i; opts(); $$('#dCo button')[i].focus(); }); }); $('#dUn').disabled = !dl.length;
}
function sizeD(keep) {                                               // the page at this zoom, drawn once into "plate"
  if (!dw.open || !work) return; const r = dv.getBoundingClientRect(), k = Math.min((r.width - 28) / work.width, (r.height - 28) / work.height) * dz, w = Math.round(work.width * k), h = Math.round(work.height * k); dc.style.width = w + 'px'; dc.style.height = h + 'px'; if (keep) return;
  const d = Math.min(devicePixelRatio || 1, 2600 / Math.max(w, h), work.width / w); dc.width = Math.max(1, Math.round(w * d)); dc.height = Math.max(1, Math.round(h * d)); fresh();
}
function fresh() { const s = scaled(work, work.width, work.height, Math.max(dc.width, dc.height)); plate = s; show1(); }
function show1() {
  const g = dc.getContext('2d'), w = dc.width, h = dc.height, L = Math.max(w, h); if (!plate) return; g.drawImage(plate, 0, 0, w, h); for (const s of dm === 'draw' ? dl : cur.draw || []) E.draw(g, s, w, h); if (stroke) { if (dm === 'rub') { g.globalAlpha = .45; E.draw(g, { ...stroke, t: 'pen', c: '#e5007d' }, w, h); g.globalAlpha = 1; } else E.draw(g, stroke, w, h); }
  g.imageSmoothingQuality = 'high'; for (const m of tops) { const W = m.s * L; g.save(); g.translate(m.cx * w, m.cy * h); g.rotate(m.rot * Math.PI / 180); if (m.wm) g.globalAlpha = WM; g.drawImage(m.b, -W / 2, -W * m.ar / 2, W, W * m.ar); g.restore(); }
}
const spot = e => { const r = dc.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
function zoomTo(z, x, y) { z = lim(z, 1, 6); const r = dc.getBoundingClientRect(), fx = (x - r.left) / r.width, fy = (y - r.top) / r.height; dz = z; sizeD(true); const q = dc.getBoundingClientRect(); dv.scrollLeft += q.left + fx * q.width - x; dv.scrollTop += q.top + fy * q.height - y; }
dv.addEventListener('pointerdown', e => {
  if (e.button) return; if (e.pointerType === 'mouse' && e.target !== dc) return; e.preventDefault(); fing.set(e.pointerId, [e.clientX, e.clientY]); try { dv.setPointerCapture(e.pointerId); } catch (x) { /* fine without */ }
  if (fing.size === 2) { stroke = null; show1(); const [a, b] = [...fing.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, z: dz, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; return; }
  if (fing.size > 2 || pinch) return; const r = dc.getBoundingClientRect(), L = Math.max(r.width, r.height), w = dm === 'rub' ? WD.rub[di] / L : dt === 'box' ? 0 : WD[dt][di]; stroke = { t: dm === 'rub' ? 'rub' : dt, r: w, pts: [spot(e)] }; if (dm === 'draw') stroke.c = SW[dt][dcol[dt]][1]; show1();
});
dv.addEventListener('pointermove', e => {
  if (!fing.has(e.pointerId)) return; fing.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch) { if (fing.size < 2) return; const [a, b] = [...fing.values()], x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; dv.scrollLeft -= x - pinch.x; dv.scrollTop -= y - pinch.y; pinch.x = x; pinch.y = y; zoomTo(pinch.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d, x, y); return; }
  if (!stroke) return; for (const v of e.getCoalescedEvents ? e.getCoalescedEvents().concat(e) : [e]) { const q = spot(v), l = stroke.pts[stroke.pts.length - 1]; if (stroke.t === 'box') stroke.pts[1] = q; else if (Math.hypot(q[0] - l[0], q[1] - l[1]) > .0012 / dz) stroke.pts.push(q); } show1();
});
for (const n of ['pointerup', 'pointercancel']) dv.addEventListener(n, e => {
  if (!fing.delete(e.pointerId)) return; if (pinch) { if (!fing.size) { pinch = null; sizeD(); } return; } const s = stroke; stroke = null; if (!s) return;
  const a = s.pts[0], b = s.pts[s.pts.length - 1], tiny = s.t === 'box' && (s.pts.length < 2 || Math.abs(a[0] - b[0]) < .004 || Math.abs(a[1] - b[1]) < .003); if (n === 'pointerup' && !tiny) { dl.push(s); if (dm === 'rub') { E.rub(work, s); fresh(); } } show1(); $('#dUn').disabled = !dl.length;
});
dv.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); zoomTo(dz * Math.exp(-e.deltaY / 300), e.clientX, e.clientY); clearTimeout(dv.t); dv.t = setTimeout(sizeD, 150); }, { passive: false });
$('#dZo').addEventListener('click', () => { const r = dv.getBoundingClientRect(); zoomTo(dz < 1.9 ? 2 : dz < 3.9 ? 4 : 1, r.left + r.width / 2, r.top + r.height / 2); sizeD(); });
$('#dUn').addEventListener('click', async () => { if (!dl.length) return; dl.pop(); $('#dUn').disabled = !dl.length; if (dm === 'rub') { const l = [...dl], c = await baseOf(cur); if (cur.ink) E.unInk(c, cur.ink); for (const s of l) E.rub(c, s); if (!dw.open || l.length !== dl.length) return; work = c; fresh(); } else show1(); });
$$('#dTl button').forEach(b => b.addEventListener('click', () => { dt = b.dataset.t; opts(); })); $$('#dWd button').forEach((b, i) => b.addEventListener('click', () => { di = i; opts(); })); new ResizeObserver(() => sizeD()).observe(dv);
$('#eEr').addEventListener('click', () => openDraw('rub')); $('#eDw').addEventListener('click', () => openDraw('draw')); $('#dX').addEventListener('click', () => dw.close()); dw.addEventListener('close', () => { work = plate = null; tops = []; dc.width = dc.height = 1; });
$('#dOk').addEventListener('click', () => { const l = dl, k = dm === 'rub' ? 'rub' : 'draw'; dw.close(); change(p => { p[k] = l; return again(p); }); });

/* ---------- books and bent paper: the reader (scan-read.js) finds the lines, the bend is taken out ---------- */
const jpegOf = async c => { const b = await blobOf(c, 'image/jpeg', .95); c.width = 0; return b; };
function work2(im, op, tell) {                                       // a picture for the reader's worker, one after the other
  return reads = reads.catch(() => {}).then(() => new Promise((ok, no) => { const id = ++rseq; if (!R) R = new Worker(ROOT + 'scan-read.js'); const w = R, end = f => v => { w.removeEventListener('message', on); w.removeEventListener('error', bad); f(v); }, on = e => { const d = e.data; if (d.id !== id) return; if (d.step) { if (tell) tell(d.step, d.part); } else end(d.error ? no : ok)(d.error ? new Error(d.error) : d); }, bad = end(() => { R = null; no(new Error('stopped')); }); w.addEventListener('message', on); w.addEventListener('error', bad); w.postMessage({ id, op, data: im.data, w: im.w, h: im.h }, [im.data]); }));
}
async function plain(p) {                                            // the flat page as it was photographed, turned upright
  let r = await ask({ op: 'look', key: p.key, look: 'photo', rot: p.rot || 0 }); if (r.miss) { const m = await pixels(p.orig); p.key = p.id + ':c' + ++seq; r = await ask({ op: 'page', key: p.key, data: m.data, w: m.w, h: m.h, quad: p.quad.map(q => [q[0] * m.w, q[1] * m.h]), look: 'photo', rot: p.rot || 0 }, [m.data]); } return r.img;
}
const WHOLE = [[0, 0], [1, 0], [1, 1], [0, 1]];
$('#eFl').addEventListener('click', () => { const back = !!cur.before; $('#eB').dataset.say = 1; change(async p => {
  if (back) { const { hand, ...o } = p.before; Object.assign(p, o); delete p.before; moved(p); await render(p, hand ? { quad: p.quad } : {}); return; }
  const r = await work2(await plain(p), 'flat', (k, v) => { $('#eW').hidden = false; $('#eW').textContent = words2(k, v).replace('Reading', 'Finding the lines'); }); if (!r.done) { toast(r.first ? 'The lines on this page are straight already.' : 'Too few lines of text to see how the paper is bent.'); return; }
  moved(p); p.before = { orig: p.orig, quad: p.quad, rot: p.rot || 0, hand: p.hand }; p.orig = await jpegOf(canvasOf(r.img)); p.quad = WHOLE; p.rot = 0; await render(p, { quad: WHOLE });
}).then(tiles); });
/* one photo of an open book -> two pages */
function gutter(im) {                                                // the fold is the darkest soft valley near the middle
  const { w, h } = im, d = new Uint8ClampedArray(im.data), S = new Float64Array(w); for (let x = 0; x < w; x++) { const v = []; for (let y = h * .08 | 0; y < h * .92; y += Math.max(1, h / 160 | 0)) { const q = (y * w + x) * 4; v.push(d[q] + d[q + 1] + d[q + 2]); } v.sort((a, b) => a - b); S[x] = v[v.length * .7 | 0]; }
  const r = Math.max(2, w / 120 | 0), T = S.map((_, x) => { let s = 0, n = 0; for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) { s += S[i]; n++; } return s / n; }); let best = -1, at = w / 2; for (let x = w * .36 | 0; x < w * .64; x++) { const k = w * .07 | 0, dip = Math.min(T[x - k], T[x + k]) - T[x] - Math.abs(x - w / 2) / w * 30; if (dip > best) { best = dip; at = x; } } return best > 14 ? at : w / 2;
}
async function addBook(files) {
  const list = photosIn(files); if (!list.length || !free()) return; if (!doc) await start(); show('doc'); const d = doc;
  for (const f of list) { const two = [0, 1].map(() => ({ id: uid(), doc: d.id, look: d.look || 'auto', rot: 0, busy: 1 })); pages.push(...two); pending += 2; draw();
    queue(async () => { try {
      const im = await pixels(f), W = im.w, H = im.h; let r = await ask({ op: 'page', key: 'book' + uid(), data: im.data, w: W, h: H, quad: null, look: 'photo', rot: 0 }, [im.data]); if (!r.sure || r.img.w < r.img.h * 1.1) { const again = await pixels(f); r = { img: { data: again.data, w: W, h: H } }; }
      const cut = Math.round(gutter(r.img)), c = canvasOf(r.img), trimmed = Math.round(c.width * .007), halves = [[0, cut - trimmed], [cut + trimmed, c.width - cut - trimmed]]; for (let i = 0; i < 2; i++) { const p = two[i]; if (p.gone) continue; const [x, w] = halves[i], o = document.createElement('canvas'); o.width = w; o.height = c.height; const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, -x, 0); let out = null; try { const q = await work2({ data: g.getImageData(0, 0, w, c.height).data.buffer, w, h: c.height }, 'flat', cam.open ? null : (k, v) => { $('#scSum').textContent = words2(k, v); }); if (q.done) out = canvasOf(q.img); } catch (e) { toast('The bent lines could not be made straight. The pages are kept as they are.', true); } p.orig = await jpegOf(out || o); p.quad = WHOLE; await render(p, { quad: WHOLE }); p.busy = 0; } c.width = 0; await saveDoc();
    } catch (e) { pages = pages.filter(x => !two.includes(x) || x.out); failed(f); } finally { for (const p of two) p.busy = 0; pending -= 2; draw(); camCount(); } }); }
}

/* ---------- pen marks ---------- */
const ik = $('#dIk'); $('#eIk').addEventListener('click', () => { $$('#dIk [data-pen]').forEach(b => b.setAttribute('aria-pressed', b.dataset.pen === (cur.ink || ''))); ik.showModal(); });
$$('#dIk [data-pen]').forEach(b => b.addEventListener('click', () => { ik.close(); const v = b.dataset.pen; if (v === (cur.ink || '')) return; change(async p => { if (v) p.ink = v; else delete p.ink; await again(p); }); }));

/* ---------- before and after ---------- */
const cp = $('#eCp'); let cpOn = 0;
const cpOff = () => { cpOn++; cp.hidden = true; $('#eCb').setAttribute('aria-pressed', false); };
const cpAt = () => { $('#cpC').style.clipPath = `inset(0 ${100 - $('#cpR').value}% 0 0)`; $('#cpL').style.left = $('#cpR').value + '%'; };
$('#cpR').addEventListener('input', cpAt); const cpFit = () => { if (cp.hidden) return; const a = $('#eI').getBoundingClientRect(), v = $('#eI').parentNode.getBoundingClientRect(); Object.assign(cp.style, { left: a.left - v.left + 'px', top: a.top - v.top + 'px', width: a.width + 'px', height: a.height + 'px' }); }; new ResizeObserver(cpFit).observe($('#eI'));
$('#eCb').addEventListener('click', async () => {
  if (!cp.hidden) return cpOff(); const p = cur, n = ++cpOn; $('#eCb').setAttribute('aria-pressed', true); busy(true);
  try { const im = await queue(async () => { let r = await ask({ op: 'look', key: p.key, look: 'photo', rot: p.rot || 0 }); if (r.miss) { const m = await pixels(p.orig); p.key = p.id + ':c' + n; r = await ask({ op: 'page', key: p.key, data: m.data, w: m.w, h: m.h, quad: p.quad.map(q => [q[0] * m.w, q[1] * m.h]), look: 'photo', rot: p.rot || 0 }, [m.data]); } return r.img; }); if (n !== cpOn || cur !== p) return; const c = canvasOf(im, 1800), t = $('#cpC'); t.width = c.width; t.height = c.height; t.getContext('2d').drawImage(c, 0, 0); c.width = 0; $('#cpR').value = 50; cpAt(); cp.hidden = false; cpFit(); $('#cpR').focus({ preventScroll: true }); } catch (e) { cpOff(); toast('The photo could not be shown.', true); } finally { busy(false); }
});

/* ---------- look for all pages ---------- */
const lk = $('#dLk'); $('#scLook').addEventListener('click', () => lk.showModal()); $$('[data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
$$('[data-all]').forEach(b => b.addEventListener('click', () => { lk.close(); doc.look = b.dataset.all; const l = pages.filter(p => p.look !== doc.look); if (!l.length) return; for (const p of l) { p.busy = 1; pending++; queue(async () => { try { p.look = b.dataset.all; await relook(p); } catch (e) { toast('One page could not be changed.', true); } p.busy = 0; pending--; draw(); }); } draw(); queue(saveDoc); }));

/* ---------- share and save ---------- */
const out = $('#dOut'), Q = { small: [1500, .6], normal: [2340, .74], best: [3300, .86] }; let made = null, making = 0, only = null;
function share(p, type) { if (type) $('#oF').value = type; only = p || null; $('#oWw').hidden = !p || pages.length < 2; $('#oW').value = 'all'; if (p) { $('#oW').options[0].textContent = `All ${pages.length} pages`; $('#oW').options[1].textContent = `Only page ${pages.indexOf(p) + 1}`; } $('#oN').value = doc.name; $('#oK').value = ''; out.showModal(); make(); }
$('#scOut').addEventListener('click', () => share()); $('#eSh').addEventListener('click', () => share(cur));
['oF', 'oP', 'oQ', 'oW', 'oT'].forEach(i => $('#' + i).addEventListener('change', make)); $('#oN').addEventListener('change', make); let wait = 0; $('#oK').addEventListener('input', () => { making++; made = null; $('#oShare').disabled = $('#oSave').disabled = true; clearTimeout(wait); wait = setTimeout(() => { if (out.open) make(); }, 700); });
async function make() {                                              // made before the button is pressed: phones only allow sharing straight after a tap
  const n = ++making, type = $('#oF').value, mode = $('#oP').value, [side, q] = Q[$('#oQ').value], base = Kit.cleanName($('#oN').value, 'scan', 'pdf').replace(/\.pdf$/i, ''); $('#oPw').hidden = $('#oKw').hidden = $('#oTw').hidden = type !== 'pdf'; $('#oQw').hidden = type !== 'pdf' && type !== 'jpg'; const office = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', txt: 'text/plain', list: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }[type], see = office || (type === 'pdf' && $('#oT').checked); const pw = type === 'pdf' ? $('#oK').value : ''; clearTimeout(wait); made = null; $('#oShare').disabled = $('#oSave').disabled = true; $('#oS').textContent = 'Making the file…';
  try {
    const list = only && $('#oW').value === 'one' ? [only] : [...pages], res = []; let extra = '';
    if (see) {
      $('#oS').textContent = 'Starting the text reader…'; await script('office.js'); await script('scan-office.js'); if (n !== making) return; const none = [], side = [];
      for (const p of list) { const at = pages.indexOf(p) + 1, r = await readPage(p, (k, v) => { if (n === making) $('#oS').textContent = k === 'load' ? words2(k, v) : `Reading page ${at}${list.length > 1 ? ` (${list.indexOf(p) + 1} of ${list.length})` : ''}: ${Math.round(v * 100)}%`; }); learn(p); if (n !== making) return; if (r.turn) side.push(at); else if (!r.lines.length) none.push(at); }
      const pg = a => (a.length > 1 ? 'Pages ' : 'Page ') + a.join(', '); if (side.length) extra += ` ${pg(side)} ${side.length > 1 ? 'are' : 'is'} not upright, so the text is missing. Turn ${side.length > 1 ? 'them' : 'it'} and try again.`; if (none.length) extra += ` No text was found on page${none.length > 1 ? 's' : ''} ${none.join(', ')}.`;
      const full = list.filter(p => p.said.lines.length); if (office && !full.length) { $('#oS').textContent = extra.trim(); return; } if (office || full.length) extra = ' Check names and numbers before you use them.' + extra;
      if (office) { const o = full.map(forOffice); res.push(type === 'docx' ? await ScanOffice.word(o) : type === 'xlsx' ? ScanOffice.excel(o) : type === 'list' ? ScanOffice.invoices(o, full.map(p => pages.indexOf(p) + 1)) : new Blob(['\ufeff' + o.map(ScanOffice.text).join('\n\n\n').replace(/\n/g, '\r\n')])); if (n !== making) return; }
    }
    if (!office) for (let i = 0; i < list.length; i++) {
      const p = list[i]; if (list.length > 1) $('#oS').textContent = `Making page ${i + 1} of ${list.length}…`;
      const b = await createImageBitmap(p.out); if (n !== making) return; const c = scaled(b, b.width, b.height, p.kind ? side * 1.5 : side); if (b.close) b.close(); const w = c.width, h = c.height;
      if (type === 'pdf' && p.look === 'bw' && !(p.marks || []).some(m => m.ink !== 'black') && !(p.draw || []).some(s => s.c !== INK.black) && ScanPDF.canPack()) res.push({ bytes: await ScanPDF.grey2(c.getContext('2d').getImageData(0, 0, w, h)), kind: 'grey2', w, h, paper: p.paper, lines: see ? p.said.lines : null }); else { const j = await blobOf(c, 'image/jpeg', q); res.push(type === 'pdf' ? { bytes: new Uint8Array(await j.arrayBuffer()), kind: 'jpeg', w, h, paper: p.paper, lines: see ? p.said.lines : null } : j); } c.width = 0; if (n !== making) return;
    }
    const files = office ? [new File(res, base + (type === 'list' ? ' list.xlsx' : '.' + type), { type: office })] : type === 'pdf' ? [new File([await lockPdf(ScanPDF.write(res, base, mode), pw)], base + '.pdf', { type: 'application/pdf' })] : res.map((j, i) => new File([j], res.length > 1 ? `${base} ${i + 1}.jpg` : base + '.jpg', { type: 'image/jpeg' }));
    if (n !== making) return; made = files; const total = files.reduce((a, f) => a + f.size, 0), can = !!(navigator.canShare && navigator.canShare({ files })); $('#oS').textContent = `${plural(list.length, 'page')}, ${kb(total)}${pw ? ', locked with your password' : ''}.` + extra + (can ? '' : navigator.canShare ? ' This browser cannot share this kind of file. Save it, then send it.' : ' This browser has no share menu. Save the file, then send it.'); $('#oShare').hidden = !can; $('#oShare').disabled = !can; $('#oSave').disabled = false; $('#oSave').className = can ? 'sc2' : 'hbgo';
  } catch (e) { if (n === making) $('#oS').textContent = see && navigator.onLine === false ? 'The text reader needs the internet the first time. Connect and try again.' : see ? 'The text could not be read. Close this and try again.' : 'The file could not be made. Choose a smaller quality and try again.'; }
}
/* a password: 256-bit AES by the same engine as the Protect PDF tool, loaded only when it is used */
let guard = null; async function lockPdf(blob, pw) {
  if (!pw) return blob; if (!window.DiliaGuard) await (guard = guard || new Promise((ok, no) => { const s = document.createElement('script'); s.src = ROOT + 'guard.js'; s.onload = ok; s.onerror = () => { guard = null; s.remove(); no(new Error('engine')); }; document.head.append(s); }));
  const r = await DiliaGuard.qpdf(['/in.pdf', '--encrypt', pw, pw, '256', '--', '/out.pdf'], new Uint8Array(await blob.arrayBuffer())); if (!r.out || (r.code !== 0 && r.code !== 3)) throw new Error('lock'); return r.out;
}
/* ---------- read the text (scan-read.js) ---------- */
let R = null, rseq = 0; const need = new Map(), script = f => need.get(f) || need.set(f, new Promise((ok, no) => { const s = document.createElement('script'); s.src = ROOT + f; s.onload = ok; s.onerror = () => { need.delete(f); s.remove(); no(new Error('engine')); }; document.head.append(s); })).get(f);
const hasText = p => p.said && p.said.ver === p.ver;
function readPage(p, tell) {                                         // the finished page is read, so covered and erased words are not in the text. One page after the other
  if (hasText(p)) return Promise.resolve(p.said); if (p.reading) { p.tell = tell; return p.reading; } p.tell = tell; const ver = p.ver;
  return p.reading = reads = reads.catch(() => {}).then(async () => {
    const im = await pixels(p.out), id = ++rseq; if (!R) R = new Worker(ROOT + 'scan-read.js'); const w = R;
    const r = await new Promise((ok, no) => { const end = f => e => { w.removeEventListener('message', on); w.removeEventListener('error', bad); f(e); }, on = e => { const d = e.data; if (d.id !== id) return; if (d.step) { if (p.tell) p.tell(d.step, d.part); } else end(d.error ? no : ok)(d.error ? new Error(d.error) : d); }, bad = end(() => { R = null; no(new Error('stopped')); }); w.addEventListener('message', on); w.addEventListener('error', bad); w.postMessage({ id, data: im.data, w: im.w, h: im.h }, [im.data]); });
    const said = { ver, lines: r.lines, turn: r.turn }; if (p.ver === ver && !p.gone) { p.said = said; if (!p.busy) await put('pages', clean(p)); } return said;
  }).finally(() => { delete p.reading; delete p.tell; });
}
let reads = Promise.resolve();
const words2 = (k, v) => k === 'load' ? `Getting the text reader, only this once: ${Math.round(v * 100)}%` : `Reading: ${Math.round(v * 100)}%`;
const forOffice = p => ({ w: p.w, h: p.h, paper: p.paper, lines: p.said.lines });
const rd = $('#dRd'); let rp = null;
async function openRead(p) {
  rp = p; const t = $('#rT'), s = $('#rS'); t.value = ''; t.hidden = true; $('#rCopy').disabled = $('#rFile').disabled = true; s.textContent = 'Starting the text reader…'; rd.showModal();
  try { await script('office.js'); await script('scan-office.js'); const r = await readPage(p, (k, v) => { if (rp === p) s.textContent = words2(k, v); }); if (rp !== p || !rd.open) return; if (r.turn || !r.lines.length) { s.textContent = r.turn === 180 ? 'This page is upside down. Turn it twice, then read it again.' : r.turn ? 'This page lies on its side. Turn it, then read it again.' : 'No text was found on this page.'; return; }
    const weak = r.lines.filter(l => l.sure < .85).length; learn(p); t.value = ScanOffice.text(forOffice(p)); t.hidden = false; $('#rCopy').disabled = $('#rFile').disabled = false; s.textContent = `Check names and numbers before you use them.${weak ? ` ${plural(weak, 'line')} ${weak === 1 ? 'was' : 'were'} hard to read.` : ''}`;
  } catch (e) { if (rp === p) s.textContent = navigator.onLine === false ? 'The text reader needs the internet the first time. Connect and try again.' : 'The text could not be read. Close this and try again.'; }
}
$('#eRd').addEventListener('click', () => openRead(cur)); rd.addEventListener('close', () => { rp = null; });
$('#rCopy').addEventListener('click', async () => { const t = $('#rT'); try { await navigator.clipboard.writeText(t.value); } catch (e) { t.select(); document.execCommand('copy'); } $('#rS').textContent = 'Copied.'; });
$('#rFile').addEventListener('click', () => { const p = rp; rd.close(); share(p, 'docx'); });

/* print: one page of paper for each page of the scan */
$('#oPrint').addEventListener('click', async () => {
  const box = $('#scPrint'); document.body.append(box); const l = only && $('#oW').value === 'one' ? [only] : [...pages]; box.textContent = ''; $('#oPrint').disabled = true;
  for (const p of l) {                                                // a wide page lies sideways on the sheet, so every page fills its paper
    const d = document.createElement('div'), i = document.createElement('img'); i.alt = ''; if (p.w > p.h) { const b = await createImageBitmap(p.out), c = document.createElement('canvas'), g = c.getContext('2d'); c.width = b.height; c.height = b.width; g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(b, 0, 0); if (b.close) b.close(); const u = URL.createObjectURL(await blobOf(c, 'image/jpeg', .92)); c.width = 0; i.onload = () => setTimeout(() => URL.revokeObjectURL(u), 120000); i.src = u; } else i.src = url(p, 'out'); d.append(i); box.append(d);
  }
  await Promise.all([...box.querySelectorAll('img')].map(i => i.decode().catch(() => {}))); $('#oPrint').disabled = false; print();
});
$('#oShare').addEventListener('click', async () => { if (!made) return; try { await navigator.share({ files: made, title: made[0].name }); out.close(); } catch (e) { if (e.name !== 'AbortError') $('#oS').textContent = 'Sharing did not open. Save the file, then send it.'; } });
$('#oSave').addEventListener('click', () => { if (!made) return; made.forEach((f, i) => setTimeout(() => { const u = URL.createObjectURL(f); Kit.save(u, f.name); setTimeout(() => URL.revokeObjectURL(u), 60000); }, i * 350)); $('#oS').textContent = made.length > 1 ? `${made.length} files saved in your downloads.` : `“${made[0].name}” is in your downloads.`; });
out.addEventListener('close', () => { making++; });

addEventListener('beforeunload', e => { if (pending) e.preventDefault(); });
if (location.hash === '#scCam') { history.replaceState(null, '', location.pathname + location.search); camera(); }                     // the home page button leads straight to the camera
else if (window.DiliaHandoff) DiliaHandoff.take().then(f => { if (f && f.length && !doc) add(f); }).catch(() => {});                              // photos dropped on the home page
library(); const idle = window.requestIdleCallback || (f => setTimeout(f, 1500)); $('#scCam').addEventListener('pointerenter', () => worker(), { once: true });
/* keep the engine files for a lost connection (sw.js saves files under assets/) */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) addEventListener('load', () => idle(() => navigator.serviceWorker.register(new URL('../sw.js', location.href).href, { scope: new URL('../', location.href).href }).then(() => navigator.serviceWorker.ready).then(r => r.active && r.active.postMessage({ keep: ['scan-worker.js', 'scan-core.js', 'vendor/scan/corners.wasm', 'vendor/scan/corners.bin'].map(f => ROOT + f).concat([...document.querySelectorAll('script[src],link[rel=stylesheet]')].map(x => x.src || x.href), new URL('./', location.href).href) })).catch(() => {})));
window.__scan = { lib: library, vault: ScanVault, get lock() { return lock; }, get pages() { return pages; }, get doc() { return doc; }, get made() { return made; }, idle: () => job, add };
})();
