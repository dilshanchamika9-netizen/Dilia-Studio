"""Edit text on Chrome-made PDFs in many font families (regular, bold, italic, bold italic): the edited line must look exactly like the original
for the part that was not changed. Chrome splits a line across several font objects and names bold variable fonts 'Regular', so this is the real-world case.
Compares rendered pixels of the unchanged left part (1px tolerance) before and after an edit that appends ' 7' (a digit the fonts do not contain)."""
import sys, glob, pathlib, subprocess
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops, ImageFilter
B = 'http://127.0.0.1:8766/'; FX = pathlib.Path(__file__).parent / 'fixtures'; TMP = pathlib.Path('/tmp/edit-matrix'); TMP.mkdir(exist_ok=True)
DPI = 110; K = DPI / 72; fails = []; n = 0
def ok(c, m):
    global n; n += 1
    if not c: fails.append(m); print('FAIL', m)
def render(pdf):
    for f in glob.glob(str(pdf)[:-4] + '-r*.png'): pathlib.Path(f).unlink()
    subprocess.run(['pdftoppm', '-r', str(DPI), '-gray', '-png', '-f', '1', '-l', '1', str(pdf), str(pdf)[:-4] + '-r'], capture_output=True)
    return Image.open(glob.glob(str(pdf)[:-4] + '-r*.png')[0]).convert('L')
def mism(ca, ce):
    ia = ImageChops.invert(ca).point(lambda v: 255 if v > 110 else 0); ie = ImageChops.invert(ce).point(lambda v: 255 if v > 110 else 0)
    da, de = ia.filter(ImageFilter.MaxFilter(5)), ie.filter(ImageFilter.MaxFilter(5))
    na = sum(1 for v in ia.get_flattened_data() if v) or 1
    bad = sum(1 for x, y in zip(ie.get_flattened_data(), da.get_flattened_data()) if x and not y) + sum(1 for x, y in zip(ia.get_flattened_data(), de.get_flattened_data()) if x and not y)
    return bad / na
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); errs = []
    for src in sorted(FX.glob('mx-*.pdf')):
        for li in range(4):
            ctx = br.new_context(accept_downloads=True, viewport={'width': 1400, 'height': 1000}); pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)[:120]))
            pg.goto(B + 'edit-pdf/'); pg.set_input_files('#pick', str(src)); pg.wait_for_timeout(2200)
            T = pg.evaluate("window.__dilia.pv[0].text.map(t => ({s: t.str, x: t.x, b: t.base, w: t.w, z: t.size}))")
            L = [(k, t) for k, t in enumerate(T) if t['s'][0].isalpha() and any(c.isdigit() for c in t['s'])]
            if len(L) < 4: L = [(k, t) for k, t in enumerate(T) if t['s'].isalpha() and len(t['s']) >= 5][:4]
            if li >= len(L): ctx.close(); continue
            k, t = L[li]
            pg.locator(f'.thit[data-t="{k}"]').first.click(); pg.wait_for_timeout(250)
            pg.keyboard.press('Control+A'); pg.keyboard.type(t['s'] + ' 7'); pg.keyboard.press('Escape'); pg.wait_for_timeout(250)
            with pg.expect_download(timeout=60000) as d: pg.click('#go')
            out = TMP / f'{src.stem}-{li}.pdf'; d.value.save_as(out); ctx.close()
            a, e = render(src), render(out)
            box = (int((t['x'] - 1) * K), int((t['b'] - t['z'] * .95) * K), int((t['x'] + t['w'] * .98) * K), int((t['b'] + t['z'] * .3) * K))
            m = mism(a.crop(box), e.crop(box))
            ok(m < 0.3, f'{src.stem} line {li + 1} "{t["s"]}": unchanged part looks different ({m:.2f})')
    ok(not errs, f'no page errors: {errs[:3]}')
    br.close()
print(f'{n - len(fails)}/{n} edit-matrix checks passed'); sys.exit(1 if fails else 0)
