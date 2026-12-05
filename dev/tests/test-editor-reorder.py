"""Editor: drag a page by its handle to a new place (drop line, Esc cancels, arrow keys on the handle, auto-scroll, Undo) and check the saved file:
page order, sizes and the form field that sits on a moved page. Run: python3 dev/tests/test-editor-reorder.py (needs dev/tests/serve.py on 8766)."""
import base64, pathlib, sys
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8766/'; TMP = pathlib.Path('/tmp')
fails = []; n = 0
def ok(c, m):
    global n; n += 1
    print('ok  ' if c else 'FAIL', m)
    if not c: fails.append(m)
MAKE = """async (count) => { const d = await PDFLib.PDFDocument.create(), f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  for (let i = 0; i < count; i++) { const p = d.addPage([500 + i * 20, 400]); p.drawText('P' + (i + 1) + ' text here', { x: 40, y: 300, size: 24, font: f }); }
  const t = d.getForm().createTextField('who'); t.setText('Kept'); t.addToPage(d.getPage(1), { x: 40, y: 100, width: 150, height: 24 });
  const u = await d.save(); let s = ''; u.forEach(b => s += String.fromCharCode(b)); return btoa(s); }"""
READ = """async (b64) => { const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const js = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise, out = { pages: [] };
  for (let i = 1; i <= js.numPages; i++) { const pg = await js.getPage(i), tc = await pg.getTextContent(); out.pages.push({ text: tc.items.map(x => x.str).join(' ').slice(0, 2), w: Math.round(pg.view[2]) }); }
  const d = await PDFLib.PDFDocument.load(bytes); try { out.field = d.getForm().getTextField('who').getText(); out.fieldPage = d.getPages().findIndex(p => p.node.Annots && p.node.Annots().size() > 0); } catch (e) { out.field = 'ERR ' + e.message; }
  return out; }"""
ORDER = "window.__dilia.order.slice()"
def save(pg):
    with pg.expect_download(timeout=60000) as d: pg.click('#go')
    f = TMP / ('edreorder-' + d.value.suggested_filename); d.value.save_as(f)
    return pg.evaluate(READ, base64.b64encode(f.read_bytes()).decode())
