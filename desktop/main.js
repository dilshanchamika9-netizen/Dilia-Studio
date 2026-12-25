// Dilia PDF for Windows (Electron main process).
// Security (threat model 06-desktop-app): sandboxed renderer with context isolation and no Node; the app serves only its own
// bundled files over dilia://app with the website's strict CSP; every network request is blocked; navigation and pop-ups
// are locked to the app (https links open in the default browser); no permissions except the camera for Scan to PDF.
// File access: the page never gets paths. It can write only to files the user opened (Explorer, Open dialog, drag and drop)
// or chose in Save As, and only PDF content.
'use strict';
const { app, BrowserWindow, WebContentsView, protocol, dialog, ipcMain, shell, session, Menu } = require('electron');
const path = require('path'), fsp = require('fs/promises'), fs = require('fs'), crypto = require('crypto');

const SCHEME = 'dilia', HOST = 'app', ORIGIN = `${SCHEME}://${HOST}`;
const START = ORIGIN + '/pdf-reader/', HOME = ORIGIN + '/app/home.html';
const NAV = { home: '/app/home.html', studio: '/pdf-reader/', pixel: '/image/', convert: '/convert/', qr: '/qr/', calc: '/calc/', text: '/text/', settings: '/app/settings.html' };   // side bar targets
const DOCKW = 88, TOPH = 52;
const WINBTN = { light: { color: '#f4f6fa', symbolColor: '#5b6475' }, dark: { color: '#060a13', symbolColor: '#8a93a6' } };   // Windows draws the window buttons on the title bar
const SITE = path.join(__dirname, 'site');
const MAXF = 500 * 1048576;
const HEADERS = JSON.parse(fs.readFileSync(path.join(SITE, 'headers.json'), 'utf8'));
if (!/default-src 'none'/.test(HEADERS['Content-Security-Policy'] || '')) throw new Error('Dilia PDF: security policy missing, refusing to start');   // fail closed
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
  '.webp': 'image/webp', '.gif': 'image/gif', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.bcmap': 'application/octet-stream', '.pfb': 'application/octet-stream',
  '.ttf': 'font/ttf', '.icc': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8', '.traineddata': 'application/octet-stream', '.gz': 'application/octet-stream' };

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);
app.enableSandbox();
if (!app.requestSingleInstanceLock()) { app.quit(); }

/* ---------- known files: id -> path. The page only ever sees ids. ---------- */
const STORE = () => path.join(app.getPath('userData'), 'recent-files.json');
let known = new Map();                                       // id -> { path, when }
const idOf = p => crypto.createHash('sha256').update(path.resolve(p).toLowerCase()).digest('hex').slice(0, 24);
function loadKnown() { try { known = new Map(Object.entries(JSON.parse(fs.readFileSync(STORE(), 'utf8')))); } catch (e) { known = new Map(); } }
function saveKnown() {
  const list = [...known.entries()].sort((a, b) => b[1].when - a[1].when).slice(0, 200);
  known = new Map(list);
  try { fs.writeFileSync(STORE(), JSON.stringify(Object.fromEntries(list))); } catch (e) { /* not critical */ }
}
function remember(p) { const id = idOf(p); known.set(id, { path: path.resolve(p), when: Date.now() }); saveKnown(); return id; }
const isPdfPath = p => typeof p === 'string' && /\.pdf$/i.test(p) && path.isAbsolute(p);
const isPdfBytes = b => b && b.byteLength > 5 && Buffer.from(b, 0, Math.min(1024, b.byteLength)).includes('%PDF-');

/* ---------- app look and settings ---------- */
const SHELL = path.join(SITE, 'app');
const SKIN_CSS = (() => { let c = null; return () => c || (c = fs.readFileSync(path.join(SHELL, 'skin.css'), 'utf8')); })();   // the app look for website pages
const SKIN_JS = (() => { let c = null; return () => c || (c = fs.readFileSync(path.join(SHELL, 'skin.js'), 'utf8')); })();
const CALM = '*,*::before,*::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}';
const PREFS = () => path.join(app.getPath('userData'), 'app-settings.json');
const ZOOMS = [1, 1.1, 1.25], MOTIONS = ['system', 'reduce'];
let P = { zoom: 1, motion: 'system' };
function loadPrefs() { try { const j = JSON.parse(fs.readFileSync(PREFS(), 'utf8')); if (ZOOMS.includes(j.zoom)) P.zoom = j.zoom; if (MOTIONS.includes(j.motion)) P.motion = j.motion; } catch (e) { /* defaults */ } }

