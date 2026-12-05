"""Editor colours (owner request 2 Dec 2026): eyedropper takes the exact page colour (mouse and touch, turned page, zoom), applies it to
shapes (line and fill), text, draw, highlight, underline, strikeout, white-out; white swatch; picked colour is in the saved file;
the selection frame is grey dashes, not a second coloured border."""
import base64, pathlib, subprocess
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8766/'; TMP = pathlib.Path('/tmp')
fails = []; n = 0
def ok(c, m):
    global n; n += 1
    print('ok  ' if c else 'FAIL', m)
    if not c: fails.append(m)

MAKE = """async () => { const d = await PDFLib.PDFDocument.create(), p = d.addPage([500, 600]), c = (r, g, b) => PDFLib.rgb(r / 255, g / 255, b / 255);
  p.drawRectangle({ x: 20, y: 480, width: 100, height: 100, color: c(18, 140, 92) });     // top left: #128c5c
  p.drawRectangle({ x: 380, y: 480, width: 100, height: 100, color: c(201, 58, 30) });    // top right: #c93a1e
  const u = await d.save(); let s = ''; u.forEach(b => s += String.fromCharCode(b)); return btoa(s); }"""
GREEN, RED = '#128c5c', '#c93a1e'

def page_xy(pg, x, y):                 # screen position of a page point (page not turned)
    S = pg.evaluate('window.__dilia.S'); b = pg.locator('.epage').first.bounding_box(); return b['x'] + x * S, b['y'] + y * S
def top(pg):
    pg.locator('.epage').first.evaluate("e => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 260)"); pg.wait_for_timeout(250)
def tool(pg, t, menu=None):
    if menu: pg.click(f'.etool[data-m="{menu}"]'); pg.wait_for_timeout(80)
    pg.click(f'.etool[data-t="{t}"]'); pg.wait_for_timeout(120)
def drag(pg, a, b):
    top(pg); x0, y0 = page_xy(pg, *a); x1, y1 = page_xy(pg, *b)
    pg.mouse.move(x0, y0); pg.mouse.down(); pg.mouse.move(x1, y1, steps=4); pg.mouse.up(); pg.wait_for_timeout(150)
def pick(pg, key, at):
    pg.click(f'.pdrop[data-pick="{key}"]'); top(pg); x, y = page_xy(pg, *at)
    pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.up(); pg.wait_for_timeout(200)
last = lambda pg: pg.evaluate('window.__dilia.objs[window.__dilia.objs.length - 1]')