def handle(pg, k): pg.evaluate('window.scrollTo(0,0)'); pg.wait_for_timeout(250); pg.locator('.pblk').nth(k).locator('.pframe').hover(); return pg.locator('.pblk').nth(k).locator('[data-pa="drag"]')
def drag_to(pg, k, target_k, below=False, steps=6):
    h = handle(pg, k); hb = h.bounding_box(); tb = pg.locator('.pblk').nth(target_k).locator('.pframe').bounding_box()
    pg.mouse.move(hb['x'] + hb['width'] / 2, hb['y'] + hb['height'] / 2); pg.mouse.down()
    y = tb['y'] + (tb['height'] * 0.85 if below else tb['height'] * 0.15)
    pg.mouse.move(tb['x'] + tb['width'] / 2, y, steps=steps); pg.wait_for_timeout(80)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = br.new_context(accept_downloads=True, viewport={'width': 1300, 'height': 2400}); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.goto(B + 'edit-pdf/app/'); src = TMP / 'edreorder-src.pdf'; src.write_bytes(base64.b64decode(pg.evaluate(MAKE, 3)))
    pg.set_input_files('#pick', str(src)); pg.wait_for_timeout(1800)
    ok(pg.locator('.ptools [data-pa="drag"]').count() == 3, 'a drag handle on every page')
    ok(pg.get_attribute('.ptools [data-pa="drag"]', 'aria-label').startswith('Drag page 1'), 'handle has a clear name')
    # drop line while dragging
    drag_to(pg, 0, 2, below=True); ok(pg.locator('.pblk.dropa').count() == 1 and pg.locator('.pblk.dragging').count() == 1, 'drop line and dimmed page while dragging')
    pg.keyboard.press('Escape'); pg.mouse.up(); pg.wait_for_timeout(200)
    ok(pg.evaluate(ORDER) == [0, 1, 2] and pg.locator('.pblk.dragging').count() == 0 and pg.locator('.dropa,.dropb').count() == 0, 'Esc cancels: order unchanged, markers removed')
    # drop on the same place: nothing happens, no undo step
    drag_to(pg, 1, 1); pg.mouse.up(); pg.wait_for_timeout(200)
    ok(pg.evaluate(ORDER) == [0, 1, 2], 'dropping on its own place changes nothing')
    # move page 1 to the end
    drag_to(pg, 0, 2, below=True); pg.mouse.up(); pg.wait_for_timeout(1300)
    ok(pg.evaluate(ORDER) == [1, 2, 0], 'page 1 dragged to the end: %s' % pg.evaluate(ORDER))
    ok(pg.locator('.ptag').all_inner_texts() == ['1 / 3', '2 / 3', '3 / 3'], 'page numbers follow the new order')
    # move page 3 (old page 1) to the top
    drag_to(pg, 2, 0, below=False); pg.mouse.up(); pg.wait_for_timeout(1300)
    ok(pg.evaluate(ORDER) == [0, 1, 2], 'dragged back to the top: %s' % pg.evaluate(ORDER))
    # move page 1 between 2 and 3
    drag_to(pg, 0, 2, below=False); pg.mouse.up(); pg.wait_for_timeout(1300)
    ok(pg.evaluate(ORDER) == [1, 0, 2], 'dropped between pages: %s' % pg.evaluate(ORDER))
    pg.click('#undo'); pg.wait_for_timeout(1300); ok(pg.evaluate(ORDER) == [0, 1, 2], 'Undo puts the old order back')
    # keyboard: arrow down on page 1 handle
    h = handle(pg, 0); h.focus(); pg.keyboard.press('ArrowDown'); pg.wait_for_timeout(1300)
    ok(pg.evaluate(ORDER) == [1, 0, 2], 'arrow down on the handle moves the page: %s' % pg.evaluate(ORDER))
    ok(pg.evaluate("document.activeElement && document.activeElement.dataset.pa") == 'drag', 'focus stays on the moved page handle')
    pg.keyboard.press('ArrowDown'); pg.wait_for_timeout(1300); pg.keyboard.press('ArrowDown'); pg.wait_for_timeout(300)
    ok(pg.evaluate(ORDER) == [1, 2, 0], 'arrow down stops at the last page: %s' % pg.evaluate(ORDER))
    # save: order, sizes, field travels with its page
    r = save(pg)
    ok([x['text'] for x in r['pages']] == ['P2', 'P3', 'P1'] and [x['w'] for x in r['pages']] == [520, 540, 500], 'saved file has the new order and page sizes: %s' % r['pages'])
    ok(r['field'] == 'Kept' and r['fieldPage'] == 0, 'the form field moved with its page (field value %s, on page index %s)' % (r['field'], r['fieldPage']))
    # long document: auto-scroll while dragging near the bottom edge
    pg.goto(B + 'edit-pdf/app/'); big = TMP / 'edreorder-big.pdf'; big.write_bytes(base64.b64decode(pg.evaluate(MAKE, 12)))
    pg.set_viewport_size({'width': 1300, 'height': 800}); pg.set_input_files('#pick', str(big)); pg.wait_for_timeout(2500)
    h = handle(pg, 0); hb = h.bounding_box(); pg.mouse.move(hb['x'] + 5, hb['y'] + 5); pg.mouse.down(); pg.mouse.move(600, 790, steps=5); y0 = pg.evaluate('scrollY'); y1 = y0
    for _ in range(40):
        pg.wait_for_timeout(250); y1 = pg.evaluate('scrollY')
        if y1 > y0 + 1500: break
    ok(y1 > y0 + 1500, 'page scrolls by itself while dragging near the bottom (%s -> %s)' % (y0, y1))
    pg.mouse.up(); pg.wait_for_timeout(600); o = pg.evaluate(ORDER)
    ok(o[0] != 0 and sorted(o) == list(range(12)) and o.index(0) >= 2, 'dropped far down the document: page 1 now at place %s, no page lost' % (o.index(0) + 1))
    ok(not errs, 'no script errors: %s' % errs[:2])
    br.close()
print(n, 'checks,', len(fails), 'failed'); sys.exit(1 if fails else 0)
