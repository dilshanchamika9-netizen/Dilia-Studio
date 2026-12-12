"""Hostile file content never becomes page markup or script.
Files whose NAMES, metadata, bookmarks, page text, picture comments and SVG source all carry markup/script payloads are attached
to every file-tool page (and run with the main button where there is one). Afterwards the page must contain none of the payload as
an element: no #xss-probe, no element with an on... attribute, no script element without a source, window.__xss never set.
Also checks the ZIP builder: names with folders, '..' or backslashes are flattened, and a ZIP past the format limits is refused.
Run: python3 dev/tests/serve.py &  then  python3 dev/tests/test-hostile-content.py   (4 browsers in parallel, about 3 minutes)."""
import importlib.util, json, pathlib, shutil, subprocess, sys, tempfile
ROOT = pathlib.Path(__file__).resolve().parents[2]; B = 'http://127.0.0.1:8766/'
spec = importlib.util.spec_from_file_location('nu', ROOT / 'dev/tests/test-no-upload.py'); nu = importlib.util.module_from_spec(spec); spec.loader.exec_module(nu)
PAY = '"><img id=xss-probe src=x onerror=window.__xss=1><script>window.__xss=1</script>'
NAME = 'a<img id=xss-probe src=x onerror=window.__xss=1>b'
PROBE = """() => {
  const bad = [];
  if (document.getElementById('xss-probe')) bad.push('payload became an element');
  if (window.__xss) bad.push('payload script ran');
  const on = [...document.querySelectorAll('*')].filter(e => [...e.attributes].some(a => /^on/i.test(a.name)));
  if (on.length) bad.push(on.length + ' element(s) with an on... attribute: ' + on[0].outerHTML.slice(0, 80));
  const inl = [...document.scripts].filter(s => !s.src && !(s.type || '').includes('json'));
  if (inl.length) bad.push(inl.length + ' script(s) without a source');
  return bad;
}"""

def make_fixtures(d):
    import os
    from reportlab.pdfgen import canvas
    from PIL import Image, PngImagePlugin
    pdf = d / (NAME + '.pdf'); c = canvas.Canvas(str(pdf)); c.setTitle(PAY); c.setAuthor(PAY); c.setSubject(PAY); c.setKeywords(PAY)
    for i in range(3):
        c.drawString(72, 700, PAY); c.bookmarkPage('p%d' % i); c.addOutlineEntry(PAY + str(i), 'p%d' % i, 0); c.showPage()
    c.save()
    pdf2 = d / (NAME + '-2.pdf'); c = canvas.Canvas(str(pdf2)); c.setTitle(PAY); c.drawString(72, 700, PAY); c.showPage(); c.save()
    info = PngImagePlugin.PngInfo(); info.add_text('Comment', PAY); info.add_text('Author', PAY)
    png = d / (NAME + '.png'); Image.frombytes('RGB', (120, 80), os.urandom(120 * 80 * 3)).save(png, pnginfo=info)
    txt = d / (NAME + '.txt'); txt.write_text((PAY + '\n') * 6 + 'hello world\n')
    svg = d / (NAME + '.svg')
    svg.write_text('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80" onload="window.__xss=1"><script>window.__xss=1</script>'
                   '<title>' + PAY + '</title><foreignObject width="100" height="50"><div xmlns="http://www.w3.org/1999/xhtml"><img id="xss-probe" src="x" onerror="window.__xss=1"/></div></foreignObject>'
                   '<image href="https://example.com/track.png" width="10" height="10"/><rect width="120" height="80" fill="#e5007d" onclick="window.__xss=1"/></svg>')
    return {'pdf': pdf, 'pdf2': pdf2, 'png': png, 'txt': txt, 'svg': svg, 'big': pdf}

