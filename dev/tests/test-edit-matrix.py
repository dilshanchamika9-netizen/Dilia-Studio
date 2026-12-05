import sys, base64, pathlib
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8766/'; FX = pathlib.Path(__file__).parent / 'fixtures'; TMP = pathlib.Path('/tmp/edit-matrix'); TMP.mkdir(exist_ok=True)
fails = []; n = 0
def ok(c, m):
    global n; n += 1
    if not c: fails.append(m); print('FAIL', m)
# renders page 1 of both files with pdf.js in the page and compares the ink inside the box (1px tolerance); returns the share of ink that differs
CMP = """async ([a64, b64, box]) => {
  const K = 1.6, load = async b => { const by = Uint8Array.from(atob(b), c => c.charCodeAt(0)); const d = await pdfjsLib.getDocument({ data: by, isEvalSupported: false }).promise; const pg = await d.getPage(1), vp = pg.getViewport({ scale: K });
    const cv = document.createElement('canvas'); cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height); const cx = cv.getContext('2d', { willReadFrequently: true }); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); await pg.render({ canvasContext: cx, viewport: vp }).promise; return cx; };
  const [x0, y0, x1, y1] = box.map(v => Math.round(v * K)), W = x1 - x0, H = y1 - y0, ink = async b => { const cx = await load(b), d = cx.getImageData(x0, y0, W, H).data, m = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) m[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3 < 140 ? 1 : 0; return m; };
  const near = (m, x, y) => { for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const xx = x + i, yy = y + j; if (xx >= 0 && yy >= 0 && xx < W && yy < H && m[yy * W + xx]) return true; } return false; };
  const A = await ink(a64), E = await ink(b64); let na = 0, bad = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = A[y * W + x], e = E[y * W + x]; if (a) na++; if (e && !near(A, x, y)) bad++; if (a && !near(E, x, y)) bad++; }
  return bad / Math.max(na, 1); }"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); errs = []
    for src in sorted(FX.glob('mx-*.pdf')):
        for li in range(4):
            ctx = br.new_context(accept_downloads=True, viewport={'width': 1400, 'height': 1000}); pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)[:120]))
            pg.goto(B + 'edit-pdf/app/'); pg.set_input_files('#pick', str(src)); pg.wait_for_timeout(2200)
            T = pg.evaluate("window.__dilia.pv[0].text.map(t => ({s: t.str, x: t.x, b: t.base, w: t.w, z: t.size}))")
            L = [(k, t) for k, t in enumerate(T) if t['s'][0].isalpha() and any(c.isdigit() for c in t['s'])]
            if len(L) < 4: L = [(k, t) for k, t in enumerate(T) if t['s'].isalpha() and len(t['s']) >= 5][:4]
            if li >= len(L): ctx.close(); continue
            k, t = L[li]
            pg.locator(f'.thit[data-t="{k}"]').first.click(); pg.wait_for_timeout(250)
            pg.keyboard.press('Control+A'); pg.keyboard.type(t['s'] + ' 7'); pg.keyboard.press('Escape'); pg.wait_for_timeout(250)
            with pg.expect_download(timeout=60000) as d: pg.click('#go')
            out = TMP / f'{src.stem}-{li}.pdf'; d.value.save_as(out)
            box = [t['x'] - 1, t['b'] - t['z'] * .95, t['x'] + t['w'] * .98, t['b'] + t['z'] * .3]
            m = pg.evaluate(CMP, [base64.b64encode(src.read_bytes()).decode(), base64.b64encode(out.read_bytes()).decode(), box]); ctx.close()
            ok(m < 0.12, f'{src.stem} line {li + 1} "{t["s"]}": unchanged part looks different ({m:.2f})')
    # on-screen text while editing: Type3 fonts (Chrome) cannot be used as a web font, so the bold line must be shown in a bold fallback, not regular
    pg = br.new_context(viewport={'width': 1400, 'height': 1000}).new_page(); pg.goto(B + 'edit-pdf/app/'); pg.set_input_files('#pick', str(FX / 'mx-Inter.pdf')); pg.wait_for_timeout(2200)
    T = pg.evaluate("window.__dilia.pv[0].text.map(t => t.str)"); k = [i for i, t in enumerate(T) if t.startswith('Closing')][0]
    pg.locator(f'.thit[data-t="{k}"]').first.click(); pg.wait_for_timeout(500)
    st = pg.evaluate("(() => { const c = getComputedStyle(document.querySelector('.otext')); return [c.fontWeight, c.fontFamily]; })()")
    ok(st[0] == '700' and not st[1].startswith('g_d0'), f'bold Chrome line is shown bold while editing ({st})')
    ok(not errs, f'no page errors: {errs[:3]}')
    br.close()
print(f'{n - len(fails)}/{n} edit-matrix checks passed'); sys.exit(1 if fails else 0)
