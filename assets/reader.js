/* Dilia PDF reader app (Task W, pass 1). Everything runs in this tab; files are never uploaded.
   Security (threat model 05-pdf-app): PDF scripts never run (wrapper forces it), web links ask first, attachments are saved
   only after a warning and never opened, recent files keep names and file handles only (no contents). Open PDFs are held for a refresh in this tab only (see keepNow).
   All text from a PDF reaches the page through textContent, value or the pdf.js text layer (which uses textContent). */
{
const { $, kb, plural, toast, save } = Kit;
// Closing or switching a PDF that is still loading makes pdf.js cancel its own load: that is normal, not an error.
addEventListener('unhandledrejection', e => { const r = e.reason; if (r && /Transport destroyed|Worker was destroyed/.test(String(r.message || r))) e.preventDefault(); });
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const icon = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', d); s.append(p); return s; };
const PX = 96 / 72;                                  // 100% = actual printed size on a 96 dpi screen
const MAXF = 500 * 1048576, MAXPX = 16e6, KEEP = 14, GAP = 12;
const WS = { tool: (document.getElementById('rd') || {}).dataset ? document.getElementById('rd').dataset.tool || null : null, done: false, title: document.title };   // a PDF tool address (/merge-pdf/) opens this workspace with that tool ready
const MULTI = new Set(['merge', 'mix', 'compare', 'rename', 'batch']);   // tools that take several PDFs at once
const app = $('#rd'), view = $('#rview'), tabsEl = $('#rtabs'), panel = $('#rspanel'), dlg = $('#rdlg'), pick = $('#rpick');
const zoomSel = $('#rZoom'), laySel = $('#rLayout'), pgIn = $('#rPg'), pgsEl = $('#rPgs'), findBar = $('#rfind'), q = $('#rq');
const tabs = []; let T = null, uid = 0;
const prefs = (() => { try { return Object.assign({ layout: 'cont', zoom: 'width', side: innerWidth > 900, panel: 'pages', night: false }, JSON.parse(localStorage.getItem('dilia-reader') || '{}')); } catch (e) { return { layout: 'cont', zoom: 'width', side: true, panel: 'pages', night: false }; } })();
const keep = () => { try { localStorage.setItem('dilia-reader', JSON.stringify(prefs)); } catch (e) { /* storage blocked */ } };
const dpr = () => Math.min(window.devicePixelRatio || 1, 2);
/* Windows desktop app (desktop/preload.js): files come from the app with an id, never a path; saving goes back by id. */
const DESK = window.diliaDesktop || null;
const deskHandle = (id, name) => ({ kind: 'file', name, desk: id, queryPermission: async () => 'granted',
  createWritable: async () => { const parts = []; return { write: async b => { parts.push(b); }, close: async () => { await DESK.write(id, await new Blob(parts).arrayBuffer()); } }; } });
const isStandalone = () => !!DESK || matchMedia('(display-mode: standalone)').matches;

/* ---------- dialogs (one reusable <dialog>, content built with textContent) ---------- */
function ask(title, nodes, buttons) {
  return new Promise(res => {
    dlg.textContent = '';
    const f = el('form', 'rdf'); f.method = 'dialog';
    f.append(el('h2', '', title), ...nodes);
    const bar = el('div', 'rdb');
    buttons.forEach(b => { const x = el('button', 'btn ' + (b.primary ? 'go' : 'ghost') + ' sm', b.label); x.value = b.value; if (b.primary) x.autofocus = true; bar.append(x); });
    f.append(bar); dlg.append(f);
    dlg.onclose = () => res(dlg.returnValue || null);
    dlg.returnValue = ''; dlg.showModal();
  });
}
const p_ = t => el('p', '', t);

/* ---------- open ---------- */
async function openFiles(list) {
  const auto = !list.back && WS.tool && !WS.done && !tool.frame && !tool.host, before = tabs.length;
  for (const it of list) { const t = await openOne(it.file, it.handle, it.dirty ? { dirty: true } : {}); if (t && it.act) list.actT = t; }
  if (list.actT && !(auto && tabs.length > before && toolOk(WS.tool))) activate(list.actT);
  if (!auto || tabs.length <= before || !toolOk(WS.tool)) return;
  WS.done = true; const mine = tabs.slice(before); activate(mine[0]);
  openTool(WS.tool, null, MULTI.has(WS.tool) ? mine.slice(1).map(t => t.file) : []);
}
async function openPicker() {
  if (DESK) { try { await DESK.open(); } catch (e) { toast('That file could not be read.', true); } return; }
  if (window.showOpenFilePicker) {
    let hs; try { hs = await showOpenFilePicker({ multiple: true, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] }); } catch (e) { return; }
    const list = []; for (const h of hs) { try { list.push({ file: await h.getFile(), handle: h }); } catch (e) { toast('That file could not be read.', true); } }
    await openFiles(list);
  } else pick.click();
}
pick.addEventListener('change', () => { const fs = [...pick.files]; pick.value = ''; openFiles(fs.map(file => ({ file }))); });
async function askPassword(name, wrong) {
  const inp = el('input'); inp.type = 'password'; inp.autocomplete = 'off'; inp.id = 'rpw'; inp.setAttribute('aria-label', 'Password');
  const r = await ask(wrong ? 'Wrong password' : 'This PDF has a password', [p_((wrong ? 'That password did not open ' : 'Type the password to open ') + name + '.'), inp], [{ label: 'Cancel', value: 'no' }, { label: 'Open', value: 'ok', primary: true }]);
  return r === 'ok' ? inp.value : null;
}
const opening = new Set();   // the same file arriving twice at once (two open messages) must give one tab
async function openOne(file, handle, opt = {}) {
  if (!file) return;
  const key = file.name + '|' + file.size + '|' + file.lastModified;
  if (!opt.replace) { if (opening.has(key)) return; opening.add(key); }
  try { return await openOne2(file, handle, opt); } finally { opening.delete(key); }
}
async function openOne2(file, handle, opt = {}) {
  if (!file) return;
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') { toast(`${file.name} is not a PDF.`, true); return; }
  if (file.size > MAXF) { toast(`${file.name} is over 500 MB, which is too big to open here.`, true); return; }
  const same = !opt.replace && tabs.find(t => t.name === file.name && t.size === file.size && t.mod === file.lastModified);
  if (same) { activate(same); return; }
  if (tabs.length >= 12) toast('Many documents are open. Close some if the app gets slow.');
  let cancelled = false, data;
  try { data = new Uint8Array(await file.arrayBuffer()); } catch (e) { toast(`${file.name} could not be read.`, true); return; }
  const task = pdfjsLib.getDocument({ isEvalSupported: false, fontExtraProperties: true, data });   // font names for Document properties
  task.onPassword = (update, reason) => askPassword(file.name, reason === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD).then(pw => { if (pw == null) { cancelled = true; task.destroy(); } else update(pw); });
  let doc;
  try { doc = await task.promise; } catch (e) { if (!cancelled) toast(`${file.name} could not be opened. It may be damaged or not a real PDF.`, true); return; }
  const t = { id: ++uid, name: file.name, size: file.size, mod: file.lastModified, file, handle, doc, n: doc.numPages, pages: [], zoom: prefs.zoom, scale: 1, rot: 0,
    layout: prefs.layout, cur: 1, text: [], tc: [], ann: [], hits: [], hi: -1, oc: null, meas: [], wrap: el('div', 'rdoc'), perms: undefined };
  t.pgs = el('div', 'rpgs'); t.wrap.append(t.pgs); t.wrap.hidden = true; view.append(t.wrap);
  const first = await doc.getPage(1);
  for (let i = 0; i < t.n; i++) t.pages.push(newPage(t, i, i === 0 ? first : null));
  if (opt.replace && tabs.includes(opt.replace)) {            // edited version takes the old tab's place
    const old = opt.replace; t.cur = Math.min(old.cur, t.n); t.layout = old.layout; t.zoom = old.zoom; t.rot = old.rot;
    tabs.splice(tabs.indexOf(old), 0, t); addTab(t); tabsEl.insertBefore(t.tabEl, old.tabEl);
    if (T === old) T = null; closeTab(old, true); t.top = null; activate(t);
  } else if (blankActive()) {                               // opened from an empty "New tab": it becomes this document
    const at = [...tabsEl.children].indexOf(blankEl); tabs.splice(Math.max(0, Math.min(at, tabs.length)), 0, t); addTab(t);
    tabsEl.insertBefore(t.tabEl, blankEl); blankEl.remove(); blankEl = null; activate(t);
  } else { tabs.push(t); addTab(t); activate(t); }
  t.dirty = !!opt.dirty; mark(t);
  loadRest(t);
  if (!opt.dirty) addRecent(file, handle);
  return t;
}
function newPage(t, i, pg) {
  const p = { i, page: pg, w0: 0, h0: 0, el: el('div', 'rp'), cv: null, state: 0, rs: 0, task: null, tl: el('div', 'textLayer'), lk: el('div', 'rlk'), hl: el('div', 'rhl'), ms: null };
  p.el.dataset.n = i + 1; p.el.setAttribute('role', 'img'); p.el.setAttribute('aria-label', `Page ${i + 1}`);
  p.el.append(p.tl, p.hl, p.lk);
  const ref = pg || t.pages[0].page; dims(t, p, ref);
  return p;
}
function dims(t, p, pg) { const v = pg.getViewport({ scale: 1, rotation: ((pg.rotate || 0) + t.rot) % 360 }); p.w0 = v.width; p.h0 = v.height; }
async function ensure(t, p) { if (!p.page) { p.page = await t.doc.getPage(p.i + 1); dims(t, p, p.page); } return p.page; }
async function loadRest(t) {           // real sizes for every page, in the background
  let changed = false;
  for (let i = 1; i < t.n; i++) {
    if (!tabs.includes(t)) return;
    const p = t.pages[i]; const w = p.w0, h = p.h0;
    try { await ensure(t, p); } catch (e) { continue; }
    if (Math.abs(p.w0 - w) > .5 || Math.abs(p.h0 - h) > .5) changed = true;
    if (changed && (i % 50 === 0 || i === t.n - 1)) { changed = false; if (t === T) relayout(t, true); }
  }
}

/* ---------- tabs ---------- */
function addTab(t) {
  const b = el('div', 'rtab'); b.setAttribute('role', 'tab'); b.tabIndex = 0; b.title = t.name; b.dataset.id = t.id;
  const nm = el('span', 'rtn', t.name.replace(/\.pdf$/i, ''));
  const x = el('button', 'rtx'); x.type = 'button'; x.setAttribute('aria-label', 'Close ' + t.name); x.append(icon('M6 6l12 12M18 6 6 18'));
  x.addEventListener('click', e => { e.stopPropagation(); closeTab(t); });
  b.addEventListener('click', async () => { if (t !== T && !(await leaveTool())) return; activate(t); });
  b.addEventListener('auxclick', e => { if (e.button === 1) closeTab(t); });
  b.addEventListener('keydown', e => { if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); moveTab(t, e.key === 'ArrowLeft' ? -1 : 1); return; } if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(t); } if (e.key === 'Delete') closeTab(t); });
  b.draggable = true;                                     // drag a tab to a new place; Alt+Left / Alt+Right does the same from the keyboard
  b.addEventListener('dragstart', e => { dragTab = t; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', t.name); } catch (x) { /* ignore */ } setTimeout(() => b.classList.add('dragging'), 0); });
  b.addEventListener('dragend', e => { const own = dragTab === t; dragTab = null; clearDropMarks(); b.classList.remove('dragging');
    if (DESK && own && (e.clientX < 0 || e.clientY < 0 || e.clientX > innerWidth || e.clientY > innerHeight)) detachTab(t, { x: e.screenX, y: e.screenY }); });   // app: let go outside the window
  if (DESK) b.addEventListener('contextmenu', e => { e.preventDefault(); tabMenu(t, e); });
  b.append(nm, x); tabsEl.insertBefore(b, $('#rNewTab')); t.tabEl = b; t.dirty = false;
}
let dragTab = null;
const tabIndex = el_ => [...tabsEl.children].indexOf(el_);
function clearDropMarks() { tabsEl.querySelectorAll('.dropb,.dropa').forEach(x => x.classList.remove('dropb', 'dropa')); }
function placeTab(t, ref, after) {
  if (!ref || ref === t.tabEl) return;
  tabsEl.insertBefore(t.tabEl, after ? ref.nextSibling : ref);
  tabs.sort((a, b) => tabIndex(a.tabEl) - tabIndex(b.tabEl));      // the open-documents list follows the tab strip
}
function moveTab(t, d) {
  const all = [...tabsEl.querySelectorAll('.rtab')], i = all.indexOf(t.tabEl), ref = all[i + d]; if (!ref) return;
  placeTab(t, ref, d > 0); t.tabEl.focus();
}
tabsEl.addEventListener('dragover', e => {
  if (!dragTab) return;
  const tab = e.target.closest && e.target.closest('.rtab'); e.preventDefault(); e.dataTransfer.dropEffect = 'move'; clearDropMarks();
  if (tab && tab !== dragTab.tabEl) { const r = tab.getBoundingClientRect(); tab.classList.add(e.clientX > r.left + r.width / 2 ? 'dropa' : 'dropb'); }
});
tabsEl.addEventListener('drop', e => {
  if (!dragTab) return; e.preventDefault();
  const tab = e.target.closest && e.target.closest('.rtab'), t = dragTab; dragTab = null; clearDropMarks();
  if (tab && tab !== t.tabEl) { const r = tab.getBoundingClientRect(); placeTab(t, tab, e.clientX > r.left + r.width / 2); }
  else if (!tab) { const last = [...tabsEl.querySelectorAll('.rtab')].pop(); if (last && last !== t.tabEl) placeTab(t, last, true); }   // dropped in the empty strip: to the end
});
/* ---------- app: a tab in its own window (owner, 22 Dec 2026): drag it out of the strip, or right-click it ---------- */
const canDetach = () => !!DESK && !!DESK.newWindow && tabs.length > 1;
if (DESK) {                                               // let go anywhere below the strip (a cancelled drag never drops)
  const out = e => dragTab && canDetach() && !(e.target.closest && e.target.closest('#rtabs')) && e.clientY > tabsEl.getBoundingClientRect().bottom + 24;
  addEventListener('dragover', e => { const on = !!out(e); app.classList.toggle('tabout', on); if (on) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } });
  addEventListener('drop', e => { if (!out(e)) return; e.preventDefault(); const t = dragTab; dragTab = null; detachTab(t, { x: e.screenX, y: e.screenY }); });
  addEventListener('dragend', () => app.classList.remove('tabout'));
}
let tabMenuEl = null;
function closeTabMenu() { if (tabMenuEl) { tabMenuEl.remove(); tabMenuEl = null; } }
function tabMenu(t, e) {
  closeTabMenu();
  const m = el('div', 'rtabm'); m.setAttribute('role', 'menu'); m.setAttribute('aria-label', t.name);
  const item = (label, fn, off) => { const b = el('button', '', label); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.disabled = !!off; b.addEventListener('click', () => { closeTabMenu(); fn(); }); m.append(b); return b; };
  item('Open in new window', () => detachTab(t), !canDetach()); item('Close tab', () => closeTab(t));
  app.append(m); tabMenuEl = m; const r = t.tabEl.getBoundingClientRect(), x = e.clientX || r.left, y = e.clientY || r.bottom;
  m.style.left = Math.min(x, innerWidth - m.offsetWidth - 8) + 'px'; m.style.top = Math.min(y, innerHeight - m.offsetHeight - 8) + 'px';
  const go = m.querySelector('button:not(:disabled)'); if (go) go.focus();
  m.addEventListener('keydown', k => { const all = [...m.querySelectorAll('button:not(:disabled)')], i = all.indexOf(document.activeElement);
    if (k.key === 'Escape') { k.preventDefault(); closeTabMenu(); t.tabEl.focus(); } else if (k.key === 'ArrowDown' || k.key === 'ArrowUp') { k.preventDefault(); all[(i + (k.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus(); } });
}
addEventListener('pointerdown', e => { if (tabMenuEl && !tabMenuEl.contains(e.target)) closeTabMenu(); }, true); addEventListener('blur', closeTabMenu);
async function settleTab(t) {                             // edits that are still open in a tool are applied first, so they go along
  if (!toolOpen() || tool.t !== t) return t;
  if (!EDITORS.has(tool.id)) return (await leaveTool()) ? t : null;
  let g = null; try { g = toolDoc().querySelector('#go'); } catch (e) { g = null; }
  if (!g || g.disabled) { closeTool(); return t; }
  const at = tabs.indexOf(t); g.click();
  for (let i = 0; i < 600; i++) { await new Promise(z => setTimeout(z, 100)); if (tabs[at] && tabs[at] !== t && !toolOpen()) return tabs[at]; if (dlg.open) return null; }
  return null;
}
let detaching = false;
async function detachTab(t0, at) {
  if (detaching || !tabs.includes(t0)) return; if (!canDetach()) return;
  detaching = true;
  try {
    const t = await settleTab(t0); if (!t) { toast('The tab stays here: finish or apply the open changes first.', true); return; }
    const file = t.file, doc = { name: t.name, mod: t.mod, bytes: await file.arrayBuffer(), desk: t.handle && t.handle.desk || null, dirty: !!t.dirty, cur: t.cur, zoom: t.zoom, layout: t.layout, rot: t.rot,
      lastTool: t.lastTool || null, session: liveSession(t) ? { ...t.session, file: null } : null, undo: t.undo || null };
    const word = await DESK.newWindow(at || null); if (!word) { toast('A new window could not be opened.', true); return; }
    const ch = new BroadcastChannel('dilia-tab-' + word);
    const ok = await new Promise(res => { const end = setTimeout(() => res(false), 60000);
      ch.onmessage = e => { if (e.data === 'ready') ch.postMessage(doc); else if (e.data === 'have') { clearTimeout(end); res(true); } else if (e.data === 'no') { clearTimeout(end); res(false); } }; });
    if (ok && tabs.includes(t) && t.file === file) { ch.postMessage('closed'); await closeTab(t, true); }
    else toast(t.name + ' stays in this window.', true);
    ch.close();
  } catch (e) { toast('The tab could not be moved. It stays here.', true); } finally { detaching = false; }
}
function takeTab(word) {                                  // the new window's side
  const ch = new BroadcastChannel('dilia-tab-' + word); let mine = null;
  ch.onmessage = async e => {
    if (e.data === 'closed') { ch.close(); return; }
    const d = e.data; if (!d || !(d.bytes instanceof ArrayBuffer) || mine) return; mine = d;
    let t = null; try { t = await openOne(new File([d.bytes], d.name, { type: 'application/pdf', lastModified: d.mod }), d.desk ? deskHandle(d.desk, d.name) : null, { dirty: d.dirty }); } catch (x) { t = null; }
    if (!t) { ch.postMessage('no'); return; }
    t.lastTool = d.lastTool; if (d.undo) t.undo = d.undo; if (d.session) t.session = { ...d.session, file: t.file };
    t.layout = d.layout; t.zoom = d.zoom; t.rot = d.rot; laySel.value = t.layout; t.pages.forEach(p => { if (p.page) dims(t, p, p.page); }); relayout(t, false); goTo(t, Math.min(d.cur, t.n)); updPage(); mark(t);
    ch.postMessage('have');
  };
  ch.postMessage('ready');
}
function tellFiles() { if (DESK && DESK.files) DESK.files(tabs.map(t => t.handle && t.handle.desk).filter(Boolean)); }   // a file that is open already is shown in its own window
let hadDoc = false;                      // a PDF has been open in this visit: the empty screen after closing keeps the focus workspace, not the old landing page
let blankEl = null;                      // an empty "New tab": the start screen in its own tab, filled when a file is opened
function blankActive() { return !!blankEl && blankEl.getAttribute('aria-selected') === 'true'; }
function showBlank() {
  if (!blankEl) {
    const b = el('div', 'rtab blank'); b.setAttribute('role', 'tab'); b.tabIndex = 0; b.title = 'New tab';
    const x = el('button', 'rtx'); x.type = 'button'; x.setAttribute('aria-label', 'Close new tab'); x.append(icon('M6 6l12 12M18 6 6 18'));
    x.addEventListener('click', e => { e.stopPropagation(); closeBlank(); });
    b.addEventListener('click', () => showBlank()); b.addEventListener('auxclick', e => { if (e.button === 1) closeBlank(); });
    b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showBlank(); } if (e.key === 'Delete') closeBlank(); });
    b.append(el('span', 'rtn', 'New tab'), x); tabsEl.insertBefore(b, $('#rNewTab')); blankEl = b;
  }
  if (T) { T.top = view.scrollTop; T.wrap.hidden = true; T.tabEl.setAttribute('aria-selected', 'false'); T.pages.forEach(release); stopSpeak(); T = null; }
  blankEl.setAttribute('aria-selected', 'true'); app.classList.add('withtabs'); app.dataset.state = 'start';
  document.title = 'New tab - Dilia PDF'; panel.textContent = ''; showRecent(); closeFind();
}
function closeBlank() {
  if (!blankEl) return;
  const was = blankActive(); blankEl.remove(); blankEl = null;
  if (!was) return;
  if (tabs.length) activate(tabs[tabs.length - 1]); else { app.classList.remove('withtabs'); app.dataset.state = 'start'; document.title = WS.title; showRecent(); }
}
function activate(t) { if (ready && ready.t && ready.t !== t) closeReady();
  if (T === t) return;
  if (blankEl) blankEl.setAttribute('aria-selected', 'false');
  if (T) { T.top = view.scrollTop; T.wrap.hidden = true; T.tabEl.setAttribute('aria-selected', 'false'); T.pages.forEach(release); stopSpeak(); }
  T = t; hadDoc = true; app.dataset.state = 'doc'; setTimeout(deckStatus, 0);
  t.wrap.hidden = false; t.tabEl.setAttribute('aria-selected', 'true'); t.tabEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  document.title = (t.dirty ? '• ' : '') + t.name + ' - Dilia PDF';
  laySel.value = t.layout; view.classList.toggle('measuring', !!measure.on);
  relayout(t, false); if (t.top != null) view.scrollTop = t.top; else goTo(t, t.cur);
  showPanel(prefs.panel); runFind(true); updPage();
}
async function closeTab(t, force) {
  if (!force && t.dirty) {
    activate(t);
    const r = await ask('Save changes?', [p_(t.name + ' has changes that are not saved.')], [{ label: 'Cancel', value: 'no' }, { label: "Don't save", value: 'drop' }, { label: 'Save', value: 'save', primary: true }]);
    if (r === 'save') { if (!(await saveDoc(t, false))) return; } else if (r !== 'drop') return;
  }
  const i = tabs.indexOf(t); if (i < 0) return;
  if (tool.box && !tool.box.hidden && (tool.t === t || tabs.length === 1)) closeTool();   // the open tool belongs to this PDF: shut it first, or its old page stays on the empty start screen
  t.pages.forEach(release); t.doc.destroy(); t.wrap.remove(); t.tabEl.remove(); tabs.splice(i, 1);
  keepSoon(); tellFiles();
  if (T === t) { T = null; if (tabs.length) activate(tabs[Math.min(i, tabs.length - 1)]); else if (blankEl) { showBlank(); stopSpeak(); } else { app.dataset.state = 'start'; document.title = WS.title; panel.textContent = ''; showRecent(); stopSpeak(); } }
}

