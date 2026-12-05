"""Redact: a page with a redaction becomes a picture and its form fields are removed (data gone for good);
the form fields on all the other pages stay, with their values. Run: python3 dev/tests/test-editor-redact-fields.py (needs dev/tests/serve.py on 8766)."""
import base64, pathlib
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8766/'; TMP = pathlib.Path('/tmp')
fails = []
def ok(c, m):
    print('ok  ' if c else 'FAIL', m)
    if not c: fails.append(m)
MAKE = """async () => { const d = await PDFLib.PDFDocument.create(), f = await d.embedFont(PDFLib.StandardFonts.Helvetica);
  for (let i = 0; i < 3; i++) { const p = d.addPage([500, 400]); p.drawText(i == 0 ? 'TOPSECRETWORD' : 'Public page ' + (i + 1), { x: 40, y: 300, size: 24, font: f }); }
  const fm = d.getForm();
  const a = fm.createTextField('onred'); a.setText('FieldSecretValue'); a.addToPage(d.getPage(0), { x: 40, y: 100, width: 150, height: 24 });
  const b = fm.createTextField('keep'); b.setText('KeptValue'); b.addToPage(d.getPage(1), { x: 40, y: 100, width: 150, height: 24 });
  const c = fm.createCheckBox('tick'); c.check(); c.addToPage(d.getPage(2), { x: 40, y: 100, width: 20, height: 20 });
  const u = await d.save(); let s = ''; u.forEach(x => s += String.fromCharCode(x)); return btoa(s); }"""
READ = """async (b64) => { const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const js = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise, out = { pages: [] };
  for (let i = 1; i <= js.numPages; i++) { const pg = await js.getPage(i), tc = await pg.getTextContent(); out.pages.push(tc.items.map(x => x.str).join(' ')); }
  const d = await PDFLib.PDFDocument.load(bytes); const fs = d.getForm().getFields();
  out.fields = fs.map(f => f.getName()); out.keep = d.getForm().getTextField('keep').getText(); out.tick = d.getForm().getCheckBox('tick').isChecked();
  let all = ''; for (const [, o] of d.context.enumerateIndirectObjects()) { let t = ''; try { t = o.toString ? o.toString() : ''; } catch (e) {} if (o.getContents) { const u = o.getContents(); for (let i = 0; i < u.length; i++) t += String.fromCharCode(u[i]); } all += t; }
  out.leak = ['FieldSecretValue', 'TOPSECRETWORD', 'onred'].filter(w => all.includes(w));
  return out; }"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = br.new_context(accept_downloads=True, viewport={'width': 1300, 'height': 2400}); pg = ctx.new_page(); errs = []
    pg.on('dialog', lambda d: d.accept())
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.goto(B + 'redact-pdf/app/'); src = TMP / 'edredact-src.pdf'; src.write_bytes(base64.b64decode(pg.evaluate(MAKE)))
    pg.set_input_files('#pick', str(src)); pg.wait_for_timeout(1800)
    pg.locator('.etool[data-t="redact"]').first.evaluate('e => e.click()'); pg.wait_for_timeout(150)
    pg.locator('.epage').first.evaluate("e => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 260)"); pg.wait_for_timeout(250)
    S = pg.evaluate('window.__dilia.S'); bb = pg.locator('.epage').first.bounding_box()
    pg.mouse.move(bb['x'] + 30 * S, bb['y'] + 60 * S); pg.mouse.down(); pg.mouse.move(bb['x'] + 330 * S, bb['y'] + 110 * S, steps=5); pg.mouse.up(); pg.wait_for_timeout(300)
    ok(pg.evaluate("window.__dilia.objs.filter(o => o.type === 'redact').length") == 1, 'one redaction drawn on page 1')
    try:
        with pg.expect_download(timeout=20000) as d: pg.click('#go')
    except Exception:
        print(errs); raise
    f = TMP / 'edredact-out.pdf'; d.value.save_as(f)
    r = pg.evaluate(READ, base64.b64encode(f.read_bytes()).decode()); print(r['fields'], r['leak'])
    ok(len(r['pages']) == 3, '3 pages kept')
    ok('TOPSECRETWORD' not in r['pages'][0], 'redacted page has no text any more')
    ok('Public page 2' in r['pages'][1] and 'Public page 3' in r['pages'][2], 'other pages keep their text')
    ok(r['fields'] == ['keep', 'tick'], 'form field on the redacted page is gone, the others stay: %s' % r['fields'])
    ok(r['keep'] == 'KeptValue' and r['tick'] is True, 'values on the other pages are kept')
    ok(r['leak'] == [], 'secret text and field value are not left anywhere in the file: %s' % r['leak'])
    ok(not errs, 'no page errors %s' % errs)
    br.close()
print(len(fails), 'failed'); raise SystemExit(1 if fails else 0)
