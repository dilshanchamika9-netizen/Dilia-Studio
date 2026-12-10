"""No-upload proof (privacy promise): the contents of a file you pick are never sent anywhere.
For every page that has a file picker (134 at the time of writing) a file carrying the unique text DILIA-PRIVACY-TEST-938472
(in its contents AND in its name) is attached and the main button is pressed. Every request the page, its workers and the
service worker make is recorded and must pass:
  1) only GET or HEAD, no beacon / websocket / event-stream, nothing to another site, no request body at all;
  2) the marker (plain, URL-encoded, hex, base64 at three alignments) is nowhere in any address, header or body.
Then real operations are run to a finished download (merge, split, compress, text, image, big 12 MB PDF) under the same rules,
and the code is searched for network calls the site never uses (beacon, websocket, event-stream, XMLHttpRequest, form posts).
Run: python3 dev/tests/serve.py &  then  python3 dev/tests/test-no-upload.py   (4 browsers in parallel, about 3 minutes)."""
import base64, binascii, io, json, pathlib, re, shutil, subprocess, sys, tempfile, urllib.parse
ROOT = pathlib.Path(__file__).resolve().parents[2]; B = 'http://127.0.0.1:8766/'
MARK = 'DILIA-PRIVACY-TEST-938472'
WORKERS = 4

def needles():
    m = MARK.encode(); out = {'plain': m, 'url-encoded': urllib.parse.quote(MARK).encode(), 'hex': binascii.hexlify(m)}
    for off in (0, 1, 2):
        e = base64.b64encode(b'x' * off + m); out['base64+%d' % off] = e[4:-4]      # inner part, independent of the neighbours
    out['lower'] = m.lower()
    return out
NEEDLES = needles()

def make_fixtures(d):
    from reportlab.pdfgen import canvas
    from PIL import Image, PngImagePlugin
    import os
    pdf = d / (MARK + '.pdf'); c = canvas.Canvas(str(pdf)); c.setTitle(MARK)
    for i in range(3): c.drawString(72, 700, MARK + ' page %d' % (i + 1)); c.showPage()
    c.save()
    pdf2 = d / (MARK + '-two.pdf'); c = canvas.Canvas(str(pdf2)); c.drawString(72, 700, MARK + ' second file'); c.showPage(); c.save()
    info = PngImagePlugin.PngInfo(); info.add_text('Comment', MARK)
    png = d / (MARK + '.png'); Image.frombytes('RGB', (200, 120), os.urandom(200 * 120 * 3)).save(png, pnginfo=info)
    txt = d / (MARK + '.txt'); txt.write_text(MARK + ' line one\n' + MARK + ' line two\nhello world\n' * 5)
    big = d / (MARK + '-big.pdf'); noise = d / 'noise.png'; Image.frombytes('RGB', (2000, 2000), os.urandom(2000 * 2000 * 3)).save(noise)
    c = canvas.Canvas(str(big)); c.drawString(72, 800, MARK + ' big'); c.drawImage(str(noise), 20, 20, 560, 560); c.showPage(); c.save()
    noise.unlink()
    return {'pdf': pdf, 'pdf2': pdf2, 'png': png, 'txt': txt, 'big': big}

def pick_kind(accept, path):
    a = (accept or '').lower()
    if 'pdf' in a: return 'pdf'
    if 'image' in a or any(x in a for x in ('.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.heic', '.avif', '.bmp')): return 'png'
    if 'text' in a or '.txt' in a: return 'txt'
    if any(w in path for w in ('pdf', 'sign', 'annotate', 'reader', 'redact', 'bates', 'booklet')): return 'pdf'
    if any(w in path for w in ('image', 'jpg', 'png', 'webp', 'gif', 'heic', 'ico', 'bmp', 'avif', 'svg', 'photo', 'qr-code-reader')): return 'png'
    return 'txt'

