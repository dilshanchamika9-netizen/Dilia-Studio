// Tabs in their own windows (1.1.7): right-click, drag out, unsaved edits go along, saving, closing either window, the wide tab strip.
// Windows: node test/window-test.js   Linux: run as a non-root user under xvfb-run.
const { _electron } = require('playwright-core'); const fs = require('fs'), path = require('path'), os = require('os');
const APP = path.resolve(__dirname, '..'), D = fs.mkdtempSync(path.join(os.tmpdir(), 'dilia-win-')), LINUX = process.platform === 'linux';
for (const n of ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']) fs.copyFileSync(path.join(__dirname, 'fixtures', 'ten.pdf'), path.join(D, n + ' long document name.pdf'));
const P = n => path.join(D, n + ' long document name.pdf'), N = n => n + ' long document name.pdf';
const fails = [], errs = [];
const ck = (n, c, e) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (e !== undefined && !c ? ' ' + JSON.stringify(e) : '')); if (!c) fails.push(n); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let ea = null;
  for (let i = 1; i <= 3 && !ea; i++) {
    try { ea = await _electron.launch({ executablePath: require('electron'), args: [...(LINUX ? ['--no-sandbox'] : []), '--user-data-dir=' + path.join(D, 'profile'), APP, P('one')], timeout: 90000 }); }
    catch (e) { console.log('launch attempt ' + i + ' failed: ' + e.message.split('\n')[0]); if (i === 3) throw e; }
  }
  const readers = () => ea.windows().filter(x => /\/pdf-reader\//.test(x.url()));
  const count = () => ea.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  const until = async (f, ms = 25000) => { for (let t = 0; t < ms / 200; t++) { let v = null; try { v = await f(); } catch (e) { v = null; } if (v) return v; await sleep(200); } return null; };
  const names = w => w.evaluate(() => window.__reader ? __reader.tabs.map(t => t.name) : []);
  const open = p => ea.evaluate(({ app }, f) => app.emit('second-instance', {}, ['Dilia PDF.exe', f]), p);
  const menu = async (w, name, label) => { await w.evaluate(n => { const t = __reader.tabs.find(x => x.name === n), r = t.tabEl.getBoundingClientRect(); t.tabEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.bottom - 4 })); }, name);
    return w.evaluate(l => { const b = [...document.querySelectorAll('.rtabm button')].find(x => x.textContent === l); if (!b) return 'none'; if (b.disabled) return 'off'; b.click(); return 'ok'; }, label); };
  const A = await until(() => readers()[0]); A.on('pageerror', e => errs.push('A ' + e)); if (process.env.DILIA_LOG) A.on('console', m => console.log('LOG ' + m.text().slice(0, 900)));
  await until(async () => (await names(A)).length === 1);
  ck('one PDF only: "Open in new window" is switched off', await menu(A, N('one'), 'Open in new window') === 'off'); await A.keyboard.press('Escape');
  for (const n of ['two', 'three', 'four', 'five', 'six', 'seven', 'eight']) { await open(P(n)); await until(async () => (await names(A)).includes(N(n))); }
  await sleep(1200);
  // A: the strip runs to the open and print buttons
  const s = await A.evaluate(() => { const b = document.querySelector('#rtabs').getBoundingClientRect(), o = document.querySelector('#rOpen').getBoundingClientRect(), f = document.querySelector('.rffile').getBoundingClientRect(), g = document.querySelector('#rGo').getBoundingClientRect(), x = document.querySelector('#rtabs');
    return { left: b.left, right: b.right, open: o.left, gap: Math.round(f.left - b.right), w: Math.round(b.width), go: g.right <= innerWidth + 1, vw: innerWidth, over: x.scrollWidth > x.clientWidth, newSeen: document.querySelector('#rNewTab').getBoundingClientRect().right <= b.right + 1, sel: document.querySelector('.rtab[aria-selected=true]').getBoundingClientRect().right <= b.right + 1 }; });
  ck('tab strip reaches the open and print buttons', s.gap >= 0 && s.gap <= 14 && s.w > Math.min(521, s.vw * .5), s);
  ck('nothing is pushed out of the window; + and the open tab stay visible', s.go && s.newSeen && s.sel, s);
  const tw = await A.evaluate(() => { const b = document.querySelector('#rtabs').getBoundingClientRect(), all = [...document.querySelectorAll('.rtab')]; return { n: all.filter(x => { const r = x.getBoundingClientRect(); return r.left >= b.left - 1 && r.right <= b.right + 1; }).length, vw: innerWidth, wide: all.filter(x => x.getAttribute('aria-selected') !== 'true').map(x => Math.round(x.getBoundingClientRect().width)), dots: all.every(x => x.title.includes('long document name')) }; });
  ck('short tab names: many PDFs in view (7 on a wide window), full name on hover', tw.n >= (tw.vw >= 1300 ? 7 : 3) && tw.wide.every(x => x <= 127) && tw.dots, tw);
  ck('more tabs than fit: the mouse wheel moves the strip', !s.over || await A.evaluate(async () => { const x = document.querySelector('#rtabs'); x.scrollLeft = 200; const a = x.scrollLeft; x.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true })); await new Promise(z => setTimeout(z, 100)); return x.scrollLeft < a; }));
  if (process.env.DILIA_WSHOT) await A.screenshot({ path: process.env.DILIA_WSHOT + '-strip.png' });
  // B1: right-click, an unsaved document
  await A.evaluate(n => { const t = __reader.tabs.find(x => x.name === n); t.tabEl.click(); }, N('two')); await sleep(600);
  await A.evaluate(() => { __reader.openTool('rotate'); }); await A.waitForSelector('#rToolBody #go', { state: 'attached', timeout: 30000 });
  await sleep(2500);
  await A.evaluate(() => { const bs = [...document.querySelectorAll('#rToolBody button')]; console.log('BTN ' + bs.map(x => (x.textContent + '/' + (x.getAttribute('aria-label') || '') + '/' + x.title).trim()).join(' | ')); const b = bs.find(x => /rotate all|all right|right|clockwise|90/i.test(x.textContent + (x.getAttribute('aria-label') || '') + x.title)); if (b) b.click(); }); await sleep(600);
  await A.evaluate(() => { const g = document.querySelector('#rToolBody #go'); console.log('GO ' + g.disabled); g.click(); });
  ck('an edit makes the tab unsaved', !!await until(() => A.evaluate(n => { const t = __reader.tabs.find(x => x.name === n); return t && t.dirty; }, N('two'))));
  await sleep(500); const size = await A.evaluate(n => __reader.tabs.find(x => x.name === n).file.size, N('two'));
  await A.evaluate(n => { const t = __reader.tabs.find(x => x.name === n); __reader.goTo(4); }, N('two')); await sleep(700);
  ck('right-click offers "Open in new window"', await menu(A, N('two'), 'Open in new window') === 'ok');
  const B = await until(async () => { for (const w of readers()) if (w !== A && (await names(w)).length) return w; return null; }); ck('a second window opens with that PDF', !!B); if (!B) throw new Error('no second window');
  B.on('pageerror', e => errs.push('B ' + e));
  await until(async () => !(await names(A)).includes(N('two')));
  ck('the tab left the first window, the others stayed', (await names(A)).length === 7 && !(await names(A)).includes(N('two')), await names(A));
  const b1 = await B.evaluate(() => ({ n: __reader.tabs.length, name: __reader.T.name, dirty: __reader.T.dirty, size: __reader.T.file.size, cur: __reader.T.cur, pages: __reader.T.n, title: document.title, look: document.documentElement.classList.contains('dapp') }));
  ck('unsaved edit went along: same bytes, still unsaved, same page', b1.n === 1 && b1.name === N('two') && b1.dirty === true && b1.size === size && b1.pages === 10 && b1.cur === 4 && b1.look, { ...b1, want: size });
  const views = await ea.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(b => [b.contentView.children.length, b.isVisible(), b.getTitle(), b.getBounds()]));
  ck('the new window is a full app window (title bar, side bar, page) with the file name', views.length === 2 && views.every(v => v[0] === 3 && v[1]) && views.some(v => v[2].includes('two')) && (views[0][3].x !== views[1][3].x || views[0][3].y !== views[1][3].y || LINUX), views);
  if (process.env.DILIA_WSHOT) await B.screenshot({ path: process.env.DILIA_WSHOT + '-second.png' });
  const before = fs.statSync(P('two')).size, sum = f => require('crypto').createHash('md5').update(fs.readFileSync(f)).digest('hex'), h0 = sum(P('two'));
  ck('Ctrl+S in the new window saves over the original file', await B.evaluate(() => __reader.saveDoc(__reader.T, false)) === true && await until(() => sum(P('two')) !== h0 && fs.statSync(P('two')).size === size) !== null, { before, size });
  ck('saved: no longer marked', await B.evaluate(() => __reader.T.dirty) === false);
  // a file that is open already is shown by the window that has it
  await open(P('two')); await sleep(2500); ck('opening that file again goes to its own window, not a second copy', !(await names(A)).includes(N('two')) && (await names(B)).filter(x => x === N('two')).length >= 1, [await names(A), await names(B)]);
  // B2: edits that are still open in the editor (not applied) go along too, and can be reopened
  await A.evaluate(n => { const t = __reader.tabs.find(x => x.name === n); t.tabEl.click(); }, N('three')); await sleep(800);
  await A.evaluate(() => { __reader.openTool('edit'); }); await A.waitForSelector('#rToolBody #go', { state: 'attached', timeout: 40000 }); await sleep(3500);
  const drawn = await A.evaluate(async () => { const btn = [...document.querySelectorAll('#rToolBody button')].find(x => /white-?out|whiteout/i.test(x.textContent + (x.getAttribute('aria-label') || '') + x.title)); if (btn) btn.click(); await new Promise(z => setTimeout(z, 400)); const pg = document.querySelector('#rToolBody canvas'); const r = pg.getBoundingClientRect(); return { btn: !!btn, x: r.left + 80, y: Math.max(r.top, 120) + 60 }; });
  await A.mouse.move(drawn.x, drawn.y); await A.mouse.down(); await A.mouse.move(drawn.x + 90, drawn.y + 40, { steps: 6 }); await A.mouse.up(); await sleep(700);
  ck('the editor has an edit that is not applied', drawn.btn && await A.evaluate(() => { const g = document.querySelector('#rToolBody #go'); return !!g && !g.disabled; }), drawn);
  await menu(A, N('three'), 'Open in new window');
  const C = await until(async () => { for (const w of readers()) if ((await names(w)).includes(N('three')) && w !== A) return w; return null; }, 60000); ck('it opens in its own window', !!C);
  if (C) { await sleep(800); const c1 = await C.evaluate(() => { const t = __reader.T; return { dirty: t.dirty, ses: !!t.session && t.session.file === t.file && t.session.base instanceof ArrayBuffer, tool: t.lastTool }; });
    ck('the open edit was applied first, is unsaved there, and can be changed again', c1.dirty === true && c1.ses, c1);
    await C.evaluate(() => { __reader.openTool('edit'); }); await C.waitForSelector('#rToolBody #go', { state: 'attached', timeout: 40000 }); ck('the editor reopens there with the edit', !!await until(() => C.evaluate(() => { const g = document.querySelector('#rToolBody #go'); return !!g && !g.disabled; })) ); }
  // B3: drag a tab out of the strip (real mouse)
  const n0 = await count(); const box = await A.evaluate(n => { const t = __reader.tabs.find(x => x.name === n); t.tabEl.scrollIntoView({ inline: 'center' }); const r = t.tabEl.getBoundingClientRect(); return { x: r.left + 30, y: r.top + r.height / 2 }; }, N('five'));
  await A.mouse.move(box.x, box.y); await A.mouse.down(); await A.mouse.move(box.x + 20, box.y + 10, { steps: 4 }); await A.mouse.move(box.x + 120, box.y + 260, { steps: 12 }); await sleep(300); await A.mouse.up();
  const E = await until(async () => { for (const w of readers()) if (w !== A && (await names(w)).includes(N('five'))) return w; return null; });
  ck('dragging a tab out of the strip opens it in its own window', !!E && await count() === n0 + 1 && !!await until(async () => !(await names(A)).includes(N('five'))), [await count(), n0]);
  const o0 = await names(A); const m = await A.evaluate(() => { const a = [...document.querySelectorAll('.rtab')].slice(0, 2).map(x => { x.parentNode.scrollLeft = 0; return x; }).map(x => x.getBoundingClientRect()); return [a[0].left + 30, a[1].right - 14, a[0].top + a[0].height / 2]; });
  await A.mouse.move(m[0], m[2]); await A.mouse.down(); await A.mouse.move(m[0] + 15, m[2], { steps: 3 }); await A.mouse.move(m[1], m[2], { steps: 10 }); await A.mouse.up(); await sleep(900);
  ck('dragging inside the strip still only reorders', (await names(A)).length === o0.length && (await names(A)).join() !== o0.join() && await count() === n0 + 1, [o0, await names(A)]);
  // closing: each window asks for its own unsaved changes; the others stay open
  await ea.evaluate(({ dialog }) => { globalThis.__asked = 0; dialog.showMessageBoxSync = () => { globalThis.__asked++; return 1; }; });
  const close = title => ea.evaluate(({ BrowserWindow }, t) => { const b = BrowserWindow.getAllWindows().find(x => x.getTitle().includes(t)); if (b) b.close(); return !!b; }, title);
  const k = await count(); await close('five'); await until(async () => await count() === k - 1); ck('closing a window without changes: no question, the others stay', await count() === k - 1 && await ea.evaluate(() => globalThis.__asked) === 0);
  await close('three'); await sleep(1500); ck('closing a window with unsaved changes asks; Cancel keeps it', await ea.evaluate(() => globalThis.__asked) >= 1 && await count() === k - 1);
  await ea.evaluate(({ dialog }) => { dialog.showMessageBoxSync = () => 0; }); await close('three'); await until(async () => await count() === k - 2);
  const left = (await names(A)); const main = await A.evaluate(() => document.title); await close(main.replace(/^• /, '').split(' long')[0]); await until(async () => await count() === k - 3);
  ck('closing the first window leaves the other one working', await count() === 1 && (await B.evaluate(() => __reader.tabs.length)) >= 1, [await count(), left]);
  await open(P('six')); ck('a PDF from File Explorer then opens in the window that is left', !!await until(async () => (await names(B)).includes(N('six'))));
  const real = errs.filter(e => !/status of 404/.test(e)); ck('no page errors in any window', !real.length, real.slice(0, 5));
  await Promise.race([ea.close().catch(() => {}), sleep(5000)]); try { ea.process().kill('SIGKILL'); } catch (e) {}
  console.log('FAILS', fails); process.exit(fails.length ? 1 : 0);
})().catch(e => { console.log('CRASH', e.message); console.log('ERRS', JSON.stringify(errs.slice(0, 8))); console.log('FAILS', fails); process.exit(2); });