/* ---------- layout and zoom ---------- */
function fit(t, mode) {
  const W = Math.max(200, view.clientWidth - 2 * GAP - 16), H = Math.max(200, view.clientHeight - 2 * GAP);
  const two = t.layout === 'two' || t.layout === 'cover';
  const ref = t.pages[t.cur - 1] || t.pages[0];
  const pw = two ? Math.max(...t.pages.slice(0, 3).map(p => p.w0)) * 2 + GAP : ref.w0;
  const sw = W / pw; if (mode === 'width') return sw;
  return Math.min(sw, H / ref.h0);
}
function scaleFor(t) { const z = t.zoom; const s = z === 'width' || z === 'page' ? fit(t, z) : (+z || 1) * PX; return Math.max(.1 * PX, Math.min(6 * PX, s)); }
function rows(t) {
  const out = [], ps = t.pages;
  if (t.layout === 'two') for (let i = 0; i < ps.length; i += 2) out.push(ps.slice(i, i + 2));
  else if (t.layout === 'cover') { out.push([ps[0]]); for (let i = 1; i < ps.length; i += 2) out.push(ps.slice(i, i + 2)); }
  else ps.forEach(p => out.push([p]));
  return out;
}
function relayout(t, keepPos, lazy) {
  const anchor = keepPos ? anchorOf(t) : null;
  t.scale = scaleFor(t);
  if (t.builtLayout !== t.layout) {                  // regroup pages into rows
    t.pgs.textContent = ''; t.rowOf = [];
    rows(t).forEach((r, k) => { const row = el('div', 'rrow'); r.forEach(p => { row.append(p.el); t.rowOf[p.i] = k; }); t.pgs.append(row); });
    t.builtLayout = t.layout;
  }
  t.pgs.className = 'rpgs l-' + t.layout;
  for (const p of t.pages) {
    p.el.style.width = Math.floor(p.w0 * t.scale) + 'px'; p.el.style.height = Math.floor(p.h0 * t.scale) + 'px';
    p.el.style.setProperty('--total-scale-factor', t.scale);
  }
  if (t.layout === 'single') showSingle(t);
  zoomSel.value = ['width', 'page'].includes(t.zoom) ? t.zoom : (zoomSel.querySelector(`option[value="${t.zoom}"]`) ? String(t.zoom) : 'custom');
  zoomSel.querySelector('option[value=custom]').textContent = Math.round(t.scale / PX * 100) + '%';
  if (anchor) restore(t, anchor);
  if (lazy) { t.zooming = true; clearTimeout(t.zt); t.zt = setTimeout(() => { t.zooming = false; if (T === t) { observe(t); refreshVisible(t); } }, 200); return; }
  t.zooming = false; observe(t); refreshVisible(t);
}
function anchorOf(t) { const p = t.pages[t.cur - 1]; if (!p || t.layout === 'single') return { i: t.cur - 1, f: 0 }; const r = p.el.getBoundingClientRect(), v = view.getBoundingClientRect(); return { i: p.i, f: (v.top - r.top) / Math.max(1, r.height) }; }
function restore(t, a) { if (t.layout === 'single') return; const p = t.pages[a.i]; view.scrollTop = offsetTop(p.el) + a.f * p.el.offsetHeight; }
function offsetTop(e) { return e.getBoundingClientRect().top - view.getBoundingClientRect().top + view.scrollTop; }
function setZoom(z) { if (!T) return; T.zoom = z; if (z === 'width' || z === 'page') { prefs.zoom = z; keep(); } relayout(T, true); }
function stepZoom(d) {
  if (!T) return; const cur = T.scale / PX; const L = [.1, .25, .33, .5, .67, .75, .9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5, 6];
  const nx = d > 0 ? L.find(v => v > cur + .001) || 6 : [...L].reverse().find(v => v < cur - .001) || .1; setZoom(nx);
}
zoomSel.addEventListener('change', () => { if (zoomSel.value !== 'custom') setZoom(['width', 'page'].includes(zoomSel.value) ? zoomSel.value : +zoomSel.value); view.focus(); });
laySel.addEventListener('change', () => { if (!T) return; const k = T.cur; T.layout = prefs.layout = laySel.value; keep(); relayout(T, false); goTo(T, k); view.focus(); });
$('#rZin').addEventListener('click', () => stepZoom(1)); $('#rZout').addEventListener('click', () => stepZoom(-1));
function rotate(d) { if (!T) return; const k = T.cur; T.rot = (T.rot + d + 360) % 360; T.pages.forEach(p => { if (p.page) dims(T, p, p.page); else dims(T, p, T.pages[0].page); release(p); }); clearMeasDraw(T); relayout(T, false); goTo(T, k); }
$('#rRotL').addEventListener('click', () => rotate(-90)); $('#rRotR').addEventListener('click', () => rotate(90));
/* Ctrl+wheel and touchpad pinch (APP-01): zoom follows the size of each movement, not one full step per event, and keeps
   the point under the pointer still. Touchpads send many small events, a mouse wheel few large ones. */
const wz = { f: 1, x: 0, y: 0, raf: 0 };
function zoomAt(t, z, cx, cy, lazy) {
  const vr = view.getBoundingClientRect(), mx = cx - vr.left, my = cy - vr.top;
  const p = t.pages.find(q => { const r = q.el.getBoundingClientRect(); return !q.el.closest('[hidden]') && cy >= r.top - GAP && cy <= r.bottom + GAP; }) || t.pages[t.cur - 1];
  const r0 = p.el.getBoundingClientRect(), fx = (cx - r0.left) / Math.max(1, r0.width), fy = (cy - r0.top) / Math.max(1, r0.height);
  t.zoom = z; relayout(t, false, lazy);
  const r1 = p.el.getBoundingClientRect();
  view.scrollLeft += (r1.left + fx * r1.width) - (vr.left + mx);
  view.scrollTop += (r1.top + fy * r1.height) - (vr.top + my);
}
view.addEventListener('wheel', e => {
  if (!T || !(e.ctrlKey || e.metaKey)) return; e.preventDefault();
  const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
  wz.f *= Math.exp(-Math.max(-150, Math.min(150, dy)) * .002); wz.x = e.clientX; wz.y = e.clientY;
  if (wz.raf) return;
  wz.raf = requestAnimationFrame(() => {
    wz.raf = 0; const t = T, f = wz.f; wz.f = 1; if (!t || Math.abs(f - 1) < .001) return;
    const z = Math.max(.1, Math.min(6, t.scale * f / PX));
    if (Math.abs(z * PX - t.scale) > .0005) zoomAt(t, Math.round(z * 1000) / 1000, wz.x, wz.y, true);
  });
}, { passive: false });
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (T && (T.zoom === 'width' || T.zoom === 'page')) relayout(T, true); }, 150); });

/* ---------- navigation ---------- */
function showSingle(t) { t.pgs.querySelectorAll('.rrow').forEach((r, k) => { r.hidden = k !== t.rowOf[t.cur - 1]; }); view.scrollTop = 0; }
function goTo(t, n, top) {
  n = Math.max(1, Math.min(t.n, n | 0)); t.cur = n; const p = t.pages[n - 1];
  if (t.layout === 'single') { showSingle(t); refreshVisible(t); }
  let y = 0;
  if (top != null && p.page) { const v = p.page.getViewport({ scale: t.scale, rotation: ((p.page.rotate || 0) + t.rot) % 360 }); y = Math.max(0, v.convertToViewportPoint(0, top)[1] - 8); }
  if (t.layout !== 'single') view.scrollTop = offsetTop(p.el) - GAP + y; else view.scrollTop = y;
  updPage();
}
/* the page size, always in view in the bottom bar (A4, Letter ... with millimetres) */
const PSIZE = [['A4', 210, 297], ['Letter', 215.9, 279.4], ['Legal', 215.9, 355.6], ['A3', 297, 420], ['A5', 148, 210], ['Tabloid', 279.4, 431.8], ['B5', 176, 250], ['Executive', 184.2, 266.7]];
const pszEl = el('span', 'rpsz'); pszEl.title = 'Page size of the current page';
function pageSize() {
  const p = T && T.pages[T.cur - 1]; if (!p || !p.w0 || !p.h0) { pszEl.hidden = true; return; }
  const a = p.w0 * 25.4 / 72, b = p.h0 * 25.4 / 72, lo = Math.min(a, b), hi = Math.max(a, b);
  const nm = PSIZE.find(([, w, h]) => Math.abs(lo - w) <= 2 && Math.abs(hi - h) <= 2);
  const r = v => (Math.round(v * 10) / 10).toString();
  pszEl.hidden = false; pszEl.textContent = (nm ? nm[0] + ' · ' : '') + `${r(a)} × ${r(b)} mm` + (a > b ? ' · landscape' : '');
}
function updPage() {
  if (!T) { pgIn.value = ''; pgsEl.textContent = 'of 0'; return; }
  pgIn.value = T.cur; pgsEl.textContent = 'of ' + T.n;
  $('#rPrev').disabled = T.cur <= 1; $('#rNext').disabled = T.cur >= T.n;
  pageSize();
  const th = panel.querySelector('.rth[aria-current]'); if (th) th.removeAttribute('aria-current');
  const nt = panel.querySelector(`.rth[data-n="${T.cur}"]`); if (nt) { nt.setAttribute('aria-current', 'page'); if (!nt.matches(':hover')) nt.scrollIntoView({ block: 'nearest' }); }
}
function step(d) { if (!T) return; if (T.layout === 'two' || T.layout === 'cover') { const r = T.rowOf[T.cur - 1] + d, rowsEls = T.pgs.children; if (r < 0 || r >= rowsEls.length) return; goTo(T, +rowsEls[r].firstChild.dataset.n); } else goTo(T, T.cur + d); }
$('#rPrev').addEventListener('click', () => step(-1)); $('#rNext').addEventListener('click', () => step(1));
pgIn.addEventListener('change', () => { if (T) goTo(T, parseInt(pgIn.value, 10) || 1); view.focus(); });
pgIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); pgIn.dispatchEvent(new Event('change')); } });
let sraf = 0;
view.addEventListener('scroll', () => { if (sraf) return; sraf = requestAnimationFrame(() => { sraf = 0; if (!T || T.layout === 'single') return; const mid = view.getBoundingClientRect().top + view.clientHeight * .3; let best = T.cur;
  for (const r of T.pgs.children) { const b = r.getBoundingClientRect(); if (b.bottom >= mid) { best = +r.firstChild.dataset.n; break; } }
  if (best !== T.cur) { T.cur = best; updPage(); } }); });
let wheelLock = 0;
view.addEventListener('wheel', e => { if (!T || T.layout !== 'single' || e.ctrlKey || Date.now() < wheelLock) return; const atEnd = view.scrollTop + view.clientHeight >= view.scrollHeight - 2, atTop = view.scrollTop <= 0;
  if (e.deltaY > 0 && atEnd && T.cur < T.n) { wheelLock = Date.now() + 350; goTo(T, T.cur + 1); } else if (e.deltaY < 0 && atTop && T.cur > 1) { wheelLock = Date.now() + 350; goTo(T, T.cur - 1); } }, { passive: true });

/* ---------- rendering ---------- */
let io = null; const queue = new Set(); let busy = 0;
function observe(t) {
  if (io) io.disconnect();
  io = new IntersectionObserver(es => { for (const e of es) { const p = t.pages[+e.target.dataset.n - 1]; p.vis = e.isIntersecting; if (p.vis) want(t, p); } pump(t); }, { root: view, rootMargin: '120% 0px' });
  t.pages.forEach(p => io.observe(p.el));
}
function refreshVisible(t) { t.pages.forEach(p => { if (p.vis && (p.state === 0 || p.rs !== t.scale)) want(t, p); }); pump(t); }
function want(t, p) { if (t.zooming || (p.state === 2 && p.rs === t.scale)) return; queue.add(p); }
function pump(t) {
  if (tool.host || tool.mounting) return;        // a tool inside the workspace covers the pages: they are drawn when it closes, so the tool gets the time
  while (busy < 2 && queue.size) {
    const list = [...queue].filter(p => p.vis); queue.clear(); list.forEach(p => queue.add(p));
    if (!list.length) return;
    list.sort((a, b) => Math.abs(a.i - t.cur + 1) - Math.abs(b.i - t.cur + 1));
    const p = list[0]; queue.delete(p); busy++;
    render(t, p).finally(() => { busy--; pump(t); trim(t); });
  }
}
function trim(t) { const on = t.pages.filter(p => p.cv); if (on.length <= KEEP) return; on.sort((a, b) => Math.abs(b.i - t.cur + 1) - Math.abs(a.i - t.cur + 1)); on.slice(0, on.length - KEEP).forEach(p => { if (!p.vis) release(p); }); }
function release(p) { if (p.task) { p.task.cancel(); p.task = null; } if (p.cv) { p.cv.width = p.cv.height = 0; p.cv.remove(); p.cv = null; } p.tl.textContent = ''; p.lk.textContent = ''; p.state = 0; p.rs = 0; p.tls = 0; p.tlr = null; }
const rotOf = (t, p) => ((p.page.rotate || 0) + t.rot) % 360;
async function render(t, p) {
  if (T !== t || (p.state === 2 && p.rs === t.scale)) return;
  const s = t.scale;
  try { await ensure(t, p); } catch (e) { return; }
  let ps = s * dpr(); const v1 = p.page.getViewport({ scale: 1, rotation: rotOf(t, p) });
  if (v1.width * v1.height * ps * ps > MAXPX) ps = Math.sqrt(MAXPX / (v1.width * v1.height));
  const vp = p.page.getViewport({ scale: ps, rotation: rotOf(t, p) });
  const cv = el('canvas', 'rcv'); cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
  p.state = 1;
  try {
    p.task = p.page.render({ canvasContext: cv.getContext('2d', { alpha: false }), viewport: vp, optionalContentConfigPromise: t.oc ? Promise.resolve(t.oc) : null });
    await p.task.promise;
  } catch (e) {
    p.task = null; cv.width = cv.height = 0;
    if (e && e.name === 'RenderingCancelledException') { if (p.state === 1) p.state = 0; return; }
    p.state = 2; p.rs = s; p.el.classList.add('rerr'); p.el.dataset.err = 'This page could not be shown.'; return;
  }
  p.task = null;
  if (T !== t || t.scale !== s) { cv.width = cv.height = 0; p.state = 0; if (T === t) want(t, p); return; }
  if (p.cv) { p.cv.width = p.cv.height = 0; p.cv.remove(); }
  p.el.prepend(cv); p.cv = cv; p.state = 2; p.rs = s; p.el.classList.remove('rerr');
  layers(t, p, s);
}
async function textOf(t, i) {
  if (!t.tc[i]) { const p = t.pages[i]; await ensure(t, p); t.tc[i] = await p.page.getTextContent(); }
  return t.tc[i];
}
async function layers(t, p, s) {
  const rot = rotOf(t, p), vp = p.page.getViewport({ scale: s, rotation: rot });
  if (p.tls !== s) {
    p.tls = s; p.tl.textContent = '';
    p.tlr = null; try { const tc = await textOf(t, p.i); if (p.rs !== s) return; const L = new pdfjsLib.TextLayer({ textContentSource: tc, container: p.tl, viewport: vp }); await L.render(); p.tlr = L; } catch (e) { /* no text */ }
  }
  links(t, p, vp); drawHits(t, p); drawMeas(t, p);
}

