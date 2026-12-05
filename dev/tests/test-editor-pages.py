"""Editor stage 1 (owner request 2 Dec 2026, Sejda parity): Annotate menu (highlight, underline, strikeout, draw), Shapes menu
(rectangle, ellipse, line, arrow, fill), page bar (delete, zoom in/out, rotate left/right, insert blank page) with undo.
Every saved file is re-opened with pdf.js and pdf-lib: page count, page order, page sizes, rotations, drawn marks, form field kept."""
import base64, pathlib, sys
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8766/'; TMP = pathlib.Path('/tmp')
fails = []; n = 0
def ok(c, m):
    global n; n += 1
    print('ok  ' if c else 'FAIL', m)
    if not c: fails.append(m)

# 3 pages of different widths, text P1..P3, a text field on page 2
MAKE = """async () => { const d = await PDFLib.PDFDocument.create(), f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  for (let i = 0; i < 3; i++) { const p = d.addPage([500 + i * 20, 400]); p.drawText('P' + (i + 1) + ' text here', { x: 40, y: 300, size: 24, font: f }); }
  const t = d.getForm().createTextField('who'); t.setText('Kept'); t.addToPage(d.getPage(1), { x: 40, y: 100, width: 150, height: 24 });
  const u = await d.save(); let s = ''; u.forEach(b => s += String.fromCharCode(b)); return btoa(s); }"""
READ = """async (b64) => { const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const js = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise, out = { pages: [] };
  for (let i = 1; i <= js.numPages; i++) { const pg = await js.getPage(i), tc = await pg.getTextContent(), ops = await pg.getOperatorList();
    out.pages.push({ text: tc.items.map(x => x.str).join(' '), w: Math.round(pg.view[2]), rot: pg.rotate, paths: ops.fnArray.filter(f => f === pdfjsLib.OPS.constructPath).length }); }
  const d = await PDFLib.PDFDocument.load(bytes); try { out.field = d.getForm().getTextField('who').getText(); } catch (e) { out.field = 'ERR ' + e.message; }
  return out; }"""

def save(pg):
    with pg.expect_download(timeout=60000) as d: pg.click('#go')
    f = TMP / ('edpages-' + d.value.suggested_filename); d.value.save_as(f)
    return pg.evaluate(READ, base64.b64encode(f.read_bytes()).decode())

def drag(pg, sel, x0, y0, x1, y1, page=0):
    box = pg.locator('.epage').nth(page).bounding_box()
    pg.mouse.move(box['x'] + x0, box['y'] + y0); pg.mouse.down(); pg.mouse.move(box['x'] + (x0 + x1) / 2, box['y'] + (y0 + y1) / 2); pg.mouse.move(box['x'] + x1, box['y'] + y1); pg.mouse.up(); pg.wait_for_timeout(150)

