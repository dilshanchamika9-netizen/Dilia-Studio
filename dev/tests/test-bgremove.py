"""Background remover (/remove-background/): the on-device model, outputs, options, brush and batch.
The test photo (a red apple on a sky and a wooden floor) is drawn in the browser; outputs are read back in the browser, so no image library is needed."""
import base64, pathlib, sys, tempfile, zipfile, io
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8766/'
TMP = pathlib.Path(tempfile.mkdtemp())
fails = []; n = 0
def ok(c, m):
    global n; n += 1
    if not c: fails.append(m); print('FAIL', m)

MAKE = r"""(w) => { const c = document.createElement('canvas'); c.width = w; c.height = w * 3 / 4; const x = c.getContext('2d'), k = w / 800;
  const g = x.createLinearGradient(0, 0, 0, c.height); g.addColorStop(0, '#c8d7e6'); g.addColorStop(1, '#8aa0b4'); x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#785f46'; x.fillRect(0, 450 * k, c.width, c.height);
  x.fillStyle = '#c81e28'; x.beginPath(); x.ellipse(400 * k, 300 * k, 120 * k, 130 * k, 0, 0, 7); x.fill();
  x.fillStyle = '#f07878'; x.beginPath(); x.ellipse(360 * k, 235 * k, 30 * k, 25 * k, 0, 0, 7); x.fill();
  x.fillStyle = '#5a3c1e'; x.fillRect(395 * k, 130 * k, 15 * k, 50 * k);
  return c.toDataURL('image/png').split(',')[1]; }"""
# alpha (or colour) at points given as fractions of width/height
READ = r"""async ([b64, type, pts]) => { const bl = await (await fetch('data:' + type + ';base64,' + b64)).blob(), bm = await createImageBitmap(bl);
  const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; const x = c.getContext('2d'); x.drawImage(bm, 0, 0);
  return { w: bm.width, h: bm.height, px: pts.map(([fx, fy]) => Array.from(x.getImageData(Math.floor(fx * (bm.width - 1)), Math.floor(fy * (bm.height - 1)), 1, 1).data)) }; }"""

def wait_ready(pg):
    for _ in range(100):
        if pg.evaluate("!document.getElementById('go').disabled"): return True
        pg.wait_for_timeout(100)
    return False
def run(pg, timeout=400000):
    with pg.expect_download(timeout=timeout) as d: pg.click('#go')
    dl = d.value; out = TMP / ('out-' + dl.suggested_filename); dl.save_as(out); return out, dl.suggested_filename
def read(pg, path, type, pts): return pg.evaluate(READ, [base64.b64encode(path.read_bytes()).decode(), type, pts])