/* ---------- window ---------- */
// Several windows can be open (a tab opened in its own window). Each has its own title bar, side bar and page, kept together in one object.
const wins = new Set(); let last = null;                     // every open window; the one used last
const alive = () => { if (last && wins.has(last)) return last; last = [...wins].pop() || null; return last; };
const byContent = wc => [...wins].find(W => W.content.webContents === wc) || null;
const byView = (k, wc) => [...wins].find(W => W[k].webContents === wc) || null;
const prefs = extra => Object.assign({ contextIsolation: true, sandbox: true, nodeIntegration: false, nodeIntegrationInSubFrames: false,
  nodeIntegrationInWorker: false, webSecurity: true, allowRunningInsecureContent: false, spellcheck: false, devTools: !app.isPackaged, webviewTag: false, safeDialogs: true }, extra);
function layout(W) {
  const { win, topView, dockView, content, full } = W; if (win.isDestroyed()) return;
  const [w, h] = win.getContentSize(), d = full ? 0 : DOCKW, t = full ? 0 : TOPH;
  topView.setBounds({ x: 0, y: 0, width: w, height: t });
  dockView.setBounds({ x: 0, y: t, width: d, height: Math.max(0, h - t) });
  content.setBounds({ x: d, y: t, width: Math.max(0, w - d), height: Math.max(0, h - t) });
}
const AREA = new Map();                                     // which side bar item a page belongs to (tool pages of the PDF workspace are PDF)
const areaOf = u => { try { const p = new URL(u).pathname; if (AREA.has(p)) return AREA.get(p);
  let a = null; const m = /^\/(image|convert|qr|calc|text)(\/|$)/.exec(p); if (m) a = { image: 'pixel' }[m[1]] || m[1];
  else { try { const f = path.join(SITE, path.normalize(p).replace(/^([\\/])+/, ''), p.endsWith('/') ? 'index.html' : ''); if (f.startsWith(SITE) && /class="[^"]*\brapp\b/.test(fs.readFileSync(f, 'utf8').slice(0, 20000))) a = 'studio'; } catch (e) { a = null; } }
  AREA.set(p, a); return a; } catch (e) { return null; } };
