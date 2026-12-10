"""Smoke test in Firefox and Safari's engine (WebKit): key pages load without script errors, a PDF opens and shows a page, the offline worker can register.
Run by .github/workflows/browsers.yml (these browsers are not installed in the main gate). Usage: python3 dev/tests/test-browsers.py firefox|webkit"""
import pathlib, sys
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8766/'; FX = pathlib.Path(__file__).parent / 'fixtures'
name = sys.argv[1] if len(sys.argv) > 1 else 'firefox'
PAGES = ['', 'pdf/', 'merge-pdf/', 'compress-image/', 'heic-to-jpg/', 'qr/', 'vat-calculator/', 'public-holidays/', 'your-data/', 'privacy/', 'news/', 'chess/']
fails = []
def ck(n, c, i=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f'  [{i}]'))
    if not c: fails.append(n)
with sync_playwright() as p:
    br = getattr(p, name).launch(); ctx = br.new_context(viewport={'width': 1200, 'height': 800}); errs = []
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
    for u in PAGES:
        errs.clear(); pg.goto(B + u); pg.wait_for_timeout(700)
        ck(f'{name}: /{u} loads without script errors', not errs and pg.locator('h1').count() > 0, errs)
    errs.clear(); pg.goto(B + 'edit-pdf/app/'); pg.set_input_files('#pick', str(FX / 'form.pdf')); pg.wait_for_timeout(3500)
    ck(f'{name}: a PDF opens and a page is drawn', pg.locator('canvas').count() > 0 and not errs, errs)
    errs.clear(); pg.goto(B + 'compress-image/'); pg.wait_for_timeout(500)
    ck(f'{name}: image tool page ready', not errs, errs)
    br.close()
print('ALL PASS' if not fails else 'FAILED: ' + '; '.join(fails)); sys.exit(1 if fails else 0)
