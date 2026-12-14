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
  const content = async () => ea.windows().find(x => /^dilia:\/\/app\/(?!app\/dock\.html)/.test(x.url()));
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
  ck('side bar 76 px wide, content fills the rest', bounds.length === 2 && bounds.some(b => b.x === 0 && b.width === 76) && bounds.some(b => b.x === 76 && b.width > 500), bounds);
  ck('network blocked on Home', await w.evaluate(() => fetch('https://example.com').then(() => false, () => true)));
  ck('Home search finds tools', await (async () => { await w.fill('#q', 'compress'); await sleep(400); return (await w.evaluate(() => document.querySelectorAll('#plist .pr').length)) > 0; })());
  // side bar navigation
  for (const [id, url] of [['studio', '/pdf-reader/'], ['pixel', '/image/'], ['convert', '/convert/'], ['qr', '/qr/'], ['calc', '/calc/'], ['text', '/text/']]) {
    await dock.click('#dock button[data-go=' + id + ']'); await sleep(1500);
    const c = await content(); ck('side bar ' + id + ' opens ' + url, !!c && c.url() === 'dilia://app' + url, c && c.url());
    ck(id + ' marked as the open page', await dock.evaluate(i => document.querySelector('#dock button[data-go=' + i + ']').getAttribute('aria-current'), id) === 'page');
    if (id !== 'studio' && c) ck(id + ': website header and footer hidden in the app', await c.evaluate(() => [...document.querySelectorAll('.nav, body>footer')].every(e => getComputedStyle(e).display === 'none')));
  }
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
  // a PDF opened from Home / Explorer goes to the PDF workspace
  await dock.click('#dock button[data-go=home]'); await sleep(1200);
  await ea.evaluate(({ app }, p) => app.emit('second-instance', {}, ['Dilia PDF.exe', p]), path.join(D, 'ten.pdf'));
  const r = await find(/\/pdf-reader\//); ck('opening a PDF from Home goes to the PDF workspace', !!r);
  if (r) { await r.waitForFunction(() => __reader.tabs.some(t => t.name === 'ten.pdf'), null, { timeout: 30000 }).catch(() => {}); await sleep(500); const ti = await ea.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle()); ck('window title follows the open file', /ten\.pdf - Dilia PDF/.test(ti), ti); }
  if (r) { await r.waitForFunction(() => window.__reader && __reader.tabs.some(t => t.name === 'ten.pdf'), null, { timeout: 30000 }).then(() => ck('the PDF is open in a tab', true), () => ck('the PDF is open in a tab', false)); }
  // unsaved changes: leaving the PDF workspace through the side bar asks first
  if (r) {
    await r.evaluate(() => { __reader.T.dirty = true; });
    await ea.evaluate(({ dialog }) => { globalThis.__asked = 0; dialog.showMessageBoxSync = () => { globalThis.__asked++; return 1; }; });
    await dock.click('#dock button[data-go=home]'); await sleep(1500);
    ck('unsaved changes: side bar asks, Cancel keeps the PDF open', await ea.evaluate(() => globalThis.__asked) >= 1 && /pdf-reader/.test((await content()).url()));
  }
  const real = errs.filter(e => !/example\.com/.test(e)); ck('no page errors', !real.length, real.slice(0, 4));
  await ea.evaluate(({ dialog }) => { dialog.showMessageBoxSync = () => 0; });
  await Promise.race([ea.close().catch(() => {}), sleep(5000)]);
  try { ea.process().kill('SIGKILL'); } catch (e) {}
  console.log('FAILS', fails); process.exit(fails.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e.message); console.log('FAILS', fails); process.exit(2); });