with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for w, h, touch in ((1440, 1000, False), (820, 1100, True), (390, 844, True)):
        ctx = br.new_context(accept_downloads=True, viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch, device_scale_factor=3 if w == 390 else 1)
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.on('console', lambda m: errs.append(m.text[:200]) if m.type == 'error' else None)
        pg.goto(B + 'edit-pdf/app/')
        f = TMP / 'col.pdf'; f.write_bytes(base64.b64decode(pg.evaluate(MAKE)))
        pg.set_input_files('#pick', str(f)); pg.wait_for_timeout(2000)
        t = f'{w}px: '
        # colour chosen before drawing, then line and fill picked from the page
        tool(pg, 'sh-roundrect', 'shapes')
        ok(pg.locator('.pdrop').count() == 2 and pg.locator('.pcol[data-col="#ffffff"]').count() == 1, t + 'shape tool offers line and fill eyedroppers and a white line colour before drawing')
        drag(pg, (150, 200), (350, 320))
        ok(last(pg)['type'] == 'shape', t + 'shape drawn')
        st = pg.locator('.obj.sel').evaluate("e => { const s = getComputedStyle(e); return [s.outlineStyle, s.outlineColor]; }")
        ok(st == ['dashed', 'rgb(107, 118, 144)'], t + f'selection frame is grey dashes ({st})')
        pick(pg, 'color', (50, 60)); ok(last(pg)['color'] == GREEN, t + f"line takes the exact page colour ({last(pg)['color']})")
        pick(pg, 'fill', (430, 60)); ok(last(pg)['fillc'] == RED, t + f"fill takes the exact page colour ({last(pg)['fillc']})")
        pg.click('.pcol[data-col="#ffffff"]'); ok(last(pg)['color'] == '#ffffff', t + 'white line')
        pg.click('#undo'); pg.wait_for_timeout(150); ok(last(pg)['color'] == GREEN, t + 'undo returns the picked line colour')
        n0 = pg.evaluate('window.__dilia.objs.length')
        ok(n0 == 1, t + 'picking never draws or adds anything')
        # every other coloured tool: choose from the page first, then use it
        for name, menu in (('highlight', 'annot'), ('underline', 'annot'), ('strike', 'annot'), ('draw', 'annot'), ('whiteout', None), ('line', 'shapes')):
            pg.keyboard.press('Escape'); tool(pg, name, menu)
            if pg.locator('.ptip').count() == 0: tool(pg, 'select'); tool(pg, name, menu)
            pick(pg, 'color', (430, 60)); drag(pg, (150, 380), (330, 420))
            ok(last(pg)['type'] == name and last(pg)['color'] == RED, t + f"{name} uses the picked colour ({last(pg)['type']} {last(pg)['color']})")
            pick(pg, 'color', (50, 60)); ok(last(pg)['color'] == GREEN, t + f'{name} already placed takes a new picked colour')
            if name == 'whiteout':
                bg = pg.locator('.oshape.wo').last.evaluate('e => getComputedStyle(e).backgroundColor')
                ok(bg == 'rgb(18, 140, 92)', t + f'white-out shows its colour on screen ({bg})')
            tool(pg, 'select'); top(pg); pg.mouse.click(*page_xy(pg, 250, 560)); pg.wait_for_timeout(120)
        tool(pg, 'text'); top(pg); pg.mouse.click(*page_xy(pg, 120, 150)); pg.wait_for_timeout(200); pg.keyboard.type('Colour'); pg.wait_for_timeout(100)
        pick(pg, 'color', (430, 60)); ok(last(pg)['type'] == 'text' and last(pg)['color'] == RED and last(pg)['text'] == 'Colour', t + f"typed text takes the picked colour {last(pg)} {pg.locator('.props').inner_text()[:80]!r}")
        # turned page and zoom still read the right spot
        pg.keyboard.press('Escape'); top(pg); pg.click('[data-pa="rr"]'); pg.wait_for_timeout(500); pg.click('#zin' if pg.is_visible('#zin') else '.pblk >> nth=0 >> [data-pa="zin"]'); pg.wait_for_timeout(600)
        tool(pg, 'sh-diamond', 'shapes'); pg.click('.pdrop[data-pick="color"]')
        pg.locator('.epage').first.evaluate("e => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 300)"); pg.wait_for_timeout(300)
        S = pg.evaluate('window.__dilia.S'); b = pg.locator('.epage').first.bounding_box()
        x, y = b['x'] + b['width'] - 60 * S, b['y'] + 50 * S          # after a right turn the old top left corner is top right
        if 0 <= x < w and 0 <= y < h:
            pg.mouse.move(x, y); pg.mouse.down()
            ok(pg.locator('.loupe b').inner_text() == GREEN.upper(), t + 'magnifier shows the colour code on a turned, zoomed page')
            pg.mouse.up(); pg.wait_for_timeout(150)
            ok(pg.locator('.loupe').count() == 0, t + 'magnifier closes after letting go')
            ok(pg.locator('.props input[type=color]').first.input_value() == GREEN, t + 'picked colour is the current line colour')
        else:
            pg.keyboard.press('Escape')
        pg.click('.pdrop[data-pick="color"]'); pg.keyboard.press('Escape')
        ok(not pg.evaluate("document.querySelector('.ws').classList.contains('picking')"), t + 'Escape cancels picking')
        ok(pg.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), t + 'no sideways scroll')
        if touch:                      # a real finger: press, slide, lift
            pg.click('.pdrop[data-pick="color"]')
            pg.locator('.epage').first.evaluate("e => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 300)"); pg.wait_for_timeout(300)
            b = pg.locator('.epage').first.bounding_box(); S = pg.evaluate('window.__dilia.S')
            x, y = min(b['x'] + b['width'] - 60 * S, w - 5), b['y'] + 50 * S; cdp = ctx.new_cdp_session(pg)
            if b['x'] + b['width'] - 60 * S < w:
                for typ, px in (('touchStart', x - 150 * S), ('touchMove', x - 60 * S), ('touchMove', x), ('touchEnd', None)):
                    cdp.send('Input.dispatchTouchEvent', {'type': typ, 'touchPoints': [] if px is None else [{'x': px, 'y': y}]}); pg.wait_for_timeout(80)
                pg.wait_for_timeout(200)
                ok(pg.locator('.props input[type=color]').first.input_value() == GREEN and pg.locator('.loupe').count() == 0, t + 'finger press, slide and lift picks the colour')
        if w == 1440:                  # the saved file carries the picked colours
            with pg.expect_download() as dl: pg.click('#go')
            pg.wait_for_timeout(500)
            out = TMP / 'col-out.pdf'; dl.value.save_as(out)
            px = pg.evaluate("""async b64 => { const data = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), js = await pdfjsLib.getDocument({ data, isEvalSupported: false }).promise, p = await js.getPage(1);
              const vp = p.getViewport({ scale: 1, rotation: 0 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; const x = c.getContext('2d'); await p.render({ canvasContext: x, viewport: vp }).promise;
              const hex = (a, b) => '#' + [...x.getImageData(a, b, 1, 1).data].slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join(''); return [hex(250, 260)]; }""", base64.b64encode(out.read_bytes()).decode())
            ok(px[0] == RED, t + f'saved PDF has the picked fill colour ({px[0]})')
        ok(not errs, t + f'no console errors {errs[:3]}')
        ctx.close()
    br.close()
print(f'{n - len(fails)}/{n} passed'); raise SystemExit(1 if fails else 0)