const activeOf = u => { try { const p = new URL(u).pathname; return Object.keys(NAV).find(k => NAV[k] === p) || null; } catch (e) { return null; } };
function createWindow(startUrl, o = {}) {
  const wa = require('electron').screen.getPrimaryDisplay().workArea, small = wa.width < 1440 || wa.height < 900;   // never taller or wider than the screen (Windows scaling makes screens smaller than they look)
  const win = new BrowserWindow({
    ...(o.bounds || { width: Math.min(1440, wa.width), height: Math.min(900, wa.height) }), minWidth: 720, minHeight: 520, show: false, backgroundColor: '#f4f6fa', title: 'Dilia PDF',
    titleBarStyle: 'hidden', titleBarOverlay: Object.assign({ height: TOPH }, WINBTN.light),
    icon: path.join(__dirname, 'build', 'icon.png'), webPreferences: prefs({ devTools: false })
  });
  const content = new WebContentsView({ webPreferences: prefs({ preload: path.join(__dirname, 'preload.js') }) });
  const dockView = new WebContentsView({ webPreferences: prefs({ preload: path.join(__dirname, 'shell-preload.js') }) });
  const topView = new WebContentsView({ webPreferences: prefs({ preload: path.join(__dirname, 'shell-preload.js') }) });
  const W = { win, content, dockView, topView, ready: false, full: false, pending: [], take: o.take || null, files: new Set() }; wins.add(W); last = W;
  win.on('focus', () => { last = W; });
  win.contentView.addChildView(content); win.contentView.addChildView(dockView); win.contentView.addChildView(topView);
  win.loadURL('about:blank');
  if (small && !o.bounds) win.maximize();
  layout(W); win.on('resize', () => layout(W));
  let shown = false; const show = () => { if (!shown && !win.isDestroyed()) { shown = true; layout(W); win.show(); } };
  content.webContents.once('did-finish-load', show); content.webContents.once('did-fail-load', show); setTimeout(show, 4000);
  win.on('closed', () => { wins.delete(W); if (last === W) last = null; });
  // Closing the window asks the content page first (a child view is not asked by the window itself), so unsaved changes still get the question.
  let closing = false;
  win.on('close', e => { if (closing || content.webContents.isDestroyed()) return; e.preventDefault(); closing = true; content.webContents.close({ waitForBeforeUnload: true }); });
  content.webContents.once('destroyed', () => { if (!win.isDestroyed()) win.destroy(); });
  const wc = content.webContents, dc = dockView.webContents, tc = topView.webContents;
  const hide = f => { W.full = f; layout(W); };
  wc.on('enter-html-full-screen', () => hide(true)); wc.on('leave-html-full-screen', () => hide(false));
  for (const v of [dc, tc]) { v.on('will-navigate', e => e.preventDefault()); v.setWindowOpenHandler(() => ({ action: 'deny' })); }
  const mark = () => { const id = activeOf(wc.getURL()) || areaOf(wc.getURL()); if (!id) return; for (const v of [dc, tc]) if (!v.isDestroyed()) v.send('dilia-active', id); };
  wc.on('did-navigate', mark); dc.on('did-finish-load', mark); tc.on('did-finish-load', mark);
  wc.on('page-title-updated', (_e, t) => { if (!win.isDestroyed() && t) win.setTitle(t); });   // the window title follows the open page (file name in the PDF workspace)
  wc.on('did-navigate', () => { W.ready = false; W.files.clear(); });   // a new page was loaded: it says when it is ready for files
  wc.on('dom-ready', () => {                                // the app look on website pages (app only: the live site keeps its own), text size and motion
    const site = !/^\/app\//.test(new URL(wc.getURL()).pathname);
    if (site) { wc.insertCSS(SKIN_CSS()).catch(() => {}); wc.executeJavaScript(SKIN_JS(), true).catch(() => {}); }
    if (P.motion === 'reduce') wc.insertCSS(CALM).catch(() => {});
    wc.setZoomFactor(P.zoom);
  });
  wc.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN + '/')) { e.preventDefault(); openOutside(url); } });
  wc.on('will-frame-navigate', e => { if (!(e.url.startsWith(ORIGIN + '/') || e.url === 'about:blank')) e.preventDefault(); });
  wc.on('will-attach-webview', e => e.preventDefault());
  wc.on('will-prevent-unload', e => {                       // the page says there are unsaved changes
    const r = dialog.showMessageBoxSync(win, { type: 'warning', buttons: ['Discard changes', 'Cancel'], defaultId: 1, cancelId: 1, noLink: true,
      title: 'Dilia PDF', message: 'You have unsaved changes.', detail: 'Leaving now loses them. To keep them, choose Cancel and press Ctrl+S.' });
    if (r === 0) e.preventDefault();                         // preventDefault here = ignore the page's objection and close
    else closing = false;                                    // Cancel: the window stays
  });
  let asking = false;                                        // the window crashed or froze: say so and offer a reload, instead of leaving a blank window
  wc.on('render-process-gone', async (_e, d) => {
    if (win.isDestroyed() || asking || d.reason === 'clean-exit') return; asking = true;
    const r = await dialog.showMessageBox(win, { type: 'error', buttons: ['Reload', 'Close'], defaultId: 0, cancelId: 1, noLink: true, title: 'Dilia PDF',
      message: 'The window stopped working.', detail: 'Changes you had not saved are lost. Files you saved are not affected. (' + d.reason + ')' });
    asking = false; if (win.isDestroyed()) return;
    if (r.response === 0) { W.ready = false; wc.reload(); } else win.destroy();
  });
  wc.on('unresponsive', async () => {
    if (win.isDestroyed() || asking) return; asking = true;
    const r = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Wait', 'Reload'], defaultId: 0, cancelId: 0, noLink: true, title: 'Dilia PDF',
      message: 'Dilia PDF is not responding.', detail: 'Wait if a big file is still loading. Reload loses changes you had not saved.' });
    asking = false; if (!win.isDestroyed() && r.response === 1) { W.ready = false; wc.reload(); }
  });
  dc.loadURL(ORIGIN + '/app/dock.html'); tc.loadURL(ORIGIN + '/app/top.html'); wc.loadURL(startUrl);
  return W;
}
function openOutside(url) {
  try { const u = new URL(url); if (u.protocol === 'https:') shell.openExternal(u.href); } catch (e) { /* ignore anything else */ }
}

