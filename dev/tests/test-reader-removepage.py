"""Reader: X on each page thumbnail removes that page; Ctrl+Z puts it back. Single-page PDFs get no X."""
import sys, pathlib
from playwright.sync_api import sync_playwright
from reportlab.pdfgen import canvas
B = 'http://127.0.0.1:8766/pdf-reader/'; T = pathlib.Path('/tmp')
def mk(path, n):
    c = canvas.Canvas(str(path), pagesize=(300, 200))
    for i in range(n): c.setFont('Helvetica', 30); c.drawString(40, 100, f'PAGE-{i + 1}'); c.showPage()
    c.save()
mk(T / 'rm4.pdf', 4); mk(T / 'rm1.pdf', 1)
fails = []; n = 0
def ok(c, m):
    global n; n += 1
    if not c: fails.append(m); print('FAIL', m)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = br.new_context(viewport={'width': 1366, 'height': 860}).new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.goto(B); pg.wait_for_timeout(600); pg.set_input_files('#rpick', str(T / 'rm4.pdf')); pg.wait_for_timeout(1800)
    pg.evaluate("document.querySelector('.rsn, [data-panel=pages]') && 0")
    if not pg.locator('.rth').count(): pg.get_by_role('button', name='Pages').first.click(); pg.wait_for_timeout(500)
    ok(pg.locator('.rthx').count() == 4, f'4 pages give 4 X buttons ({pg.locator(".rthx").count()})')
    pg.locator('.rthw').nth(1).hover(); pg.locator('.rthw').nth(1).locator('.rthx').click(); pg.wait_for_timeout(2000)
    ok((pg.inner_text('#rPgs')) == 'of 3', f'3 pages left ({pg.inner_text("#rPgs")})')
    txt = pg.evaluate("[...document.querySelectorAll('.textLayer')].map(t => t.textContent).join('|')")
    pg.wait_for_timeout(500)
    ok(pg.locator('.rthx').count() == 3, 'sidebar rebuilt with 3 X buttons')
    ok('PAGE-2' not in txt, f'page 2 text gone ({txt})')
    ok(pg.locator('.rtab').count() == 1, 'still one tab')
    ok(pg.evaluate("document.querySelector('.rtab').textContent").startswith('•'), 'tab marked as changed')
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(2000)
    ok((pg.inner_text('#rPgs')) == 'of 4', f'Ctrl+Z puts the page back ({pg.inner_text("#rPgs")})')
    # remove down to one page: no X on a single page
    for _ in range(3): pg.locator('.rthw').first.hover(); pg.locator('.rthx').first.click(); pg.wait_for_timeout(1500)
    ok(pg.inner_text('#rPgs') == 'of 1' and pg.locator('.rthx').count() == 0, 'last page has no X')
    pg.set_input_files('#rpick', str(T / 'rm1.pdf')); pg.wait_for_timeout(1500)
    ok(pg.locator('.rthx').count() == 0, 'one-page PDF: no X')
    ok(not errs, f'no page errors {errs[:2]}')
    br.close()
print(f'{n - len(fails)}/{n} remove-page checks passed'); sys.exit(1 if fails else 0)
