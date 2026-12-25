// Dilia PDF desktop app test: drives the real app (main process + page). Windows: node test/app-test.js
// Linux: run as a non-root user under xvfb-run. Dialogs are answered by the test; files go to a temp folder.
const { _electron } = require('playwright-core'); const fs = require('fs'), crypto = require('crypto'), { PDFDocument } = require('pdf-lib');
const path = require('path'), os = require('os');
const APP = path.resolve(__dirname, '..'), D = fs.mkdtempSync(path.join(os.tmpdir(), 'dilia-test-')), F = path.join(D, 'work.pdf'), NET = path.join(D, 'net.json'); const fails = [], errs = [];
fs.copyFileSync(path.join(__dirname, 'fixtures', 'ten.pdf'), path.join(D, 'ten.pdf')); fs.copyFileSync(path.join(__dirname, 'fixtures', 'ten.pdf'), path.join(D, 'drop.pdf'));
const LINUX = process.platform === 'linux';                       // Linux CI/workspace only: Chromium's sandbox needs a non-root user
const ck = (n, c, e) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (e !== undefined && !c ? ' ' + JSON.stringify(e) : '')); if (!c) fails.push(n); };
const h = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const pages = async p => (await PDFDocument.load(fs.readFileSync(p))).getPageCount();
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  fs.copyFileSync(D + '/ten.pdf', F); const before = h(F); 
  let ea = null;
  for (let i = 1; i <= 3 && !ea; i++) {                          // Windows build machines are sometimes slow to start Electron
    try { ea = await _electron.launch({ executablePath: require('electron'), args: [...(LINUX ? ['--no-sandbox'] : []), '--log-net-log=' + NET, APP, F], timeout: 90000 }); }
    catch (e) { console.log('launch attempt ' + i + ' failed: ' + e.message.split('\n')[0]); if (i === 3) throw e; }
  }
  let w = null; for (let i = 0; i < 120 && !w; i++) { w = ea.windows().find(x => x.url().startsWith('dilia://app/pdf-reader/')) || null; if (!w) await sleep(250); }   // the app has a side bar page too; the content page is the one under test
  if (!w) throw new Error('content window not found'); w.on('pageerror', e => errs.push(String(e))); w.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await w.waitForFunction(() => window.__reader && __reader.tabs.length > 0, null, { timeout: 30000 });
  ck('opens at dilia://app/pdf-reader/', w.url() === 'dilia://app/pdf-reader/', w.url());
  ck('file from File Explorer opens as a tab', await w.evaluate(() => __reader.tabs[0].name) === 'work.pdf');
  ck('10 pages', await w.evaluate(() => __reader.tabs[0].n) === 10);
  await sleep(1500);
  ck('pages render (pdf.js worker on dilia://)', await w.evaluate(() => document.querySelectorAll('.rdoc canvas').length) > 0);
  // 1.0.3: owner issues APP-04 (print through Windows), APP-06 (Ctrl+C), APP-08 (Edit button)
  ck('Edit text in the floating tools', await w.evaluate(() => { const b = document.querySelector('.rrail .rdt[data-tool=edit]'); return !!b && b.offsetWidth > 0 && /Edit/.test(b.textContent); }));
  ck('printer list comes from Windows (array)', Array.isArray(await w.evaluate(() => diliaDesktop.printers())));
  await ea.evaluate(async ({ webContents }) => { const wc = webContents.getAllWebContents().find(x => x.getURL().startsWith('dilia://app/pdf-reader/')); globalThis.__po = null; globalThis.__pn = -1;
    wc.print = (o, cb) => { globalThis.__po = o; wc.executeJavaScript("document.querySelectorAll('#rprint img').length").then(n => { globalThis.__pn = n; cb(true, ''); }); }; });
  await w.evaluate(() => document.querySelector('#rPrint').click());
  await w.waitForFunction(() => window.__readerPrint && window.__readerPrint.sheets === 10, null, { timeout: 20000 });
  await w.evaluate(() => { const s = document.querySelector('#rdlg select[name=paper]'); s.value = 'a4'; s.dispatchEvent(new Event('change')); const c = document.querySelector('#rdlg input[name=copies]'); c.value = '2'; c.dispatchEvent(new Event('input')); const d = document.querySelector('#rdlg input[name=duplex]'); d.checked = true; d.dispatchEvent(new Event('change')); });
  await sleep(600); await w.evaluate(() => document.querySelector('#rdlg button[value=ok]').click());
  for (let i = 0; i < 60 && !(await ea.evaluate(() => globalThis.__po)); i++) await sleep(250);
  const po = await ea.evaluate(() => globalThis.__po), pn = await ea.evaluate(() => globalThis.__pn);
  ck('Print goes straight to the chosen Windows printer (no browser dialog)', po && po.silent === true && po.margins && po.margins.marginType === 'none', po);
  ck('Print sends A4, 2 copies, two-sided', po && Math.abs(po.pageSize.width - 210000) < 200 && Math.abs(po.pageSize.height - 297000) < 200 && po.copies === 2 && po.duplexMode === 'longEdge', po);
  ck('Print sends one finished sheet per page (10)', pn === 10, pn);
  ck('print view cleared afterwards', await w.evaluate(() => document.querySelectorAll('#rprint img').length === 0 && !document.body.classList.contains('rprinting')));
  // 1.0.4: print limits (a page cannot ask for hundreds of silent copies)
  await ea.evaluate(() => { globalThis.__po = null; });
  await w.evaluate(() => diliaDesktop.print({ printer: '', system: false, copies: 500, collate: true, color: true, duplex: 'simplex', landscape: false, w: 210000, h: 297000 }));
  const po2 = await ea.evaluate(() => globalThis.__po);
  ck('print: copies are capped at 99', po2 && po2.copies === 99, po2 && po2.copies);
  await w.evaluate(() => { const sp = [...document.querySelectorAll('.rp[data-n="1"] .textLayer span')].find(s => s.textContent.trim().length > 2); const r = document.createRange(); r.selectNodeContents(sp); getSelection().removeAllRanges(); getSelection().addRange(r); document.querySelector('#rview').focus(); window.__sel = sp.textContent.trim(); });
  await ea.evaluate(({ clipboard }) => clipboard.writeText('before'));
  await w.keyboard.press('Control+c'); await sleep(500);
  const clip = await ea.evaluate(({ clipboard }) => clipboard.readText()), want = await w.evaluate(() => window.__sel);
  ck('Ctrl+C copies selected text to the Windows clipboard', clip && clip.includes(want), [clip, want]);
  ck('desktop look: website header hidden', await w.evaluate(() => getComputedStyle(document.querySelector('.nav')).display) === 'none');
  ck('no Node in page', await w.evaluate(() => typeof require === 'undefined' && typeof process === 'undefined'));
  ck('bridge has fixed functions only', await w.evaluate(() => Object.keys(diliaDesktop).sort().join()) === 'dropped,files,forget,newWindow,onOpen,onTake,open,prefs,print,printers,reopen,saveAs,write');
  ck('strict CSP header served', /default-src 'none'.*wasm-unsafe-eval/.test(await w.evaluate(() => fetch(location.href).then(r => r.headers.get('content-security-policy')))));
  ck('network blocked', await w.evaluate(() => fetch('https://example.com').then(() => false, () => true)));
  const st = await w.evaluate(() => fetch('/%2e%2e/%2e%2e/main.js').then(r => r.status, () => 0)); ck('path traversal refused', [0, 403, 404].includes(st), st);
  await w.evaluate(() => { location.href = 'https://example.com'; }); await sleep(800);
  ck('navigation to websites blocked', w.url().startsWith('dilia://app/'), w.url());
  ck('pop-ups blocked', await w.evaluate(() => window.open('https://example.com') === null));
  ck('write refused: unknown file', await w.evaluate(() => diliaDesktop.write('nope', new TextEncoder().encode('%PDF-1.4 x').buffer).then(() => false, () => true)));
  const tid = await w.evaluate(() => __reader.tabs[0].handle.desk);
  ck('write refused: not PDF content', await w.evaluate(id => diliaDesktop.write(id, new TextEncoder().encode('hello').buffer).then(() => false, () => true), tid));
  ck('original untouched so far', h(F) === before);
  // guard worker + qpdf worker run under dilia://
  await w.evaluate(() => __reader.openTool('protect')); await sleep(2500);
  let fr = null; for (let i = 0; i < 40 && !fr; i++) { if (await w.evaluate(() => !!document.querySelector('#rToolBody #fn2'))) fr = w; else await sleep(250); }   // tools run inside the workspace page (not in a frame)
  ck('tool (protect) loads inside the app', !!fr);
  if (fr) {
    await fr.waitForFunction(() => document.querySelector('#fn2') && document.querySelector('#fn2').textContent.length > 0, null, { timeout: 20000 });
    ck('tool page received the open document', await fr.textContent('#fn2') === 'work.pdf', await fr.textContent('#fn2'));
    ck('guard active in tool page', await fr.evaluate(() => !!window.DiliaGuard && PDFLib.PDFDocument.__guarded === true));
    const lab = await fr.textContent('#go'); ck('button says Apply to document', /Apply to document/.test(lab), lab);
    await fr.evaluate(() => { for (const id of ['pw1', 'pw2']) { const i = document.getElementById(id); i.value = 'Desk-Test-123'; i.dispatchEvent(new Event('input', { bubbles: true })); } }); await fr.waitForFunction(() => !document.getElementById('go').disabled, null, { timeout: 60000 }); await fr.evaluate(() => document.getElementById('go').click());
    await w.waitForFunction(() => document.querySelector('#rpw'), null, { timeout: 60000 });
    ck('protected result asks for its password when reopened', true);
    await w.evaluate(() => { document.querySelector('#rpw').value = 'Desk-Test-123'; [...document.querySelectorAll('#rdlg button')].find(b => b.value === 'ok').click(); });
    await w.waitForFunction(() => __reader.T && __reader.T.dirty === true, null, { timeout: 30000 });
    ck('qpdf in worker applied protection, tab unsaved', true);
    const ok = await w.evaluate(() => __reader.saveDoc(__reader.T, false)); await sleep(800);
    ck('Ctrl+S saved over the original file', ok && h(F) !== before);
    const enc = fs.readFileSync(F).toString('latin1'); ck('saved file is the protected PDF', /\/Encrypt/.test(enc));
    ck('no temp file left behind', !fs.readdirSync(D).some(x => x.endsWith('.tmp')));
  }
  // Save As (native dialog answered by the test)
  await ea.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }); }, path.join(D, 'saved-as'));
  const r = await w.evaluate(() => __reader.saveDoc(__reader.T, true)); await sleep(600);
  ck('Save As writes a new PDF and adds .pdf', r && fs.existsSync(path.join(D, 'saved-as.pdf')) && /\/Encrypt/.test(fs.readFileSync(path.join(D, 'saved-as.pdf')).toString('latin1')));
  ck('tab now named after the new file', await w.evaluate(() => __reader.T.name) === 'saved-as.pdf');
  await ea.evaluate(({ app }, p) => app.emit('second-instance', {}, ['Dilia PDF.exe', p]), path.join(D, 'ten.pdf'));
  await w.waitForFunction(() => __reader.tabs.some(t => t.name === 'ten.pdf'), null, { timeout: 10000 }); ck('second double-click opens in the same window', true);
  ck('recent file reopens by id', await w.evaluate(id => diliaDesktop.reopen(id), tid) === true);
  ck('reopen refused for unknown id', await w.evaluate(() => diliaDesktop.reopen('zzzz')) === false);
  await ea.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, path.join(D, 'drop.pdf'));
  await w.evaluate(() => document.querySelector('#rOpen').click());
  await w.waitForFunction(() => __reader.tabs.some(t => t.name === 'drop.pdf'), null, { timeout: 10000 }); ck('Open button uses the Windows dialog', true);
  await sleep(1000); await w.screenshot({ path: process.env.DILIA_SHOT || path.join(D, 'desktop.png') });
  await w.evaluate(() => { __reader.T.dirty = true; });
  await ea.evaluate(({ dialog }) => { globalThis.__asked = 0; dialog.showMessageBoxSync = () => { globalThis.__asked++; return 1; }; });
  await ea.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); await sleep(1200);
  ck('unsaved changes: asks, Cancel keeps the window', await ea.evaluate(() => globalThis.__asked) >= 1 && await ea.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length) === 1);
  const real = errs.filter(e => !/example\.com|status of 404/.test(e)); ck('no console or CSP errors (except the deliberate blocked tests)', !real.length, real.slice(0, 5));
  // 1.0.4: crash recovery. The window is crashed on purpose; the app must say so and reload instead of staying blank.
  await ea.evaluate(({ dialog, webContents, BrowserWindow }) => { globalThis.__crash = 0; dialog.showMessageBox = async () => { globalThis.__crash++; return { response: 0 }; }; const c = webContents.getAllWebContents().find(x => x.getURL().startsWith('dilia://app/pdf-reader/')); globalThis.__cid = c.id; c.forcefullyCrashRenderer(); });
  let back = false;
  for (let i = 0; i < 60 && !back; i++) { await sleep(500); back = await ea.evaluate(({ webContents }) => { const wc = webContents.fromId(globalThis.__cid); return globalThis.__crash >= 1 && !wc.isCrashed() && !wc.isLoading() && wc.getURL().startsWith('dilia://app/pdf-reader/'); }).catch(() => false); }
  ck('crash: the app says so and reloads the window', back);
  await ea.evaluate(({ webContents }) => { globalThis.__unr = 0; const wc = webContents.getAllWebContents().find(x => x.getURL().startsWith('dilia://app/pdf-reader/')); wc.emit('unresponsive'); });
  await sleep(500); ck('freeze: asks Wait or Reload (stays open on Wait)', await ea.evaluate(({ BrowserWindow }) => globalThis.__crash >= 2 && BrowserWindow.getAllWindows().length === 1));
  await ea.evaluate(({ dialog }) => { dialog.showMessageBoxSync = () => 0; });
  await Promise.race([ea.close().catch(() => {}), sleep(5000)]);
  try { ea.process().kill('SIGKILL'); } catch (e) {}
  const net = (fs.readFileSync(NET, 'utf8').match(/https?:\/\/[^"\s]+/g) || []).filter(u => !/example\.com/.test(u));
  ck('no network requests from the app (net log)', !net.length, [...new Set(net)].slice(0, 5));
  console.log('FAILS', fails); process.exit(fails.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e.message); console.log('ERRS', JSON.stringify(errs.slice(0, 8))); console.log('FAILS', fails); process.exit(2); });
