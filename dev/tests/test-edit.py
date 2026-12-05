"""Edit text keeps the PDF's own font and weight (regression: pdf.js 6 stopped giving font names, so every edit fell back to Helvetica/Times).
Fixtures: edit-cid-bold.pdf = Chrome PDF, Poppins SemiBold/Regular as embedded subset (CID TrueType). The standard-font PDF is built in the browser with pdf-lib."""
import pathlib, sys
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8766/'; FX = pathlib.Path(__file__).parent / 'fixtures'; TMP = pathlib.Path('/tmp')
fails = []; n = 0
def ok(c, m):
    global n; n += 1
    if not c: fails.append(m); print('FAIL', m)

FONTS = """async (b64) => { const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); const d = await PDFLib.PDFDocument.load(bytes); const out = new Set();
  d.getPages().forEach(p => { const r = p.node.Resources(); const f = r && r.lookup(PDFLib.PDFName.of('Font'), PDFLib.PDFDict); if (f) for (const [, v] of f.entries()) { const fd = d.context.lookup(v); const bf = fd && fd.get(PDFLib.PDFName.of('BaseFont')); if (bf) out.add(bf.decodeText().replace(/^[A-Z]{6}\\+/, '')); } });
  return [...out]; }"""
TEXT = """async (b64) => { const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); const js = await pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise; const pg = await js.getPage(1); const tc = await pg.getTextContent(); return tc.items.map(i => i.str).join('|'); }"""
MAKE_STD = """async () => { const d = await PDFLib.PDFDocument.create(), p = d.addPage([595, 400]), hb = await d.embedFont(PDFLib.StandardFonts.HelveticaBold), hr = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  p.drawText('Total Deposits', { x: 50, y: 300, size: 16, font: hb }); p.drawText('Plain note line', { x: 50, y: 250, size: 16, font: hr }); const u = await d.save(); let s = ''; u.forEach(b => s += String.fromCharCode(b)); return btoa(s); }"""

def edit(pg, old, new):
    texts = pg.evaluate("window.__dilia.pv[0].text.map(t => t.str)"); k = [i for i, t in enumerate(texts) if t.strip() == old]
    ok(bool(k), f'line "{old}" is editable'); 
    if not k: return None
    info = pg.evaluate(f"(() => {{ const t = window.__dilia.pv[0].text[{k[0]}]; return [t.fn, t.bold]; }})()")
    pg.locator(f'.thit[data-t="{k[0]}"]').first.click(); pg.wait_for_timeout(300)
    pg.keyboard.press('Control+A'); pg.keyboard.type(new); pg.wait_for_timeout(200); pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    with pg.expect_download(timeout=60000) as d: pg.click('#go')
    out = TMP / ('edit-test-' + d.value.suggested_filename); d.value.save_as(out)
    import base64; return info, base64.b64encode(out.read_bytes()).decode()

