"""Dilia Convert: PDF to Word, PDF to PowerPoint, PDF to PNG, AI to PDF and the /convert/ page.
Sample files are made in the browser with the site's own pdf-lib (the release server has no image or PDF libraries).
Outputs are checked with the Python standard library only: ZIP structure, well-formed XML, text, table cells, page count."""
import base64, io, pathlib, re, sys, tempfile, zipfile
import xml.etree.ElementTree as ET
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8766/'
TMP = pathlib.Path(tempfile.mkdtemp())
fails = []; n = 0
def ok(c, m):
    global n; n += 1
    if not c: fails.append(m); print('FAIL', m)

MAKE = r"""async (kind) => {
  const L = PDFLib, d = await L.PDFDocument.create(), f = await d.embedFont(L.StandardFonts.Helvetica), fb = await d.embedFont(L.StandardFonts.HelveticaBold);
  if (kind === 'doc') {
    let p = d.addPage([595, 842]);
    p.drawText('Quarterly Report', { x: 200, y: 780, size: 24, font: fb });
    const body = 'Dilia converts files on your own device so nothing is uploaded. This sentence is long enough to wrap.';
    p.drawText(body.slice(0, 63), { x: 60, y: 730, size: 11, font: f }); p.drawText(body.slice(64), { x: 60, y: 716, size: 11, font: f });
    const rows = [['Item', 'Qty', 'Total'], ['Cable', '12', '546.00'], ['Switch', '100', '325.00']], xs = [60, 260, 360, 480];
    rows.forEach((r, i) => { const y = 650 - i * 20; r.forEach((t, j) => { const w = f.widthOfTextAtSize(t, 11); p.drawText(t, { x: j ? xs[j + 1] - 6 - w : xs[j] + 4, y, size: 11, font: i ? f : fb }); }); });
    for (const x of xs) p.drawLine({ start: { x, y: 666 }, end: { x, y: 604 }, thickness: .8 });
    for (let i = 0; i <= 3; i++) p.drawLine({ start: { x: 60, y: 666 - i * 20 - (i ? 1 : 0) }, end: { x: 480, y: 666 - i * 20 - (i ? 1 : 0) }, thickness: .8 });
    p = d.addPage([842, 595]); p.drawText('Second page in landscape', { x: 60, y: 520, size: 11, font: f });
  } else if (kind === 'scan') { d.addPage([595, 842]).drawRectangle({ x: 50, y: 50, width: 300, height: 400, color: L.rgb(.2, .2, .2) }); }
  else if (kind === 'ai') {
    const p = d.addPage([300, 200]); p.drawCircle({ x: 150, y: 100, size: 60, color: L.rgb(.9, 0, .5) }); p.drawText('Artboard one', { x: 20, y: 20, size: 10, font: f });
    d.addPage([400, 400]).drawText('Artboard two', { x: 20, y: 20, size: 10, font: f });
    const priv = d.context.register(d.context.stream(new Uint8Array(200000).map((_, i) => i * 7 % 251)));
    d.getPages().forEach(pg => pg.node.set(L.PDFName.of('PieceInfo'), d.context.obj({ Illustrator: { Private: priv } })));
  } else if (kind === 'nopdf') { d.addPage([595, 842]).drawText('This is an Adobe Illustrator File that was saved without PDF Content.', { x: 40, y: 700, size: 10, font: f }); }
  const u8 = await d.save(); let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s);
}"""

def xml_ok(z):
    for m in z.namelist():
        if m.endswith(('.xml', '.rels')):
            try: ET.fromstring(z.read(m))
            except ET.ParseError as e: return f'{m}: {e}'
    return ''

def run(pg, slug, files, timeout=60000):
    pg.goto(B + slug + ('/app/' if (pathlib.Path(__file__).resolve().parents[2] / slug / 'app').is_dir() else '/')); pg.set_input_files('#pick', [str(f) for f in files])   # PDF tools run at /<slug>/app/
    for _ in range(100):
        if pg.evaluate("!document.getElementById('go').disabled"): break
        pg.wait_for_timeout(100)
    else: return None, 'button never enabled'
    with pg.expect_download(timeout=timeout) as d: pg.click('#go')
    dl = d.value; out = TMP / ('out-' + dl.suggested_filename); dl.save_as(out)
    return out, dl.suggested_filename

