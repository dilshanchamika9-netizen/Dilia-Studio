# Compress PDF: target size and presets. A photo PDF is made, then shrunk to a size on the page.
import os, io, pathlib, tempfile, random
ROOT = str(pathlib.Path(__file__).resolve().parents[2]); TMP = pathlib.Path(tempfile.mkdtemp())
from playwright.sync_api import sync_playwright
from PIL import Image, ImageFilter
from reportlab import rl_config; rl_config.useA85 = 0
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
U = 'http://localhost:8766/'; fails = []; errs = []
def ck(n, c, e=''):
    print(('PASS ' if c else 'FAIL ') + n + (' ' + str(e) if e else '')); c or fails.append(n)

def make_pdf(path, pages=3, text_only=False, heavy=False, photos=True):
    random.seed(7); c = canvas.Canvas(str(path), pagesize=(595, 842))
    for p in range(pages):
        if heavy:                                  # a PNG of pure noise: it cannot be shrunk by this tool
            png = Image.effect_noise((700, 700), 128).convert('RGB'); c.drawImage(ImageReader(png), 36, 100, 400, 400)
        if text_only:
            c.drawString(72, 700, 'Plain text page %d' % p)
        elif photos:
            im = Image.effect_noise((1600, 1200), 60).convert('RGB').filter(ImageFilter.GaussianBlur(0.6))
            buf = io.BytesIO(); im.save(buf, 'JPEG', quality=92)       # one real JPEG per page, about 0.5 MB each
            buf.seek(0); c.drawImage(ImageReader(buf), 36, 200, 520, 390)
        c.showPage()
    c.save()
photo = TMP / 'photo.pdf'; make_pdf(photo); small = TMP / 'text.pdf'; make_pdf(small, 1, True)
mixed = TMP / 'mixed.pdf'; make_pdf(mixed, 3, heavy=True)             # photos plus noise that cannot shrink
nophoto = TMP / 'nophoto.pdf'; make_pdf(nophoto, 3, heavy=True, photos=False)
print('fixture KB', photo.stat().st_size // 1024, mixed.stat().st_size // 1024, nophoto.stat().st_size // 1024)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    def fresh(f):
        pg = b.new_page(accept_downloads=True); pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(U + 'compress-pdf/app/'); pg.wait_for_timeout(700)
        pg.locator('input[type=file]').first.set_input_files(str(f)); pg.wait_for_timeout(2500); return pg
    def run(pg):
        with pg.expect_download(timeout=90000) as d: pg.get_by_role('button', name='Compress and download', exact=True).click()
        path = TMP / ('o%d.pdf' % random.randint(0, 10**9)); d.value.save_as(path); return path.stat().st_size
    def watch(pg, secs):            # toasts disappear after a few seconds, so collect them while waiting
        seen = []
        for _ in range(int(secs * 2)):
            pg.wait_for_timeout(500)
            for t in pg.locator('.toast').all_inner_texts():
                if t not in seen: seen.append(t)
        return ' | '.join(seen)
    orig = photo.stat().st_size

    pg = fresh(photo)
    ck('target option and 5 presets exist', pg.locator('input[name=lv][value=target]').count() == 1 and pg.locator('.presets button').count() == 5)
    ck('presets start dimmed (Light is default)', 'dim' in (pg.locator('label[data-for=target]').get_attribute('class') or ''))
    pg.locator('.presets button[data-mb="1"]').click()
    ck('preset 1 MB selects target and fills 1', pg.locator('input[name=lv][value=target]').is_checked() and pg.input_value('#tgtIn') == '1')
    ck('target no longer dimmed', 'dim' not in (pg.locator('label[data-for=target]').get_attribute('class') or ''))
    size = run(pg)
    ck('1 MB target: result is under 1 MB', size <= 1048576, size)
    ck('1 MB target: result is smaller than the original', size < orig, (size, orig))
    ck('1 MB target: not squeezed far below the target', size > 550000, size)
    pg.close()

    pg = fresh(mixed); pg.fill('#tgtIn', '0.3')
    ck('typing a size selects target', pg.locator('input[name=lv][value=target]').is_checked())
    before = pg.locator('#done').is_hidden()
    pg.get_by_role('button', name='Compress and download', exact=True).click(); tt = watch(pg, 25)
    ck('unreachable target: message says it cannot reach', 'cannot reach' in tt, tt)
    ck('unreachable target: nothing downloaded', pg.locator('#done').is_hidden() and before)
    pg.close()

    pg = fresh(photo); pg.locator('.presets button[data-mb="10"]').click()
    pg.get_by_role('button', name='Compress and download', exact=True).click(); tt = watch(pg, 4)
    ck('already under target: says so, no download', 'already' in tt and pg.locator('#done').is_hidden(), tt)
    pg.close()

    pg = fresh(photo); pg.fill('#tgtIn', '')
    ck('empty target disables the button', pg.get_by_role('button', name='Compress and download', exact=True).is_disabled())
    pg.fill('#tgtIn', '9999')
    ck('out-of-range target disables the button', pg.get_by_role('button', name='Compress and download', exact=True).is_disabled())
    pg.close()

    pg = fresh(photo); pg.locator('input[name=lv][value=medium]').check()
    size = run(pg); ck('Medium level still works', size < orig, (size, orig)); pg.close()

    pg = fresh(nophoto); pg.fill('#tgtIn', '0.3')
    pg.get_by_role('button', name='Compress and download', exact=True).click(); tt = watch(pg, 6)
    ck('text-only file: honest message, no download', 'no photos' in tt and pg.locator('#done').is_hidden(), tt)
    pg.close(); b.close()
ck('no page errors', not errs, errs[:3])
print('FAILS', fails); raise SystemExit(1 if fails else 0)
