const { _electron } = require('/home/claude/dilia-app/desktop/node_modules/playwright-core'); const path = require('path'), os = require('os'), fs = require('fs'), { execFileSync } = require('child_process');
const APP = '/home/claude/dilia-app/desktop', S = APP + '/test/store-shots', D = fs.mkdtempSync(path.join(os.tmpdir(), 'st-')); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ea = await _electron.launch({ executablePath: require(APP + '/node_modules/electron'), args: ['--no-sandbox', '--user-data-dir=' + D, APP, path.join(S, 'Annual Report 2026.pdf')], timeout: 90000 });
  await sleep(4000); await ea.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setBounds({ x: 0, y: 0, width: 1920, height: 1080 }); }); await sleep(1500);
  const open = p => ea.evaluate(({ app }, f) => app.emit('second-instance', {}, ['Dilia PDF.exe', f]), p); for (const f of ['Invoice 2026-0418.pdf', 'Summer Brochure.pdf']) { await open(path.join(S, f)); await sleep(2500); }
  console.log(ea.windows().map(w => w.url())); const A = ea.windows().find(x => /\/pdf-reader\//.test(x.url())); const grab = async n => { await sleep(900); execFileSync('import', ['-window', 'root', '/tmp/shots/' + n + '.png']); console.log(n); };
  console.log(await A.evaluate(() => Object.keys(window.__reader).join(' ')));
  const tab = k => A.evaluate(k => { __reader.tabs[k].tabEl.click(); }, k), tool = async t => { await A.evaluate(t => __reader.openTool(t), t); await sleep(5000); };
  await tab(0); await sleep(2000); await A.evaluate(() => __reader.goTo(2)); await sleep(1500); await A.mouse.wheel(0, 0); await grab('1-read');
  await tool('edit'); await A.mouse.move(900, 500); await A.mouse.wheel(0, 1150); await sleep(1500); await grab('2-edit'); await A.keyboard.press('Escape');
  await tab(1); await sleep(1200); await tool('sign'); const fr = [A, ...A.frames()].find(Boolean); const c = await A.evaluate(() => { const x = [...document.querySelectorAll('canvas')].filter(c => c.closest('dialog,[role=dialog],.modal') && c.getBoundingClientRect().width > 300)[0]; if (!x) return null; const r = x.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }); console.log('pad', c);
  if (c) { const P = t => [c[0] + c[2] * (.14 + .7 * t), c[1] + c[3] * (.52 - .26 * Math.sin(t * 19) * (1 - t * .55) - .1 * t + .08 * Math.sin(t * 47))]; await A.mouse.move(...P(0)); await A.mouse.down(); for (let i = 1; i <= 110; i++) await A.mouse.move(...P(i / 110)); await A.mouse.up(); await sleep(600); } await grab('3-sign'); await A.keyboard.press('Escape'); await sleep(800);
  await tab(1); await sleep(1500); await tool('protect'); await grab('4-protect');
  await tab(0); await sleep(1500); await tool('reorder'); await grab('5-pages');
  const dock = ea.windows().find(w => /dock\.html/.test(w.url())); await dock.evaluate(() => { document.querySelector('[data-go*=convert]').click(); }); await sleep(5000); await grab('6-convert');
  await ea.close();
})().catch(e => { console.log('ERR', e.message); process.exit(1); });