with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = br.new_context(accept_downloads=True); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:150]))
    pg.goto(B + 'pdf-to-word/app/')
    for k, name in (('doc', 'Quarterly Report.pdf'), ('scan', 'scan.pdf'), ('ai', 'Logo Design.ai'), ('nopdf', 'old-save.ai')):
        (TMP / name).write_bytes(base64.b64decode(pg.evaluate(MAKE, k)))
    doc, scan, ai, nopdf = TMP / 'Quarterly Report.pdf', TMP / 'scan.pdf', TMP / 'Logo Design.ai', TMP / 'old-save.ai'
    (TMP / 'old.ai').write_bytes(b'%!PS-Adobe-3.0\n%%Creator: Adobe Illustrator 8\n')

    # PDF to Word
    out, name = run(pg, 'pdf-to-word', [doc])
    ok(name == 'Quarterly Report.docx', f'word: file keeps its name ({name})')
    z = zipfile.ZipFile(out); ok(not xml_ok(z), 'word: ' + xml_ok(z))
    x = z.read('word/document.xml').decode()
    text = ' '.join(re.findall(r'<w:t[^>]*>([^<]*)</w:t>', x))
    ok('Quarterly Report' in text and 'nothing is uploaded. This sentence' in text.replace('  ', ' '), 'word: text and joined lines')
    ok('Heading1' in x, 'word: title becomes a heading')
    cells = [re.sub(r'<[^>]+>', '', c) for c in re.findall(r'<w:tc>(.*?)</w:tc>', x)]
    ok(cells == ['Item', 'Qty', 'Total', 'Cable', '12', '546.00', 'Switch', '100', '325.00'], f'word: table cells in the right columns {cells}')
    ok(x.count('<w:sectPr>') == 2 and 'w:orient="landscape"' in x, 'word: page sizes kept (portrait, then landscape)')
    pg.goto(B + 'pdf-to-word/app/'); pg.set_input_files('#pick', str(scan)); pg.wait_for_timeout(1500); pg.click('#go')
    seen = ''
    for _ in range(40):
        seen = pg.inner_text('#toasts')
        if seen: break
        pg.wait_for_timeout(100)
    ok('Recognise text (OCR)' in seen, f'word: a scan explains OCR first ({seen[:80]})')

    # PDF to PowerPoint
    out, name = run(pg, 'pdf-to-powerpoint', [doc])
    ok(name == 'Quarterly Report.pptx', f'ppt: file keeps its name ({name})')
    z = zipfile.ZipFile(out); ok(not xml_ok(z), 'ppt: ' + xml_ok(z))
    ok(len([m for m in z.namelist() if re.match(r'ppt/slides/slide\d+\.xml$', m)]) == 2 and len([m for m in z.namelist() if m.startswith('ppt/media/')]) == 2, 'ppt: one picture slide per page')
    ok('Quarterly Report' in z.read('ppt/slides/slide1.xml').decode(), 'ppt: page text kept as the picture description')

    # PDF to PNG
    out, name = run(pg, 'pdf-to-png', [doc])
    ok(name == 'Quarterly Report.zip' and all(m.endswith('.png') for m in zipfile.ZipFile(out).namelist()), f'png: ZIP of PNG pages ({name})')

    # AI to PDF
    out, name = run(pg, 'ai-to-pdf', [ai])
    data = out.read_bytes()
    ok(name == 'Logo Design.pdf' and data.startswith(b'%PDF-'), f'ai: one PDF with the same name ({name})')
    ok(b'PieceInfo' not in data and len(data) < ai.stat().st_size / 5, f'ai: Illustrator editing data removed ({len(data)} of {ai.stat().st_size} bytes)')
    pg.goto(B + 'pdf-to-word/app/')
    ok(pg.evaluate("async b => (await PDFLib.PDFDocument.load(Uint8Array.from(atob(b), c => c.charCodeAt(0)))).getPageCount()", base64.b64encode(data).decode()) == 2, 'ai: each artboard is one page')
    for bad, want in ((nopdf, 'saved without PDF content'), (TMP / 'old.ai', 'PostScript')):
        pg.goto(B + 'ai-to-pdf/'); pg.set_input_files('#pick', str(bad)); pg.wait_for_timeout(1500)
        msg = pg.evaluate("(e => e.hidden ? '' : e.innerText)(document.getElementById('err'))")
        ok(want in msg and pg.evaluate("document.getElementById('go').disabled"), f'ai: {bad.name} refused with the reason, never a blank PDF ({msg[:60]})')
    (TMP / 'Second.ai').write_bytes(ai.read_bytes())
    out, name = run(pg, 'ai-to-pdf', [ai, TMP / 'Second.ai'])
    ok(name == 'Logo Design.zip' and sorted(zipfile.ZipFile(out).namelist()) == ['Logo Design.pdf', 'Second.pdf'], f'ai: several files come in one ZIP ({name})')

    # /convert/ page and menu
    pg.goto(B + 'convert/'); pg.wait_for_timeout(500)
    links = pg.eval_on_selector_all('#lib a', 'a => a.map(x => x.getAttribute("href"))')
    for s in ('pdf-to-word', 'pdf-to-powerpoint', 'ai-to-pdf', 'pdf-to-excel', 'jpg-to-pdf', 'convert-image', 'heic-to-jpg', 'unit-converter'):
        ok(any(s + '/' in h for h in links), f'convert page lists {s}')
    ok('Coming soon' not in pg.inner_text('#lib'), 'convert page promises nothing it does not have')
    pg.goto(B + 'pdf/'); pg.wait_for_timeout(300)
    ok(any('pdf-to-word/' in h for h in pg.eval_on_selector_all('#lib a', 'a => a.map(x => x.getAttribute("href"))')), 'PDF line still lists its converters')
    ok(not errs, f'no script errors {errs[:2]}')
    br.close()
print(n, 'checks,', len(fails), 'failed')
sys.exit(1 if fails else 0)
