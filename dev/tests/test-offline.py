"""Connection lost after a PDF tool page has loaded: adding a file and saving the result must still work.
Uses its own server and really shuts it down (browser "offline mode" does not cover service workers)."""
import base64, functools, http.server, pathlib, socketserver, sys, tempfile, threading
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'dev' / 'tests'))
PORT = 8791
src = (ROOT / 'dev' / 'tests' / 'serve.py').read_text().split('socketserver.ThreadingTCPServer.allow_reuse_address')[0]
ns = {'__file__': str(ROOT / 'dev' / 'tests' / 'serve.py')}; exec(src, ns)   # same handler and real _headers as the other tests
DOWN = threading.Event()
class H(ns['Strict']):
    def handle_one_request(self):
        if DOWN.is_set(): self.close_connection = True; return   # connection dropped without an answer
        super().handle_one_request()
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()   # nothing may come from the browser's own HTTP cache
socketserver.ThreadingTCPServer.allow_reuse_address = True
socketserver.ThreadingTCPServer.daemon_threads = True
srv = socketserver.ThreadingTCPServer(('127.0.0.1', PORT), functools.partial(H, directory=str(ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
PDF = (ROOT / 'dev' / 'tests' / 'fixtures')
_fx = [f for f in PDF.glob('*.pdf') if not f.name.startswith(('edit-', 'mx-'))]       # the font-test fixtures are one-page files and must not change which file this test uses
pdf = str(sorted(_fx, key=lambda p: p.stat().st_size)[len(_fx) // 2])
B = f'http://localhost:{PORT}/'
fails = []
locked = pathlib.Path(tempfile.mkdtemp()) / 'locked.pdf'
ACT = {'merge-pdf': (None, 'Merge and download'), 'rotate-pdf': ('All right', 'Save rotated PDF'), 'pdf-to-jpg': (None, 'Save as images'),
       'split-pdf': (None, 'Split and download'), 'delete-pdf-pages': ('Odd pages', 'Delete pages and download'), 'protect-pdf': ('password', 'Protect and download'),
       'watermark-pdf': (None, 'Add watermark and download'), 'add-page-numbers-to-pdf': (None, 'Add numbers and download'),
       'extract-pdf-pages': ('Odd', 'Extract and download'), 'fast-web-view-pdf': (None, 'Optimise and download'), 'repair-pdf': (None, 'Repair and download')}
def ok(c, m):
    print(('PASS ' if c else 'FAIL ') + m); c or fails.append(m)
CASES = [('merge-pdf', 2), ('compress-pdf', 1), ('rotate-pdf', 1), ('pdf-to-jpg', 1), ('split-pdf', 1), ('delete-pdf-pages', 1),
         ('protect-pdf', 1), ('repair-pdf', 1), ('fast-web-view-pdf', 1), ('watermark-pdf', 1), ('add-page-numbers-to-pdf', 1), ('extract-pdf-pages', 1), ('edit-pdf', 1), ('sign-pdf', 1)]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for slug, n in CASES:
        DOWN.clear()
        c = b.new_context(accept_downloads=True); pg = c.new_page(); errs = []; lost = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:120]))
        c.on('requestfailed', lambda r: lost.append(r.url.replace(B, '')))
        pg.goto(B + slug + '/app/', wait_until='load')   # the tool screen; the address itself opens the PDF workspace
        ready = False
        for _ in range(100):   # polled with evaluate(): the site's security policy blocks wait_for_function
            ready = pg.evaluate("""async () => { if (!navigator.serviceWorker.controller) return false;
                const k = (await (await caches.open('dilia-assets-v1')).keys()).map(r => r.url), has = f => k.some(u => u.endsWith(f));
                if (document.querySelector('script[src$="filetool.js"]') && !(has('qpdf.js') && has('qpdf.wasm'))) return false;
                return has('guard-worker.js') && has('pdf-lib.min.js') && (!window.pdfjsLib || has('pdf.worker.min.mjs')); }""")
            if ready: break
            pg.wait_for_timeout(200)
        ok(ready, f'{slug}: tool files saved after the page loaded')
        DOWN.set()
        pg.locator('input[type=file]').first.set_input_files([pdf] * n)
        pg.wait_for_timeout(3000)
        body = pg.locator('body').inner_text()
        ok('could not be read' not in body and 'Add a PDF to start' not in body and 'Add at least one PDF' not in body, f'{slug}: file accepted with the connection down')
        print('   shows:', ' / '.join(x for x in pg.locator('main').first.inner_text().split('\n') if x.strip())[-220:])
        print('   buttons:', [t.strip() for t in pg.locator('button:visible').all_inner_texts() if t.strip()][:14])
        print('   lost:', sorted(set(lost))[:6], 'errors:', errs[:3])
        if slug in ACT:
            try:
                if ACT[slug][0] == 'password':
                    for box in pg.locator('main input[type=password]:visible').all(): box.fill('Test-pass-123')
                elif ACT[slug][0]: pg.get_by_role('button', name=ACT[slug][0], exact=True).click()
                with pg.expect_download(timeout=30000) as d: pg.get_by_role('button', name=ACT[slug][1], exact=True).click()
                out = pathlib.Path(d.value.path()).read_bytes()
                ok(out[:4] in (b'%PDF', b'PK\x03\x04') and len(out) > 500, f'{slug}: result saved with the connection down ({d.value.suggested_filename}, {len(out)} bytes)')
                if slug == 'protect-pdf': locked.write_bytes(out)
            except Exception as e: ok(False, f'{slug}: result not saved: {str(e)[:150]}')
        c.close()
    # a locked file opened on Unlock PDF with the connection down: two separate background jobs after the loss
    DOWN.clear()
    c = b.new_context(accept_downloads=True); pg = c.new_page()
    pg.goto(B + 'unlock-pdf/app/', wait_until='load'); pg.wait_for_timeout(6000); DOWN.set()
    try:
        pg.locator('input[type=file]').first.set_input_files(str(locked)); pg.wait_for_timeout(3000)
        pg.locator('main input[type=password]:visible').first.fill('Test-pass-123')
        with pg.expect_download(timeout=30000) as d: pg.locator('button:visible', has_text='download').last.click()
        ok(pathlib.Path(d.value.path()).read_bytes()[:4] == b'%PDF', 'unlock-pdf: locked file unlocked with the connection down')
    except Exception as e: ok(False, f'unlock-pdf: {str(e)[:150]} | ' + pg.locator('main').first.inner_text()[-200:])
    c.close()
    # edit, sign and compress: save after the loss
    tmp = pathlib.Path(tempfile.mkdtemp())
    DOWN.clear()   # a large noisy photo inside a PDF, so Compress has something to shrink (made in the browser: no extra libraries)
    c = b.new_context(); pg = c.new_page(); pg.goto(B + 'compress-pdf/app/', wait_until='load')
    data = pg.evaluate("""async () => { const k = document.createElement('canvas'); k.width = 1800; k.height = 1400; const x = k.getContext('2d'), d = x.createImageData(1800, 1400);
        for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : 90 + Math.random() * 90; x.putImageData(d, 0, 0);
        const doc = await PDFLib.PDFDocument.create(), img = await doc.embedJpg(k.toDataURL('image/jpeg', 1));
        doc.addPage([1296, 1008]).drawImage(img, { x: 0, y: 0, width: 1296, height: 1008 }); return doc.saveAsBase64(); }""")
    (tmp / 'photo.pdf').write_bytes(base64.b64decode(data)); c.close()
    for slug in ('edit-pdf', 'sign-pdf', 'compress-pdf'):
        DOWN.clear()
        c = b.new_context(accept_downloads=True); pg = c.new_page()
        pg.goto(B + slug + '/app/', wait_until='load')   # the tool screen; the address itself opens the PDF workspace; pg.wait_for_timeout(6000); DOWN.set()
        try:
            pg.locator('input[type=file]').first.set_input_files(str(tmp / 'photo.pdf') if slug == 'compress-pdf' else pdf); pg.wait_for_timeout(3500)
            if slug == 'sign-pdf':   # the signature window opens by itself: draw, place it
                r = pg.locator('#signPad').bounding_box(); pg.mouse.move(r['x'] + 40, r['y'] + 90); pg.mouse.down(); pg.mouse.move(r['x'] + 300, r['y'] + 60, steps=8); pg.mouse.up()
                pg.get_by_role('button', name='Place signature', exact=True).click(); pg.wait_for_timeout(600)
                if pg.locator('#signDlg[open]').count(): raise AssertionError('signature window did not close')
                page1 = pg.locator('main canvas').first.bounding_box(); pg.mouse.click(page1['x'] + 150, page1['y'] + 150); pg.wait_for_timeout(500)
            elif slug == 'edit-pdf':
                pg.get_by_role('button', name='Shapes', exact=False).first.click(); pg.get_by_role('button', name='Rectangle', exact=True).click()
                box = pg.locator('main canvas').first.bounding_box(); x, y = box['x'] + 60, box['y'] + 60
                pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x + 120, y + 70, steps=6); pg.mouse.up(); pg.wait_for_timeout(500)
            with pg.expect_download(timeout=30000) as d: pg.get_by_role('button', name='Compress and download' if slug == 'compress-pdf' else 'Save and download', exact=True).click()
            ok(pathlib.Path(d.value.path()).read_bytes()[:4] == b'%PDF', f'{slug}: result saved with the connection down')
        except Exception as e: ok(False, f'{slug}: result not saved: {str(e)[:150]} | ' + pg.locator('main').first.inner_text()[-200:])
        c.close()
    # back online: the saved copy is never used while the network answers
    DOWN.clear()
    c = b.new_context(); pg = c.new_page(); pg.goto(B + 'merge-pdf/app/', wait_until='load'); pg.wait_for_timeout(2000)
    pg.evaluate("async () => { const c = await caches.open('dilia-assets-v1'); await c.put(new URL('../../assets/countrydata.json', location.href).href, new Response('STALE')); }")
    t = pg.evaluate("fetch('../../assets/countrydata.json').then(r => r.text())")
    ok(t != 'STALE' and len(t) > 100, 'online: the fresh file wins over the saved copy')
    kept = pg.evaluate("(async () => (await (await caches.open('dilia-assets-v1')).keys()).map(r => new URL(r.url).pathname))()")
    ok(all(k.startswith('/assets/') for k in kept), 'only site files under assets/ are saved')
    c.close()
    b.close()
srv.shutdown()
sys.exit(1 if fails else 0)