def worker(part, nparts, fx_dir):
    from playwright.sync_api import sync_playwright
    fx = {k: pathlib.Path(fx_dir) / v for k, v in json.loads((pathlib.Path(fx_dir) / 'index.json').read_text()).items()}
    pages = sorted(p.parent.relative_to(ROOT).as_posix() + '/' for p in ROOT.glob('*/index.html')
                   if p.parent.name not in {'blog', 'assets', 'dev', 'desktop', 'node_modules'} and 'type="file"' in p.read_text())
    mine = [p for i, p in enumerate(pages) if i % nparts == part]
    res = {'checked': 0, 'runs': 0, 'problems': []}
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for path in mine:
            inp0 = None
            ctx = br.new_context(accept_downloads=True); store = []; nu.record(ctx, store)
            pg = ctx.new_page(); pg.on('dialog', lambda d: d.dismiss()); pg.on('pageerror', lambda e: None)
            try:
                pg.goto(B + path, wait_until='load', timeout=30000)
                pg.wait_for_timeout(600)                     # let a tool that opens by itself (Images to PDF, HTML to PDF) mount first
                inp = pg.locator('input[type=file]').first.element_handle()   # one element for the checks and the upload, even if the page adds inputs
                acc = inp.get_attribute('accept')
                kind = nu.pick_kind(acc, path)
                kinds = [kind] + (['svg'] if kind == 'png' and (not acc or 'svg' in acc or 'image' in acc) else [])
                for kd in kinds:
                    files = [str(fx[kd])] + ([str(fx['pdf2'])] if kd == 'pdf' and inp.get_attribute('multiple') is not None else [])
                    inp.set_input_files(files); pg.wait_for_timeout(800)
                    go = pg.locator('#go:visible, #rGo:visible')   # the tool's own button, or in the workspace the top Apply that presses it
                    if go.count() and go.first.is_enabled() and go.first.get_attribute('aria-disabled') != 'true':   # a greyed top Apply counts as not ready, like a disabled button
                        try: go.first.click(timeout=3000); res['runs'] += 1; pg.wait_for_timeout(1800)
                        except Exception:
                            if go.first.get_attribute('aria-disabled') != 'true': raise
                    for b in pg.evaluate(PROBE): res['problems'].append('%s (%s file): %s' % (path, kd, b))
                for r in store:
                    if not r['url'].startswith((B, 'data:', 'blob:', 'about:')): res['problems'].append('%s: request to %s' % (path, r['url'][:80]))
            except Exception as e: res['problems'].append('%s: could not run (%s)' % (path, str(e)[:80]))
            res['checked'] += 1; ctx.close()
        br.close()
    print(json.dumps(res))

def zip_checks():
    """The ZIP builder (assets/kit.js) in a real page: hostile names flattened, over-limit refused."""
    from playwright.sync_api import sync_playwright
    bad = []
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); pg = br.new_page(); pg.goto(B + 'merge-pdf/app/', wait_until='load')
        names = pg.evaluate("""async () => {
          const z = Kit.zip([{ name: '../../evil.txt', data: new Uint8Array([1]) }, { name: 'C:\\\\Windows\\\\x.txt', data: new Uint8Array([1]) }, { name: '/abs/y.txt', data: new Uint8Array([1]) },
                             { name: 'ok.txt', data: new Uint8Array([1]) }, { name: 'ok.txt', data: new Uint8Array([2]) }, { name: '..', data: new Uint8Array([1]) }, { name: 'a\\u0000b\\n.txt', data: new Uint8Array([1]) },
                             { name: 'word/_rels/.rels', data: new Uint8Array([1]) }, { name: '[Content_Types].xml', data: new Uint8Array([1]) }]);
          const u = new Uint8Array(await z.arrayBuffer()), out = []; let i = 0; const dv = new DataView(u.buffer);
          while (i + 30 < u.length && dv.getUint32(i, true) === 0x04034b50) { const n = dv.getUint16(i + 26, true), s = dv.getUint32(i + 18, true); out.push(new TextDecoder().decode(u.slice(i + 30, i + 30 + n))); i += 30 + n + s; }
          return out; }""")
        for n in names:
            if '..' in n.split('/') or n.startswith('/') or '\\' in n or ':' in n or '\x00' in n or '\n' in n or '//' in n: bad.append('zip entry name not safe: %r' % n)
        for want in ('word/_rels/.rels', '[Content_Types].xml'):
            if want not in names: bad.append('zip lost the folder or dot-file name %r (Word/PowerPoint files need it): %r' % (want, names))
        if len(set(names)) != len(names): bad.append('zip has duplicate entry names: %r' % names)
        if len(names) != 9: bad.append('zip should hold 9 entries, holds %d' % len(names))
        refused = pg.evaluate("""() => { try { Kit.zip(Array.from({ length: 70000 }, (_, i) => ({ name: 'f' + i, data: new Uint8Array(0) }))); return 'accepted' } catch (e) { return String(e.message || e) } }""")
        if refused == 'accepted': bad.append('zip with 70,000 entries was accepted (format limit is 65,535)')
        br.close()
    return bad

if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == '--part':
        worker(int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]); sys.exit(0)
    tmp = pathlib.Path(tempfile.mkdtemp()); fx = make_fixtures(tmp); (tmp / 'index.json').write_text(json.dumps({k: v.name for k, v in fx.items()}))
    procs = [subprocess.Popen([sys.executable, __file__, '--part', str(i), '4', str(tmp)], stdout=subprocess.PIPE, text=True) for i in range(4)]
    checked = runs = 0; problems = []
    for pr in procs:
        out = pr.communicate()[0].strip().splitlines()
        try: r = json.loads(out[-1]); checked += r['checked']; runs += r['runs']; problems += r['problems']
        except Exception: problems.append('a worker produced no result: ' + (out[-1][:120] if out else 'empty'))
    problems += zip_checks()
    if checked < 120: problems.append('only %d file-tool pages were checked (expected 120 or more)' % checked)
    print('%d file-tool pages checked with hostile files, %d runs with the main button, %d problems' % (checked, runs, len(problems)))
    for x in problems[:40]: print('  FAIL', x)
    shutil.rmtree(tmp, ignore_errors=True); sys.exit(1 if problems else 0)
