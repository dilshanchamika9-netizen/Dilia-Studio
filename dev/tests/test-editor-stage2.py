"""Editor stage 2 (owner request 2 Dec 2026): line/arrow end handles, insert pages from another PDF, move pages up/down,
Links (web address, jump to page), Forms (create text field, text box, checkbox, dropdown), phone toolbar without sideways scroll.
The saved file is re-opened: page order, link actions, new form fields with their types and choices."""
import base64, pathlib, sys
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8766/'; TMP = pathlib.Path('/tmp')
fails = []; n = 0
def ok(c, m):
    global n; n += 1
    print('ok  ' if c else 'FAIL', m)
    if not c: fails.append(m)

MAKE = """async ([label, count]) => { const d = await PDFLib.PDFDocument.create(), f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  for (let i = 0; i < count; i++) { const p = d.addPage([500, 400]); p.drawText(label + (i + 1), { x: 40, y: 300, size: 24, font: f }); }
  if (label === 'A') { const t = d.getForm().createTextField('Text1'); t.addToPage(d.getPage(0), { x: 40, y: 40, width: 120, height: 20 }); }
  const u = await d.save(); let s = ''; u.forEach(b => s += String.fromCharCode(b)); return btoa(s); }"""
READ = """async (b64) => { const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const js = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise, out = { text: [], links: [] };
  for (let i = 1; i <= js.numPages; i++) { const pg = await js.getPage(i); out.text.push((await pg.getTextContent()).items.map(x => x.str).join(' ').trim());
    for (const a of await pg.getAnnotations()) if (a.subtype === 'Link') out.links.push({ page: i, url: a.url || null, dest: a.dest ? (await js.getPageIndex(a.dest[0])) + 1 : null }); }
  const d = await PDFLib.PDFDocument.load(bytes); out.fields = d.getForm().getFields().map(f => { const k = f instanceof PDFLib.PDFTextField ? 'PDFTextField' : f instanceof PDFLib.PDFCheckBox ? 'PDFCheckBox' : f instanceof PDFLib.PDFDropdown ? 'PDFDropdown' : 'other';
    return [f.getName(), k, k === 'PDFDropdown' ? f.getOptions() : null, k === 'PDFTextField' ? f.isMultiline() : null]; });
  return out; }"""

def drag(pg, x0, y0, x1, y1, page=0):
    pg.locator('.epage').nth(page).evaluate("e => e.scrollIntoView({ block: 'center', behavior: 'instant' })"); pg.wait_for_timeout(150)
    box = pg.locator('.epage').nth(page).bounding_box()
    pg.mouse.move(box['x'] + x0, box['y'] + y0); pg.mouse.down(); pg.mouse.move(box['x'] + (x0 + x1) / 2, box['y'] + (y0 + y1) / 2); pg.mouse.move(box['x'] + x1, box['y'] + y1); pg.mouse.up(); pg.wait_for_timeout(150)
