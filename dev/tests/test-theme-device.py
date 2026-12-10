"""The theme follows the device setting until the visitor picks one; a saved choice always wins."""
import sys
from playwright.sync_api import sync_playwright
fails = []
def ck(n, c, i=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f'  [{i}]'))
    if not c: fails.append(n)
U = 'http://127.0.0.1:8766/'
th = lambda pg: pg.evaluate("document.documentElement.dataset.theme || 'light'")
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for scheme, want in (('dark', 'dark'), ('light', 'light')):
        pg = br.new_context(color_scheme=scheme).new_page(); pg.goto(U); pg.wait_for_timeout(300)
        ck(f'device {scheme}, nothing saved -> {want}', th(pg) == want, th(pg))
        if scheme == 'dark':
            pg.emulate_media(color_scheme='light'); pg.wait_for_timeout(200); ck('live change to light follows', th(pg) == 'light', th(pg))
            pg.emulate_media(color_scheme='dark'); pg.wait_for_timeout(200); ck('live change back to dark follows', th(pg) == 'dark', th(pg))
            pg.click('.themebtn'); pg.wait_for_timeout(200); ck('toggle to light', th(pg) == 'light')
            pg.emulate_media(color_scheme='light'); pg.emulate_media(color_scheme='dark'); pg.wait_for_timeout(200)
            ck('after a manual choice the device no longer decides', th(pg) == 'light', th(pg))
            pg.reload(); pg.wait_for_timeout(300); ck('saved light wins over device dark after reload', th(pg) == 'light', th(pg))
    ctx = br.new_context(color_scheme='light'); pg = ctx.new_page(); pg.goto(U); pg.evaluate("localStorage.setItem('dilia-theme','dark')"); pg.reload(); pg.wait_for_timeout(300)
    ck('saved dark wins over device light', th(pg) == 'dark', th(pg))
    br.close()
print('FAILED:', fails) if fails else print('ALL PASS')
sys.exit(1 if fails else 0)
