# What's new and Roadmap pages: load, content, footer links on a sample of pages, no errors, no outside requests. Run: python3 dev/tests/test-info-pages.py [base]
import sys
from playwright.sync_api import sync_playwright
base = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8766').rstrip('/')
fails = []
def ok(c, m):
    if not c: fails.append(m); print('FAIL', m)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); pg = b.new_page(); errs = []; reqs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('request', lambda r: reqs.append(r.url) if not r.url.startswith(base) and not r.url.startswith('data:') and not r.url.startswith('blob:') else None)
    pg.goto(base + '/changelog/'); t = pg.inner_text('main')
    ok('Invoice generator' in t and '3 December 2026' in t and 'Compress PDF' in t, 'changelog content')
    ok(pg.locator('main h2').count() >= 8, 'changelog has dated sections')
    ok(pg.locator('main a[href="../invoice-generator/"]').count() == 1, 'changelog links the invoice generator')
    ok(pg.locator('main a[href="../roadmap/"]').count() == 1, 'changelog links the roadmap')
    pg.goto(base + '/dilia-pdf-windows/'); t = pg.inner_text('main')
    ok('Microsoft Store' in pg.inner_text('main') and pg.locator('main a[href="https://apps.microsoft.com/detail/9P8PSN4PBZ5H"]').count() == 1, 'Windows page links the Store')
    ok('Dilia PDF for Windows' in pg.inner_text('h1') and 'Dilia PDF for Windows' in pg.title(), 'Windows page title and heading')
    ok(pg.locator('main a[href="../pdf-reader/"]').count() == 1 and pg.locator('main a[href="../how-privacy-works/"]').count() == 1, 'Windows page links the web reader and privacy page')
    pg.goto(base + '/roadmap/'); t = pg.inner_text('main')
    ok('floating toolbar' in t and 'Not planned' in t and 'No dates' in t.replace('no dates', 'No dates') or 'There are no dates' in t, 'roadmap content')
    ok(pg.locator('main a[href="../changelog/"]').count() == 1, 'roadmap links the changelog')
    for u in ('/', '/contact/', '/invoice-generator/', '/merge-pdf/'):
        pg.goto(base + u); h = pg.eval_on_selector_all('footer a', 'a=>a.map(x=>x.getAttribute("href"))')
        ok(any(x.endswith('changelog/') for x in h) and any(x.endswith('roadmap/') for x in h), 'footer links on ' + u)
    ok(not errs, 'no console errors: ' + str(errs)); ok(not reqs, 'no outside requests: ' + str(reqs))
    b.close()
print(('FAILED %d' % len(fails)) if fails else 'info pages: all checks passed')
sys.exit(1 if fails else 0)