def tool(pg, t, menu=None):
    if menu: pg.click(f'.etool[data-m="{menu}"]'); pg.wait_for_timeout(80)
    pg.click(f'.etool[data-t="{t}"]'); pg.wait_for_timeout(80)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = br.new_context(accept_downloads=True, viewport={'width': 1300, 'height': 1300}); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.goto(B + 'edit-pdf/app/')
    a = TMP / 'st2-a.pdf'; a.write_bytes(base64.b64decode(pg.evaluate(MAKE, ['A', 3])))
    bq = TMP / 'st2-b.pdf'; bq.write_bytes(base64.b64decode(pg.evaluate(MAKE, ['B', 2])))
    pg.set_input_files('#pick', str(a)); pg.wait_for_timeout(1800)

    # 1) line end handle
    tool(pg, 'line', 'shapes'); drag(pg, 60, 200, 200, 200)
    pg.click('.etool[data-t="select"]'); pg.locator('.oline').first.click(); pg.wait_for_timeout(100)
    ok(pg.locator('.oline .eh').count() == 2, 'selected line shows two end handles')
    pg.locator('.epage').nth(0).evaluate("e => e.scrollIntoView({ block: 'center', behavior: 'instant' })"); pg.wait_for_timeout(150)
    h = pg.locator('.oline .eh').nth(1).bounding_box(); bx = pg.locator('.epage').nth(0).bounding_box()
    pg.mouse.move(h['x'] + 7, h['y'] + 7); pg.mouse.down(); pg.mouse.move(bx['x'] + 260, bx['y'] + 280, steps=5); pg.mouse.up(); pg.wait_for_timeout(150)
    pts = pg.evaluate("window.__dilia.objs[0].pts"); S = pg.evaluate("window.__dilia.S")
    ok(abs(pts[0][0] * S - 60) < 3 and abs(pts[1][0] * S - 260) < 4 and abs(pts[1][1] * S - 280) < 4, f'end point dragged, start kept ({pts}, scale {S})')

    # 2) insert pages from another PDF before page 2, 3) move a page
    pg.locator('.pblk').nth(1).locator('[data-pa="insm"]').click(); pg.wait_for_timeout(100)
    ok(pg.locator('.pblk').nth(1).locator('.pinsm').is_visible(), 'Insert page here offers Blank page and Pages from a PDF')
    with pg.expect_file_chooser() as fc: pg.locator('.pblk').nth(1).locator('[data-pa="insf"]').click()
    fc.value.set_files(str(bq)); pg.wait_for_timeout(1500)
    ok(pg.locator('.pblk').count() == 5, f'two pages inserted ({pg.locator(".pblk").count()})')
    pg.locator('.pblk').nth(4).locator('[data-pa="up"]').click(); pg.wait_for_timeout(300)        # A3 moves above A2
    pg.click('#undo'); pg.wait_for_timeout(200); pg.click('#redo'); pg.wait_for_timeout(300)
    # now order: A1, B1, B2, A3, A2

    # 4) links
    tool(pg, 'link'); drag(pg, 40, 80, 220, 110)
    ok(pg.is_disabled('#go'), 'link without address blocks saving')
    pg.fill('#pUrl', 'https://getdilia.com/'); pg.wait_for_timeout(100); ok(not pg.is_disabled('#go'), 'link with https address allows saving')
    tool(pg, 'link'); drag(pg, 40, 130, 220, 160)
    pg.select_option('#pLto', '4'); pg.wait_for_timeout(100)
    # 5) form fields
    tool(pg, 'f-text', 'forms'); drag(pg, 260, 40, 440, 64)
    ok(pg.evaluate("window.__dilia.objs.filter(o => o.type === 'field')[0].name") == 'Text2', 'new field name avoids the existing Text1')
    pg.fill('#pFname', 'Text1'); pg.wait_for_timeout(100); ok(pg.is_disabled('#go'), 'a name already in the PDF blocks saving')
    pg.fill('#pFname', 'Full name'); pg.wait_for_timeout(100); ok(not pg.is_disabled('#go'), 'unique name allows saving')
    tool(pg, 'f-area', 'forms'); drag(pg, 260, 80, 460, 160)
    tool(pg, 'f-check', 'forms'); drag(pg, 260, 180, 261, 181)
    tool(pg, 'f-drop', 'forms'); drag(pg, 300, 180, 460, 204)
    pg.fill('#pOpts', 'Red, Green, Blue'); pg.wait_for_timeout(100)

    with pg.expect_download(timeout=60000) as d: pg.click('#go')
    f = TMP / 'st2-out.pdf'; d.value.save_as(f); r = pg.evaluate(READ, base64.b64encode(f.read_bytes()).decode())
    ok(r['text'] == ['A1', 'B1', 'B2', 'A3', 'A2'], f'page order with inserted and moved pages ({r["text"]})')
    ok({'page': 1, 'url': 'https://getdilia.com/', 'dest': None} in r['links'], f'web link saved ({r["links"]})')
    ok(any(l['dest'] == 4 for l in r['links']), 'page link jumps to page 4')
    F = {x[0]: x for x in r['fields']}
    ok('Text1' in F and 'Full name' in F and F['Full name'][1] == 'PDFTextField' and F['Full name'][3] is False, f'text field created ({list(F)})')
    ok(F.get('TextBox1', [0, 0, 0, None])[3] is True, 'text box is multi-line')
    ok(F.get('Check1', [0, ''])[1] == 'PDFCheckBox', 'checkbox created')
    ok(F.get('Dropdown1', [0, '', []])[2] == ['Red', 'Green', 'Blue'], f'dropdown choices ({F.get("Dropdown1")})')
    # the new fields can be filled in the Fill forms tool

    # 6) phone: every tool reachable without sideways scrolling
    m = br.new_page(viewport={'width': 390, 'height': 844}); m.on('pageerror', lambda e: errs.append(str(e)[:200]))
    m.goto(B + 'edit-pdf/app/'); m.set_input_files('#pick', str(a)); m.wait_for_timeout(1500)
    sw = m.evaluate("(() => { const t = document.querySelector('.etools'); return [t.scrollWidth, t.clientWidth]; })()")
    inside = m.evaluate("[...document.querySelectorAll('.etools > .etool, .etools > .emenu')].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })")
    ok(sw[0] <= sw[1] + 1 and inside, f'phone toolbar wraps, nothing off screen ({sw})')
    ok(not errs, f'no page errors {errs}')
    br.close()
print(f'{n - len(fails)}/{n} passed'); sys.exit(1 if fails else 0)