def judge(reqs, where):
    """reqs: list of dicts {url, method, type, headers, body(bytes), sw}. Returns a list of problems."""
    bad = []
    for r in reqs:
        u = r['url']
        if u.startswith(('data:', 'blob:', 'about:')): continue
        if not u.startswith(B): bad.append('%s: request to another site: %s' % (where, u[:100])); continue
        if r['method'] not in ('GET', 'HEAD'): bad.append('%s: %s request to %s' % (where, r['method'], u[:100]))
        if r['type'] in ('ping', 'websocket', 'eventsource'): bad.append('%s: %s request to %s' % (where, r['type'], u[:100]))
        if r['body']: bad.append('%s: request with a body (%d bytes) to %s' % (where, len(r['body']), u[:100]))
        blob = (u + '\n' + json.dumps(r['headers'])).encode() + b'\n' + (r['body'] or b'')
        low = blob.lower()
        for k, nd in NEEDLES.items():
            if nd in blob or nd.lower() in low: bad.append('%s: file marker (%s) found in a request to %s' % (where, k, u[:100]))
    return bad

def record(ctx, store):
    def on_req(r):
        try: body = r.post_data_buffer
        except Exception: body = None
        try: sw = r.service_worker is not None
        except Exception: sw = False
        store.append({'url': r.url, 'method': r.method, 'type': r.resource_type, 'headers': dict(r.headers), 'body': body, 'sw': sw})
    ctx.on('request', on_req)

def worker(part, nparts, fx_dir):
    from playwright.sync_api import sync_playwright
    fx = {k: pathlib.Path(fx_dir) / v for k, v in json.loads((pathlib.Path(fx_dir) / 'index.json').read_text()).items()}
    pages = sorted(p.parent.relative_to(ROOT).as_posix() + '/' for p in list(ROOT.glob('*/index.html')) + list(ROOT.glob('*/app/index.html'))   # PDF tools run at /<slug>/app/
                   if p.parent.relative_to(ROOT).parts[0] not in {'blog', 'assets', 'dev', 'desktop', 'node_modules'} and 'type="file"' in p.read_text() and 'class="rd" id="rd"' not in p.read_text())
    mine = [p for i, p in enumerate(pages) if i % nparts == part]
    res = {'checked': 0, 'pressed': 0, 'problems': [], 'websockets': 0}
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for path in mine:
            ctx = br.new_context(accept_downloads=True); store = []; record(ctx, store)
            pg = ctx.new_page(); pg.on('dialog', lambda d: d.dismiss()); pg.on('websocket', lambda w: res['problems'].append('%s: websocket %s' % (path, w.url)))
            try:
                pg.goto(B + path, wait_until='load', timeout=30000)
                inp = pg.locator('input[type=file]').first
                kind = pick_kind(inp.get_attribute('accept'), path)
                f = fx[kind]
                if (inp.get_attribute('multiple') is not None) and kind == 'pdf': files = [str(f), str(fx['pdf2'])]
                else: files = [str(f)]
                inp.set_input_files(files); pg.wait_for_timeout(900)
                go = pg.locator('#go')
                if go.count() and go.first.is_enabled():
                    go.first.click(timeout=3000); res['pressed'] += 1; pg.wait_for_timeout(2200)
                else: pg.wait_for_timeout(500)
            except Exception as e:
                res['problems'].append('%s: could not run (%s)' % (path, str(e)[:80]))
            res['checked'] += 1; res['problems'] += judge(store, path)
            ctx.close()
        br.close()
    print(json.dumps(res))

def operations(fx):
    from playwright.sync_api import sync_playwright
    problems, done = [], 0
    CASES = [('merge-pdf/app/', ['pdf', 'pdf2']), ('split-pdf/app/', ['pdf']), ('compress-pdf/app/', ['pdf']), ('split-pdf/app/', ['big']), ('watermark-pdf/app/', ['pdf']),
             ('pdf-to-text/app/', ['pdf']), ('jpg-to-pdf/app/', ['png']), ('compress-image/', ['png']), ('resize-image/', ['png'])]
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for path, kinds in CASES:
            ctx = br.new_context(accept_downloads=True); store = []; record(ctx, store); pg = ctx.new_page()
            socks = []; pg.on('websocket', lambda w: socks.append(w.url)); pg.on('dialog', lambda d: d.dismiss())
            label = '%s%s' % (path, ' (12 MB file)' if 'big' in kinds else '')
            try:
                pg.goto(B + path, wait_until='load', timeout=30000)
                pg.set_input_files('#pick', [str(fx[k]) for k in kinds]); pg.locator('#go:not([disabled])').wait_for(state='attached', timeout=30000)
                with pg.expect_download(timeout=60000) as d: pg.click('#go')
                ok = d.value.suggested_filename
                if ok: done += 1
                else: problems.append(label + ': no download produced')
            except Exception as e: problems.append('%s: operation did not finish (%s)' % (label, str(e)[:80]))
            problems += judge(store, label) + ['%s: websocket %s' % (label, s) for s in socks]
            ctx.close()
        br.close()
    return problems, done, len(CASES)