with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = br.new_context(accept_downloads=True); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    # 1) embedded subset font (CID TrueType), weight must stay
    pg.goto(B + 'edit-pdf/app/'); pg.set_input_files('#pick', str(FX / 'edit-cid-bold.pdf')); pg.wait_for_timeout(2500)
    r = edit(pg, 'Opening Balance', 'Opening Balance Balance')
    if r:
        info, b64 = r
        ok('Poppins' in (info[0] or ''), f'editor sees the font name ({info[0]!r})')
        ok(info[1] is True, 'editor sees the bold weight')
        fonts = pg.evaluate(FONTS, b64); txt = pg.evaluate(TEXT, b64)
        ok(not any(f.startswith(('Helvetica', 'Times', 'Courier')) for f in fonts), f'no fallback font added to the file ({fonts})')
        ok(any('Poppins-Bold' in f for f in fonts), f'original bold font still used ({fonts})')
        ok('Opening Balance Balance' in txt, f'new words are in the text layer ({txt[:80]})')
        # known, planned (step C): when the edit cannot be written in place, the old words stay under the white box in the text layer
    # 2) standard fonts: bold line stays bold, a regular line stays regular
    pg.goto(B + 'edit-pdf/app/'); b64 = pg.evaluate(MAKE_STD)
    (TMP / 'edit-std.pdf').write_bytes(__import__('base64').b64decode(b64)); pg.set_input_files('#pick', str(TMP / 'edit-std.pdf')); pg.wait_for_timeout(2000)
    r = edit(pg, 'Total Deposits', 'Total Deposits 2')
    if r:
        info, b64 = r; fonts = pg.evaluate(FONTS, b64)
        ok(info[1] is True and 'Helvetica-Bold' in (info[0] or ''), f'standard bold font and weight detected ({info})')
        ok('Helvetica-Bold' in fonts and 'Helvetica' in fonts and len(fonts) == 2, f'no extra font added ({fonts})')
    # 3) PDFs that write every space as a non-breaking space (Chrome tables): spaces must stay spaces in the original bold font, no boxes
    pg.goto(B + 'edit-pdf/app/'); pg.set_input_files('#pick', str(FX / 'edit-nbsp.pdf')); pg.wait_for_timeout(2500)
    old = 'Muhammad Al-Tayeb Al-Tunisi Street - Al-Khalidiya Dist. P.O. BOX 18253 JEDDAH'
    r = edit(pg, old, old + ' X')
    if r:
        info, b64 = r; fonts = pg.evaluate(FONTS, b64); txt = pg.evaluate(TEXT, b64)
        ok(info[1] is True, 'nbsp line: bold weight detected')
        ok(not any(f.startswith(('Helvetica', 'Times', 'Courier')) for f in fonts), f'nbsp line: no fallback font added ({fonts})')
        ok('\ufffd' not in txt and 'JEDDAH X' in txt.replace('\u00a0', ' '), f'nbsp line: new text has real spaces ({txt[:90]!r})')
    # 3b) Word PDFs (Tahoma-Bold subset): code 0 (.notdef box) is also listed as a space; the real space code must win, and a line with spaces is never drawn on screen in the PDF subset font (browsers draw its space as a box)
    cm = '1 begincodespacerange <0000> <FFFF> endcodespacerange 1 beginbfrange <0000> <0003> [<0020> <004D> <0075> <0020>] endbfrange'
    ok(pg.evaluate("t => window.__dilia.parseToUnicode(t).map.get(' ')", cm) == '0003', 'ToUnicode: space maps to the real space code, not .notdef (code 0)')
    pg.goto(B + 'edit-pdf/app/'); pg.set_input_files('#pick', str(FX / 'edit-nbsp.pdf')); pg.wait_for_timeout(2500)
    texts = pg.evaluate("window.__dilia.pv[0].text.map(t => t.str)"); k = [i for i, t in enumerate(texts) if t.strip() == old]
    if k:
        pg.locator(f'.thit[data-t="{k[0]}"]').first.click(); pg.wait_for_timeout(500)
        fnt = pg.evaluate("getComputedStyle(document.querySelector('.obj.otext')).fontFamily")
        ok('g_d' not in fnt, f'on-screen line with spaces does not use the PDF subset font ({fnt})')
    # 3c) LaTeX (pdflatex, Type1 subsets): ToUnicode lists whole code ranges but the file only holds the glyphs the page shows; spaces are kerns. Only shown codes may be used: no space, hyphen = the shown code, no letters that were never printed
    FINDF = """async (a) => { const d = window.__dilia; const t = d.pv[0].text.find(t => t.str.startsWith(a)); const f = d.findOrig(d.lib, 0, t.fn, false); return [f.map.has(' '), f.map.get('-') || null, f.map.has('f'), f.map.has('M')]; }"""
    pg.goto(B + 'edit-pdf/app/'); pg.set_input_files('#pick', str(FX / 'edit-latex-times.pdf')); pg.wait_for_timeout(2500)
    sp, hy, ff, mm = pg.evaluate(FINDF, 'Muhammad')
    ok(sp is False, 'LaTeX: no space glyph is claimed (spaces are gaps)')
    ok(hy == '2D', f'LaTeX: hyphen uses the code the page shows, not its visible-hyphen twin ({hy})')
    ok(mm is True, 'LaTeX: shown letters stay usable')
    pg.goto(B + 'edit-pdf/app/'); pg.set_input_files('#pick', str(FX / 'edit-latex-cm.pdf')); pg.wait_for_timeout(2500)
    sp, hy, ff, mm = pg.evaluate(FINDF, 'Muhammad')
    ok(sp is False, 'LaTeX CM: no space glyph is claimed')
    # 3d) the old words are really removed from the page text (not just hidden under a white box): copy and search must not find them
    pg.goto(B + 'edit-pdf/app/'); pg.set_input_files('#pick', str(FX / 'edit-nbsp.pdf')); pg.wait_for_timeout(2500)
    r = edit(pg, old, 'Qx7 Replaced')
    if r:
        txt = pg.evaluate(TEXT, r[1]).replace('\u00a0', ' ').replace('|', '')
        ok('Replaced' in txt and 'Tunisi' not in txt and 'JEDDAH' not in txt, f'Chrome line: old text removed from the saved page ({txt[:100]!r})')
    pg.goto(B + 'edit-pdf/app/'); pg.set_input_files('#pick', str(FX / 'edit-latex-times.pdf')); pg.wait_for_timeout(2500)
    r = edit(pg, 'Name TOY TRIANGLE CO', 'Qx7 Replaced')
    if r:
        txt = pg.evaluate(TEXT, r[1]).replace('|', '')
        ok('Replaced' in txt and 'TRIANGLE' not in txt, f'LaTeX line: old text removed from the saved page ({txt[:100]!r})')
    # 4) bold text whose font is NAMED Regular (names lie): the editor must still see bold by looking at the printed weight
    pg.goto(B + 'edit-pdf/app/'); pg.set_input_files('#pick', str(FX / 'edit-bold-named-regular.pdf')); pg.wait_for_timeout(2500)
    r = edit(pg, old, old + ' X')
    if r:
        info, b64 = r; fonts = pg.evaluate(FONTS, b64)
        ok(info[1] is True, f'bold detected although the font name says Regular ({info})')
        ok(not any(f.startswith(('Helvetica', 'Times', 'Courier')) for f in fonts), f'no fallback font added ({fonts})')
    ok(not errs, f'no page errors: {errs[:3]}')
    br.close()
print(f'{n - len(fails)}/{n} edit-text font checks passed'); sys.exit(1 if fails else 0)