with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = br.new_context(accept_downloads=True); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.on('console', lambda m: m.type == 'error' and errs.append(m.text[:200]))
    pg.goto(B + 'remove-background/')
    ok('Remove background from image - Free Online | Dilia Image' in pg.title(), 'page title')
    ok(pg.evaluate('crossOriginIsolated'), 'page is cross-origin isolated (several cores)')
    (TMP / 'Apple photo.png').write_bytes(base64.b64decode(pg.evaluate(MAKE, 800)))
    (TMP / 'small apple.png').write_bytes(base64.b64decode(pg.evaluate(MAKE, 400)))
    apple = TMP / 'Apple photo.png'
    pg.set_input_files('#pick', [str(apple)]); ok(wait_ready(pg), 'button enabled')
    ok('115 MB' in pg.inner_text('#note') and 'downloads the remover (115 MB) once' in pg.inner_text('body'), 'one-time download is explained before use')
    # 1) default: transparent PNG, original name kept, full size
    out, name = run(pg)
    ok(name == 'Apple photo.png', f'keeps the original name (got {name})')
    r = read(pg, out, 'image/png', [[.01, .01], [.99, .99], [.5, .5], [.505, .25], [.1, .9]])
    ok(r['w'] == 800 and r['h'] == 600, f'full resolution kept ({r["w"]}x{r["h"]})')
    a = [px[3] for px in r['px']]
    ok(a[0] < 10 and a[1] < 10 and a[4] < 10, f'background is see-through (alpha {a})')
    ok(a[2] > 245 and a[3] > 200, f'apple and stem are kept (alpha {a})')
    ok(r['px'][2][0] > 150 and r['px'][2][1] < 80, f'apple keeps its colour ({r["px"][2]})')
    ok(pg.evaluate("DiliaBG.ready") and pg.evaluate("DiliaBG.mode") in ('wasm', 'webgpu'), 'model running')
    ok(pg.locator('.pv.chk img').count() == 1, 'card shows the cut-out on a checkerboard')
    # 2) colour background, crop to subject, JPG
    pg.click('label.chip:has(input[name=bgKind][value=color])'); pg.fill('#bgColor', '#00ff00')
    pg.check('#bgCrop'); ok(pg.is_visible('#bgPad'), 'space-around field shows with crop')
    pg.select_option('#outFmt', 'jpg')
    out, name = run(pg); ok(name == 'Apple photo.jpg', f'JPG name ({name})')
    r = read(pg, out, 'image/jpeg', [[.02, .02], [.5, .5]])
    ok(r['w'] < 330 and r['h'] < 380 and r['w'] > 240 and r['h'] > 260, f'cropped to the apple plus space ({r["w"]}x{r["h"]})')
    c0 = r['px'][0]; ok(c0[1] > 200 and c0[0] < 60 and c0[2] < 60, f'green background ({c0})')
    # 3) blurred original + shadow, PNG
    pg.uncheck('#bgCrop'); pg.click('label.chip:has(input[name=bgKind][value=blur])'); pg.check('#bgShadow'); pg.select_option('#outFmt', 'png')
    out, name = run(pg); r = read(pg, out, 'image/png', [[.02, .02], [.5, .5]])
    ok(r['px'][0][3] == 255 and r['px'][0][2] > 120, f'blurred background filled ({r["px"][0]})')
    # 4) picture background without a picture: clear message, no crash
    pg.click('label.chip:has(input[name=bgKind][value=image])'); pg.click('#go'); pg.wait_for_timeout(1500)
    ok('Choose a background picture first' in pg.inner_text('#grid') or 'None of the images' in pg.inner_text('body'), 'asks for a background picture')
    pg.set_input_files('#bgImg', [str(TMP / 'small apple.png')])
    out, name = run(pg); r = read(pg, out, 'image/png', [[.02, .02]]); ok(r['px'][0][3] == 255, 'picture background filled')
    # 5) brush: erase across the middle, Done, then the middle is see-through
    pg.click('label.chip:has(input[name=bgKind][value=none])'); pg.uncheck('#bgShadow')
    pg.click('[data-ed]'); pg.wait_for_selector('.pxmodal canvas')
    box = pg.locator('.pxmodal .pxstage canvas').bounding_box()
    pg.fill('.pxbrush input[type=range]', '60')
    pg.mouse.move(box['x'] + box['width'] * .35, box['y'] + box['height'] * .5); pg.mouse.down()
    pg.mouse.move(box['x'] + box['width'] * .65, box['y'] + box['height'] * .5, steps=8); pg.mouse.up()
    pg.click('.pxmodal [data-undo]'); pg.mouse.move(box['x'] + box['width'] * .35, box['y'] + box['height'] * .5); pg.mouse.down()
    pg.mouse.move(box['x'] + box['width'] * .65, box['y'] + box['height'] * .5, steps=8); pg.mouse.up()
    pg.click('.pxmodal [data-ok]'); ok('Edges fixed' in pg.inner_text('#grid'), 'card says edges were fixed')
    out, name = run(pg); r = read(pg, out, 'image/png', [[.5, .5], [.5, .35]])
    ok(r['px'][0][3] < 20 and r['px'][1][3] > 200, f'brush erased only the stroke ({[q[3] for q in r["px"]]})')
    # cancel keeps the earlier edit
    pg.click('[data-ed]'); pg.wait_for_selector('.pxmodal canvas'); pg.click('.pxmodal [data-reset]'); pg.click('.pxmodal [data-x]')
    out, name = run(pg); r = read(pg, out, 'image/png', [[.5, .5]]); ok(r['px'][0][3] < 20, 'Cancel discards brush changes')
    # 6) two images -> ZIP with both names
    pg.set_input_files('#pick', [str(TMP / 'small apple.png')]); ok(wait_ready(pg), 'second image added')
    out, name = run(pg); z = zipfile.ZipFile(out)
    ok(name.endswith('.zip') and sorted(z.namelist()) == ['Apple photo.png', 'small apple.png'], f'ZIP with original names ({name}, {z.namelist()})')
    ok(not errs, f'no page errors: {errs[:3]}')
    # 7) Image line lists it; it is no longer "coming soon"
    pg.goto(B + 'image/'); t = pg.inner_text('main')
    ok('Remove background' in t and 'Background remover' not in t, 'Dilia Image lists the tool, not as coming soon')
    br.close()
print(f'{n - len(fails)}/{n} background remover checks passed'); sys.exit(1 if fails else 0)