def pick(pg, menu, tool):
    pg.click(f'.etool[data-m="{menu}"]'); pg.wait_for_timeout(100)
    vis = pg.locator(f'.etool[data-t="{tool}"]').is_visible(); ok(vis, f'{menu} menu opens and shows {tool}')
    pg.click(f'.etool[data-t="{tool}"]'); pg.wait_for_timeout(80)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = br.new_context(accept_downloads=True, viewport={'width': 1300, 'height': 1300}); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.goto(B + 'edit-pdf/app/'); b64 = pg.evaluate(MAKE); src = TMP / 'edpages-src.pdf'; src.write_bytes(base64.b64decode(b64))
    pg.set_input_files('#pick', str(src)); pg.wait_for_timeout(1800)
    ok(pg.locator('.pblk').count() == 3 and pg.locator('.ptools [data-pa="del"]').count() == 3, 'page bar shown on every page')
    ok(pg.locator('.pins').count() == 4, '"+" add-page button before each page and after the last')

    # tools on page 1
    pick(pg, 'annot', 'underline'); drag(pg, 0, 50, 90, 200, 104)
    pick(pg, 'annot', 'strike'); drag(pg, 0, 50, 130, 200, 144)
    pick(pg, 'shapes', 'ellipse'); drag(pg, 0, 250, 150, 400, 250)
    pg.click('.pfill[data-fill="#ffe500"]'); pg.wait_for_timeout(80); pg.click('.pcol[data-col="#009fe3"]'); pg.wait_for_timeout(80)
    pick(pg, 'shapes', 'line'); drag(pg, 0, 60, 300, 300, 330)
    pick(pg, 'shapes', 'arrow'); drag(pg, 0, 60, 350, 300, 380)
    pick(pg, 'shapes', 'box')
    ok(pg.get_attribute('.etool[data-m="shapes"]', 'aria-pressed') == 'true', 'Shapes button shows as active while a shape tool is on')
    n0 = pg.evaluate("window.__dilia.objs.length"); bx = pg.locator('.layer').first.bounding_box()
    pg.mouse.click(bx['x'] + 200, bx['y'] + 250); pg.wait_for_timeout(120)
    ok(pg.evaluate("window.__dilia.objs.length") == n0, 'a plain click with a shape tool draws nothing')
    pg.mouse.click(bx['x'] + 202, bx['y'] + 252); pg.wait_for_timeout(120)
    ok(pg.evaluate("window.__dilia.objs.length") == n0, 'clicking again still draws nothing')
    drag(pg, 0, 320, 300, 420, 360)
    ok(pg.evaluate("document.querySelector('.etool[data-t=select]').getAttribute('aria-pressed')") == 'true', 'after one drag the tool returns to Select')
    pg.mouse.click(bx['x'] + 40, bx['y'] + 40); pg.wait_for_timeout(100)
    ok(pg.evaluate("window.__dilia.objs.length") == n0 + 1, 'a click after drawing does not add a second shape')
    types = pg.evaluate("window.__dilia.objs.map(o => o.type)")
    ok(types == ['underline', 'strike', 'ellipse', 'line', 'arrow', 'box'], f'six marks created ({types})')
    ok(pg.evaluate("window.__dilia.objs[2].fillc === '#ffe500' && window.__dilia.objs[2].color === '#009fe3'"), 'ellipse fill colour and line colour set separately')

    # page actions: delete page 3, insert blank before page 2, rotate page 1 right, zoom in/out
    z0 = pg.inner_text('#zv'); pg.locator('.pblk').nth(0).locator('[data-pa="zin"]').click(); pg.wait_for_timeout(200)
    ok(pg.inner_text('#zv') != z0, f'page-bar zoom in works ({z0} -> {pg.inner_text("#zv")})')
    pg.locator('.pblk').nth(0).locator('[data-pa="zout"]').click(); pg.wait_for_timeout(200); ok(pg.inner_text('#zv') == z0, 'page-bar zoom out works')
    pg.locator('.pblk').nth(2).locator('[data-pa="del"]').click(); pg.wait_for_timeout(300)
    ok(pg.locator('.pblk').count() == 2, 'delete removes the page')
    pg.click('#undo'); pg.wait_for_timeout(300); ok(pg.locator('.pblk').count() == 3, 'undo brings the page back')
    pg.locator('.pblk').nth(2).locator('[data-pa="del"]').click(); pg.wait_for_timeout(300)
    pg.locator('.pblk').nth(1).locator('[data-pa="insm"]').click(); pg.locator('.pblk').nth(1).locator('[data-pa="ins"]').click(); pg.wait_for_timeout(300)
    ok(pg.locator('.pblk').count() == 3 and pg.inner_text('.pblk >> nth=1 >> .ptag') == '2 / 3', 'blank page inserted as page 2')
    pick(pg, 'shapes', 'box'); drag(pg, 0, 60, 60, 200, 140, page=1)
    pg.locator('.pblk').nth(0).locator('[data-pa="rr"]').click(); pg.wait_for_timeout(300)
    fr = pg.locator('.pframe').nth(0).bounding_box(); ok(fr['height'] > fr['width'], 'rotated page shows turned on screen')
    # drawing on the rotated page lands where the pointer is
    pick(pg, 'shapes', 'box'); n0 = pg.evaluate("window.__dilia.objs.length")
    drag(pg, 0, 30, 30, 90, 90)          # top-left of the turned page = bottom-left of the unturned page
    o = pg.evaluate("window.__dilia.objs[window.__dilia.objs.length - 1]")
    ok(pg.evaluate("window.__dilia.objs.length") == n0 + 1 and o['x'] < 150 and o['y'] > 250, f'pointer mapped through the rotation (x={o["x"]:.0f}, y={o["y"]:.0f})')
    pg.keyboard.press('Delete')

    r = save(pg); P = r['pages']
    ok(len(P) == 3, f'saved file has 3 pages ({len(P)})')
    if len(P) == 3:
        ok('P1' in P[0]['text'] and P[1]['text'].strip() == '' and 'P2' in P[2]['text'], f'page order P1, blank, P2 ({[x["text"][:6] for x in P]})')
        ok(P[0]['rot'] == 90 and P[1]['rot'] == 0 and P[2]['rot'] == 0, f'page 1 turned 90 ({[x["rot"] for x in P]})')
        ok(P[1]['w'] == 520, f'blank page takes the size of the page it was inserted before ({P[1]["w"]})')
        ok(P[0]['paths'] >= 6, f'page 1 marks saved as drawings ({P[0]["paths"]} paths)')
        ok(P[1]['paths'] >= 1, 'box on the blank page saved')
        ok(all('P3' not in x['text'] for x in P), 'deleted page is gone')
    ok(r['field'] == 'Kept', f'form field survives the page changes ({r["field"]})')

    # page changes alone enable Download
    pg.goto(B + 'edit-pdf/app/'); pg.set_input_files('#pick', str(src)); pg.wait_for_timeout(1500)
    ok(pg.is_disabled('#go'), 'nothing changed: Download disabled')
    pg.locator('.pblk').nth(1).locator('[data-pa="rl"]').click(); pg.wait_for_timeout(200)
    ok(not pg.is_disabled('#go'), 'a rotation alone enables Download')
    r = save(pg); ok([x['rot'] for x in r['pages']] == [0, 270, 0], f'rotate left saved as 270 ({[x["rot"] for x in r["pages"]]})')
    pg.locator('.pblk').nth(0).locator('[data-pa="del"]').click(); pg.locator('.pblk').nth(0).locator('[data-pa="del"]').click(); pg.wait_for_timeout(200)
    pg.locator('.pblk').nth(0).locator('[data-pa="del"]').click(); pg.wait_for_timeout(200)
    ok(pg.locator('.pblk').count() == 1, 'the last page cannot be deleted')

    # every shape in the library: draw, fill, save, and the fill/line colours land in the file
    SH = ['roundrect', 'para', 'tri', 'rtri', 'diamond', 'pent', 'hex', 'arr-r', 'arr-l', 'arr-u', 'arr-d', 'star4', 'star5', 'star6', 'callrect', 'callov', 'cloud', 'heart', 'bolt']
    pg.goto(B + 'edit-pdf/app/'); pg.set_input_files('#pick', str(src)); pg.wait_for_timeout(1500)
    ok(pg.locator('.egrid .etool').count() == 24, f'Shapes menu has 24 shapes ({pg.locator(".egrid .etool").count()})')
    for k, sh in enumerate(SH):
        pg.click('.etool[data-m="shapes"]'); pg.click(f'.etool[data-t="sh-{sh}"]')
        x, y = 20 + (k % 5) * 95, 20 + (k // 5) * 90; drag(pg, 0, x, y, x + 80, y + 70)
        if k == 0: pg.click('.pfill[data-fill="#8ef0a8"]'); pg.click('.pcol[data-col="#7a5cff"]')
    o = pg.evaluate("window.__dilia.objs.map(o => [o.type, o.kind, o.fillc, o.color])")
    ok(len(o) == 19 and all(x[0] == 'shape' for x in o), f'19 shapes drawn ({len(o)})')
    ok(o[1][2] == '#8ef0a8' and o[1][3] == '#7a5cff', f'next shape reuses the last fill and line colour ({o[1]})')
    ok(pg.locator('.oshp path').count() == 19, 'shapes visible on the page')
    pg.click('.etool[data-t="select"]'); pg.click('.oshp >> nth=4'); pg.click('.pfill.pnone'); ok(pg.evaluate("window.__dilia.objs[4].fillc") is None, 'No fill clears the inside')
    COL = """async (b64) => { const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); const js = await pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise;
      const ops = await (await js.getPage(1)).getOperatorList(), f = [], s = [];
      ops.fnArray.forEach((fn, i) => { if (fn === pdfjsLib.OPS.setFillRGBColor) f.push(ops.argsArray[i][0]); if (fn === pdfjsLib.OPS.setStrokeRGBColor) s.push(ops.argsArray[i][0]); });
      return [f, s, ops.fnArray.filter(x => x === pdfjsLib.OPS.constructPath).length]; }"""
    with pg.expect_download(timeout=60000) as d: pg.click('#go')
    fo = TMP / 'edshapes.pdf'; d.value.save_as(fo); fcol, scol, npath = pg.evaluate(COL, base64.b64encode(fo.read_bytes()).decode())
    ok(npath >= 19, f'19 shapes saved as paths ({npath})')
    ok(any(str(c).lower() in ('#8ef0a8',) for c in fcol), f'fill colour in the file ({fcol[:4]})')
    ok(any(str(c).lower() == '#7a5cff' for c in scol), f'line colour in the file ({scol[:4]})')
    # mobile: menus usable at 390 px
    m = br.new_page(viewport={'width': 390, 'height': 844}); m.on('pageerror', lambda e: errs.append(str(e)[:200]))
    m.goto(B + 'annotate-pdf/app/'); m.set_input_files('#pick', str(src)); m.wait_for_timeout(1500)
    m.click('.etool[data-m="shapes"]'); m.wait_for_timeout(150); lb = m.locator('.etool[data-t="arrow"]').bounding_box()
    ok(lb is not None and lb['x'] >= 0 and lb['x'] + lb['width'] <= 390 and m.locator('.etool[data-t="arrow"]').is_visible(), 'Shapes menu fits a phone screen')
    m.click('.etool[data-t="arrow"]'); ok(m.evaluate("document.querySelector('#ws').dataset.tool") == 'arrow', 'arrow picked on phone')
    ok(not errs, f'no page errors {errs}')
    br.close()
print(f'{n - len(fails)}/{n} passed'); sys.exit(1 if fails else 0)