/* ---------- open files ---------- */
async function send(p, to) {
  if (!isPdfPath(p)) return false;
  let st; try { st = await fsp.stat(p); } catch (e) { return false; }
  if (!st.isFile()) return false;
  const id0 = idOf(p), W = [...wins].find(x => x.files.has(id0)) || to || alive(); if (!W) return false;   // a file that is open already: its own window shows it
  if (st.size > MAXF) { dialog.showMessageBox(W.win, { type: 'info', message: path.basename(p) + ' is over 500 MB, which is too big to open.' }); return true; }
  const data = await fsp.readFile(p), id = remember(p);
  const msg = { id, name: path.basename(p), mod: st.mtimeMs, bytes: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) };
  if (!wins.has(W)) return false;
  if (W.files.has(id0) && W !== to) focus(W);
  if (W.ready) W.content.webContents.send('dilia-open', msg);
  else { W.pending.push(msg); if (!W.content.webContents.getURL().startsWith(START)) W.content.webContents.loadURL(START); }   // from Home or another tool: go to the PDF workspace
  return true;
}
const argPdfs = argv => argv.slice(1).filter(a => !a.startsWith('-') && isPdfPath(path.resolve(a))).map(a => path.resolve(a));
function focus(W) { if (!W) return; if (W.win.isMinimized()) W.win.restore(); W.win.focus(); last = W; }

app.on('second-instance', (_e, argv) => { focus(alive()); argPdfs(argv).forEach(p => send(p)); });

ipcMain.on('dilia-ready', e => {
  const W = byContent(e.sender); if (!W) return;
  W.ready = true; if (W.take) { e.sender.send('dilia-take', W.take); W.take = null; }
  W.pending.splice(0).forEach(m => e.sender.send('dilia-open', m));
});
const fromApp = e => { const W = byContent(e.sender); return W && e.senderFrame === e.sender.mainFrame && e.senderFrame.url.startsWith(ORIGIN + '/') ? W : null; };
/* A tab in its own window: the page asks for a window and gets a one-time word; the two pages then hand the document over directly
   (same origin, BroadcastChannel), and the first one closes its tab only after the second one says that it has the document. */