/* ---------- links and file-attachment pins on the page ---------- */
const SAFE = /^(https?:|mailto:)/i;
async function links(t, p, vp) {
  if (!t.ann[p.i]) { try { t.ann[p.i] = await p.page.getAnnotations({ intent: 'display' }); } catch (e) { t.ann[p.i] = []; } }
  p.lk.textContent = '';
  for (const a of t.ann[p.i]) {
    if (a.subtype !== 'Link' && a.subtype !== 'FileAttachment') continue;
    const [x1, y1] = vp.convertToViewportPoint(a.rect[0], a.rect[1]), [x2, y2] = vp.convertToViewportPoint(a.rect[2], a.rect[3]);
    const b = el('a', a.subtype === 'Link' ? 'rlink' : 'rpin'); b.href = '#';
    Object.assign(b.style, { left: Math.min(x1, x2) + 'px', top: Math.min(y1, y2) + 'px', width: Math.abs(x2 - x1) + 'px', height: Math.abs(y2 - y1) + 'px' });
    if (a.subtype === 'FileAttachment') { if (!a.file || a.fileId == null) continue; b.setAttribute('aria-label', 'Attached file: ' + a.file.filename); b.title = a.file.filename; b.addEventListener('click', e => { e.preventDefault(); saveAttachment(t, a.fileId, a.file); }); }
    else if (a.url) { b.setAttribute('aria-label', 'Link: ' + a.url); b.title = a.url; b.addEventListener('click', e => { e.preventDefault(); openLink(a.url); }); }
    else if (a.dest) { b.setAttribute('aria-label', 'Go to a place in this document'); b.addEventListener('click', e => { e.preventDefault(); destTo(t, a.dest); }); }
    else if (a.action) { const m = { NextPage: () => step(1), PrevPage: () => step(-1), FirstPage: () => goTo(t, 1), LastPage: () => goTo(t, t.n) }[a.action]; if (!m) continue; b.setAttribute('aria-label', a.action); b.addEventListener('click', e => { e.preventDefault(); m(); }); }
    else continue;
    p.lk.append(b);
  }
}
async function openLink(url) {
  let u; try { u = new URL(url); } catch (e) { toast('This link is not valid.', true); return; }
  if (!SAFE.test(u.protocol)) { toast('Dilia does not open this kind of link.', true); return; }
  const host = u.hostname, odd = /^xn--|\.xn--/.test(host) || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':');
  const code = el('code', 'rurl', u.href);
  const nodes = [p_(u.protocol === 'mailto:' ? 'This link opens your email app:' : 'This link opens a website outside Dilia:'), code];
  if (host) { const h = el('p', 'rhost'); h.append('Site: ', el('b', '', host)); nodes.push(h); }
  if (odd) nodes.push(el('p', 'rwarn', 'Careful: this address uses a form often used to imitate real sites. Open it only if you trust the sender.'));
  const r = await ask('Open this link?', nodes, [{ label: 'Copy link', value: 'copy' }, { label: 'Cancel', value: 'no' }, { label: 'Open link', value: 'go', primary: true }]);
  if (r === 'go') window.open(u.href, '_blank', 'noopener,noreferrer');
  if (r === 'copy') navigator.clipboard && navigator.clipboard.writeText(u.href).then(() => toast('Link copied.'), () => toast('Copy was blocked by the browser.', true));
}
async function destTo(t, dest) {
  try {
    if (typeof dest === 'string') dest = await t.doc.getDestination(dest);
    if (!Array.isArray(dest)) return;
    const ref = dest[0]; const idx = ref && typeof ref === 'object' ? await t.doc.getPageIndex(ref) : Number.isInteger(ref) ? ref : -1;
    if (idx < 0) return;
    const k = dest[1] && dest[1].name; const top = k === 'XYZ' ? dest[3] : (k === 'FitH' || k === 'FitBH') ? dest[2] : k === 'FitR' ? dest[5] : null;
    await ensure(t, t.pages[idx]); goTo(t, idx + 1, typeof top === 'number' ? top : null);
  } catch (e) { toast('That link points to a place that does not exist.', true); }
}