def selftest():
    """The judge must catch leaks: feed it made-up leaking requests, each must be flagged; a clean one must pass."""
    def r(url, method='GET', body=None, typ='fetch', headers=None): return {'url': url, 'method': method, 'type': typ, 'headers': headers or {}, 'body': body, 'sw': False}
    leaks = {'POST with marker': r(B + 'x', 'POST', MARK.encode()), 'other site': r('https://example.com/a'),
             'marker in address': r(B + 'a?n=' + MARK), 'base64 in address': r(B + 'a?d=' + base64.b64encode(('zz' + MARK + 'zz').encode()).decode()),
             'hex in header': r(B + 'a', headers={'x-n': binascii.hexlify(MARK.encode()).decode()}), 'beacon': r(B + 'a', 'GET', None, 'ping'),
             'body without marker': r(B + 'a', 'PUT', b'12345')}
    bad = ['selftest: judge missed "%s"' % k for k, v in leaks.items() if not judge([v], 'selftest')]
    if judge([r(B + 'assets/a.js'), r('blob:http://127.0.0.1:8766/x'), r('data:text/plain,hi')], 'selftest'): bad.append('selftest: judge flagged a clean request')
    return bad

def static_checks():
    bad = []; bannedcode = re.compile(r'sendBeacon|new\s+WebSocket|new\s+EventSource|XMLHttpRequest|<form[^>]*\smethod\s*=\s*["\']?post', re.I)
    for f in list((ROOT / 'assets').glob('*.js')) + [ROOT / 'sw.js']:
        t = f.read_text(errors='ignore')
        for m in bannedcode.finditer(t): bad.append('%s: uses %s' % (f.name, m.group(0)))
    sw = (ROOT / 'sw.js').read_text()
    for m in re.finditer(r'https?://[^\s\'"`)]+', sw): bad.append('sw.js: outside address %s' % m.group(0))
    for m in re.finditer(r'method\s*:\s*[\'"](?!GET)', sw): bad.append('sw.js: non-GET request')
    return bad

if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == '--part':
        worker(int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]); sys.exit(0)
    tmp = pathlib.Path(tempfile.mkdtemp()); fx = make_fixtures(tmp)
    (tmp / 'index.json').write_text(json.dumps({k: v.name for k, v in fx.items()}))
    procs = [subprocess.Popen([sys.executable, __file__, '--part', str(i), str(WORKERS), str(tmp)], stdout=subprocess.PIPE, text=True) for i in range(WORKERS)]
    checked = pressed = 0; problems = []
    for pr in procs:
        out = pr.communicate()[0].strip().splitlines()
        try: r = json.loads(out[-1]); checked += r['checked']; pressed += r['pressed']; problems += r['problems']
        except Exception: problems.append('a worker produced no result: ' + (out[-1][:120] if out else 'empty'))
    ops, done, total = operations(fx)
    problems += ops + static_checks() + selftest()
    # the proof must actually exercise the tools, not just load them
    if checked < 120: problems.append('only %d file-tool pages were checked (expected 120 or more)' % checked)
    if pressed < 60: problems.append('only %d tools were run with the main button (expected 60 or more)' % pressed)
    print('%d file-tool pages checked, %d run with their main button, %d of %d full operations produced a download' % (checked, pressed, done, total))
    print('%d problems' % len(problems))
    for x in problems[:40]: print('  FAIL', x)
    shutil.rmtree(tmp, ignore_errors=True)
    sys.exit(1 if problems else 0)