ipcMain.handle('dilia-new-window', (e, at) => {
  const W = fromApp(e); if (!W || !e.senderFrame.url.startsWith(START) || wins.size >= 12) return null;
  const S = require('electron').screen, b = W.win.isMaximized() || W.win.isFullScreen() ? W.win.getNormalBounds() : W.win.getBounds();
  const pt = at && Number.isFinite(at.x) && Number.isFinite(at.y) ? { x: Math.round(at.x), y: Math.round(at.y) } : null;
  const wa = S.getDisplayNearestPoint(pt || { x: b.x + 40, y: b.y + 40 }).workArea, width = Math.min(b.width, wa.width), height = Math.min(b.height, wa.height);
  const fit = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, v)));
  const x = fit(pt ? pt.x - 200 : b.x + 40, wa.x, wa.x + wa.width - width), y = fit(pt ? pt.y - 26 : b.y + 40, wa.y, wa.y + wa.height - height);
  const take = crypto.randomBytes(16).toString('hex'); createWindow(START, { bounds: { x, y, width, height }, take });
  return take;
});
ipcMain.on('dilia-files', (e, ids) => { const W = fromApp(e); if (W && Array.isArray(ids)) W.files = new Set(ids.filter(x => typeof x === 'string').slice(0, 200)); });   // which known files this window has open
ipcMain.on('dilia-go', (e, id) => {                          // side bar: only fixed targets, only from the side bar page
  const W = byView('dockView', e.sender); if (!W || !e.senderFrame.url.startsWith(ORIGIN + '/app/dock.html') || typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(NAV, id)) return;
  if (W.content.webContents.getURL() === ORIGIN + NAV[id]) return;
  W.content.webContents.loadURL(ORIGIN + NAV[id]);
});
ipcMain.on('dilia-search', e => {                           // title bar search: the open page's own search (Ctrl K); Settings has none, so Home opens
  const W = byView('topView', e.sender); if (!W) return;
  const wc = W.content.webContents, key = () => { wc.focus(); wc.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['control'] }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'K', modifiers: ['control'] }); };
  if (wc.getURL() === ORIGIN + NAV.settings) { wc.once('did-finish-load', () => setTimeout(key, 50)); wc.loadURL(ORIGIN + NAV.home); } else key();
});
ipcMain.on('dilia-area', (e, id) => {                      // a kit tool page says which side bar item it belongs to
  const W = fromApp(e); if (!W || !['pixel', 'qr', 'calc', 'text'].includes(id)) return;
  for (const v of [W.dockView, W.topView]) if (!v.webContents.isDestroyed()) v.webContents.send('dilia-active', id);
});
ipcMain.on('dilia-theme', (e, dark) => {                     // the window buttons follow the light or dark theme
  const W = byView('topView', e.sender); if (!W || W.win.isDestroyed()) return;
  try { W.win.setTitleBarOverlay(Object.assign({ height: TOPH }, dark ? WINBTN.dark : WINBTN.light)); } catch (x) { /* not on this system */ }
  W.win.setBackgroundColor(dark ? WINBTN.dark.color : WINBTN.light.color);
});
const fromSettings = e => !!fromApp(e) && e.senderFrame.url === ORIGIN + NAV.settings;
ipcMain.handle('dilia-prefs-get', () => ({ zoom: P.zoom, motion: P.motion, version: app.getVersion() }));
ipcMain.handle('dilia-prefs-set', (e, k, v) => {
  if (!fromSettings(e)) return false;
  if (k === 'zoom' && ZOOMS.includes(v)) P.zoom = v; else if (k === 'motion' && MOTIONS.includes(v)) P.motion = v; else return false;
  try { fs.writeFileSync(PREFS(), JSON.stringify(P)); } catch (x) { /* not critical */ }
  if (k === 'zoom') for (const W of wins) { if (!W.content.webContents.isDestroyed()) W.content.webContents.setZoomFactor(P.zoom); }
  else e.sender.reload();   // motion: other windows follow on their next page, a reload there could lose work
  return true;
});
ipcMain.handle('dilia-open-dialog', async e => {
  const W = fromApp(e); if (!W) return false;
  const r = await dialog.showOpenDialog(W.win, { title: 'Open PDF', properties: ['openFile', 'multiSelections'], filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled) return false;
  for (const p of r.filePaths) await send(p, W);
  return true;
});
async function writeSafe(p, bytes) {                         // write next to the file, then swap, so a failed save never damages it
  const tmp = p + '.dilia-' + crypto.randomBytes(4).toString('hex') + '.tmp';
  await fsp.writeFile(tmp, Buffer.from(bytes));
  try { await fsp.rename(tmp, p); } catch (e) { await fsp.rm(tmp, { force: true }); throw e; }
}
ipcMain.handle('dilia-write', async (e, id, bytes) => {
  if (!fromApp(e) || !(bytes instanceof ArrayBuffer) || !isPdfBytes(bytes)) throw new Error('refused');
  const k = known.get(id); if (!k) throw new Error('unknown file');
  await writeSafe(k.path, bytes); k.when = Date.now(); saveKnown();
  return true;
});
ipcMain.handle('dilia-save-as', async (e, name, bytes) => {
  const W = fromApp(e); if (!W || !(bytes instanceof ArrayBuffer) || !isPdfBytes(bytes)) throw new Error('refused');
  const clean = (String(name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\.pdf$/i, '') || 'document') + '.pdf';
  const r = await dialog.showSaveDialog(W.win, { title: 'Save as', defaultPath: clean, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled || !r.filePath) return null;
  const p = /\.pdf$/i.test(r.filePath) ? r.filePath : r.filePath + '.pdf';
  await writeSafe(p, bytes);
  return { id: remember(p), name: path.basename(p) };
});
ipcMain.handle('dilia-reopen', async (e, id) => {
  const W = fromApp(e); if (!W) return false;
  const k = known.get(id); if (!k) return false;
  return send(k.path, W);
});
ipcMain.handle('dilia-forget', (e, id) => {
  if (!fromApp(e)) return false;
  if (id == null) known.clear(); else known.delete(id);
  saveKnown(); return true;
});
/* ---------- printing (owner issues APP-02..04): the page draws every sheet itself; Windows only gets the finished sheets ---------- */
ipcMain.handle('dilia-printers', async e => {
  if (!fromApp(e)) return [];
  try { return (await e.sender.getPrintersAsync()).map(p => ({ name: String(p.name), label: String(p.displayName || p.name), def: !!p.isDefault })); } catch (err) { return []; }
});
ipcMain.handle('dilia-print', (e, o) => new Promise(res => {
  if (!fromApp(e) || !o || typeof o !== 'object') return res({ ok: false, why: 'refused' });
  const int = (v, lo, hi, d) => { v = Math.round(+v); return Number.isFinite(v) && v >= lo && v <= hi ? v : d; };
  const opt = { silent: !o.system, printBackground: true, copies: Math.min(99, int(o.copies, 1, 100000, 1)), collate: o.collate !== false, color: o.color !== false,
    landscape: !!o.landscape, margins: { marginType: 'none' }, pageSize: { width: int(o.w, 50000, 1300000, 210000), height: int(o.h, 50000, 1300000, 297000) },
    duplexMode: ['simplex', 'longEdge', 'shortEdge'].includes(o.duplex) ? o.duplex : 'simplex' };
  if (!o.system && typeof o.printer === 'string' && o.printer) opt.deviceName = o.printer.slice(0, 300);
  try { e.sender.print(opt, (ok, why) => res({ ok: !!ok, why: ok ? '' : String(why || 'failed') })); } catch (err) { res({ ok: false, why: String(err && err.message || err) }); }
}));
ipcMain.handle('dilia-dropped', async (e, p) => {
  if (!fromApp(e) || !isPdfPath(p)) return null;
  try { if (!(await fsp.stat(p)).isFile()) return null; } catch (x) { return null; }
  return { id: remember(p), name: path.basename(p) };
});

/* ---------- serve the bundled site ---------- */
async function serve(req) {
  let u; try { u = new URL(req.url); } catch (e) { return new Response('Bad request', { status: 400 }); }
  if (u.host !== HOST) return new Response('Not found', { status: 404 });
  let rel = decodeURIComponent(u.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const full = path.normalize(path.join(SITE, rel));
  if (!full.startsWith(SITE + path.sep)) return new Response('Forbidden', { status: 403 });
  try {
    const data = await fsp.readFile(full);
    return new Response(data, { status: 200, headers: Object.assign({ 'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' }, HEADERS) });
  } catch (e) {
    if (/\/$|\.html$/.test(u.pathname) && /^[\w\-./%]*$/.test(u.pathname)) {      // a page that only exists on the website (blog, news): offer it in the browser
      const page = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Dilia</title><link rel="stylesheet" href="/assets/site.css"><link rel="stylesheet" href="/assets/dark.css"><link rel="stylesheet" href="/app/shell.css"><script src="/assets/theme.js"></script></head><body class="appp"><main class="ap"><p class="eyebrow">Online page</p><h1>This page is on the website</h1><p class="lead">It needs the internet, so it opens in your browser.</p><a class="btn" style="margin-left:0;display:inline-block" href="https://getdilia.com' + u.pathname + '">Open in browser</a></main></body></html>';
      return new Response(page, { status: 404, headers: Object.assign({ 'Content-Type': MIME['.html'] }, HEADERS) });
    }
    return new Response('Not found', { status: 404, headers: HEADERS });
  }
}

app.whenReady().then(() => {
  loadKnown(); loadPrefs();
  Menu.setApplicationMenu(null);
  protocol.handle(SCHEME, serve);
  const ses = session.defaultSession;
  ses.setSpellCheckerEnabled(false);                         // otherwise Chromium downloads spelling dictionaries from Google
  try { ses.setSpellCheckerLanguages([]); } catch (e) { /* not on macOS */ }
  ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*', 'ftp://*/*'] }, (_d, cb) => cb({ cancel: true }));   // no network at all
  const allowed = (perm, details) => perm === 'clipboard-sanitized-write' || perm === 'fullscreen' ||
    (perm === 'media' && details && Array.isArray(details.mediaTypes) && details.mediaTypes.length > 0 && details.mediaTypes.every(t => t === 'video'));
  ses.setPermissionRequestHandler((wc, perm, cb, details) => cb(!!byContent(wc) && allowed(perm, details)));
  ses.setPermissionCheckHandler((_wc, perm, origin) => origin === ORIGIN && (perm === 'clipboard-sanitized-write' || perm === 'media' || perm === 'fullscreen'));
  ses.on('will-download', (_e, item) => {              // images, zip and text results from the tools: ask where to save
    item.setSaveDialogOptions({ title: 'Save', defaultPath: path.join(app.getPath('downloads'), item.getFilename()) });
  });
  app.on('web-contents-created', (_e, wc) => {
    wc.on('will-attach-webview', ev => ev.preventDefault());
    wc.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: 'deny' }; });
  });
  const args = argPdfs(process.argv);
  createWindow(args.length ? START : HOME);
  args.forEach(p => send(p));
});
app.on('window-all-closed', () => app.quit());
