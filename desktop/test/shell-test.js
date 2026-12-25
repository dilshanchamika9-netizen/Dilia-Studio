// Dilia app shell test: side bar, Home, Settings, theme, pages that are only on the website. Drives the real app.
// Windows: node test/shell-test.js   Linux: run as a non-root user under xvfb-run.
const { _electron } = require('playwright-core'); const fs = require('fs'), path = require('path'), os = require('os');
const APP = path.resolve(__dirname, '..'), D = fs.mkdtempSync(path.join(os.tmpdir(), 'dilia-shell-')), LINUX = process.platform === 'linux';
fs.copyFileSync(path.join(__dirname, 'fixtures', 'ten.pdf'), path.join(D, 'ten.pdf'));
const fails = [], errs = [];
const ck = (n, c, e) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (e !== undefined && !c ? ' ' + JSON.stringify(e) : '')); if (!c) fails.push(n); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let ea = null;
  for (let i = 1; i <= 3 && !ea; i++) {
    try { ea = await _electron.launch({ executablePath: require('electron'), args: [...(LINUX ? ['--no-sandbox'] : []), '--user-data-dir=' + path.join(D, 'profile'), APP], timeout: 90000 }); }
    catch (e) { console.log('launch attempt ' + i + ' failed: ' + e.message.split('\n')[0]); if (i === 3) throw e; }
  }
  const find = async (re, ms = 20000) => { for (let t = 0; t < ms / 250; t++) { const w = ea.windows().find(x => re.test(x.url())); if (w) return w; await sleep(250); } return null; };
  const content = async () => ea.windows().find(x => /^dilia:\/\/app\/(?!app\/(dock|top)\.html)/.test(x.url()));
  const dock = await find(/\/app\/dock\.html$/); let w = await find(/\/app\/home\.html$/);
  if (dock) await dock.waitForSelector('#dock button[data-go=settings]', { timeout: 20000 }).catch(() => {});   // the page address is known before its content is
  if (w) await w.waitForSelector('#q', { timeout: 20000 }).catch(() => {});
  ck('opens on Home (no file given)', !!w);
  ck('side bar page is there', !!dock);
  for (const p of [w, dock]) p && p.on('pageerror', e => errs.push(String(e)));
  const names = await dock.evaluate(() => [...document.querySelectorAll('#dock button')].map(b => b.textContent.trim()));
  ck('side bar has Home, PDF, Image, Convert, QR, Calc, Text, Settings', names.join() === 'Home,PDF,Image,Convert,QR,Calc,Text,Settings', names);
  ck('Home is marked as the open page', await dock.evaluate(() => document.querySelector('#dock button[data-go=home]').getAttribute('aria-current')) === 'page');
  const bounds = await ea.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows()[0]; return b.contentView.children.map(c => c.getBounds()); });
  ck('title bar 52 px across the top, side bar 88 px, content fills the rest', bounds.length === 3 && bounds.some(b => b.x === 0 && b.y === 0 && b.height === 52 && b.width > 600) && bounds.some(b => b.x === 0 && b.y === 52 && b.width === 88) && bounds.some(b => b.x === 88 && b.y === 52 && b.width > 500), bounds);
  const top = await find(/\/app\/top\.html$/); if (top) { await top.waitForSelector('#search', { timeout: 20000 }).catch(() => {}); top.on('pageerror', e => errs.push(String(e))); }
  ck('title bar page is there with search and the offline badge', !!top && await top.evaluate(() => !!document.querySelector('#search') && /Offline/.test(document.querySelector('.off').textContent)));
  ck('title bar names the open area (Home)', !!top && await top.evaluate(() => document.getElementById('area').textContent) === 'Home');
  ck('title bar: theme and search buttons are clickable (not inside the drag area, which swallows clicks on Windows)', !!top && await top.evaluate(() => ['themebtn', 'search'].every(id => getComputedStyle(document.getElementById(id)).webkitAppRegion === 'no-drag')));
  ck('window buttons drawn by Windows on the title bar (no window frame)', await ea.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows()[0]; return typeof b.setTitleBarOverlay === 'function'; }));
  await top.click('#search'); await sleep(500);
  ck('title bar search opens Home search (Ctrl K)', await w.evaluate(() => document.activeElement && document.activeElement.id) === 'q');
  ck('network blocked on Home', await w.evaluate(() => fetch('https://example.com').then(() => false, () => true)));
  ck('Home search finds tools', await (async () => { await w.fill('#q', 'compress'); await sleep(400); return (await w.evaluate(() => document.querySelectorAll('#plist .pr').length)) > 0; })());
  // side bar navigation
  for (const [id, url] of [['studio', '/pdf-reader/'], ['pixel', '/image/'], ['convert', '/convert/'], ['qr', '/qr/'], ['calc', '/calc/'], ['text', '/text/']]) {
    await dock.click('#dock button[data-go=' + id + ']'); await sleep(1500);
    const c = await content(); ck('side bar ' + id + ' opens ' + url, !!c && c.url() === 'dilia://app' + url, c && c.url());
    ck(id + ' marked as the open page', await dock.evaluate(i => document.querySelector('#dock button[data-go=' + i + ']').getAttribute('aria-current'), id) === 'page');
    if (id !== 'studio' && c) ck(id + ': website header and footer hidden in the app', await c.evaluate(() => [...document.querySelectorAll('.nav, body>footer')].every(e => getComputedStyle(e).display === 'none')));
  }
  // Convert has the same toolkit screen as the other tabs (1.1.7)
  { await dock.click('#dock button[data-go=convert]'); await sleep(2500); const c = await content();
    const v = await c.evaluate(() => ({ h: document.querySelector('.twhome h1').textContent, rail: document.querySelectorAll('.twfrail .twft').length, tiles: document.querySelectorAll('.twgal .twt').length, keys: document.querySelectorAll('.twgal kbd').length, old: getComputedStyle(document.querySelector('.lib-hero')).display, links: [...document.querySelectorAll('.twgal .twt, .twfrail a')].every(x => x.href.startsWith('dilia://app/')), side: document.documentElement.scrollWidth <= innerWidth }));
    ck('Convert: same toolkit screen (title, floating tools, cards with numbers), website heading gone', v.h === 'Convert toolkit' && v.rail === 9 && v.tiles >= 30 && v.keys === 9 && v.old === 'none' && v.links && v.side, v);
    ck('Convert: the filter shows one group', await c.evaluate(() => { const b = [...document.querySelectorAll('.twfil button')].find(x => x.textContent === 'To PDF'); b.click(); const s = [...document.querySelectorAll('.twgal .twt')].filter(x => x.offsetParent).length; document.querySelector('.twfall').click(); return s === 4 && [...document.querySelectorAll('.twgal .twt')].filter(x => x.offsetParent).length >= 30; }));
    await c.keyboard.press('1'); await sleep(3000); ck('Convert: key 1 opens PDF to Word', /pdf-to-word/.test((await content()).url()), (await content()).url()); }
  // a page that only exists on the website
  w = await content(); await w.evaluate(() => { location.href = '/blog/'; }); await sleep(1200); w = await content();
  ck('website-only page explains itself (no blank page)', !!w && /This page is on the website/.test(await w.textContent('h1')), w && w.url());
  // Settings and theme
  await dock.click('#dock button[data-go=settings]'); await sleep(1200); w = await content();
  ck('Settings opens', !!w && /settings\.html$/.test(w.url()));
  ck('Theme: System is selected by default', await w.evaluate(() => document.querySelector('[data-theme-pick=system]').getAttribute('aria-checked')) === 'true');
  await w.click('[data-theme-pick=dark]'); await sleep(600);
  ck('Dark: page is dark', await w.evaluate(() => document.documentElement.dataset.theme) === 'dark');
  ck('Dark: side bar follows', await dock.evaluate(() => document.documentElement.dataset.theme) === 'dark');
  await w.click('[data-theme-pick=light]'); await sleep(600);
  ck('Light: page and side bar are light', await w.evaluate(() => document.documentElement.dataset.theme) === undefined && await dock.evaluate(() => document.documentElement.dataset.theme) === undefined);
  await w.click('[data-theme-pick=system]'); await sleep(600);
  ck('System: saved choice removed (follows Windows)', await w.evaluate(() => localStorage.getItem('dilia-theme')) === null);
  await w.selectOption('#zoom', '1.25'); await sleep(500);
  ck('Text size Larger enlarges the app', Math.abs(await ea.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children[0].webContents.getZoomFactor()) - 1.25) < 0.01);
  await w.selectOption('#zoom', '1'); await sleep(500);
  ck('Text size Default restores it', Math.abs(await ea.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children[0].webContents.getZoomFactor()) - 1) < 0.01);
  await w.selectOption('#motion', 'reduce'); await sleep(1500); w = await content();
  ck('Motion Reduced is kept', await w.evaluate(() => window.diliaDesktop.prefs.get()).then(p => p.motion === 'reduce'));
  ck('a page cannot change settings (only the Settings page)', await (async () => { await dock.click('#dock button[data-go=home]'); await sleep(1200); const h = await content(); return (await h.evaluate(() => window.diliaDesktop.prefs.set('zoom', 1.1))) === false; })());
  await dock.click('#dock button[data-go=settings]'); await sleep(1200); w = await content();
  await w.selectOption('#motion', 'system'); await sleep(1500); w = await content();
  ck('About shows the app version', await w.evaluate(async () => { document.querySelector('[data-sec=about]').click(); await new Promise(r => setTimeout(r, 300)); return /^\d+\.\d+\.\d+/.test(document.getElementById('ver').textContent); }));
  // a PDF opened from Home / Explorer goes to the PDF workspace
  await dock.click('#dock button[data-go=home]'); await sleep(1200);
  await ea.evaluate(({ app }, p) => app.emit('second-instance', {}, ['Dilia PDF.exe', p]), path.join(D, 'ten.pdf'));
  const r = await find(/\/pdf-reader\//); ck('opening a PDF from Home goes to the PDF workspace', !!r);
  if (r) { await r.waitForFunction(() => __reader.tabs.some(t => t.name === 'ten.pdf'), null, { timeout: 30000 }).catch(() => {}); await sleep(500); const ti = await ea.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle()); ck('window title follows the open file', /ten\.pdf - Dilia PDF/.test(ti), ti); }
  if (r) { await r.waitForFunction(() => window.__reader && __reader.tabs.some(t => t.name === 'ten.pdf'), null, { timeout: 30000 }).then(() => ck('the PDF is open in a tab', true), () => ck('the PDF is open in a tab', false)); }
  // the app look in the PDF workspace (v2 mockup): file name with pages, size and saved state; Save; floating tools; page strip
  if (r) {
    await sleep(800);
    ck('app look applied to website pages (app only)', await r.evaluate(() => document.documentElement.classList.contains('dapp')));
    const head = await r.evaluate(() => { const t = document.querySelector('.rtab[aria-selected=true]'); return t ? [t.querySelector('.rtn').textContent, (t.querySelector('.umeta') || {}).textContent || '', !!t.querySelector('.rtx'), getComputedStyle(document.querySelector('.udoc')).display] : null; });
    ck('one place for the file: the tab shows name, pages, size, saved state and a close button; no separate title', !!head && head[0] === 'ten' && /10 pages/.test(head[1]) && /KB/.test(head[1]) && /Saved/.test(head[1]) && head[2] && head[3] === 'none', head);
    await r.evaluate(async () => { const b = Uint8Array.from(atob('JVBERi0xLjQKMSAwIG9iajw8L1R5cGUvQ2F0YWxvZy9QYWdlcyAyIDAgUj4+ZW5kb2JqCjIgMCBvYmo8PC9UeXBlL1BhZ2VzL0tpZHNbMyAwIFJdL0NvdW50IDE+PmVuZG9iagozIDAgb2JqPDwvVHlwZS9QYWdlL1BhcmVudCAyIDAgUi9NZWRpYUJveFswIDAgMjAwIDIwMF0+PmVuZG9iagp0cmFpbGVyPDwvUm9vdCAxIDAgUi9TaXplIDQ+PgolJUVPRgo='), c => c.charCodeAt(0)); const p = document.getElementById('rpick'); for (let i = 0; i < 2; i++) { const dt = new DataTransfer(); dt.items.add(new File([b], 'Twice.pdf', { type: 'application/pdf', lastModified: 1700000000000 })); p.files = dt.files; p.dispatchEvent(new Event('change')); } await new Promise(x => setTimeout(x, 3500)); });
    ck('the same file arriving twice at once opens one tab', await r.evaluate(() => __reader.tabs.filter(t => t.name === 'Twice.pdf').length) === 1);
    await r.evaluate(() => { const t = __reader.tabs.find(x => x.name === 'Twice.pdf'); if (t && t.tabEl) t.tabEl.querySelector('.rtx').click(); }); await sleep(800);
    await r.evaluate(() => { const t = __reader.tabs.find(x => x.name === 'ten.pdf'); if (t && t.tabEl) t.tabEl.click(); }); await sleep(800);
    ck('Save is the main button', await r.evaluate(() => { const g = document.getElementById('rGo'); return !!g && getComputedStyle(g).display !== 'none' && /Save/.test(g.textContent); }));
    // print dialog (owner video 16 Dec 2026): the dialog must never scroll, so the preview and the buttons stay in view after any click
    await r.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => (x.getAttribute('aria-label') || x.title || '') === 'Print'); if (b) b.click(); }); await sleep(3000);
    const pd = await r.evaluate(async () => { const d = document.querySelector('.rdlg.rpd'); if (!d) return null; const sl = d.querySelector('.rpset'), out = { still: d.scrollHeight <= d.clientHeight + 1 }; for (const t of ['Landscape', 'Portrait', 'Actual size', 'Fit']) { const l = [...d.querySelectorAll('label.rchk')].find(x => x.textContent.trim() === t); if (l) l.click(); await new Promise(z => setTimeout(z, 500)); } sl.scrollTop = sl.scrollHeight; d.querySelector('.rrange').focus(); await new Promise(z => setTimeout(z, 300)); out.top = d.scrollTop; out.preview = d.querySelector('canvas').getBoundingClientRect().top >= d.getBoundingClientRect().top; out.ok = !!d.querySelector('button[value=ok]'); d.querySelector('button[value=no]').click(); return out; });
    ck('print dialog: the dialog itself cannot scroll; the preview stays in view after clicks and scrolling', !!pd && pd.still && pd.top === 0 && pd.preview && pd.ok, pd);
    await sleep(500);
    ck('tools float over the page (palette)', await r.evaluate(() => getComputedStyle(document.querySelector('.rrail')).position === 'absolute'));
    ck('page strip is a slim column on the right, full height; none along the bottom', await r.evaluate(() => { const s = document.getElementById('rside'), b = s.getBoundingClientRect(); return document.getElementById('rd').dataset.upanel === 'pages' && b.height > b.width * 3 && b.width < 200 && b.right > innerWidth - 40 && b.height > innerHeight * 0.6; }));
    ck('the » button hides the strip and the page gets the room back', await r.evaluate(async () => { const w0 = document.getElementById('rview').getBoundingClientRect().width; document.querySelector('.ucol').click(); await new Promise(x => setTimeout(x, 500)); const hid = getComputedStyle(document.getElementById('rside')).display === 'none', w1 = document.getElementById('rview').getBoundingClientRect().width; document.getElementById('rSide').click(); await new Promise(x => setTimeout(x, 500)); return hid && w1 > w0 + 100 && getComputedStyle(document.getElementById('rside')).display !== 'none'; }));
    ck('opens at Actual size', await r.evaluate(() => String(__reader.T.zoom) === '1' && document.getElementById('rZoom').value === '1'));
    ck('title bar names the open area (PDF)', await top.evaluate(() => document.getElementById('area').textContent) === 'PDF');
    await top.click('#search'); await sleep(500);
    ck('title bar search opens the workspace search', await r.evaluate(() => document.activeElement && document.activeElement.id) === 'rCmd');
    await r.keyboard.press('Escape'); await sleep(300);
    // print screen (v2 mockup): preview on the left, settings on the right, page row under the preview, "Print N pages"
    await r.evaluate(() => document.getElementById('rPrint').click()); await r.waitForSelector('#rdlg[open] canvas', { timeout: 20000 }).catch(() => {}); await sleep(1500);
    const pr = await r.evaluate(() => { const d = document.getElementById('rdlg'), p = d.querySelector('.rppv').getBoundingClientRect(), st = d.querySelector('.rpset').getBoundingClientRect(), c = d.querySelector('.rpbox canvas'), ok = d.querySelector('button[value=ok]'); return { open: d.open, prevLeft: p.left < st.left && p.width > 300, setW: Math.round(st.width), canvas: !!c && c.width > 50, row: d.querySelectorAll('.upg button').length, lit: d.querySelectorAll('.upg button[aria-pressed=true]').length, label: ok && ok.textContent, mag: ok && getComputedStyle(ok).backgroundColor }; });
    ck('print screen: big preview left, settings right, page row, Print N pages', pr.open && pr.prevLeft && pr.setW >= 340 && pr.canvas && pr.row === 10 && pr.lit === 10 && pr.label === 'Print 10 pages', pr);
    await r.evaluate(() => { document.querySelector('.upg button[data-n="3"]').click(); document.querySelector('.upg button[data-n="5"]').click(); }); await sleep(1200);
    const pr2 = await r.evaluate(() => ({ range: document.querySelector('#rdlg .rrange').value, label: document.querySelector('#rdlg button[value=ok]').textContent, sheets: window.__readerPrint && window.__readerPrint.sheets, lit: document.querySelectorAll('.upg button[aria-pressed=true]').length }));
    ck('clicking pages skips them: range, button text and sheets follow', pr2.range === '1,2,4,6,7,8,9,10' && pr2.label === 'Print 8 pages' && pr2.sheets === 8 && pr2.lit === 8, pr2);
    await r.evaluate(() => document.querySelector('#rdlg button[value=no]').click()); await sleep(600);
    ck('print screen closes with Cancel', await r.evaluate(() => !document.getElementById('rdlg').open));
    // a settings-only tool opens on the right with the page still visible; a page tool takes the centre
    await r.evaluate(() => __reader.openTool('compress')); await r.waitForSelector('#rToolBody #go', { timeout: 30000 }).catch(() => {}); await sleep(1500);
    const cp = await r.evaluate(() => { const v = document.getElementById('rview').getBoundingClientRect(), t = document.querySelector('.rtool').getBoundingClientRect(), g = document.querySelector('#rToolBody #go'); return { insp: document.getElementById('rd').classList.contains('uinsp'), view: v.width, viewR: Math.round(v.right), toolX: t.x, toolW: t.width, go: !!g && getComputedStyle(g).display !== 'none', card: !!document.querySelector('.ucard'), seg: document.querySelectorAll('.radios .radio:not([data-for])').length, save: getComputedStyle(document.querySelector('.usave')).display !== 'none' }; });
    ck('Compress opens in the right-hand panel, page still visible', cp.insp && cp.view > 300 && cp.toolW <= 380 && cp.viewR <= cp.toolX + 2, cp);
    ck('Compress: Light / Medium / Strong, size card, Apply in the panel, Save on top', cp.seg === 3 && cp.card && cp.go && cp.save, cp);
    await r.evaluate(() => __reader.openTool('watermark')); await sleep(3500);
    ck('a page tool (Watermark) uses the centre area', await r.evaluate(() => !document.getElementById('rd').classList.contains('uinsp') && document.querySelector('.rtool').getBoundingClientRect().width > 600));
    await r.evaluate(() => { const b = document.getElementById('rToolBack'); if (b) b.click(); }); await sleep(1200);
  }
  // unsaved changes: leaving the PDF workspace through the side bar asks first
  if (r) {
    await r.evaluate(() => { __reader.T.dirty = true; });
    await ea.evaluate(({ dialog }) => { globalThis.__asked = 0; dialog.showMessageBoxSync = () => { globalThis.__asked++; return 1; }; });
    await dock.click('#dock button[data-go=home]'); await sleep(1500);
    ck('unsaved changes: side bar asks, Cancel keeps the PDF open', await ea.evaluate(() => globalThis.__asked) >= 1 && /pdf-reader/.test((await content()).url()));
  }
  // Home: Continue lists the PDF that was opened
  if (r) {
    await r.evaluate(() => { __reader.tabs.forEach(t => { t.dirty = false; }); });
    await dock.click('#dock button[data-go=home]'); await sleep(1500); const h = await content();
    ck('Home: Continue lists the PDF you opened', !!h && /home\.html$/.test(h.url()) && await h.evaluate(() => [...document.querySelectorAll('#cont button b')].some(b => b.textContent === 'ten.pdf')));
  }
  // tools one after another (as clicks do): each opens; leaving Rename by text (it holds added files) asks first, Leave switches
  {
    await ea.evaluate(({ app }, p) => app.emit('second-instance', {}, ['Dilia PDF.exe', p]), path.join(D, 'ten.pdf'));
    const s = await find(/\/pdf-reader\//); if (s) await s.waitForFunction(() => window.__reader && __reader.T, null, { timeout: 30000 }).catch(() => {});
    const open = async (id, sl) => { await s.evaluate(i => { setTimeout(() => __reader.openTool(i), 0); }, id); for (let k = 0; k < 40; k++) { await sleep(250); if ((await s.evaluate(() => __reader.toolSrc)).includes('/' + sl + '/') || (await s.evaluate(() => document.getElementById('rdlg').open))) break; } };
    const slug = id => s.evaluate(i => (window.DILIA_TOOLS || []).flatMap(([, l]) => l).find(t => t.id === i).slug, id);
    const opened = [];
    for (const id of ['compress', 'protect', 'unlock', 'ocr', 'linearize', 'repair', 'meta', 'resize', 'watermark', 'number', 'pdf2img', 'nup', 'flip']) {
      const sl = await slug(id); await open(id, sl); await sleep(300);
      if ((await s.evaluate(() => __reader.toolSrc)).includes('/' + sl + '/')) opened.push(id);
    }
    ck('13 tools opened one after another', opened.length === 13, opened);
    await open('rename', 'rename-pdf-files'); await sleep(800);
    await s.evaluate(() => { setTimeout(() => __reader.openTool('resize'), 0); }); await sleep(1200);
    const asked = await s.evaluate(() => { const d = document.getElementById('rdlg'); return d.open && /Leave Rename by text/.test(d.textContent); });
    if (asked) await s.evaluate(() => [...document.querySelectorAll('#rdlg button')].find(b => /Leave/.test(b.textContent)).click());
    await sleep(2500);
    ck('leaving Rename by text asks first; Leave opens the next tool', asked && (await s.evaluate(() => __reader.toolSrc)).includes('/resize-pdf-pages/'));
    ck('the app is still open', !!(await content()));
  }
  // Image screen (v2 mockup): a photo tool shows the big preview, the strip, the size gauge and format buttons; after saving, the real before/after
  {
    const fx = path.join(D, 'photo.png'); fs.copyFileSync(path.join(APP, 'build', 'icon.png'), fx);
    await ea.evaluate(({ session }, pre) => { session.defaultSession.on('will-download', (_e, item) => { item.setSavePath(pre + Date.now() + '-' + item.getFilename()); }); }, path.join(D, 'dl-'));   // no Save dialog in the test
    await ea.evaluate(({ dialog }) => { dialog.showMessageBoxSync = () => 0; });   // leaving the PDF workspace: discard
    let c = await content(); await c.evaluate(() => { location.href = '/compress-image-to-size/'; }); await sleep(3000); c = await content();
    await c.waitForSelector('input#pick', { state: 'attached', timeout: 20000 }).catch(() => {});
    await (await c.$('input#pick')).setInputFiles([fx, fx]); await sleep(2500);
    ck('Image tool page marks Image in the side bar and title bar', await dock.evaluate(() => document.querySelector('#dock button[data-go=pixel]').getAttribute('aria-current')) === 'page' && await top.evaluate(() => document.getElementById('area').textContent) === 'Image');
    const im = await c.evaluate(() => ({ uimg: document.documentElement.classList.contains('uimg'), stage: !!document.querySelector('.ustage img'), strip: document.querySelectorAll('#grid .card.pix').length, add: !!document.querySelector('#grid .uadd'), gauge: !!document.querySelector('.ugauge'), fmt: document.querySelectorAll('#outFmt + .uchips button').length, eye: (document.querySelector('.ueye') || {}).textContent }));
    ck('Image: big preview, photo strip with +, size gauge, format buttons', im.uimg && im.stage && im.strip === 2 && im.add && im.gauge && im.fmt >= 2 && /2 photos/.test(im.eye), im);
    await c.click('.ugauge + .uchips button[data-v="500"]'); await sleep(300);
    ck('size buttons set the tool\'s size (500 KB)', await c.evaluate(() => document.getElementById('tgt').value) === '500');
    await c.click('#outFmt + .uchips button[data-v="jpg"]'); await sleep(300);
    ck('format buttons set the tool\'s format (JPG)', await c.evaluate(() => document.getElementById('outFmt').value) === 'jpg');
    await c.click('.side #go'); await sleep(4000);
    const after = await c.evaluate(() => ({ split: !!document.querySelector('.ustage .pxcmp .clip'), chips: [...document.querySelectorAll('.ustage .uchip')].map(e => e.textContent), modal: !!document.querySelector('body > .pxmodal'), rows: (document.querySelector('.side .urows') || {}).textContent }));
    ck('after saving: before/after split in the preview, no pop-up left open', after.split && after.chips.length === 2 && /Before/.test(after.chips[0]) && /After/.test(after.chips[1]) && !after.modal, after);
    ck('after saving: totals before and after', /Total before\s*\S/.test(after.rows) && !/Total after-/.test(after.rows.replace(/\s/g, '')), after.rows);
  }
  // QR inside the tool hub (several tools open at once): the Dilia design comes by default
  {
    let c = await content(); await c.evaluate(() => { location.href = '/qr/'; }); await sleep(3000); c = await content();
    await c.waitForFunction(() => window.__tws, null, { timeout: 20000 }).catch(() => {});
    await c.evaluate(() => window.__tws.activate('qrurl')); await c.waitForSelector('.twpane[data-tool=qrurl] #qfields input', { state: 'attached', timeout: 20000 }); await sleep(800);
    await c.fill('.twpane[data-tool=qrurl] #qfields input', 'https://getdilia.com'); await sleep(2000);
    const hq = await c.evaluate(async () => { const P = document.querySelector('.twpane[data-tool=qrurl]'), im = P.querySelector('#qprev img'), t = im ? await (await fetch(im.src)).text() : ''; return { style: !!P.querySelector('.ustyle'), logo: /<image /.test(t), grad: /linearGradient/.test(t), stat: (P.querySelector('#qstat') || {}).textContent }; });
    ck('QR in the hub: styled screen, gradient and Dilia logo by default, code scans', hq.style && hq.logo && hq.grad && /passed/i.test(hq.stat || ''), hq);
  }
  // title bar search = the one search: opens right under it and finds every tool (Calc, Text ...), not only PDF ones
  {
    let c = await content(); await c.evaluate(() => { location.href = '/pdf-reader/'; }); await sleep(3000); c = await content();
    const top = ea.windows().find(w => /\/app\/top\.html/.test(w.url()));
    await top.click('#search'); await sleep(700); await c.keyboard.type('gratu', { delay: 50 }); await sleep(600);
    const g = await c.evaluate(() => { const b = document.querySelector('.rcmd').getBoundingClientRect(); return { items: [...document.querySelectorAll('.rcmdi')].map(x => x.textContent), left: Math.round(b.left + b.width / 2), vw: innerWidth }; });
    ck('title bar search finds a Calc tool from the PDF page, centred under the title bar box', g.items.some(t => /gratuity/i.test(t)) && Math.abs(g.left - (g.vw / 2 - 44)) < 6, g);
    await c.keyboard.press('Escape'); await sleep(300);
  }
  // theme switch in the title bar changes every page, like the website
  {
    const top = ea.windows().find(w => /\/app\/top\.html/.test(w.url())); const c = await content();
    const before = await c.evaluate(() => document.documentElement.dataset.theme === 'dark');
    await top.click('#themebtn'); await sleep(900);
    const after = await c.evaluate(() => document.documentElement.dataset.theme === 'dark'), topDark = await top.evaluate(() => document.documentElement.dataset.theme === 'dark');
    ck('title bar theme switch flips the page and the bar', before !== after && topDark === after, { before, after, topDark });
    await top.click('#themebtn'); await sleep(900);
    ck('title bar theme switch flips back', await c.evaluate(() => document.documentElement.dataset.theme === 'dark') === before);
  }
  // Image workspace: several tools stay open; a photo follows you; "Apply and add a next step" carries results on; one download at the end
  {
    let c = await content(); await c.evaluate(() => { location.href = '/image/'; }); await sleep(3000); c = await content();
    await c.waitForFunction(() => window.__tws, null, { timeout: 20000 }).catch(() => {});
    await c.evaluate(() => window.__tws.activate('pxresize')); await c.waitForSelector('.twpane[data-tool=pxresize] input[type=file]', { state: 'attached', timeout: 20000 }); await sleep(600);
    await (await c.$('.twpane[data-tool=pxresize] input[type=file]')).setInputFiles(path.join(D, 'photo.png')); await c.waitForSelector('.twpane[data-tool=pxresize] .card.pix', { timeout: 20000 }); await sleep(800);
    await c.evaluate(() => window.__tws.activate('pxcompress')); await c.waitForSelector('.twpane[data-tool=pxcompress] .card.pix', { state: 'attached', timeout: 20000 }); await sleep(1200);
    const sw = await c.evaluate(() => { const p = document.querySelector('.twpane[data-tool=pxcompress]'), r = p.getBoundingClientRect(); return { cards: p.querySelectorAll('.card.pix').length, tall: r.height > 300 && r.width > 300, notInside: !p.parentElement.closest('.twpane') }; });
    ck('image tools: the photo follows you to the next tool and the tool shows (no blank page)', sw.cards === 1 && sw.tall && sw.notInside, sw);
    await c.evaluate(() => window.__tws.activate('pxresize')); await sleep(600);
    await c.click('.ustepbtn'); await c.waitForSelector('.unext', { timeout: 30000 }).catch(() => {});
    const st1 = await c.evaluate(() => ({ steps: window.__tws.chain.steps.map(x => x.name), next: !!document.querySelector('.unext'), bar: (document.querySelector('.usteps') || {}).textContent || '' }));
    ck('steps: "Apply and add a next step" keeps the result and offers the next tool', st1.steps.join() === 'Resize image' && st1.next && /Resize image/.test(st1.bar), st1);
    await c.evaluate(() => window.__tws.activate('pxcompress')); await sleep(1500);
    const st2 = await c.evaluate(() => { const p = document.querySelector('.twpane[data-tool=pxcompress]'); return { cards: p.querySelectorAll('.card.pix').length, bar: (document.querySelector('.usteps') || {}).textContent || '', tall: p.getBoundingClientRect().height > 300 }; });
    ck('steps: the next tool starts from the carried result and shows Your steps', st2.cards === 1 && /Your steps/i.test(st2.bar) && /Now · Compress/.test(st2.bar) && st2.tall, st2);
    await c.click('.usteps .uover'); await sleep(1500);
    ck('steps: Start over clears the steps', await c.evaluate(() => window.__tws.chain.steps.length === 0 && !document.querySelector('.usteps')));
  }
  // QR screen (v2 mockup): segmented choices, style and colour presets drive the tool; the code card on the right
  {
    let c = await content(); await c.evaluate(() => { location.href = '/wifi-qr-code-generator/'; }); await sleep(3000); c = await content();
    await c.waitForSelector('#qf-s', { timeout: 20000 }).catch(() => {});
    await c.fill('#qf-s', 'Cafe Guest'); await c.fill('#qf-pw', 'sample-password-123'); await sleep(1200);
    ck('QR tool page marks QR in the side bar and title bar', await dock.evaluate(() => document.querySelector('#dock button[data-go=qr]').getAttribute('aria-current')) === 'page' && await top.evaluate(() => document.getElementById('area').textContent) === 'QR');
    const q = await c.evaluate(() => { const side = document.querySelector('.qside').getBoundingClientRect(); return { uqr: document.documentElement.classList.contains('uqr'), eye: (document.querySelector('.ueye') || {}).textContent, seg: document.querySelectorAll('.useg .usegs button').length, code: !!document.querySelector('#qprev img'), right: side.right > innerWidth - 30 && side.height >= innerHeight - 2 }; });
    ck('QR: eyebrow, segmented security, code card on the right', q.uqr && /QR · Wi-Fi/i.test(q.eye) && q.seg >= 3 && q.code && q.right, q);
    const lg = await c.evaluate(async () => { const im = document.querySelector('#qprev img'); const t = await (await fetch(im.src)).text(); return { logo: /<image /.test(t) && /dilia-mark|data:image\/svg/.test(t), stat: (document.getElementById('qstat') || {}).textContent }; });
    ck('QR: the Dilia logo is in the middle by default and the code still scans', lg.logo && /passed/i.test(lg.stat || ''), lg);
    await c.click('.useg .usegs button[data-v=WEP]'); await sleep(300);
    ck('segmented security sets the tool (WEP)', await c.evaluate(() => document.getElementById('qf-sec').value) === 'WEP');
    await c.click('.ustyle .uchips button[data-v=round]'); await sleep(300);
    ck('style buttons set the dot shape (Rounded)', await c.evaluate(() => document.getElementById('qDot').value) === 'round');
    await c.click('.ustyle .sw button[aria-label=Magenta]'); await sleep(1500);
    ck('colour presets set the code colour (Magenta) and the code redraws', await c.evaluate(() => document.getElementById('qC1').value.toLowerCase() === '#e5007d' && !!document.querySelector('#qprev img')));
  }
  const real = errs.filter(e => !/example\.com/.test(e)); ck('no page errors', !real.length, real.slice(0, 4));
  await ea.evaluate(({ dialog }) => { dialog.showMessageBoxSync = () => 0; });
  await Promise.race([ea.close().catch(() => {}), sleep(5000)]);
  try { ea.process().kill('SIGKILL'); } catch (e) {}
  console.log('FAILS', fails); { const r = require('child_process').spawnSync(process.execPath, [path.join(__dirname, 'window-test.js')], { stdio: 'pipe', env: process.env, timeout: 480000 }); console.log(String(r.stdout || '') + String(r.stderr || '').slice(0, 1500)); if (r.status !== 0) fails.push('window-test'); }   // tabs in their own windows
  console.log('FAILS', fails); process.exit(fails.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e.message); console.log('FAILS', fails); process.exit(2); });