/* ---------- side panels ---------- */
const PANELS = ['pages', 'outline', 'files', 'comments', 'layers', 'results'];
document.querySelectorAll('.rsn').forEach(b => b.addEventListener('click', () => showPanel(b.dataset.p)));
$('#rSide').addEventListener('click', () => toggleSide());
function toggleSide(on) { prefs.side = on == null ? !prefs.side : on; keep(); app.classList.toggle('noside', !prefs.side); $('#rSide').setAttribute('aria-pressed', prefs.side); if (T && (T.zoom === 'width' || T.zoom === 'page')) setTimeout(() => relayout(T, true), 0); }
let pio = null;
async function showPanel(k) {
  if (!PANELS.includes(k)) k = 'pages';
  prefs.panel = k; keep();
  document.querySelectorAll('.rsn').forEach(b => b.setAttribute('aria-selected', b.dataset.p === k));
  panel.textContent = ''; if (pio) { pio.disconnect(); pio = null; }
  if (!T) return; const t = T;
  if (k === 'pages') return thumbs(t);
  if (k === 'outline') return outline(t);
  if (k === 'files') return files(t);
  if (k === 'comments') return commentsPanel(t);
  if (k === 'layers') return layersPanel(t);
  if (k === 'results') return results(t);
}
function thumbs(t) {
  const list = el('div', 'rths');
  const W = 120;
  for (const p of t.pages) {
    const b = el('button', 'rth'); b.type = 'button'; b.dataset.n = p.i + 1; b.setAttribute('aria-label', 'Page ' + (p.i + 1));
    const box = el('span', 'rthb'); box.style.aspectRatio = `${p.w0} / ${p.h0}`;
    b.append(box, el('span', 'rthn', String(p.i + 1))); b.addEventListener('click', () => goTo(t, p.i + 1));
    const w = el('div', 'rthw'); w.append(b);
    if (t.n > 1) { const x = el('button', 'rthx', '×'); x.type = 'button'; x.title = 'Remove page ' + (p.i + 1); x.setAttribute('aria-label', 'Remove page ' + (p.i + 1)); x.addEventListener('click', e => { e.stopPropagation(); removePage(t, p.i); }); w.append(x); }
    list.append(w);
  }
  panel.append(list); updPage();
  let running = 0; const todo = new Set();
  const go = () => { while (running < 2 && todo.size) { const b = todo.values().next().value; todo.delete(b); running++; thumb(t, b, W).finally(() => { running--; go(); }); } };
  pio = new IntersectionObserver(es => { es.forEach(e => { if (e.isIntersecting && !e.target.dataset.done) todo.add(e.target); else todo.delete(e.target); }); go(); }, { root: panel, rootMargin: '200px 0px' });
  list.querySelectorAll('.rth').forEach(b => pio.observe(b));
}
/* ---------- remove one page from the thumbnail list (Ctrl+Z puts it back) ---------- */
let removing = false;
function loadPdfLib() { return window.PDFLib ? Promise.resolve() : new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = '../assets/vendor/pdf-lib.min.js'; sc.onload = ok; sc.onerror = no; document.head.append(sc); }); }
async function removePage(t, i) {
  if (removing || t.n < 2) return; removing = true;
  try {
    await loadPdfLib();
    const d = await PDFLib.PDFDocument.load(await t.file.arrayBuffer(), { ignoreEncryption: false, updateMetadata: false });
    d.removePage(i); const bytes = await d.save();
    const file = new File([bytes], t.name, { type: 'application/pdf', lastModified: Date.now() }), prev = { file: t.file, dirty: t.dirty, cur: t.cur, n: t.n };
    const nt = await openOne(file, t.handle, { replace: t, dirty: true });
    if (nt) { nt.undo = (t.undo || []).concat(prev); nt.cur = Math.min(i + 1, nt.n); goTo(nt, nt.cur); showUndo('Page ' + (i + 1) + ' removed.'); }
  } catch (e) { toast('This page could not be removed here. Open Tools, then Delete pages.', true); }
  removing = false;
}
function showUndo(msg) {
  const d = el('div', 'toast'); d.append(msg + ' ', (() => { const u = el('button', 'rundo', 'Undo'); u.type = 'button'; u.addEventListener('click', () => { d.remove(); undoRemove(); }); return u; })());
  $('#toasts').append(d); setTimeout(() => d.classList.add('out'), 7000); setTimeout(() => d.remove(), 7500);
}
async function undoRemove() {
  const t = T; if (!t || !t.undo || !t.undo.length || removing) return; removing = true;
  const prev = t.undo[t.undo.length - 1], rest = t.undo.slice(0, -1);
  try { const nt = await openOne(prev.file, t.handle, { replace: t, dirty: prev.dirty }); if (nt) { nt.undo = rest; nt.cur = Math.min(prev.cur, nt.n); goTo(nt, nt.cur); toast(prev.msg || 'Page put back.'); } }
  catch (e) { toast('Could not undo.', true); }
  removing = false;
}
async function thumb(t, b, W) {
  if (T !== t || b.dataset.done) return; b.dataset.done = 1;
  const p = t.pages[+b.dataset.n - 1]; try { await ensure(t, p); } catch (e) { return; }
  const v1 = p.page.getViewport({ scale: 1, rotation: rotOf(t, p) }), vp = p.page.getViewport({ scale: W * dpr() / v1.width, rotation: rotOf(t, p) });
  const cv = el('canvas'); cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
  try { await p.page.render({ canvasContext: cv.getContext('2d', { alpha: false }), viewport: vp, optionalContentConfigPromise: t.oc ? Promise.resolve(t.oc) : null }).promise; b.firstChild.style.aspectRatio = `${v1.width} / ${v1.height}`; b.firstChild.append(cv); } catch (e) { /* skip */ }
}
async function outline(t) {
  let o; try { o = await t.doc.getOutline(); } catch (e) { o = null; }
  if (T !== t || prefs.panel !== 'outline') return;
  if (!o || !o.length) { panel.append(el('p', 'rnone', 'This PDF has no bookmarks.')); return; }
  const tree = (items, lvl) => {
    const ul = el('ul', 'rol'); ul.setAttribute('role', lvl ? 'group' : 'tree');
    for (const it of items) {
      const li = el('li'); li.setAttribute('role', 'treeitem');
      const row = el('div', 'rolr');
      const kids = it.items && it.items.length;
      if (kids) { const tg = el('button', 'roltg'); tg.type = 'button'; tg.setAttribute('aria-label', 'Show or hide sub-bookmarks'); tg.setAttribute('aria-expanded', 'false'); tg.append(icon('m9 6 6 6-6 6')); row.append(tg);
        tg.addEventListener('click', () => { const on = tg.getAttribute('aria-expanded') !== 'true'; tg.setAttribute('aria-expanded', on); sub.hidden = !on; }); }
      else row.append(el('span', 'roltg sp'));
      const a = el('button', 'rola', it.title || '(untitled)'); a.type = 'button';
      if (it.bold) a.style.fontWeight = '700'; if (it.italic) a.style.fontStyle = 'italic';
      a.addEventListener('click', () => { if (it.dest) destTo(t, it.dest); else if (it.url) openLink(it.url); });
      row.append(a); li.append(row);
      let sub = null; if (kids) { sub = tree(it.items, lvl + 1); sub.hidden = true; li.append(sub); }
      ul.append(li);
    }
    return ul;
  };
  panel.append(tree(o, 0));
}
async function files(t) {
  let at; try { at = await t.doc.getAttachments(); } catch (e) { at = null; }
  if (T !== t || prefs.panel !== 'files') return;
  const list = at instanceof Map ? [...at] : at ? Object.entries(at) : [];   // pdf.js 6: Map of id -> { filename, description }
  const add = el('button', 'btn ghost sm rattach', 'Attach a file...'); add.type = 'button'; add.addEventListener('click', () => attachPick(t)); panel.append(add);
  if (!list.length) { panel.append(el('p', 'rnone', 'This PDF has no attached files. Attach any file to carry it inside this PDF. Files pinned to a page show as a paperclip on that page.')); return; }
  panel.append(el('p', 'rtip', 'Files inside a PDF can be harmful. Dilia never opens them. Save one only if you trust the sender.'));
  const ul = el('ul', 'rfl');
  for (const [id, f] of list) {
    const li = el('li'); const nm = el('span', 'rfn', f.filename || 'unnamed');
    const b = el('button', 'btn ghost sm', 'Save'); b.type = 'button'; b.setAttribute('aria-label', 'Save ' + (f.filename || 'file')); b.addEventListener('click', () => saveAttachment(t, id, f));
    li.append(nm, b); if (f.description) li.append(el('span', 'rfd', f.description)); ul.append(li);
  }
  panel.append(ul);
}
const MAXATT = 50 * 1048576;
let attachIn = null;
function attachPick(t) {
  if (!attachIn) { attachIn = el('input'); attachIn.type = 'file'; attachIn.hidden = true; attachIn.setAttribute('aria-hidden', 'true'); document.body.append(attachIn); }
  attachIn.value = ''; attachIn.onchange = () => { const f = attachIn.files && attachIn.files[0]; attachIn.value = ''; if (f) attachFile(t, f); };
  attachIn.click();
}
async function attachFile(t, f) {
  if (removing || !tabs.includes(t)) return;
  if (f.size > MAXATT) { toast(f.name + ' is over 50 MB. Attach a smaller file.', true); return; }
  if (!f.size) { toast(f.name + ' is empty.', true); return; }
  removing = true;
  try {
    await loadPdfLib();
    const d = await PDFLib.PDFDocument.load(await t.file.arrayBuffer(), { ignoreEncryption: false, updateMetadata: false });
    let have = []; try { const at = await t.doc.getAttachments(); have = (at instanceof Map ? [...at.values()] : at ? Object.values(at) : []).map(x => x.filename); } catch (e) { have = []; }
    let name = String(f.name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').slice(0, 150) || 'attachment', base = name, n = 1;
    while (have.includes(name)) { n++; name = base.replace(/(\.[^.]*)?$/, ' (' + n + ')$1'); }
    await d.attach(new Uint8Array(await f.arrayBuffer()), name, { mimeType: f.type || 'application/octet-stream', creationDate: new Date(f.lastModified || Date.now()), modificationDate: new Date(f.lastModified || Date.now()) });
    const bytes = await d.save();
    const file = new File([bytes], t.name, { type: 'application/pdf', lastModified: Date.now() }), prev = { file: t.file, dirty: t.dirty, cur: t.cur, n: t.n, msg: 'Attachment taken out again.' };
    const nt = await openOne(file, t.handle, { replace: t, dirty: true });
    if (nt) { nt.undo = (t.undo || []).concat(prev); nt.cur = Math.min(prev.cur, nt.n); goTo(nt, nt.cur); showUndo(name + ' attached. Press Ctrl+S to save it into your PDF.'); }
  } catch (e) { toast('This file could not be attached. The PDF may be locked or damaged.', true); }
  removing = false;
}
async function saveAttachment(t, id, f) {
  const r = await ask('Save attached file?', [p_('This file came inside the PDF: ' + (f.filename || 'unnamed') + '.'), el('p', 'rwarn', 'Dilia will not open it. Files from unknown senders can harm your computer. Open it only if you trust the sender.')], [{ label: 'Cancel', value: 'no' }, { label: 'Save file', value: 'ok', primary: true }]);
  if (r !== 'ok') return;
  let content = null; try { content = await t.doc.getAttachmentContent(id); } catch (e) { content = null; }
  if (!content) { toast('That attached file is empty or damaged.', true); return; }
  f = Object.assign({}, f, { content });
  const name = String(f.filename || 'attachment').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').slice(0, 150) || 'attachment';
  const u = URL.createObjectURL(new Blob([f.content], { type: 'application/octet-stream' })); save(u, name); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
/* ---------- comments: every note, highlight and mark in the document, click to jump ---------- */
const MARKS = { Text: 'Note', FreeText: 'Text box', Highlight: 'Highlight', Underline: 'Underline', StrikeOut: 'Strikethrough', Squiggly: 'Squiggly underline', Caret: 'Insert mark', Stamp: 'Stamp', Ink: 'Drawing', Line: 'Line', Square: 'Box', Circle: 'Circle', Polygon: 'Shape', PolyLine: 'Shape' };
const markDate = d => { const m = /^D:(\d{4})(\d\d)?(\d\d)?/.exec(d || ''); return m ? [m[1], m[2], m[3]].filter(Boolean).join('-') : ''; };
async function commentsPanel(t) {
  panel.append(el('p', 'rnone', 'Reading comments...'));
  if (!t.marks) {
    t.marks = [];
    for (let i = 0; i < t.n && t.marks.length < 5000; i++) {
      if (!t.ann[i]) { try { t.ann[i] = await (await t.doc.getPage(i + 1)).getAnnotations({ intent: 'display' }); } catch (e) { t.ann[i] = []; } }
      for (const a of t.ann[i]) if (MARKS[a.subtype] && !a.popup) t.marks.push({ i, a });
      if (T !== t || prefs.panel !== 'comments') { t.marks = null; return; }
    }
  }
  if (T !== t || prefs.panel !== 'comments') return;
  panel.textContent = '';
  if (!t.marks.length) { panel.append(el('p', 'rnone', 'This PDF has no comments, notes or highlights.')); return; }
  const withText = t.marks.filter(m => (m.a.contentsObj && m.a.contentsObj.str || m.a.contents || '').trim()).length;
  panel.append(el('p', 'rtip', `${plural(t.marks.length, 'mark')}, ${withText} with text. Click one to go to it.`));
  const ul = el('ul', 'rcm');
  for (const { i, a } of t.marks) {
    const body = ((a.contentsObj && a.contentsObj.str) || a.contents || '').trim(), who = ((a.titleObj && a.titleObj.str) || a.title || '').trim(), when = markDate(a.modificationDate);
    const li = el('li'), b = el('button', 'rcmb'); b.type = 'button';
    b.append(el('b', '', `Page ${i + 1} · ${MARKS[a.subtype]}`));
    if (who || when) b.append(el('span', 'rcmw', [who, when].filter(Boolean).join(' · ')));
    b.append(el('span', body ? 'rcmt' : 'rcmt none', body ? body.slice(0, 400) : 'No text'));
    b.addEventListener('click', () => goTo(t, i + 1, a.rect ? Math.max(a.rect[1], a.rect[3]) : null));   // top edge of the mark, in PDF units
    li.append(b); ul.append(li);
  }
  panel.append(ul);
}
async function layersPanel(t) {
  if (t.oc === null) { try { t.oc = await t.doc.getOptionalContentConfig(); } catch (e) { t.oc = undefined; } }
  if (T !== t || prefs.panel !== 'layers') return;
  const oc = t.oc; const groups = oc ? [...oc] : [];
  if (!groups.length) { panel.append(el('p', 'rnone', 'This PDF has no layers.')); return; }
  const make = (order, ul) => {
    for (const item of order) {
      if (typeof item === 'string') { const g = oc.getGroup(item); if (!g) continue; const li = el('li'); const lab = el('label', 'rchk'); const c = el('input'); c.type = 'checkbox'; c.checked = g.visible;
        c.addEventListener('change', () => { oc.setVisibility(item, c.checked); redraw(t); }); lab.append(c, ' ', g.name || '(unnamed layer)'); li.append(lab); ul.append(li); }
      else if (item && Array.isArray(item.order)) { const li = el('li'); if (item.name) li.append(el('b', '', item.name)); const sub = el('ul'); make(item.order, sub); li.append(sub); ul.append(li); }
    }
  };
  const ul = el('ul', 'rlay'); make(oc.getOrder() || groups.map(g => g[0]), ul); panel.append(ul);
}
function redraw(t) { t.pages.forEach(p => { if (p.state === 2) { p.rs = -1; } }); panel.querySelectorAll('.rth').forEach(b => { delete b.dataset.done; b.firstChild.textContent = ''; }); refreshVisible(t); if (prefs.panel === 'pages') { const k = prefs.panel; showPanel(k); } }

/* ---------- find ---------- */
let findTok = 0;
function openFind() { if (!T) return; findBar.hidden = false; q.focus(); q.select(); }
function closeFind() { findBar.hidden = true; if (T) { T.hits = []; T.hi = -1; T.pages.forEach(p => drawHits(T, p)); } $('#rqn').textContent = ''; view.focus(); }
$('#rFind').addEventListener('click', () => findBar.hidden ? openFind() : closeFind());
$('#rqClose').addEventListener('click', closeFind);
let qt; q.addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => runFind(), 250); });
['rqCase', 'rqWord'].forEach(id => $('#' + id).addEventListener('change', () => runFind()));
q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); hit(e.shiftKey ? -1 : 1); } if (e.key === 'Escape') { e.preventDefault(); closeFind(); } });
$('#rqNext').addEventListener('click', () => hit(1)); $('#rqPrev').addEventListener('click', () => hit(-1));
async function pageStr(t, i) {
  if (t.text[i]) return t.text[i];
  const tc = await textOf(t, i); let s = ''; const map = [];
  for (const it of tc.items) { if (it.str == null) continue; map.push({ it, a: s.length }); s += it.str; if (it.hasEOL) s += '\n'; }
  return (t.text[i] = { s, map });
}
function pattern(term) {
  let src = term.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  if ($('#rqWord').checked) src = '(?<![\\p{L}\\p{N}_])' + src + '(?![\\p{L}\\p{N}_])';
  return new RegExp(src, 'gu' + ($('#rqCase').checked ? '' : 'i'));
}
async function runFind(silent) {
  const t = T, term = q.value; const tok = ++findTok;
  if (!t) return; t.hits = []; t.hi = -1; t.pages.forEach(p => drawHits(t, p));
  if (findBar.hidden || !term.trim()) { $('#rqn').textContent = ''; if (prefs.panel === 'results') showPanel('results'); return; }
  const re = pattern(term); $('#rqn').textContent = 'Searching...';
  for (let i = 0; i < t.n; i++) {
    let ps; try { ps = await pageStr(t, i); } catch (e) { continue; }
    if (tok !== findTok) return;
    for (const m of ps.s.matchAll(re)) { t.hits.push({ i, a: m.index, b: m.index + m[0].length, ctx: ps.s.slice(Math.max(0, m.index - 30), m.index + m[0].length + 40).replace(/\s+/g, ' ') }); if (t.hits.length >= 5000) break; }
    if (i % 20 === 19) { $('#rqn').textContent = `Searching page ${i + 1} of ${t.n}...`; t.pages.forEach(p => drawHits(t, p)); }
    if (t.hits.length >= 5000) break;
  }
  t.pages.forEach(p => drawHits(t, p));
  $('#rqn').textContent = t.hits.length ? plural(t.hits.length, 'match', 'matches').replace('matchs', 'matches') + (t.hits.length >= 5000 ? ' (first 5,000)' : '') : ($('#rqWord').checked || $('#rqCase').checked ? 'No matches. Try turning off Whole words or Match case.' : 'No matches. Scanned pages have no text to search.');
  if (prefs.panel === 'results' || t.hits.length) showPanel('results');
  if (t.hits.length && !silent) { const k = t.hits.findIndex(h => h.i >= t.cur - 1); t.hi = (k < 0 ? 0 : k) - 1; hit(1); }
}
function hit(d) {
  const t = T; if (!t || !t.hits.length) { if (t && q.value.trim()) runFind(); return; }
  t.hi = (t.hi + d + t.hits.length) % t.hits.length; const h = t.hits[t.hi];
  $('#rqn').textContent = `${t.hi + 1} of ${t.hits.length}`;
  t.pages.forEach(p => drawHits(t, p));
  const p = t.pages[h.i]; if (t.layout === 'single' || t.cur !== h.i + 1) goTo(t, h.i + 1);
  const r = boxes(t, p, h)[0]; if (r && t.layout !== 'single') { const y = offsetTop(p.el) + r.y - view.clientHeight / 3; if (Math.abs(y - view.scrollTop) > view.clientHeight / 3) view.scrollTop = y; }
  panel.querySelectorAll('.rres[aria-current]').forEach(x => x.removeAttribute('aria-current')); const rr = panel.querySelector(`.rres[data-k="${t.hi}"]`); if (rr) { rr.setAttribute('aria-current', 'true'); rr.scrollIntoView({ block: 'nearest' }); }
}
function domBoxes(t, p, h) {            // the exact rectangles of the matched letters, measured on the text you see (pdf.js fits every string to its real width)
  const L = p.tlr, ps = t.text[p.i]; if (!L || !ps || !p.tl.firstChild) return null;
  const divs = L.textDivs, strs = L.textContentItemsStr; if (!divs || !strs || divs.length !== ps.map.length || strs.length !== ps.map.length) return null;
  const pr = p.el.getBoundingClientRect(), out = [];
  for (let k = 0; k < ps.map.length; k++) {
    const { it, a } = ps.map[k], len = it.str.length, b = a + len; if (!len || b <= h.a || a >= h.b) continue;
    const node = divs[k].firstChild; if (!node || node.nodeType !== 3 || strs[k] !== it.str || node.length !== len) return null;
    const r = document.createRange(); r.setStart(node, Math.max(0, h.a - a)); r.setEnd(node, Math.min(len, h.b - a));
    for (const c of r.getClientRects()) if (c.width > .5 && c.height > .5) out.push({ x: c.left - pr.left, y: c.top - pr.top, w: c.width, h: c.height });
  }
  return out.length ? out : null;
}
function boxes(t, p, h) {
  const ps = t.text[p.i]; if (!ps || !p.page) return [];
  const dom = domBoxes(t, p, h); if (dom) return dom;
  const vp = p.page.getViewport({ scale: t.scale, rotation: rotOf(t, p) }), out = [];
  for (const { it, a } of ps.map) {
    const len = it.str.length, b = a + len; if (!len || b <= h.a || a >= h.b) continue;
    const s0 = Math.max(0, h.a - a) / len, s1 = Math.min(len, h.b - a) / len;
    const [m0, m1, m2, m3, e, f] = it.transform, ul = Math.hypot(m0, m1) || 1, vl = Math.hypot(m2, m3) || 1, ux = m0 / ul, uy = m1 / ul, vx = m2 / vl, vy = m3 / vl;
    const hgt = it.height || vl, w = it.width;
    const ox = e + ux * w * s0 - vx * hgt * .2, oy = f + uy * w * s0 - vy * hgt * .2, lw = w * (s1 - s0), lh = hgt * 1.2;
    const pts = [[ox, oy], [ox + ux * lw, oy + uy * lw], [ox + vx * lh, oy + vy * lh], [ox + ux * lw + vx * lh, oy + uy * lw + vy * lh]].map(([x, y]) => vp.convertToViewportPoint(x, y));
    const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
    out.push({ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
  }
  return out;
}
function drawHits(t, p) {
  p.hl.textContent = ''; if (!t.hits.length || !p.page) return;
  t.hits.forEach((h, k) => { if (h.i !== p.i) return; for (const r of boxes(t, p, h)) { const i = el('i', k === t.hi ? 'cur' : ''); Object.assign(i.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' }); p.hl.append(i); } });
}
function results(t) {
  if (!t.hits.length) { panel.append(el('p', 'rnone', q.value.trim() && !findBar.hidden ? 'No matches.' : 'Search results show here. Press Ctrl+F to search.')); return; }
  const ul = el('ul', 'rresl');
  t.hits.slice(0, 1000).forEach((h, k) => { const li = el('li'); const b = el('button', 'rres'); b.type = 'button'; b.dataset.k = k; b.append(el('b', '', 'Page ' + (h.i + 1)), el('span', '', h.ctx)); b.addEventListener('click', () => { t.hi = k - 1; hit(1); }); li.append(b); ul.append(li); });
  if (t.hits.length > 1000) panel.append(el('p', 'rtip', 'Showing the first 1,000 results.'));
  panel.append(ul);
}

/* ---------- night, full screen, read mode ---------- */
function night(on) { prefs.night = on == null ? !prefs.night : on; keep(); view.classList.toggle('night', prefs.night); $('#rNight').setAttribute('aria-pressed', prefs.night); }
$('#rNight').addEventListener('click', () => night());
function readMode(on) { const v = on == null ? !app.classList.contains('readmode') : on; app.classList.toggle('readmode', v); $('#rReadMode').setAttribute('aria-pressed', v); if (T && (T.zoom === 'width' || T.zoom === 'page')) setTimeout(() => relayout(T, true), 0); }
$('#rReadMode').addEventListener('click', () => readMode());
const exitRead = el('button', 'rexit', 'Exit read mode'); exitRead.type = 'button'; exitRead.addEventListener('click', () => readMode(false)); app.append(exitRead);
let pre = null;
async function full() {
  if (document.fullscreenElement) { document.exitFullscreen(); return; }
  if (!T || !app.requestFullscreen) return;
  pre = { layout: T.layout, zoom: T.zoom }; T.layout = 'single'; T.zoom = 'page';
  try { await app.requestFullscreen(); } catch (e) { T.layout = pre.layout; T.zoom = pre.zoom; pre = null; toast('Full screen is not available here. Press F11 to use your browser or window full screen.'); return; }
  app.classList.add('present'); relayout(T, false); goTo(T, T.cur);
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && pre && T) { app.classList.remove('present'); T.layout = pre.layout; T.zoom = pre.zoom; pre = null; laySel.value = T.layout; relayout(T, false); goTo(T, T.cur); } else if (document.fullscreenElement && T) setTimeout(() => relayout(T, false), 60); });
$('#rFull').addEventListener('click', full);
view.addEventListener('click', e => { if (app.classList.contains('present') && !e.target.closest('a')) step(e.clientX < innerWidth / 3 ? -1 : 1); });

/* ---------- properties ---------- */
const pdfDate = s => { const m = /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?/.exec(s || ''); if (!m) return s || ''; const d = new Date(Date.UTC(+m[1], (+m[2] || 1) - 1, +m[3] || 1, +m[4] || 0, +m[5] || 0)); return isNaN(d) ? s : d.toLocaleString(); };
const can = (t, f) => !t.perms || f == null || (t.perms.has ? t.perms.has(f) : t.perms.includes(f));   // pdf.js 6 gives a Set, older versions an array
const SIZES = [['A3', 297, 420], ['A4', 210, 297], ['A5', 148, 210], ['Letter', 215.9, 279.4], ['Legal', 215.9, 355.6], ['Tabloid', 279.4, 431.8]];
async function properties() {
  const t = T; if (!t) return;
  let md = {}; try { md = await t.doc.getMetadata(); } catch (e) { /* none */ }
  const info = md.info || {}, p = t.pages[t.cur - 1]; await ensure(t, p);
  const v = p.page.getViewport({ scale: 1 }), wmm = v.width * 25.4 / 72, hmm = v.height * 25.4 / 72;
  const named = SIZES.find(([, a, b]) => (Math.abs(a - wmm) < 3 && Math.abs(b - hmm) < 3) || (Math.abs(b - wmm) < 3 && Math.abs(a - hmm) < 3));
  if (t.perms === undefined) { try { t.perms = await t.doc.getPermissions(); } catch (e) { t.perms = null; } }
  const F = pdfjsLib.PermissionFlag || {}, allow = f => can(t, f) ? 'Allowed' : 'Not allowed';
  const rows = [['File', t.name], ['File size', kb(t.size)], ['Title', info.Title], ['Author', info.Author], ['Subject', info.Subject], ['Keywords', info.Keywords],
    ['Created', pdfDate(info.CreationDate)], ['Changed', pdfDate(info.ModDate)], ['Made with', info.Creator], ['PDF producer', info.Producer], ['PDF version', info.PDFFormatVersion],
    ['Pages', String(t.n)], [`Page ${t.cur} size`, `${wmm.toFixed(0)} x ${hmm.toFixed(0)} mm (${(wmm / 25.4).toFixed(2)} x ${(hmm / 25.4).toFixed(2)} in)${named ? ', ' + named[0] : ''}`],
    ['Fast web view', info.IsLinearized ? 'Yes' : 'No'], ['Has a form', info.IsAcroFormPresent ? 'Yes' : 'No'], ['Password protected', info.EncryptFilterName ? 'Yes' : 'No'],
    ['Printing', allow(F.PRINT)], ['Copying text', allow(F.COPY)], ['Changing', allow(F.MODIFY_CONTENTS)]];
  const dl = el('dl', 'rprops'); rows.forEach(([k, val]) => { if (val == null || val === '') return; dl.append(el('dt', '', k), el('dd', '', String(val))); });
  const fontsOut = el('p', 'rtip'); const fb = el('button', 'btn ghost sm', 'List fonts'); fb.type = 'button';
  fb.addEventListener('click', async e => { e.preventDefault(); fb.disabled = true; fontsOut.textContent = 'Reading fonts...'; fontsOut.textContent = (await fontList(t)) || 'No fonts found (scanned pages use none).'; });
  const r = await ask('Document properties', [dl, fb, fontsOut], [{ label: 'Close', value: 'x', primary: true }]); return r;
}
async function fontList(t) {
  const names = new Set(), N = Math.min(t.n, 30);
  for (let i = 0; i < N; i++) {
    try { const p = t.pages[i]; await ensure(t, p); const ol = await p.page.getOperatorList();
      const ids = new Set(); ol.fnArray.forEach((fn, k) => { if (fn === pdfjsLib.OPS.setFont) ids.add(ol.argsArray[k][0]); });
      for (const id of ids) {                       // fonts arrive from the worker shortly after the operator list
        const f = await Promise.race([new Promise(r => { try { p.page.commonObjs.get(id, () => { try { r(p.page.commonObjs.get(id)); } catch (x) { r(null); } }); } catch (e) { r(null); } }), new Promise(r => setTimeout(() => r(null), 1500))]);
        const nm = f && (f.name || (f.loadedName && !/^g_/.test(f.loadedName) ? f.loadedName : '')); if (nm) names.add(nm.replace(/^[A-Z]{6}\+/, ''));
      }
    } catch (e) { /* skip page */ }
  }
  return names.size ? [...names].sort().join(', ') + (t.n > N ? ` (first ${N} pages)` : '') : '';
}
$('#rInfo').addEventListener('click', properties);

/* ---------- print ---------- */
function printDoc() { if (T) window.DiliaPrint.open(API); }
$('#rPrint').addEventListener('click', printDoc);

/* ---------- read aloud (device voices only: network voices would send the text away) ---------- */
const speak = { on: false, i: 0, chunks: [], k: 0, bar: null };
function localVoices() { return window.speechSynthesis ? speechSynthesis.getVoices().filter(v => v.localService) : []; }
function stopSpeak() { if (window.speechSynthesis) speechSynthesis.cancel(); speak.on = false; $('#rSpeak').setAttribute('aria-pressed', 'false'); if (speak.bar) speak.bar.hidden = true; }
function speakBar() {
  if (speak.bar) return speak.bar;
  const b = el('div', 'rspeak'); b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Read aloud');
  const vs = el('select', 'rsel'); vs.id = 'rVoice'; vs.setAttribute('aria-label', 'Voice');
  const rate = el('select', 'rsel'); rate.id = 'rRate'; rate.setAttribute('aria-label', 'Speed'); [['0.8', 'Slow'], ['1', 'Normal'], ['1.25', 'Fast'], ['1.5', 'Faster']].forEach(([v, x]) => { const o = el('option', '', x); o.value = v; rate.append(o); }); rate.value = '1';
  const pause = el('button', 'btn ghost sm', 'Pause'); pause.type = 'button'; pause.id = 'rSpPause';
  const stop = el('button', 'btn ghost sm', 'Stop'); stop.type = 'button';
  pause.addEventListener('click', () => { if (speechSynthesis.paused) { speechSynthesis.resume(); pause.textContent = 'Pause'; } else { speechSynthesis.pause(); pause.textContent = 'Resume'; } });
  stop.addEventListener('click', stopSpeak);
  vs.addEventListener('change', () => { if (speak.on) { speechSynthesis.cancel(); setTimeout(say, 50); } });
  b.append(el('b', '', 'Read aloud'), vs, rate, pause, stop); app.append(b); speak.bar = b; return b;
}
function fillVoices() { const vs = $('#rVoice'); if (!vs) return; const cur = vs.value; vs.textContent = ''; localVoices().forEach(v => { const o = el('option', '', v.name + (v.lang ? ' (' + v.lang + ')' : '')); o.value = v.voiceURI; vs.append(o); }); if (cur) vs.value = cur; }
async function startSpeak() {
  if (!T) return;
  if (!window.speechSynthesis) { toast('This browser cannot read aloud.', true); return; }
  if (speak.on) { stopSpeak(); return; }
  speakBar(); fillVoices();
  if (!localVoices().length) { await new Promise(r => setTimeout(r, 400)); fillVoices(); }
  if (!localVoices().length) { toast('No voices are installed on this device. Add one in Windows Settings > Time and language > Speech.', true); return; }
  speak.bar.hidden = false; speak.on = true; speak.i = T.cur - 1; speak.t = T; $('#rSpeak').setAttribute('aria-pressed', 'true'); $('#rSpPause').textContent = 'Pause';
  await loadChunks(); say();
}
async function loadChunks() {
  const t = speak.t; let s = '';
  try { s = (await pageStr(t, speak.i)).s; } catch (e) { s = ''; }
  speak.chunks = (s.replace(/\s+/g, ' ').match(/[^.!?。]+[.!?。]*\s*/g) || []).reduce((a, c) => { if (a.length && (a[a.length - 1] + c).length < 220) a[a.length - 1] += c; else a.push(c); return a; }, []).filter(c => c.trim());
  speak.k = 0;
}
async function say() {
  if (!speak.on) return;
  while (speak.k >= speak.chunks.length) {
    speak.i++; if (speak.i >= speak.t.n) { stopSpeak(); toast('Finished reading.'); return; }
    await loadChunks(); if (T === speak.t) goTo(T, speak.i + 1);
  }
  const u = new SpeechSynthesisUtterance(speak.chunks[speak.k]);
  const v = localVoices().find(x => x.voiceURI === $('#rVoice').value) || localVoices()[0]; if (v) { u.voice = v; u.lang = v.lang; }
  u.rate = +$('#rRate').value || 1;
  u.onend = () => { if (!speak.on) return; speak.k++; say(); };
  u.onerror = e => { if (e.error !== 'interrupted' && e.error !== 'canceled') { stopSpeak(); toast('Reading stopped: the voice failed.', true); } };
  speechSynthesis.speak(u);
}
if (window.speechSynthesis) speechSynthesis.addEventListener('voiceschanged', fillVoices);
$('#rSpeak').addEventListener('click', startSpeak);

/* ---------- measure ---------- */
const measure = { on: false, type: 'dist', pts: [], page: -1, bar: null };
const UNIT = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8, pt: 25.4 / 72 };
function measBar() {
  if (measure.bar) return measure.bar;
  const b = el('div', 'rmeas'); b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Measure');
  const ty = el('select', 'rsel'); ty.setAttribute('aria-label', 'What to measure'); [['dist', 'Distance'], ['perim', 'Perimeter'], ['area', 'Area']].forEach(([v, x]) => { const o = el('option', '', x); o.value = v; ty.append(o); });
  ty.addEventListener('change', () => { measure.type = ty.value; measure.pts = []; T && drawMeas(T, T.pages[measure.page] || T.pages[0]); });
  const mkU = id => { const s = el('select', 'rsel'); s.id = id; Object.keys(UNIT).forEach(k => { const o = el('option', '', k); o.value = k; s.append(o); }); return s; };
  const a = el('input', 'rnum'); a.type = 'number'; a.value = '1'; a.min = '0'; a.id = 'rmA'; a.setAttribute('aria-label', 'Length on the page');
  const au = mkU('rmAu'); au.value = 'cm';
  const c = el('input', 'rnum'); c.type = 'number'; c.value = '1'; c.min = '0'; c.id = 'rmB'; c.setAttribute('aria-label', 'Real length');
  const cu = mkU('rmBu'); cu.value = 'cm';
  [a, au, c, cu].forEach(x => x.addEventListener('input', () => T && T.pages.forEach(p => drawMeas(T, p))));
  const clr = el('button', 'btn ghost sm', 'Clear'); clr.type = 'button'; clr.addEventListener('click', () => { if (!T) return; T.meas = []; measure.pts = []; T.pages.forEach(p => drawMeas(T, p)); });
  const done = el('button', 'btn ghost sm', 'Done'); done.type = 'button'; done.addEventListener('click', () => toggleMeasure(false));
  const sc = el('span', 'rmsc'); sc.append('Scale ', a, au, ' = ', c, cu);
  b.append(el('b', '', 'Measure'), ty, sc, el('span', 'rtip', 'Click points on the page. Double-click or Enter to finish an area.'), clr, done);
  app.append(b); measure.bar = b; return b;
}
function toggleMeasure(on) {
  measure.on = on == null ? !measure.on : on; measBar().hidden = !measure.on; view.classList.toggle('measuring', measure.on);
  $('#rMeasure').setAttribute('aria-pressed', measure.on); measure.pts = []; if (T) T.pages.forEach(p => drawMeas(T, p));
}
$('#rMeasure').addEventListener('click', () => toggleMeasure());
const realMM = () => { const a = +$('#rmA').value || 1, b = +$('#rmB').value || 1; return (b * UNIT[$('#rmBu').value]) / (a * UNIT[$('#rmAu').value]); };
function fmtLen(pt) { const u = $('#rmBu').value; return (pt * 25.4 / 72 * realMM() / UNIT[u]).toFixed(2) + ' ' + u; }
function fmtArea(pt2) { const u = $('#rmBu').value, f = 25.4 / 72 * realMM() / UNIT[u]; return (pt2 * f * f).toFixed(2) + ' ' + u + '²'; }
function measPoint(t, e) {
  const pe = e.target.closest('.rp'); if (!pe) return null; const p = t.pages[+pe.dataset.n - 1]; if (!p.page) return null;
  const r = pe.getBoundingClientRect(), vp = p.page.getViewport({ scale: t.scale, rotation: rotOf(t, p) });
  return { p, pt: vp.convertToPdfPoint(e.clientX - r.left, e.clientY - r.top) };
}
view.addEventListener('click', e => {
  if (!measure.on || !T) return; const m = measPoint(T, e); if (!m) return; e.preventDefault();
  if (measure.page !== m.p.i) { measure.pts = []; const old = T.pages[measure.page]; measure.page = m.p.i; if (old) drawMeas(T, old); }
  measure.pts.push(m.pt);
  if (measure.type === 'dist' && measure.pts.length === 2) finishMeas();
  drawMeas(T, m.p);
});
view.addEventListener('dblclick', e => { if (measure.on && measure.type !== 'dist') { e.preventDefault(); finishMeas(); } });
function finishMeas() {
  const pts = measure.pts; if (measure.type === 'dist' ? pts.length < 2 : pts.length < (measure.type === 'area' ? 3 : 2)) return;
  // a double-click adds the same point twice: drop exact repeats
  const clean = pts.filter((q, k) => !k || Math.hypot(q[0] - pts[k - 1][0], q[1] - pts[k - 1][1]) > .01);
  T.meas.push({ page: measure.page, type: measure.type, pts: clean }); measure.pts = []; drawMeas(T, T.pages[measure.page]);
}
const NS = 'http://www.w3.org/2000/svg';
function clearMeasDraw(t) { t.pages.forEach(p => { if (p.ms) { p.ms.remove(); p.ms = null; } }); }
function drawMeas(t, p) {
  if (!p) return; if (p.ms) { p.ms.remove(); p.ms = null; }
  const items = t.meas.filter(m => m.page === p.i).concat(measure.on && measure.page === p.i && measure.pts.length ? [{ type: measure.type, pts: measure.pts, live: 1 }] : []);
  if (!items.length || !p.page) return;
  const vp = p.page.getViewport({ scale: t.scale, rotation: rotOf(t, p) });
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'rms'); svg.setAttribute('width', p.el.offsetWidth); svg.setAttribute('height', p.el.offsetHeight);
  for (const m of items) {
    const v = m.pts.map(q => vp.convertToViewportPoint(q[0], q[1]));
    const closed = m.type === 'area' && !m.live;
    const line = document.createElementNS(NS, closed ? 'polygon' : 'polyline'); line.setAttribute('points', v.map(q => q.join(',')).join(' ')); line.setAttribute('class', closed ? 'ra' : 'rl'); svg.append(line);
    v.forEach(q => { const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', q[0]); c.setAttribute('cy', q[1]); c.setAttribute('r', 3.5); svg.append(c); });
    let len = 0; for (let k = 1; k < m.pts.length; k++) len += Math.hypot(m.pts[k][0] - m.pts[k - 1][0], m.pts[k][1] - m.pts[k - 1][1]);
    if (m.type === 'perim' && !m.live && m.pts.length > 2) len += Math.hypot(m.pts[0][0] - m.pts[m.pts.length - 1][0], m.pts[0][1] - m.pts[m.pts.length - 1][1]);
    let label = ''; if (m.type === 'area' && m.pts.length > 2) { let a = 0; m.pts.forEach((q, k) => { const r = m.pts[(k + 1) % m.pts.length]; a += q[0] * r[1] - r[0] * q[1]; }); label = fmtArea(Math.abs(a) / 2); } else if (m.pts.length > 1) label = fmtLen(len);
    if (label) { const last = v[v.length - 1], tx = document.createElementNS(NS, 'text'); tx.setAttribute('x', last[0] + 6); tx.setAttribute('y', last[1] - 6); tx.textContent = label; svg.append(tx); }
  }
  p.el.append(svg); p.ms = svg;
}

/* ---------- edit / sign / change inside the app ----------
   Each tool is the normal Dilia tool page shown in a same-origin frame (?app=1). kit.js on that page takes the file from
   this window and sends PDF results back. Messages are accepted only from that frame on this origin. */
const APPTOOLS = [
  ['Edit and review', ['edit', 'annotate', 'forms', 'sign', 'add', 'redact', 'makeform']],
  ['Pages', ['reorder', 'delete', 'rotate', 'crop', 'insert', 'extract', 'split', 'resize', 'flip', 'nup', 'booklet', 'poster']],
  ['Stamp and number', ['watermark', 'number', 'headfoot', 'bates', 'bookmarks', 'overlay']],
  ['Protect and optimise', ['compress', 'protect', 'unlock', 'flatten', 'cleaner', 'meta', 'ocr', 'linearize', 'grayscale', 'repair', 'noannot', 'deskew']],
  ['Combine and convert', ['pdf2word', 'pdf2ppt', 'merge', 'mix', 'pdf2img', 'pdf2png', 'text', 'table', 'extractimg', 'compare', 'img2pdf', 'scan', 'html2pdf', 'ai2pdf', 'rename', 'batch']]
];
const NEWDOC = new Set(['extract', 'merge', 'mix', 'nup', 'split', 'pdf2img', 'pdf2word', 'pdf2ppt', 'text', 'table', 'extractimg', 'compare', 'booklet', 'poster', 'pdf2png', 'rename', 'batch', 'img2pdf', 'scan', 'html2pdf', 'ai2pdf']);
const NODOC = new Set(['img2pdf', 'scan', 'html2pdf', 'ai2pdf']);   // tools that make a new PDF from other files: they open with no document   // results open as a new document
const TOOLDEF = {}; (window.DILIA_TOOLS || []).forEach(([, list]) => list.forEach(x => { TOOLDEF[x.id] = x; }));
const tool = { box: null, frame: null, host: null, seq: 0, t: null, id: null, sent: false };
/* Stage B: tools run inside the workspace (assets/host.js) instead of in a frame. Switched on per tool while each family is moved;
   ?native=0 (or localStorage dilia-native=0) keeps the frames, ?native=1 turns it on for testing before a family is switched on. */
const NATIVE_ON = new Set(['compress', 'protect', 'unlock', 'ocr', 'linearize', 'repair', 'insert', 'overlay', 'mix', 'compare', 'merge', 'edit', 'annotate', 'forms', 'sign', 'add', 'redact', 'makeform', 'reorder', 'delete', 'rotate', 'crop', 'extract', 'split', 'resize', 'flip', 'nup', 'watermark', 'number', 'headfoot', 'bates', 'bookmarks', 'flatten', 'cleaner', 'meta', 'grayscale', 'noannot', 'deskew', 'pdf2img', 'text', 'table', 'extractimg', 'pdf2word', 'pdf2ppt', 'pdf2png', 'booklet', 'poster', 'rename', 'batch', 'img2pdf', 'scan', 'html2pdf', 'ai2pdf']), NATIVE_TEST = new Set([]);
const NATIVE = (() => { let v = null; try { v = new URLSearchParams(location.search).get('native'); if (v === null) v = localStorage.getItem('dilia-native'); } catch (e) { /* blocked */ } return v; })();
const native = id => !!window.DiliaHost && NATIVE !== '0' && (NATIVE_ON.has(id) || (NATIVE === '1' && NATIVE_TEST.has(id)));
const toolDoc = () => tool.host ? tool.host.html : (() => { try { return tool.frame && tool.frame.contentDocument; } catch (e) { return null; } })();
function toolBox() {
  if (tool.box) return tool.box;
  const b = el('div', 'rtool'); b.hidden = true; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Tool');
  const head = el('div', 'rtoolh'); const back = el('button', 'btn ghost sm', 'Back to document'); back.type = 'button'; back.id = 'rToolBack'; back.addEventListener('click', closeTool);
  const ttl = el('b', 'rtoolt'); ttl.id = 'rToolTitle'; const bk = el('span', 'rtback'); bk.append(back, ttl); head.append(bk); tool.head = head; tool.bk = bk;
  const body = el('div', 'rtoolb'); body.id = 'rToolBody';
  b.append(head, body); $('.rbody').append(b); tool.box = b; return b;
}
function placeBack() {          // desktop: Back sits in the ribbon row, so the tool gets the full height; phone: in the tool's own top line
  if (!tool.bk) return; const row = document.querySelector('.rd.focus .rfbar') || document.querySelector('.rdk1'), phone = matchMedia('(max-width:760px)').matches;
  if (!phone && row) { const st = row.querySelector('.rdst'); if (tool.bk.parentNode !== row) row.insertBefore(tool.bk, st); } else if (tool.bk.parentNode !== tool.head) tool.head.append(tool.bk);
}
addEventListener('resize', placeBack);
function toolsMenu() {
  if (!T) return;
  const b = toolBox(); app.classList.add('tooling'); placeBack(); closeFrame(); $('#rToolTitle').textContent = 'Edit, sign or change ' + T.name;
  const body = $('#rToolBody'); body.textContent = '';
  const wrap = el('div', 'rtgrid');
  for (const [group, ids] of APPTOOLS) {
    const sec = el('section', 'rtg'); sec.append(el('h3', '', group)); const ul = el('ul');
    ids.forEach(id => { const d = TOOLDEF[id]; if (!d || !d.ready) return; const li = el('li'); const btn = el('button', 'rtbtn'); btn.type = 'button'; btn.dataset.tool = id;
      btn.append(el('b', '', d.name), el('span', '', d.desc || '')); btn.addEventListener('click', () => openTool(id)); li.append(btn); ul.append(li); });
    sec.append(ul); wrap.append(sec);
  }
  body.append(el('p', 'rtip', 'Changes come back to this tab. Nothing is saved to your file until you press Save (Ctrl+S).'), wrap);
  b.hidden = false; b.querySelector('.rtbtn').focus();
}
const EDITORS = new Set(['edit', 'annotate', 'forms', 'sign', 'add', 'redact']);   // tool pages built on the editor: they can reopen applied edits
const liveSession = t => t && t.session && t.session.file === t.file && t.session.base instanceof ArrayBuffer ? t.session : null;
const toolOpen = () => !!((tool.frame || tool.host || tool.mounting) && tool.box && !tool.box.hidden);
async function leaveTool(next) {         // switching away from an open tool loses changes that were not applied yet
  if (!toolOpen() || tool.id === next) return true;
  if (EDITORS.has(tool.id)) { let g = null; try { g = toolDoc().querySelector('#go'); } catch (e) { /* not ready */ } if (!g || g.disabled) { closeTool(); return true; } }   // nothing changed yet: just switch
  else if (!MULTI.has(tool.id)) { closeTool(); return true; }    // other tools hold settings, not changes: switch without asking (merge keeps asking: its added files would be lost)
  const d = TOOLDEF[tool.id] || { name: 'this tool' };
  const r = await ask('Leave ' + d.name + '?', [p_('Changes you have not applied yet will be lost. Press Apply in the tool first to keep them.')], [{ label: 'Stay', value: 'no' }, { label: 'Leave', value: 'ok', primary: true }]);
  if (r === 'ok') { closeTool(); return true; } return false;
}
async function openTool(id, focus, extra) {
  const d = TOOLDEF[id]; if (!d || (!T && !NODOC.has(id))) return;
  if (id === 'scan' && !DESK && navigator.onLine !== false && /^https?:$/.test(location.protocol)) { const u = new URL('../' + d.slug + '/', location.href).href; if (T) window.open(u, '_blank', 'noopener'); else location.href = u; return; }   // Dilia Scan has its own page; without internet the simple built-in tool stays
  if (tool.id === id && toolOpen() && !focus) return;
  if (!(await leaveTool(id))) return;
  closeReady(); toolBox(); followTool(id); tool.t = T; tool.id = id; tool.sent = false; tool.focus = focus || null; tool.extra = extra || [];
  $('#rToolTitle').textContent = T && !NODOC.has(id) ? d.name + ': ' + T.name : d.name;
  { const bb = $('#rToolBack'); if (bb) bb.textContent = T ? 'Back to document' : 'Close'; }
  const body = $('#rToolBody'); body.textContent = '';
  const seq = ++tool.seq;
  if (native(id)) {
    tool.mounting = true; const t = T;
    DiliaHost.mount(body, { slug: d.slug, focus: app.classList.contains('focus'), wait: !NODOC.has(id),
      onReady: h => { tool.mounting = false; if (tool.seq !== seq || tool.t !== t) { h.close(); return; } tool.host = h; toolFile(h, t); if (window.__dfx) window.__dfx.watchGo(); },
      onResult: data => toolResult(data) })
      .catch(() => { tool.mounting = false; if (tool.seq === seq && tool.t === t) frameTool(d, body); });   // anything wrong: the frame still works
  } else frameTool(d, body);
  toolBox().hidden = false; app.classList.add('tooling'); placeBack(); if (window.__dfx) window.__dfx.sync();
  if (T && innerHeight < 1000 && dk.open && !tool.folded) { tool.folded = true; setDeck(false, true); }    // short screen: the page gets the height; the button row comes back with the document
}
function frameTool(d, body) { const f = el('iframe', 'rtoolf'); f.title = d.name; f.addEventListener('load', () => { try { if (app.classList.contains('focus')) f.contentDocument.documentElement.classList.add('infocus'); } catch (e) { /* other origin */ } if (window.__dfx) window.__dfx.watchGo(); }); f.src = '../' + d.slug + '/app/?app=1' + (NODOC.has(d.id) ? '&nodoc=1' : ''); tool.frame = f; body.append(f); }
function closeFrame() { tool.seq++; tool.mounting = false; if (tool.host) { tool.host.close(); tool.host = null; } if (tool.frame) { tool.frame.src = 'about:blank'; tool.frame.remove(); tool.frame = null; } }
function closeTool() { const had = !!(tool.host || tool.mounting); closeFrame(); if (had && T) { T.pages.forEach(p => { if (p.vis) want(T, p); }); pump(T); } if (tool.box) tool.box.hidden = true; tool.t = null; app.classList.remove('tooling'); if (tool.folded) { tool.folded = false; setDeck(true, true); } if (window.__dfx) window.__dfx.sync(); view.focus(); }
async function toolFile(h, t) {          // the open tool gets the document (frame: by message; native: handed over directly)
  if (NODOC.has(tool.id)) { tool.sent = true; return; }       // these tools start from images or other files, not from the open PDF
  if (!t || !tabs.includes(t) || tool.sent) return;
  tool.sent = true; const ses = EDITORS.has(tool.id) ? liveSession(t) : null;
    const bytes = ses ? ses.base.slice(0) : await t.file.arrayBuffer();     // reopened edits start again from the file before Apply
    const session = ses ? { state: ses.state, blanks: ses.blanks, used: ses.used, seq: ses.seq, imgs: ses.imgs, focus: tool.focus } : null;
    const extra = []; for (const f of tool.extra || []) { try { extra.push({ name: f.name, mod: f.lastModified, bytes: await f.arrayBuffer() }); } catch (x) { /* skip */ } }
  if ((!tool.frame && tool.host !== h) || tool.t !== t) return;      // the tool was closed while the file was being read
  const msg = { type: 'dilia-file', name: t.name, mod: t.mod, act: NEWDOC.has(tool.id) ? (['extract', 'merge', 'mix', 'nup', 'booklet', 'poster'].includes(tool.id) ? 'new' : 'download') : 'replace', bytes, session, extra };
  if (h) h.receive(msg); else tool.frame.contentWindow.postMessage(msg, location.origin, [bytes, ...extra.map(x => x.bytes)]);
}
addEventListener('message', async e => {
  if (e.origin !== location.origin || !tool.frame || e.source !== tool.frame.contentWindow || !e.data) return;
  if (e.data.type === 'dilia-ready') toolFile(null, tool.t);
  else if (e.data.type === 'dilia-result') toolResult(e.data);
});
async function toolResult(data) {
  const t = tool.t; if (!data || !(data.bytes instanceof ArrayBuffer)) return;
  if (NODOC.has(tool.id)) { const id = tool.id, name = String(data.name || 'document.pdf').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_'); closeTool(); const nt = await openOne(new File([data.bytes], name, { type: 'application/pdf', lastModified: Date.now() }), null, { dirty: true }); if (nt) { nt.lastTool = id; showReady(nt, id, null); } return; }
  if (!t || !tabs.includes(t)) return;
  const e = { data };
  {
    const id = tool.id, name = String(e.data.name || t.name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_');
    const file = new File([e.data.bytes], NEWDOC.has(id) ? name : t.name, { type: 'application/pdf', lastModified: Date.now() });
    const ses = e.data.session && typeof e.data.session === 'object' ? e.data.session : null;
    closeTool();
    const nt = NEWDOC.has(id) ? await openOne(file, null, { dirty: true }) : await openOne(file, t.handle, { replace: t, dirty: true });
    if (!nt) return;
    if (!NEWDOC.has(id) && ses && ses.base instanceof ArrayBuffer) nt.session = { ...ses, file: nt.file, tool: id };
    nt.lastTool = id; showReady(nt, id, ses);
  }
}
/* ---------- Ready screen: after a tool is applied, everything needed next is one click away ---------- */
const RI = { dl: 'M12 4v11m0 0-4-4m4 4 4-4M5 20h14', save: 'M5 4h11l3 3v13H5zM8 4v5h7M8 20v-6h8v6', saveas: 'M5 4h11l3 3v13H5zM8 4v5h7M12 13v6M9 16h6',
  print: 'M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z', back: 'M15 18l-6-6 6-6', x: 'M6 6l12 12M18 6 6 18', ok: 'M5 12l5 5 9-10', find: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4', edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', minus: 'M5 12h14', plus: 'M12 5v14M5 12h14', fit: 'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4' };
const svgI = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s; };
const rbtn = (cls, icon, label, fn) => { const b = el('button', cls); b.type = 'button'; if (icon) b.append(svgI(icon)); b.append(el('span', '', label)); if (fn) b.addEventListener('click', fn); return b; };
var ready = { box: null, t: null, view: null };
function closeReady(focusView) { setTimeout(() => window.__dfx && window.__dfx.sync(), 0); if (ready.folded) { ready.folded = false; setDeck(true, true); } if (ready.view) { ready.view.stop(); ready.view = null; } if (ready.box) { ready.box.remove(); ready.box = null; } ready.t = null; if (focusView) view.focus(); }
function showReady(t, id, ses) {
  closeReady();
  const d = TOOLDEF[id] || { name: 'Changes made' }, edits = EDITORS.has(id), live = liveSession(t), changes = ses && Array.isArray(ses.changes) ? ses.changes.slice(0, 30) : [];
  const box = el('div', 'rready'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'rReadyH');
  const top = el('div', 'rrtop');
  if (edits && live) top.append(rbtn('rrback', RI.back, 'Back to editing', () => openTool(live.tool)));
  const x = rbtn('rrx', RI.x, 'Close', () => closeReady(true)); x.title = 'Close and view the document (Esc)'; top.append(x);
  const wrap = el('div', 'rrwrap');
  const stage = el('section', 'rrstage'); stage.setAttribute('aria-label', 'Final version of ' + t.name);
  const vh = el('div', 'rrvh'), vt = el('div', 'rrvt'), ok = el('span', 'rrok'); ok.append(svgI(RI.ok));
  vt.append(ok, el('b', '', 'Final version'), el('small', '', [plural(t.n, 'page'), kb(t.size), edits && changes.length ? plural(changes.length, 'change') : d.name].join(' · ')));
  const zl = el('span', 'rrzl', 'Fit'), zb = (cls, icon, label, fn) => { const b = rbtn('rrzb ' + cls, icon, '', fn); b.setAttribute('aria-label', label); b.title = label; return b; };
  const zoom = el('div', 'rrzoom'); zoom.append(zb('out', RI.minus, 'Zoom out (Ctrl -)', () => fv.zoom(-1)), zl, zb('in', RI.plus, 'Zoom in (Ctrl +)', () => fv.zoom(1)), zb('fit', RI.fit, 'Fit width (Ctrl 0)', () => fv.zoom(0)));
  vh.append(vt, zoom);
  const pages = el('div', 'rrpages'); pages.tabIndex = 0; pages.setAttribute('aria-label', 'Final version pages. Scroll to check every page.');
  stage.append(vh, pages);
  const fv = finalView(t, pages, zl);
  const main = el('div', 'rrmain');
  const h = el('h2', 'rrh'); h.id = 'rReadyH'; h.append('Your PDF is ', el('span', '', 'ready.'));
  const saveLabel = DESK || t.handle ? 'Save' : 'Download';
  const sub = el('p', 'rrsub', DESK ? 'Save it to your file, or keep going.' : saveLabel === 'Save' ? 'Save it to your file, or keep going.' : 'Download it, or keep going.' + (edits && live ? ' Your edits stay editable.' : ''));
  const fn = el('div', 'rrfn'); fn.append(svgI(RI.file), el('b', '', t.name.replace(/\.pdf$/i, '')), el('em', '', '.pdf'));
  const acts = el('div', 'rracts');
  const big = rbtn('rrbig', DESK || t.handle ? RI.save : RI.dl, saveLabel, async () => { if (await saveDoc(t, false)) { big.querySelector('span').textContent = DESK || t.handle ? 'Saved' : 'Downloaded'; big.classList.add('done'); } });
  const k = el('kbd', '', 'Ctrl S'); big.append(k);
  acts.append(big, rbtn('rrsec', RI.saveas, 'Save as', () => saveDoc(t, true)), rbtn('rrsec', RI.print, 'Print', () => { closeReady(); printDoc(); }));
  main.append(h, sub, fn, acts);
  if (edits && changes.length) {
    const hd = el('div', 'rrh3'); hd.append(el('span', '', 'Your changes')); if (live) hd.append(el('b', '', 'Tap one to edit it again'));
    const list = el('ol', 'rrlist');
    changes.forEach((c, i) => { const li = el('li'); const b = el('button', 'rrch'); b.type = 'button'; b.append(el('span', 'n', String(i + 1)), el('span', 'l', String(c.label || '')), el('small', '', c.page ? 'Page ' + c.page : ''));
      if (live) b.addEventListener('click', () => openTool(live.tool, c.id || null)); else b.disabled = true; li.append(b); list.append(li); });
    main.append(hd, list);
    if (!live) main.append(el('p', 'rrnote', 'These edits cannot be reopened because pages from another PDF were added.'));
  }
  const nh = el('div', 'rrh3'); nh.append(el('span', '', 'Next for this document')); main.append(nh);
  const nx = el('div', 'rrnext');
  [['sign', 'c1', 'Add a signature or initials'], ['compress', 'c3', 'Make the file smaller'], ['merge', 'c2', 'Join with another PDF'], ['protect', 'c4', 'Lock it with a password']]
    .filter(([tid]) => TOOLDEF[tid] && TOOLDEF[tid].ready && tid !== id).forEach(([tid, c, desc]) => {
      const b = el('button', 'rrtile ' + c); b.type = 'button'; const ic = el('span', 'ic'); ic.innerHTML = window.diliaIcon ? diliaIcon(TOOLDEF[tid].icon) : '';
      const tx = el('span'); tx.append(el('b', '', TOOLDEF[tid].name), el('small', '', desc)); b.append(ic, tx); b.addEventListener('click', () => openTool(tid)); nx.append(b); });
  const all = rbtn('rrall', RI.find, 'All tools', () => { closeReady(); if (app.classList.contains('focus')) openSheet(true); else toolsMenu(); });
  main.append(nx, all);
  wrap.append(stage, main); box.append(top, wrap); $('.rbody').append(box); ready.box = box; ready.t = t; ready.view = fv; if (window.__dfx) window.__dfx.sync();
  if (innerHeight < 1000 && dk.open && !ready.folded) { ready.folded = true; setDeck(false, true); }     // short screen: the final view gets the height
  fv.start(); big.focus({ preventScroll: true });
}
/* the final version, large and scrollable, so every page can be checked before it is downloaded or saved */
function finalView(t, pages, zl) {
  const MAXZ = 4, MINZ = .4, CAP = Infinity;                  // z = multiple of fit width
  let z = 1, sizes = [], fit = 1, alive = true, ro = null, io = null; const tasks = new Map();
  const items = [];
  const inner = () => Math.max(120, pages.clientWidth - 28);
  function layout() {
    fit = inner() / (sizes[0] ? sizes[0].w : 595);
    const sc = fit * z; zl.textContent = z === 1 ? 'Fit' : Math.round(sc * 100) + '%';
    items.forEach((it, i) => { const sz = sizes[i] || sizes[0] || { w: 595, h: 842 }; const w = Math.round(sz.w * sc), h = Math.round(sz.h * sc);
      if (it.w !== w) { it.w = w; it.h = h; it.box.style.width = w + 'px'; it.box.style.height = h + 'px'; it.done = 0; if (it.seen) draw(i); } });
  }
  async function draw(i) {
    const it = items[i]; if (!alive || !it || it.done === it.w) return; it.done = it.w;
    const old = tasks.get(i); if (old) { try { old.cancel(); } catch (e) { /* gone */ } }
    try { const page = await t.doc.getPage(i + 1); if (!alive) return;
      const dpr = Math.min(2, devicePixelRatio || 1), v0 = page.getViewport({ scale: 1 }), v = page.getViewport({ scale: it.w / v0.width * dpr });
      const cv = el('canvas'); cv.width = Math.round(v.width); cv.height = Math.round(v.height);
      const task = page.render({ canvasContext: cv.getContext('2d'), viewport: v }); tasks.set(i, task); await task.promise; tasks.delete(i);
      if (!alive || it.done !== it.w) return; it.box.textContent = ''; it.box.append(cv, el('span', 'rrpn', 'Page ' + (i + 1)));
    } catch (e) { if (e && e.name === 'RenderingCancelledException') return; it.done = 0; }
  }
  return {
    async start() {
      const n = Math.min(t.n, CAP);
      for (let i = 0; i < n; i++) { const b = el('div', 'rrp'); b.setAttribute('aria-label', 'Page ' + (i + 1)); pages.append(b); items.push({ box: b, w: 0, h: 0, done: 0, seen: false }); }
      if (t.n > CAP) pages.append(el('p', 'rrmore', 'The first ' + CAP + ' pages are shown here. Close this screen to see the rest.'));
      try { const p1 = await t.doc.getPage(1), v = p1.getViewport({ scale: 1 }); sizes[0] = { w: v.width, h: v.height }; } catch (e) { /* default A4 */ }
      if (!alive) return; layout();
      io = new IntersectionObserver(es => es.forEach(en => { const i = items.findIndex(it => it.box === en.target); if (i < 0) return; items[i].seen = en.isIntersecting; if (en.isIntersecting) draw(i); }), { root: pages, rootMargin: '600px 0px' });
      items.forEach(it => io.observe(it.box));
      ro = new ResizeObserver(() => layout()); ro.observe(pages);
      for (let i = 1; i < n && alive; i++) { try { const v = (await t.doc.getPage(i + 1)).getViewport({ scale: 1 }); sizes[i] = { w: v.width, h: v.height }; } catch (e) { break; } }
      if (alive) layout();
    },
    zoom(dir) { const nz = dir === 0 ? 1 : Math.min(MAXZ, Math.max(MINZ, Math.round((z * (dir > 0 ? 1.25 : 0.8)) * 100) / 100)); if (Math.abs(nz - 1) < .06) z = 1; else z = nz;
      const top = pages.scrollTop / Math.max(1, pages.scrollHeight); layout(); pages.scrollTop = top * pages.scrollHeight; },
    stop() { alive = false; if (io) io.disconnect(); if (ro) ro.disconnect(); tasks.forEach(k => { try { k.cancel(); } catch (e) { /* gone */ } }); tasks.clear(); }
  };
}
$('.rtop').addEventListener('click', e => { if (ready.box && e.target.closest('button,[role=tab]')) closeReady(); }, true);
addEventListener('keydown', e => { if (ready.box && e.key === 'Escape' && !dlg.open) { e.preventDefault(); e.stopImmediatePropagation(); closeReady(true); } }, true);
$('#rTools').addEventListener('click', toolsMenu);
$('#rEdit').addEventListener('click', () => { if (T) openTool('edit'); });

/* ---------- save: over the original file when the browser allows it, otherwise a download ---------- */
function mark(t) { keepSoon(); tellFiles(); if (t === T) setTimeout(deckStatus, 0); t.tabEl.firstChild.textContent = (t.dirty ? '• ' : '') + t.name.replace(/\.pdf$/i, ''); t.tabEl.title = t.name + (t.dirty ? ' (not saved)' : ''); if (t === T) document.title = (t.dirty ? '• ' : '') + t.name + ' - Dilia PDF'; }
function downloadCopy(t) { const u = URL.createObjectURL(t.file); save(u, t.name); setTimeout(() => URL.revokeObjectURL(u), 5000); }
async function writeTo(h, t) { const w = await h.createWritable(); await w.write(t.file); await w.close(); }
async function saveDoc(t, as) {
  if (!t) return false;
  if (!as && !t.dirty) { if (DESK) toast('No changes to save.'); else downloadCopy(t); return true; }   // browser: Save gives a copy
  if (!as && t.handle && t.handle.createWritable) {
    try {
      let perm = t.handle.queryPermission ? await t.handle.queryPermission({ mode: 'readwrite' }) : 'granted';
      if (perm !== 'granted' && t.handle.requestPermission) perm = await t.handle.requestPermission({ mode: 'readwrite' });
      if (perm === 'granted') { await writeTo(t.handle, t); t.dirty = false; mark(t); toast('Saved ' + t.name + '.'); return true; }
    } catch (e) { toast('Could not save over the original file. Choose where to save it.', true); }
  }
  if (DESK) {                                                            // desktop: Save As (also for new documents and failed saves)
    try {
      const r = await DESK.saveAs(t.name, await t.file.arrayBuffer()); if (!r) return false;
      t.handle = deskHandle(r.id, r.name); t.name = r.name; t.dirty = false; mark(t); addRecent(new File([t.file], r.name), t.handle); toast('Saved ' + t.name + '.'); return true;
    } catch (e) { toast('Could not save the file there. Try another folder.', true); return false; }
  }
  if (as && window.showSaveFilePicker) {
    try {
      const h = await showSaveFilePicker({ suggestedName: t.name, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] });
      await writeTo(h, t); t.handle = h; t.name = h.name || t.name; t.dirty = false; mark(t); addRecent(t.file, h); toast('Saved ' + t.name + '.'); return true;
    } catch (e) { if (e && e.name === 'AbortError') return false; }
  }
  downloadCopy(t); t.dirty = false; mark(t); return true;
}
const saveWord = t => DESK || (t && t.handle) ? 'Save' : 'Download';
function saveFlow(t) {          // website: a changed file opens the final version first, then Download (or Save over the file) from there
  if (!t) { toast('Open a PDF first.'); return; }
  if (!DESK && t.dirty && !(ready.box && ready.t === t)) { const s = liveSession(t); showReady(t, s ? s.tool : t.lastTool, s); return; }
  saveDoc(t, false);
}
function syncSave() {
  const w = saveWord(T), b = $('#rSave'), lab = b && b.querySelector('.rdl'), d = w === 'Save' ? RI.save : RI.dl;
  if (b) { if (lab) lab.textContent = w; b.setAttribute('aria-label', w); b.title = w + ' (Ctrl+S)'; const pth = b.querySelector('svg path'); if (pth) pth.setAttribute('d', d); }
  const db = document.querySelector('.rdock .rdk.save'); if (db) { db.querySelector('span:last-child').textContent = w; const pth = db.querySelector('svg path'); if (pth) pth.setAttribute('d', d); }
}
$('#rSave').addEventListener('click', () => saveFlow(T));
$('#rSaveAs').addEventListener('click', () => { if (T) saveDoc(T, true); });
$('#rSideX').addEventListener('click', () => toggleSide(false));
addEventListener('beforeunload', e => { if (tabs.some(t => t.dirty)) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- keep open PDFs through a refresh (this browser tab only) ----------
   The file is held in this browser's storage on this device so F5 brings the document back. It belongs to this tab: it is deleted when the
   PDF is closed here, when the tab is closed (the next visit clears it), or after one hour. It is never uploaded. Edits not yet applied are not kept. */
const SID = (() => { try { let v = sessionStorage.getItem('dilia-sid'); if (!v) { v = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem('dilia-sid', v); } return v; } catch (e) { return ''; } })();
function kdb() { return new Promise((ok, no) => { if (!window.indexedDB || !SID) return no(new Error('no idb')); const r = indexedDB.open('dilia-tabs', 1); r.onupgradeneeded = () => r.result.createObjectStore('d', { keyPath: 'k' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
async function kall(fn) { const d = await kdb(); return new Promise((ok, no) => { const tx = d.transaction('d', 'readwrite'), st = tx.objectStore('d'); let out; const r = st.getAll(); r.onsuccess = () => { out = fn(st, r.result || []); }; tx.oncomplete = () => { d.close(); ok(out); }; tx.onerror = tx.onabort = () => { d.close(); no(tx.error); }; }); }
let keepTimer = 0;
function keepSoon() { if (DESK || !SID) return; clearTimeout(keepTimer); keepTimer = setTimeout(keepNow, 60); }   // saved at once: a refresh right after opening still brings the PDF back
async function keepNow() {
  try {
    await kall((st, all) => {
      const live = new Set(tabs.map(t => SID + '|' + t.id));
      all.forEach(r => { if (r.sid === SID && !live.has(r.k)) st.delete(r.k); });
      const act = T && tabs.includes(T) ? T : null;
      tabs.forEach((t, i) => {
        const k = SID + '|' + t.id, sig = [i, t === act, !!t.dirty].join();
        if (t.kfile === t.file && t.ksig === sig) return;
        st.put({ k, sid: SID, ord: i, act: t === act, dirty: !!t.dirty, name: t.name, mod: t.mod, at: Date.now(), file: t.file }); t.kfile = t.file; t.ksig = sig;
      });
    });
  } catch (e) { /* storage not available: a refresh then starts empty */ }
}
async function keptTabs() {      // this tab's documents from before the refresh; anything from another tab or older than an hour is deleted
  try {
    return await kall((st, all) => {
      const mine = []; all.forEach(r => { if (r.sid !== SID || Date.now() - r.at > 3600000) st.delete(r.k); else mine.push(r); });
      return mine.sort((a, b) => a.ord - b.ord).map(r => ({ file: new File([r.file], r.name, { type: 'application/pdf', lastModified: r.mod }), dirty: r.dirty, act: r.act }));
    }) || [];
  } catch (e) { return []; }
}
/* ---------- recent files (names and file handles only, on this device) ---------- */
function idb() { return new Promise((ok, no) => { if (!window.indexedDB) return no(new Error('no idb')); const r = indexedDB.open('dilia-reader', 1); r.onupgradeneeded = () => r.result.createObjectStore('recent', { keyPath: 'key' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
async function store(mode, fn) { const d = await idb(); return new Promise((ok, no) => { const tx = d.transaction('recent', mode), st = tx.objectStore('recent'); const r = fn(st); tx.oncomplete = () => { d.close(); ok(r && r.result); }; tx.onerror = () => { d.close(); no(tx.error); }; }); }
async function recents() { try { return ((await store('readonly', s => s.getAll())) || []).sort((a, b) => (b.star - a.star) || (b.when - a.when)); } catch (e) { return []; } }
async function addRecent(file, handle) {
  const key = file.name + '|' + file.size;
  try {
    const old = (await recents()).find(r => r.key === key);
    const desk = (handle && handle.desk) || (old && old.desk) || null;
    const rec = { key, name: file.name, size: file.size, when: Date.now(), star: old ? old.star : 0, desk, handle: handle && handle.desk ? null : (handle || (old && old.handle) || null) };
    try { await store('readwrite', s => s.put(rec)); } catch (e) { rec.handle = null; await store('readwrite', s => s.put(rec)); }
    const all = await recents(); const extra = all.filter(r => !r.star).slice(30); if (extra.length) await store('readwrite', s => { extra.forEach(r => s.delete(r.key)); });
  } catch (e) { /* storage blocked */ }
}
async function showRecent() {
  const box = $('#rrecent'); box.textContent = '';
  const all = await recents(); if (!all.length) return;
  const h = el('div', 'rrh'); h.append(el('h3', '', 'Recent files'));
  const clr = el('button', 'btn ghost sm', 'Forget all'); clr.type = 'button';
  clr.addEventListener('click', async () => { try { await store('readwrite', s => s.clear()); } catch (e) { /* ignore */ } if (DESK) DESK.forget(null).catch(() => {}); showRecent(); });
  h.append(clr); box.append(h);
  const ul = el('ul', 'rrl');
  for (const r of all) {
    const li = el('li');
    const st = el('button', 'rstar' + (r.star ? ' on' : ''), r.star ? '★' : '☆'); st.type = 'button'; st.setAttribute('aria-label', r.star ? 'Remove from favourites' : 'Add to favourites'); st.setAttribute('aria-pressed', !!r.star);
    st.addEventListener('click', async () => { r.star = r.star ? 0 : 1; try { await store('readwrite', s => s.put(r)); } catch (e) { /* ignore */ } showRecent(); });
    const open = el('button', 'rro'); open.type = 'button'; open.append(el('b', '', r.name), el('span', '', kb(r.size) + ' · ' + new Date(r.when).toLocaleDateString()));
    open.addEventListener('click', () => reopen(r));
    const x = el('button', 'rrx'); x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + r.name + ' from the list'); x.append(icon('M6 6l12 12M18 6 6 18'));
    x.addEventListener('click', async () => { try { await store('readwrite', s => s.delete(r.key)); } catch (e) { /* ignore */ } if (DESK && r.desk) DESK.forget(r.desk).catch(() => {}); showRecent(); });
    li.append(st, open, x); ul.append(li);
  }
  box.append(ul, el('p', 'rtip', 'Only file names are kept, on this device. The files themselves are never copied.'));
}
async function reopen(r) {
  if (DESK && r.desk) { let ok = false; try { ok = await DESK.reopen(r.desk); } catch (e) { ok = false; } if (ok) return; toast(r.name + ' was moved or deleted. Choose it again.', true); }
  else if (r.handle && r.handle.getFile) {
    try {
      let perm = r.handle.queryPermission ? await r.handle.queryPermission({ mode: 'read' }) : 'granted';
      if (perm !== 'granted' && r.handle.requestPermission) perm = await r.handle.requestPermission({ mode: 'read' });
      if (perm === 'granted') { await openOne(await r.handle.getFile(), r.handle); return; }
    } catch (e) { toast(r.name + ' was moved or deleted. Choose it again.', true); }
  } else toast('Choose ' + r.name + ' again to open it.');
  openPicker();
}

/* ---------- start, drop, launch from File Explorer, install ---------- */
$('#rOpen').addEventListener('click', openPicker); $('#rStartOpen').addEventListener('click', openPicker); $('#rNewTab').addEventListener('click', showBlank);
addEventListener('dragover', e => { if ([...(e.dataTransfer && e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); app.classList.add('drop'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) app.classList.remove('drop'); });
addEventListener('drop', async e => {
  const items = [...(e.dataTransfer && e.dataTransfer.items || [])].filter(i => i.kind === 'file'); if (!items.length) return; e.preventDefault(); app.classList.remove('drop');
  const list = [];
  if (DESK) {                                    // desktop: register each dropped file's real location so Ctrl+S can save over it
    for (const f of items.map(i => i.getAsFile()).filter(Boolean)) { let reg = null; try { reg = await DESK.dropped(f); } catch (x) { reg = null; } list.push({ file: f, handle: reg ? deskHandle(reg.id, reg.name) : null }); }
    openFiles(list); return;
  }
  const got = items.map(it => ({ f: it.getAsFile(), hp: it.getAsFileSystemHandle ? it.getAsFileSystemHandle() : null }));   // read every item NOW: the browser empties the drop after the first await
  for (const g of got) { let h = null; try { if (g.hp) { h = await g.hp; if (h && h.kind !== 'file') h = null; } } catch (x) { h = null; } if (g.f) list.push({ file: g.f, handle: h }); }
  openFiles(list);
});
if (!DESK && window.DiliaWarm && /^(edit|annotate|forms|sign|add|redact)$/.test(WS.tool || '')) DiliaWarm.run(true);
if (WS.tool && NODOC.has(WS.tool) && TOOLDEF[WS.tool]) setTimeout(() => { if (!T && !toolOpen()) openTool(WS.tool); }, 0);   // Images to PDF and the like open their tool straight away
if (WS.tool && !WS.done && TOOLDEF[WS.tool] && native(WS.tool)) DiliaHost.preload(TOOLDEF[WS.tool].slug);   // the tool of this address gets ready while the document opens   // the editor downloads while the document view draws
if (!DESK && window.DiliaHandoff) (async () => {     // a PDF dropped or chosen on Home arrives here and opens (with the tool, on a tool address)
  const clear = () => { document.documentElement.classList.remove('opening'); try { sessionStorage.removeItem('dilia-opening'); } catch (e) { /* storage blocked */ } };
  setTimeout(clear, 8000);
  let fs = null; try { fs = await DiliaHandoff.take(); } catch (e) { fs = null; }
  const pdfs = (fs || []).filter(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
  try { if (pdfs.length) await openFiles(pdfs.map(file => ({ file }))); else if (!WS.tool || /^reload$/.test((performance.getEntriesByType('navigation')[0] || {}).type || '')) { const back = await keptTabs(); if (back.length && !tabs.length) { back.back = true; await openFiles(back); if (WS.tool && !WS.done && toolOk(WS.tool) && !NODOC.has(WS.tool) && T && !toolOpen()) { WS.done = true; openTool(WS.tool); } } } } finally { clear(); }   // a tool address opened with documents kept from earlier: that tool opens on the open document
})();
if (DESK && DESK.onTake) DESK.onTake(takeTab);
if (DESK) DESK.onOpen(f => { if (f.bytes) openOne(new File([f.bytes], f.name, { type: 'application/pdf', lastModified: f.mod }), deskHandle(f.id, f.name)).catch(() => toast('That file could not be opened.', true)); });
if ('launchQueue' in window) launchQueue.setConsumer(async p => { for (const h of p.files || []) { try { await openOne(await h.getFile(), h); } catch (e) { toast('That file could not be opened.', true); } } });
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#rInstall').hidden = false; });
$('#rInstall').addEventListener('click', async () => { if (!installEvt) return; installEvt.prompt(); try { await installEvt.userChoice; } catch (e) { /* ignore */ } installEvt = null; $('#rInstall').hidden = true; });
addEventListener('appinstalled', () => { $('#rInstall').hidden = true; toast('Dilia PDF is installed. Set it as your PDF app in Windows Settings > Apps > Default apps.'); });
if (isStandalone()) { document.body.classList.add('standalone'); const rh = $('#rhow'); if (rh) rh.hidden = true; }
if (!DESK && !WS.tool && 'serviceWorker' in navigator && location.protocol !== 'file:') {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => { /* offline mode unavailable */ });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) return;
    // Nothing open and nothing to lose: load the new release by itself, so nobody is left looking at the previous design. Once per 30 s at most, so it can never loop.
    let again = false; try { again = Date.now() - +sessionStorage.getItem('dilia-sw-reload') < 30000; } catch (e) { /* no storage */ }
    if (!again && !tabs.length && !(tool.host || tool.mounting || tool.frame)) { try { sessionStorage.setItem('dilia-sw-reload', String(Date.now())); } catch (e) { /* no storage */ } location.reload(); return; }
    toast('Dilia PDF was updated. Reload this page to use the new version (this includes security fixes).');
  });
}

/* ---------- keyboard (Acrobat-style) ---------- */
addEventListener('keydown', e => {
  if (tool.host && e.target && (e.target === document.body || (e.target.closest && e.target.closest('.dmod')))) return;   // keys inside a tool belong to the tool, as they did in its frame
  const k = e.key, c = e.ctrlKey || e.metaKey, typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || dlg.open;
  if (c && !e.shiftKey && k.toLowerCase() === 'o') { e.preventDefault(); openPicker(); return; }
  if (c && !e.shiftKey && k.toLowerCase() === 't') { e.preventDefault(); showBlank(); return; }
  if (!T) return;
  if (c && !e.shiftKey && k.toLowerCase() === 'z' && !typing && T.undo && T.undo.length) { e.preventDefault(); undoRemove(); return; }
  if (c && !e.shiftKey && k.toLowerCase() === 'f') { e.preventDefault(); openFind(); return; }
  if (c && !e.shiftKey && k.toLowerCase() === 'p') { e.preventDefault(); printDoc(); return; }
  if (c && k.toLowerCase() === 's') { e.preventDefault(); if (e.shiftKey) saveDoc(T, true); else saveFlow(T); return; }
  if (ready.box && ready.view && c && !e.shiftKey && ['+', '=', '-', '0'].includes(k)) { e.preventDefault(); ready.view.zoom(k === '0' ? 0 : k === '-' ? -1 : 1); return; }
  if (c && !e.shiftKey && k.toLowerCase() === 'd') { e.preventDefault(); properties(); return; }
  if (c && !e.shiftKey && k.toLowerCase() === 'l') { e.preventDefault(); full(); return; }
  if (c && !e.shiftKey && k.toLowerCase() === 'h') { e.preventDefault(); readMode(); return; }
  if (c && e.shiftKey && k.toLowerCase() === 'y') { e.preventDefault(); startSpeak(); return; }
  if (c && e.shiftKey && (k === '+' || k === '=')) { e.preventDefault(); rotate(90); return; }
  if (c && e.shiftKey && (k === '-' || k === '_')) { e.preventDefault(); rotate(-90); return; }
  if (c && (k === '+' || k === '=')) { e.preventDefault(); stepZoom(1); return; }
  if (c && k === '-') { e.preventDefault(); stepZoom(-1); return; }
  if (c && k === '0') { e.preventDefault(); setZoom('page'); return; }
  if (c && k === '1') { e.preventDefault(); setZoom(1); return; }
  if (c && k === '2') { e.preventDefault(); setZoom('width'); return; }
  if (k === 'F4') { e.preventDefault(); toggleSide(); return; }
  if (k === 'Escape') { if (measure.on) { if (measure.pts.length) { measure.pts = []; drawMeas(T, T.pages[measure.page]); } else toggleMeasure(false); return; } if (!findBar.hidden) { closeFind(); return; } if (app.classList.contains('readmode')) { readMode(false); return; } }
  if (k === 'Enter' && measure.on && !typing) { finishMeas(); return; }
  if (typing || c || e.altKey) return;
  const single = T.layout !== 'cont';
  if (k === 'Home') { e.preventDefault(); goTo(T, 1); } else if (k === 'End') { e.preventDefault(); goTo(T, T.n); }
  else if (k === 'ArrowRight' || (single && (k === 'PageDown' || k === 'ArrowDown') && T.layout === 'single' && view.scrollTop + view.clientHeight >= view.scrollHeight - 2)) { e.preventDefault(); step(1); }
  else if (k === 'ArrowLeft' || (single && (k === 'PageUp' || k === 'ArrowUp') && T.layout === 'single' && view.scrollTop <= 0)) { e.preventDefault(); step(-1); }
  else if (k === 'n' || k === 'N') step(1); else if (k === 'p' || k === 'P') step(-1);
});


/* ---------- Menu: every command in one place, with its shortcut ---------- */
const mbtn = $('#rMenu'), mbox = el('div', 'rmenu'); mbox.id = 'rmenu'; mbox.hidden = true; mbox.setAttribute('role', 'menu'); mbox.setAttribute('aria-label', 'Menu'); app.append(mbox);
const MENU = [
  ['File', [['Open PDF...', 'Ctrl+O', () => openPicker()], ['New tab', 'Ctrl+T', () => showBlank()], ['Save', 'Ctrl+S', () => saveFlow(T), 1], ['Save as...', 'Ctrl+Shift+S', () => saveDoc(T, true), 1],
    ['Print...', 'Ctrl+P', () => printDoc(), 1], ['Document properties', 'Ctrl+D', () => properties(), 1], ['Close this tab', '', () => closeTab(T), 1]]],
  ['Edit and convert', [['Edit text and images', '', () => openTool('edit'), 1], ['Edit, sign or change this PDF...', '', () => toolsMenu(), 1], ['PDF to Word', '', () => openTool('pdf2word'), 1], ['Find in document', 'Ctrl+F', () => openFind(), 1]]],
  ['View', [['Show or hide panels', 'F4', () => toggleSide(), 1], ['Full screen', 'Ctrl+L', () => full(), 1], ['Read mode', 'Ctrl+H', () => readMode(), 1], ['Night reading', '', () => night(), 1],
    ['Zoom in', 'Ctrl++', () => stepZoom(1), 1], ['Zoom out', 'Ctrl+-', () => stepZoom(-1), 1], ['Fit page', 'Ctrl+0', () => setZoom('page'), 1], ['Fit width', 'Ctrl+2', () => setZoom('width'), 1],
    ['Rotate view right', 'Ctrl+Shift++', () => rotate(90), 1], ['Rotate view left', 'Ctrl+Shift+-', () => rotate(-90), 1]]],
  ['Tools', [['Measure', '', () => toggleMeasure(), 1], ['Read aloud', 'Ctrl+Shift+Y', () => startSpeak(), 1]]]
];
function closeMenu(focus) { if (mbox.hidden) return; mbox.hidden = true; mbtn.setAttribute('aria-expanded', 'false'); if (focus) mbtn.focus(); }
function openMenu() {
  mbox.textContent = '';
  for (const [name, items] of MENU) {
    mbox.append(el('h3', '', name));
    for (const [label, key, fn, needDoc] of items) {
      const b = el('button', 'rmi'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.append(el('span', '', label)); if (key) b.append(el('kbd', '', key)); b.disabled = !!needDoc && !T;
      b.addEventListener('click', () => { closeMenu(); setTimeout(() => { try { fn(); } catch (e) { toast('That did not work. Try again.', true); } }, 0); });
      mbox.append(b);
    }
  }
  const r = mbtn.getBoundingClientRect(); mbox.style.left = Math.max(4, Math.min(r.left, innerWidth - 280)) + 'px'; mbox.style.top = r.bottom + 2 + 'px';
  mbox.hidden = false; mbtn.setAttribute('aria-expanded', 'true'); const f = mbox.querySelector('.rmi:not(:disabled)'); if (f) f.focus();
}
mbtn.addEventListener('click', () => (mbox.hidden ? openMenu() : closeMenu(true)));
mbox.addEventListener('keydown', e => {
  const its = [...mbox.querySelectorAll('.rmi:not(:disabled)')], i = its.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); its[(i + 1) % its.length].focus(); } else if (e.key === 'ArrowUp') { e.preventDefault(); its[(i - 1 + its.length) % its.length].focus(); }
  else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeMenu(true); }
});
document.addEventListener('pointerdown', e => { if (!mbox.hidden && !mbox.contains(e.target) && !mbtn.contains(e.target)) closeMenu(); });
addEventListener('blur', () => closeMenu());

/* ---------- Command deck: every tool visible and labelled, grouped in tabs like a ribbon (owner rule: everything at your fingertips) ---------- */
const DKI = { pin: 'M9 4h6l-1 5 3 3H7l3-3zM12 12v8', plus: 'M12 5v14M5 12h14', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', find: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', save: 'M5 4h11l3 3v13H5zM8 4v5h7M8 20v-6h8v6', edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4' };
const PIN_KEY = 'dilia-pins', PIN_DEF = ['edit', 'sign', 'merge', 'compress'];
const toolOk = id => TOOLDEF[id] && TOOLDEF[id].ready;
const dk = { tab: 'Home', pins: (() => { try { const v = JSON.parse(localStorage.getItem(PIN_KEY)); if (Array.isArray(v)) return v.filter(toolOk).slice(0, 8); } catch (e) { /* none */ } return PIN_DEF.filter(toolOk); })(),
  open: (() => { try { return localStorage.getItem('dilia-deck') !== 'closed'; } catch (e) { return true; } })() };
const savePins = () => { try { localStorage.setItem(PIN_KEY, JSON.stringify(dk.pins)); } catch (e) { /* private mode */ } };
const DTABS = [['Home'], ['Edit', 0], ['Pages', 1], ['Stamp', 2], ['Protect', 3], ['Convert', 4], ['View']];
const deck = el('div', 'rdeck'); deck.setAttribute('aria-label', 'Tools');
const dk1 = el('div', 'rdk1'), dk2 = el('div', 'rdk2'); dk2.id = 'rdkPanel'; dk2.setAttribute('role', 'tabpanel');
const cmdWrap = el('div', 'rcmd'), cmd = el('input'); cmd.id = 'rCmd'; cmd.type = 'search'; cmd.placeholder = 'Search tools or type an action'; cmd.autocomplete = 'off'; cmd.setAttribute('aria-label', 'Search tools and actions'); cmd.setAttribute('role', 'combobox'); cmd.setAttribute('aria-expanded', 'false'); cmd.setAttribute('aria-controls', 'rCmdList');
const cmdList = el('div', 'rcmdl'); cmdList.id = 'rCmdList'; cmdList.setAttribute('role', 'listbox'); cmdList.hidden = true;
cmdWrap.append(svgI(DKI.find), cmd, el('kbd', '', 'Ctrl K'), cmdList);
const seg = el('div', 'rdtabs'); seg.setAttribute('role', 'tablist'); seg.setAttribute('aria-label', 'Tool groups');
DTABS.forEach(([n]) => { const b = el('button', 'rdtab', n); b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.tab = n; b.setAttribute('aria-controls', 'rdkPanel'); b.addEventListener('click', () => { dk.tab = n; if (!dk.open) setDeck(true); drawDeck(); }); seg.append(b); });
const st = el('span', 'rdst'); st.setAttribute('aria-live', 'polite');
const fold = el('button', 'rdfold'); fold.type = 'button'; fold.addEventListener('click', () => setDeck(!dk.open));
dk1.append(cmdWrap, seg, st, fold); deck.append(dk1, dk2);
function setDeck(on, temp) { dk.open = on; if (!temp) try { localStorage.setItem('dilia-deck', on ? 'open' : 'closed'); } catch (e) { /* ignore */ } deck.classList.toggle('shut', !on); fold.textContent = ''; fold.append(svgI(on ? DKI.up : DKI.down)); fold.setAttribute('aria-label', on ? 'Hide the tool buttons' : 'Show the tool buttons'); fold.title = fold.getAttribute('aria-label'); fold.setAttribute('aria-expanded', on); if (T) relayout(T, true); }
function deckStatus() { const t = T; syncSave(); if (window.__dfx) window.__dfx.sync(); st.textContent = ''; if (!t) return; st.classList.toggle('dirty', !!t.dirty); st.append(el('i'), t.dirty ? 'Not saved yet' : 'All changes saved'); }
const moved = {};       // existing toolbar buttons, moved into the deck with a label (they keep their ids and handlers)
function mv(id, label) { const b = moved[id] || $('#' + id); if (!b) return null; if (!moved[id]) { [...b.childNodes].forEach(n => { if (n.nodeName.toLowerCase() !== 'svg') n.remove(); }); b.append(el('span', 'rdl', label)); b.setAttribute('aria-label', label); } moved[id] = b; b.classList.add('rdt'); b.classList.remove('rbtxt', 'rsa'); return b; }
function proxy(id, label) {       // a labelled copy of a button that stays in the bottom bar
  const o = $('#' + id); if (!o) return null; const b = el('button', 'rdt'); b.type = 'button'; b.dataset.proxy = id; b.title = o.title || label;
  const ic = el('span', 'rdi'); const sv = o.querySelector('svg'); if (sv) ic.append(sv.cloneNode(true)); b.append(ic, el('span', 'rdl', label));
  if (o.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', o.getAttribute('aria-pressed'));
  b.addEventListener('click', () => { o.click(); setTimeout(() => { if (o.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', o.getAttribute('aria-pressed')); }, 50); }); return b;
}
const VIEWP = [['rFind', 'Search'], ['rReadMode', 'Read mode'], ['rFull', 'Full screen'], ['rNight', 'Night'], ['rSpeak', 'Read aloud'], ['rMeasure', 'Measure'], ['rInfo', 'Properties']];
function toolBtn(id, c) {
  const d = TOOLDEF[id], b = el('button', 'rdt ' + (c || '')); b.type = 'button'; b.dataset.tool = id; b.title = d.desc ? d.name + ': ' + d.desc : d.name;
  const ic = el('span', 'rdi'); ic.innerHTML = window.diliaIcon ? diliaIcon(d.icon) : ''; b.append(ic, el('span', 'rdl', d.short || d.name));
  b.addEventListener('click', () => { if (!T && goPage(id)) return; if (!T && !NODOC.has(id)) { WS.tool = id; WS.done = false; markWs(); openPicker(); return; } openTool(id); });
  b.addEventListener('contextmenu', e => { e.preventDefault(); togglePin(id); });
  let lp = 0; b.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') lp = setTimeout(() => { lp = -1; togglePin(id); }, 550); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(k => b.addEventListener(k, () => { if (lp > 0) clearTimeout(lp); }));
  b.addEventListener('click', e => { if (lp === -1) { e.stopImmediatePropagation(); lp = 0; } }, true);
  if (dk.pins.includes(id)) b.classList.add('pinned');
  if (id === WS.tool) b.classList.add('wsf');
  return b;
}
// owner 13 Dec 2026: the address and the lit rail tool always follow the tool in use
function pageUrl(id) { const d = TOOLDEF[id]; return d && d.slug && !DESK && /^https?:$/.test(location.protocol) ? new URL('../' + d.slug + '/', location.href) : null; }
const PAGETOOL = WS.tool;   // the tool this address is for (none on /pdf-reader/)
function goPage(id) { const u = pageUrl(id); if (!PAGETOOL) return false; if (!u || u.pathname === location.pathname) return false; location.assign(u.href); return true; }   // no PDF open: another tool = that tool's own start screen
function followTool(id) { const u = pageUrl(id); if (u && u.pathname !== location.pathname) { try { history.replaceState(history.state, '', u.pathname + location.search); } catch (e) {} }
  if (WS.tool !== id && toolOk(id)) { WS.tool = id; WS.done = true; markWs(); redrawRail(); } }
let redrawRail = () => {};
function markWs() { document.querySelectorAll('.rdt[data-tool]').forEach(b => b.classList.toggle('wsf', b.dataset.tool === WS.tool)); document.querySelectorAll('.rdk[data-dk]').forEach(b => b.classList.toggle('cur', b.dataset.dk === WS.tool)); }
function togglePin(id) {
  const i = dk.pins.indexOf(id);
  if (i >= 0) dk.pins.splice(i, 1); else { if (dk.pins.length >= 8) { toast('You can pin up to 8 tools. Unpin one first.', true); return; } dk.pins.push(id); }
  savePins(); toast(TOOLDEF[id].name + (i >= 0 ? ' unpinned.' : ' pinned to Home.')); drawDeck(); drawSheet();
}
function island(label, items, cls) { const g = el('div', 'risl ' + (cls || '')), r = el('div', 'rislr'); items.filter(Boolean).forEach(x => r.append(x)); g.append(r, el('div', 'risll', label)); return g; }
const TOOLC = { 0: 'cm', 1: 'cc', 2: 'cy', 3: 'cg', 4: 'cc' };
const groupOf = id => APPTOOLS.findIndex(([, ids]) => ids.includes(id));
function drawDeck() {
  if (app.classList.contains('focus')) { if (window.__dfx) window.__dfx.rail(); return; }     // focus mode: the rail and top bar hold the tools
  if (WS.tool && !dk.wsSet) { dk.wsSet = 1; const home = dk.pins.concat(['delete', 'rotate', 'reorder', 'compress', 'protect', 'pdf2word']); if (!home.includes(WS.tool)) { const tb = DTABS.find(x => x[1] === groupOf(WS.tool)); if (tb) dk.tab = tb[0]; } }
  seg.querySelectorAll('.rdtab').forEach(b => { const on = b.dataset.tab === dk.tab; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
  dk2.textContent = '';
  const tb = id => toolOk(id) ? toolBtn(id, TOOLC[groupOf(id)]) : null;
  if (dk.tab === 'Home') {
    const add = el('button', 'rdt rdadd'); add.type = 'button'; add.title = 'Pin a tool'; const ai = el('span', 'rdi'); ai.append(svgI(DKI.plus)); add.append(ai, el('span', 'rdl', 'Pin a tool'));
    add.addEventListener('click', () => { cmd.dataset.pin = '1'; cmd.placeholder = 'Type a tool to pin it'; cmd.focus(); showCmd(); });
    const pins = island('Your pins', [...dk.pins.map(tb), add], 'pins'); pins.title = 'Right-click a tool (or press and hold on a touch screen) to pin or unpin it';
    dk2.append(pins, island('File', [mv('rOpen', 'Open'), mv('rSave', saveWord(T)), mv('rSaveAs', 'Save as'), mv('rPrint', 'Print')]),
      island('Pages', ['delete', 'rotate', 'reorder'].map(tb)), island('Document', ['compress', 'protect', 'pdf2word'].map(tb)), island('More', [mv('rTools', 'All tools')]));
  } else if (dk.tab === 'View') {
    dk2.append(island('Find', [proxy('rFind', 'Search')]), island('Read', VIEWP.slice(1, 5).map(([i, l]) => proxy(i, l))), island('Measure', [proxy('rMeasure', 'Measure')]), island('Document', [proxy('rInfo', 'Properties')]));
  } else {
    const k = DTABS.find(x => x[0] === dk.tab)[1], ids = APPTOOLS[k][1].filter(toolOk), half = Math.ceil(ids.length / (ids.length > 7 ? 2 : 1));
    dk2.append(island(APPTOOLS[k][0], ids.slice(0, half).map(tb)));
    if (ids.length > half) dk2.append(island('More', ids.slice(half).map(tb)));
  }
  const keep = el('div', 'rdpark'); keep.hidden = true;      // moved buttons that this tab does not show stay in the document (hidden) so shortcuts and ids keep working
  Object.values(moved).forEach(b => { if (!dk2.contains(b)) keep.append(b); }); dk2.append(keep);
  if (moved.rEdit && !dk2.contains(moved.rEdit)) keep.append(moved.rEdit);
  if (window.__dfx) window.__dfx.rail();
}
/* command search (Ctrl K): runs a tool or an action without hunting through tabs */
function cmdItems() {
  const out = [];
  APPTOOLS.forEach(([g, ids]) => ids.filter(toolOk).forEach(id => out.push({ name: TOOLDEF[id].name, sub: g, words: (TOOLDEF[id].name + ' ' + (TOOLDEF[id].desc || '') + ' ' + id).toLowerCase(), tool: id })));
  if (!cmd.dataset.pin && window.DILIA_TOOLS && window.diliaUrl) {        // every other tool of the site too (Calc, Text, QR, Image ...): one search for everything
    const have = new Set(out.filter(x => x.tool).map(x => x.tool));
    window.DILIA_TOOLS.forEach(([g, list]) => list.forEach(t => { if (!t.ready || have.has(t.id)) return;
      out.push({ name: t.name, sub: g, words: (t.name + ' ' + (t.desc || '') + ' ' + t.id + ' ' + t.slug + ' ' + g).toLowerCase(), href: diliaUrl(t) }); }));
  }
  if (!cmd.dataset.pin) MENU.forEach(([g, items]) => items.forEach(([label, key, fn, need]) => { if (/\.\.\.$/.test(label) && /Edit, sign/.test(label)) return; out.push({ name: label === 'Save' ? saveWord(T) : label.replace(/\.\.\.$/, ''), sub: g, key, words: (label + ' ' + g).toLowerCase(), fn, need }); }));
  return out;
}
let cmdSel = 0, cmdRes = [];
function showCmd() {
  const q = cmd.value.trim().toLowerCase(), all = cmdItems();
  cmdRes = !q ? (cmd.dataset.pin ? all.filter(x => !dk.pins.includes(x.tool)) : all.filter(x => x.tool && dk.pins.includes(x.tool)).concat(all.filter(x => !x.tool).slice(0, 6)))
    : all.map(x => ({ x, s: x.name.toLowerCase().startsWith(q) ? 0 : x.name.toLowerCase().includes(q) ? 1 : q.split(/\s+/).every(w => x.words.includes(w)) ? 2 : 9 })).filter(r => r.s < 9).sort((a, b) => a.s - b.s).map(r => r.x);
  cmdRes = cmdRes.slice(0, 9); cmdSel = 0; cmdList.textContent = '';
  if (!cmdRes.length) cmdList.append(el('p', 'rcmdn', 'No tool matches. Try another word.'));
  cmdRes.forEach((r, i) => { const b = el('button', 'rcmdi'); b.type = 'button'; b.setAttribute('role', 'option'); b.id = 'rCmdO' + i; b.tabIndex = -1;
    const ic = el('span', 'rdi'); if (r.tool && window.diliaIcon) ic.innerHTML = diliaIcon(TOOLDEF[r.tool].icon); b.append(ic, el('span', 'n', r.name), el('small', '', r.key || r.sub));
    b.addEventListener('mousedown', e => e.preventDefault()); b.addEventListener('click', () => runCmd(i)); cmdList.append(b); });
  cmdList.hidden = false; cmd.setAttribute('aria-expanded', 'true'); markCmd();
}
function markCmd() { cmdList.querySelectorAll('.rcmdi').forEach((b, i) => b.setAttribute('aria-selected', i === cmdSel)); cmd.setAttribute('aria-activedescendant', cmdRes.length ? 'rCmdO' + cmdSel : ''); }
function hideCmd() { cmdList.hidden = true; cmd.setAttribute('aria-expanded', 'false'); if (cmd.dataset.pin) { delete cmd.dataset.pin; cmd.placeholder = 'Search tools or type an action'; } }
function runCmd(i) {
  const r = cmdRes[i]; if (!r) return; const pin = !!cmd.dataset.pin; cmd.value = ''; hideCmd(); cmd.blur();
  if (pin) { if (r.tool) togglePin(r.tool); return; }
  if (r.tool) { if (!T) { toast('Open a PDF first.'); return; } openTool(r.tool); return; }
  if (r.href) { location.href = r.href; return; }
  if (r.need && !T) { toast('Open a PDF first.'); return; }
  setTimeout(() => { try { r.fn(); } catch (e) { toast('That did not work. Try again.', true); } }, 0);
}
cmd.addEventListener('input', showCmd); cmd.addEventListener('focus', showCmd); cmd.addEventListener('blur', () => setTimeout(hideCmd, 120));
cmd.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (cmdRes.length) { cmdSel = (cmdSel + (e.key === 'ArrowDown' ? 1 : -1) + cmdRes.length) % cmdRes.length; markCmd(); } }
  else if (e.key === 'Enter') { e.preventDefault(); runCmd(cmdSel); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cmd.value = ''; hideCmd(); view.focus(); }
});
seg.addEventListener('keydown', e => { if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return; const i = DTABS.findIndex(x => x[0] === dk.tab), n = DTABS[(i + (e.key === 'ArrowRight' ? 1 : -1) + DTABS.length) % DTABS.length][0]; dk.tab = n; drawDeck(); seg.querySelector(`[data-tab="${n}"]`).focus(); });
window.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k' && !dlg.open && !(tool.box && !tool.box.hidden)) { e.preventDefault(); e.stopImmediatePropagation(); if (innerWidth <= 760) openSheet(true); else cmd.focus(); } }, true);
/* phone: a thumb dock at the bottom and a sheet with every tool */
const dock = el('nav', 'rdock'); dock.setAttribute('aria-label', 'Quick tools');
const sheet = el('div', 'rsheet'); sheet.hidden = true; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', 'All tools');
function dockBtn(label, icon, fn, cls) { const b = el('button', 'rdk ' + (cls || '')); b.type = 'button'; const k = el('span', 'rdkk'); if (icon.startsWith('M')) k.append(svgI(icon)); else k.innerHTML = icon; b.append(k, el('span', '', label)); b.addEventListener('click', fn); return b; }
const tIcon = id => window.diliaIcon && TOOLDEF[id] ? diliaIcon(TOOLDEF[id].icon) : DKI.edit;
const dockTool = id => () => { if (T) { openTool(id); return; } if (goPage(id)) return; WS.tool = id; WS.done = false; markWs(); openPicker(); };     // no PDF yet: pick the file, then the tool opens
const dkEdit = dockBtn('Edit', tIcon('edit'), dockTool('edit')), dkSign = dockBtn('Sign', tIcon('sign'), dockTool('sign')); dkEdit.dataset.dk = 'edit'; dkSign.dataset.dk = 'sign';   // the one in use is lit
dock.append(dkEdit, dkSign,
  dockBtn('All tools', DKI.grid, () => openSheet(false), 'main'), dockBtn(DESK ? 'Save' : 'Download', DESK ? DKI.save : RI.dl, () => saveFlow(T), 'save'), dockBtn('Search', DKI.find, () => openSheet(true)));
function drawSheet() {
  sheet.textContent = ''; const grab = el('button', 'rshgrab'); grab.type = 'button'; grab.setAttribute('aria-label', 'Close'); grab.addEventListener('click', closeSheet);
  const sq = el('input', 'rshq'); sq.type = 'search'; sq.placeholder = 'Search tools'; sq.setAttribute('aria-label', 'Search tools');
  const body = el('div', 'rshb'); sheet.append(grab, sq, body);
  const grid = (title, ids) => { if (!ids.length) return; body.append(el('h3', '', title)); const g = el('div', 'rshg'); ids.forEach(id => { const b = toolBtn(id, TOOLC[groupOf(id)]); b.addEventListener('click', closeSheet); g.append(b); }); body.append(g); };
  const draw = () => { body.textContent = ''; const q = sq.value.trim().toLowerCase();
    if (q) { grid('Results', APPTOOLS.flatMap(([, ids]) => ids).filter(id => toolOk(id) && (TOOLDEF[id].name + ' ' + (TOOLDEF[id].desc || '')).toLowerCase().includes(q))); if (!body.children.length) body.append(el('p', 'rcmdn', 'No tool matches. Try another word.')); return; }
    grid(matchMedia('(pointer:coarse)').matches ? 'Your pins: press and hold any tool to pin it' : 'Your pins: right-click any tool to pin it', dk.pins); APPTOOLS.forEach(([g, ids]) => grid(g, ids.filter(toolOk)));
    body.append(el('h3', '', 'View and file')); const g = el('div', 'rshg'); [...VIEWP, ['rLayoutP', '']].forEach(([i, l]) => { const b = i === 'rLayoutP' ? null : proxy(i, l); if (b) { b.addEventListener('click', closeSheet); g.append(b); } });
    [['Save as', () => saveDoc(T, true), 'M5 4h11l3 3v13H5zM8 4v5h7M12 13v6M9 16h6'], ['Print', () => printDoc(), 'M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z'], ['Open', () => openPicker(), 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z']].forEach(([l, fn, d]) => {
      const b = el('button', 'rdt'); b.type = 'button'; const ic = el('span', 'rdi'); ic.append(svgI(d)); b.append(ic, el('span', 'rdl', l)); b.addEventListener('click', () => { closeSheet(); if (!T && l !== 'Open') { toast('Open a PDF first.'); return; } fn(); }); g.append(b); });
    body.append(g); };
  sq.addEventListener('input', draw); draw(); sheet._q = sq;
}
function openSheet(search) { drawSheet(); sheet.hidden = false; app.classList.add('sheeton'); if (search) sheet._q.focus(); else sheet.querySelector('.rdt') && sheet.querySelector('.rdt').focus(); }
function closeSheet() { sheet.hidden = true; app.classList.remove('sheeton'); }
sheet.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSheet(); } });
document.addEventListener('pointerdown', e => { if (!sheet.hidden && !sheet.contains(e.target) && !e.target.closest('.rdock,.rrail')) closeSheet(); });
/* mount: deck under the document tabs, the old view controls become a slim bar at the bottom (page, zoom, layout, rotate) */
const rbarEl = $('.rbar'); $('#rNext').after(pszEl); rbarEl.before(deck); $('.rbody').after(rbarEl); rbarEl.classList.add('rstat'); app.append(dock, sheet); markWs();
mbtn.hidden = true;
setDeck(dk.open); drawDeck(); deckStatus();

/* ---------- Focus mode (owner pick 7 Dec 2026): an open document fills the screen. One top bar (logo, tabs, search, status, one main button),
   a tool rail on the left, every tool in a drawer. No site menu, ribbon or footer while a PDF is open. The Windows app uses it too (owner, 14 Dec 2026). ---------- */
{
  const fbar = el('div', 'rfbar'), rail = el('nav', 'rrail'); rail.setAttribute('aria-label', 'Tools');
  const kits = el('nav', 'rfkits'); kits.setAttribute('aria-label', 'Toolkits');      // same kit switch as the Image, QR, Calc and Text pages
  [['image/', 'Image', '#0079b0', '#e6f5fc', 'M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M15 8.5h.01'], ['qr/', 'QR', '#a86f00', '#fff3cc', 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2'],
   ['calc/', 'Calc', '#0f7a43', '#e3f6ec', 'M6 3h12v18H6zM9 7h6M9 11h1M12 11h1M9 15h1M12 15h1M9 18h6'], ['text/', 'Text', '#6b3fd6', '#efeafd', 'M5 5h14M12 5v14M9 19h6'], ['pdf-reader/', 'PDF', '#b0005f', '#fde8f2', 'M6 3h8l4 4v14H6zM14 3v4h4']]
    .forEach(([h, l, hue, tint, d]) => { const a = el('a', 'rfk'); a.href = '../' + h; a.title = l; a.setAttribute('aria-label', l === 'PDF' ? 'PDF tools' : l + ' tools'); if (l === 'PDF') a.setAttribute('aria-current', 'true'); const i = el('span', 'rfki'); i.style.color = hue; i.style.background = tint; i.append(svgI(d)); a.append(i, el('span', 'rfkl', l)); kits.append(a); });
  const logo = el('a', 'rflogo'); logo.href = '../'; logo.title = 'Dilia home'; logo.setAttribute('aria-label', 'Dilia PDF home'); logo.innerHTML = '<svg aria-hidden="true"><use href="#mark"/></svg><span class="wm"><span class="w">Dilia</span> <span class="l">PDF</span></span>';
  const theme = el('button', 'rbtn rftheme'); theme.type = 'button'; theme.setAttribute('aria-label', 'Light or dark'); theme.title = 'Light or dark';
  theme.append(svgI('M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'));
  theme.addEventListener('click', () => { const b = document.querySelector('.nav .themebtn'); if (b) b.click(); });
  const go = el('button', 'rfgo'); go.type = 'button'; go.id = 'rGo'; const files = el('div', 'rffile'); files.setAttribute('role', 'group'); files.setAttribute('aria-label', 'File');
  const EYE = 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z';
  const edOpen = () => toolOpen() && EDITORS.has(tool.id);
  const toolGo = () => { try { const d = toolDoc(); return d && d.querySelector('#go'); } catch (e) { return null; } };
  go.addEventListener('click', () => {
    if (toolOpen() && !ready.box) { const b = toolGo();          // one Apply for every tool: the top button presses the open tool's own button
      if (!b) { toast('One moment, the tool is still opening.'); return; }
      if (b.disabled) { let why = ''; try { const n = toolDoc().querySelector('#note'); why = n && n.textContent.trim(); } catch (e) { /* none */ } toast(EDITORS.has(tool.id) ? 'Make a change first, then Apply.' : why || 'Choose the settings first, then Apply.'); return; }
      b.click(); return; }
    if (T) saveFlow(T);
  });
  const all = el('button', 'rdt rrtools'); all.type = 'button'; all.title = 'Every PDF tool (Ctrl K to search)'; const ai = el('span', 'rdi'); ai.append(svgI(DKI.grid)); all.append(ai, el('span', 'rdl', 'All tools'));
  all.addEventListener('click', () => { if (sheet.hidden) openSheet(false); else closeSheet(); });
  const RAIL_MORE = ['reorder', 'rotate', 'pdf2word', 'protect', 'delete', 'split'];
  redrawRail = () => drawRail();
  function drawRail() { rail.textContent = ''; let ids = [...new Set(dk.pins.concat(RAIL_MORE))].filter(toolOk).slice(0, 8);
    if (WS.tool && toolOk(WS.tool) && !ids.includes(WS.tool)) ids = ids.slice(0, 7).concat(WS.tool);     // a tool page always shows its own tool in the rail
    ids.forEach(id => rail.append(toolBtn(id, TOOLC[groupOf(id)]))); rail.append(el('span', 'rrsep'), all); sync(); }
  function sync() {
    if (!app.classList.contains('focus')) return;
    const open = toolOpen() && !ready.box, ed = edOpen();
    rail.querySelectorAll('.rdt[data-tool]').forEach(b => { const on = open && b.dataset.tool === tool.id; b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'true' : 'false'); });
    const tg = open && !ed ? toolGo() : null, tl = tg ? tg.textContent.replace(/\s+/g, ' ').trim() : '';
    go.hidden = (!T && !(open && NODOC.has(tool.id))) || !!ready.box || (open && !ed && !tl) || (!open && app.classList.contains('tooling'));
    const label = ed ? 'Apply & preview' : tl ? tl : !DESK && T && T.dirty ? 'Preview & download' : saveWord(T);
    go.textContent = ''; go.append(svgI(ed || (!tl && !DESK && T && T.dirty) ? EYE : tl ? RI.ok : RI.dl), el('span', '', label)); go.title = label + (ed || tl ? '' : ' (Ctrl+S)');
    go.classList.toggle('off', !!(open && (ed ? (toolGo() || { disabled: true }).disabled : tg && tg.disabled))); go.setAttribute('aria-disabled', go.classList.contains('off') ? 'true' : 'false');
  }
  function setFocus(on) {
    if (app.classList.contains('focus') === on) return;
    app.classList.toggle('focus', on); document.documentElement.classList.toggle('rfocus', on);
    const rtop = $('.rtop');
    if (on) { files.append(mv('rOpen', 'Open'), mv('rSaveAs', 'Save as'), mv('rPrint', 'Print')); fbar.append(logo, kits, rtop, cmdWrap, st, files, theme, go); app.prepend(fbar); $('.rbody').prepend(rail); scrollTo(0, 0); }
    else { app.prepend(rtop); dk1.insertBefore(cmdWrap, seg); dk1.insertBefore(st, fold); fbar.remove(); rail.remove(); closeSheet(); drawDeck(); }
    placeBack(); drawRail(); if (T) relayout(T, true);
  }
  let goWatch = null;                 // the top button follows the open tool's button: its words and whether it can be pressed yet
  const watchGo = () => { if (goWatch) { goWatch.disconnect(); goWatch = null; } const b = toolGo(); if (b) { goWatch = new MutationObserver(sync); goWatch.observe(b, { attributes: true, attributeFilter: ['disabled'], childList: true, characterData: true, subtree: true }); } sync(); };
  window.__dfx = { sync, rail: drawRail, watchGo };
  const want = () => true;     // owner 11 Dec 2026: the editor layout (rail + slim top bar) is the PDF workspace's only layout, with or without a document     // a new empty tab next to open documents stays in focus mode
  const emptyHero = () => { if (!hadDoc || tabs.length || app.dataset.state !== 'start') return; const h = $('#rstart h1'), p = $('#rstart .rhero p'); if (h) h.textContent = 'Open a PDF'; if (p) p.textContent = 'Open a PDF, or search for any of the ' + APPTOOLS.flatMap(([, ids]) => ids).filter(toolOk).length + ' tools. Nothing is uploaded.'; };
  new MutationObserver(() => { setFocus(want()); emptyHero(); }).observe(app, { attributes: true, attributeFilter: ['data-state'] });
  setFocus(want());
}

/* ---------- shared with reader-print.js and reader-mark.js ---------- */
const API = {
  get T() { return T; }, get tabs() { return tabs; }, view, app, dlg, DESK, PX, el, icon, toast, ask, ensure, textOf, rotOf, can, openOne, openTool, relayout,
  pageOf: node => { const e = node && (node.nodeType === 1 ? node : node.parentElement); const pe = e && e.closest('.rp'); return pe && T ? T.pages[+pe.dataset.n - 1] || null : null; },
  scrollTo(top) { view.scrollTop = top; },
  find(term) { if (!T) return; openFind(); q.value = term; runFind(); },
  print: () => printDoc()
};
if (window.DiliaMark) window.DiliaMark.init(API);

/* ---------- start ---------- */
night(prefs.night); toggleSide(prefs.side); showRecent(); updPage();
window.__reader = { appTools: () => APPTOOLS.flatMap(([, ids]) => ids).filter(id => TOOLDEF[id] && TOOLDEF[id].ready), get tabs() { return tabs; }, get T() { return T; }, measure, goTo: n => T && goTo(T, n), saveDoc, openTool,
  get toolSrc() { return tool.frame ? tool.frame.src : (tool.host || tool.mounting) && tool.id && TOOLDEF[tool.id] ? new URL('../' + TOOLDEF[tool.id].slug + '/app/?app=1', location.href).href : ''; } };   // the open tool's page, in a frame or inside the workspace
}
