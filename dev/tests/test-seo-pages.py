"""Dilia PDF landing pages (owner request 4 Dec 2026): the 5 new/renamed pages load, have the right title and heading, every link in
their main text resolves, no console errors, no outside requests. Plus the claims they make: editing a PDF sends no file (no POST, no
request carrying the file name or text, nothing leaves the site) and the saved file has no watermark text.
Run: python3 dev/tests/test-seo-pages.py (needs dev/tests/serve.py on 8766)."""
import base64, pathlib, re, sys
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8766/'; TMP = pathlib.Path('/tmp')
fails = []
def ok(c, m):
    print('ok  ' if c else 'FAIL', m)
    if not c: fails.append(m)
PAGES = {'dilia-pdf/': 'Dilia PDF', 'free-pdf-editor/': 'Free PDF editor', 'edit-pdf-without-uploading/': 'Edit a PDF without uploading it',
         'offline-pdf-editor/': 'Free offline PDF editor', 'free-pdf-editor-for-windows/': 'Dilia PDF for Windows'}
MAKE = """async () => { const d = await PDFLib.PDFDocument.create(), f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  const p = d.addPage([500, 400]); p.drawText('UNIQUEBODY9137', { x: 40, y: 300, size: 24, font: f });
  const u = await d.save(); let s = ''; u.forEach(b => s += String.fromCharCode(b)); return btoa(s); }"""
READ = """async (b64) => { const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const js = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise; const out = [];
  for (let i = 1; i <= js.numPages; i++) out.push((await (await js.getPage(i)).getTextContent()).items.map(x => x.str).join(' ')); return out.join(' | '); }"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = br.new_context(accept_downloads=True, viewport={'width': 1300, 'height': 1300}); pg = ctx.new_page(); errs = []; reqs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.on('request', lambda r: reqs.append((r.method, r.url, r.post_data or '')))
    for slug, h1 in PAGES.items():
        pg.goto(B + slug); ok(h1 in pg.inner_text('h1'), slug + ' heading')
        t = pg.title(); ok(len(t) <= 66 and 'PDF' in t, slug + ' title: ' + t)
        d = pg.get_attribute('meta[name=description]', 'content'); ok(60 <= len(d) <= 160, slug + ' description length %d' % len(d))
        ok(pg.locator('link[rel=canonical]').count() == 1, slug + ' canonical')
        hrefs = pg.eval_on_selector_all('main a', 'a=>a.map(x=>x.href)')
        for h in sorted(set(x.split('#')[0] for x in hrefs if x.startswith(B))):
            r = ctx.request.get(h); ok(r.status == 200, slug + ' link ' + h + ' -> %d' % r.status)
        ok(pg.locator('footer a[href$="dilia-pdf/"]').count() >= 1, slug + ' footer links Dilia PDF')
    ok(any('free-pdf-editor-for-windows' in x for x in [pathlib.Path('_redirects').read_text()]) and '/dilia-pdf-windows/ /free-pdf-editor-for-windows/ 301' in pathlib.Path('_redirects').read_text(), 'old Windows address redirects')
    pg.goto(B); ok(pg.locator('a[href="dilia-pdf/"]').count() >= 1, 'home page links Dilia PDF')
    # new guides: load, links resolve, link to the landing pages, name no other company
    BRANDS = ['sejda', 'ilovepdf', 'smallpdf', 'pdf24', 'pdfgear', 'pdf candy', 'stirling', 'adobe', 'acrobat', 'foxit', 'canva', 'xodo', 'nitro', 'wondershare', 'updf']
    for slug in ('make-a-pdf-editable', 'free-pdf-editor-no-watermark', 'edit-pdf-privately', 'edit-pdf-on-windows-free', 'edit-pdf-on-phone', 'convert-pdf-to-word-and-edit', 'create-a-fillable-pdf-form', 'add-text-to-a-pdf'):
        pg.goto(B + 'blog/' + slug + '/'); txt = pg.inner_text('main').lower()
        ok(pg.locator('h1').count() == 1 and len(txt) > 1500, slug + ' has a heading and real content (%d chars)' % len(txt))
        ok(not [b for b in BRANDS if b in txt], slug + ' names no other company: ' + str([b for b in BRANDS if b in txt]))
        ok(pg.locator('main a[href$="/dilia-pdf/"]').count() == 1, slug + ' links Dilia PDF')
        for h in sorted(set(x.split('#')[0] for x in pg.eval_on_selector_all('main a', 'a=>a.map(x=>x.href)') if x.startswith(B))):
            r = ctx.request.get(h); ok(r.status == 200, slug + ' link ' + h + ' -> %d' % r.status)
    pg.goto(B + 'blog/'); ok(pg.locator('a[href="make-a-pdf-editable/"]').count() == 1, 'blog index lists the new guides')
    # no-upload + no-watermark claims
    pg.goto(B + 'edit-pdf/app/'); src = TMP / 'UNIQUEFILENAME9137.pdf'; src.write_bytes(base64.b64decode(pg.evaluate(MAKE)))
    pg.wait_for_timeout(500); reqs.clear()
    pg.set_input_files('#pick', str(src)); pg.wait_for_timeout(1800)
    pg.click('.etool[data-t="text"]'); pg.wait_for_timeout(100)
    bb = pg.locator('.epage').first.bounding_box(); pg.mouse.click(bb['x'] + 120, bb['y'] + 150); pg.wait_for_timeout(200); pg.keyboard.type('TYPEDTEXT4471'); pg.wait_for_timeout(150)
    with pg.expect_download(timeout=30000) as dl: pg.click('#go')
    out = TMP / 'seo-out.pdf'; dl.value.save_as(out); pg.wait_for_timeout(500)
    ok(all(m == 'GET' for m, u, d in reqs), 'editing sent no POST/PUT: ' + str([(m, u) for m, u, d in reqs if m != 'GET']))
    ok(all(u.startswith(B) or u.startswith('data:') or u.startswith('blob:') for m, u, d in reqs), 'editing made no outside request: ' + str([u for m, u, d in reqs if not u.startswith((B, 'data:', 'blob:'))]))
    ok(not any(('UNIQUEFILENAME9137' in u or 'UNIQUEBODY9137' in u or 'TYPEDTEXT4471' in u or d) for m, u, d in reqs), 'no request carries the file name, text or any body')
    txt = pg.evaluate(READ, base64.b64encode(out.read_bytes()).decode()); print('saved text:', txt)
    ok('UNIQUEBODY9137' in txt and 'TYPEDTEXT4471' in txt, 'saved file has the original and typed text')
    ok(not re.search(r'watermark|trial|demo|dilia', txt, re.I), 'saved file has no watermark text')
    ok(not errs, 'no console errors: ' + str(errs))
    br.close()
print(('FAILED %d' % len(fails)) if fails else 'seo pages: all checks passed'); sys.exit(1 if fails else 0)
