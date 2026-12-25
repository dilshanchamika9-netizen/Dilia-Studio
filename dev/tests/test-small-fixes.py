# Pictures dropped on Home reach the tool; the Wi-Fi card and its caption; "cannot be smaller" stays on the page.
import sys, tempfile, pathlib
from playwright.sync_api import sync_playwright
from reportlab import rl_config; rl_config.useA85 = 0
from reportlab.pdfgen import canvas
U = 'http://localhost:8766/'; fails = []; errs = []; TMP = pathlib.Path(tempfile.mkdtemp())
def ck(n, c, e=''):
    print(('PASS ' if c else 'FAIL ') + n + (' ' + str(e)[:200] if e and not c else '')); c or fails.append(n)
DROP = """async ([f, n]) => { const b = await (await fetch(f)).blob(), d = new DataTransfer(); for (let i = 0; i < n; i++) d.items.add(new File([b], 'photo ' + (i + 1) + '.jpg', { type: 'image/jpeg' }));
  for (const t of ['dragenter', 'drop']) document.body.dispatchEvent(new DragEvent(t, { dataTransfer: d, bubbles: true, cancelable: true })); }"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    x = b.new_context(viewport={'width': 1366, 'height': 860}, accept_downloads=True); pg = x.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    def until(js, secs=25):
        for _ in range(secs * 4):
            try:
                if pg.evaluate(js): return True
            except Exception: pass
            pg.wait_for_timeout(250)
        return False
    def home(n, tool):
        pg.goto(U); pg.wait_for_timeout(500); pg.evaluate(DROP, [U + 'dev/tests/fixtures/scan-1.jpg', n]); pg.wait_for_timeout(300); pg.locator('#fit-g button', has_text=tool).click()
    CNT = "(()=>{let d=[document];for(const f of document.querySelectorAll('iframe'))try{d.push(f.contentDocument)}catch(e){};return Math.max(...d.map(q=>q.querySelectorAll('#grid > *').length))})()"
    home(2, 'Images to PDF'); ok = until(CNT + ' === 2'); ck('two pictures from Home are in Images to PDF', ok, pg.evaluate(CNT))
    pg.goto(U + 'jpg-to-pdf/'); pg.wait_for_timeout(1500); ck('they are handed over once only', pg.evaluate(CNT) == 0, pg.evaluate(CNT))
    home(1, 'Scan to PDF'); ck('a picture from Home is a page in Scan to PDF', until("(window.__scan||{pages:[]}).pages.length === 1 && !!__scan.pages[0].out"))

    pg.goto(U + 'wifi-qr-code-generator/'); pg.wait_for_timeout(600); C = pg.locator('#qCard')
    ck('Wi-Fi page shows the card button, off until a code exists', C.is_visible() and C.is_disabled())
    pg.fill('#qf-s', 'Cafe Guest'); pg.fill('#qf-pw', 'latte;2026'); until("!document.querySelector('#qCard').disabled"); ck('card button turns on', C.is_enabled())
    ck('frame text is about Wi-Fi', pg.evaluate("document.querySelector('#qFtext').value") == 'SCAN TO JOIN WI-FI')
    pg.evaluate("()=>{document.querySelectorAll('details').forEach(d=>d.open=true);window.print=()=>{window.__p=1}}"); pg.select_option('#qFrame', 'label')
    ck('code with the caption still scans', until("/passed/.test(document.querySelector('#qstat').textContent)"), pg.inner_text('#qstat'))
    C.click(); ck('print opens', until('window.__p===1', 5)); pg.emulate_media(media='print'); t = pg.inner_text('#qPrint')
    ck('card holds name and password, and the caption once', all(k in t for k in ('Cafe Guest', 'latte;2026')) and 'Scan to join' not in t, t)
    pdf = TMP / 'c.pdf'; pg.pdf(path=str(pdf), format='A4'); import pypdf; n = len(pypdf.PdfReader(str(pdf)).pages); ck('card is one page', n == 1, n)
    if len(sys.argv) > 1: pg.set_viewport_size({'width': 800, 'height': 1100}); pg.screenshot(path=sys.argv[1] + '-card.png')
    pg.emulate_media(media='screen'); pg.select_option('#qFrame', 'none'); pg.wait_for_timeout(600); C.click(); pg.wait_for_timeout(600); pg.emulate_media(media='print'); ck('without a frame the card writes the caption itself', 'Scan to join Wi-Fi' in pg.inner_text('#qPrint') and pg.locator('#qPrint').count() == 1)
    pg.emulate_media(media='screen'); ck('card is never seen on the screen', not pg.locator('#qPrint').is_visible())
    pg.goto(U + 'qr-code-generator/'); pg.wait_for_timeout(500); ck('other codes have no Wi-Fi card', not pg.locator('#qCard').is_visible() and pg.evaluate("document.querySelector('#qFtext').value") == 'SCAN ME')

    f = TMP / 't.pdf'; c = canvas.Canvas(str(f)); from PIL import Image; from reportlab.lib.utils import ImageReader; c.drawImage(ImageReader(Image.effect_noise((500, 500), 128).convert('RGB')), 36, 100, 400, 400); c.save()
    pg.goto(U + 'compress-pdf/app/'); pg.wait_for_timeout(700); pg.locator('input[type=file]').first.set_input_files(str(f)); pg.wait_for_timeout(1500); pg.click('#go'); until("!!document.querySelector('#stay')"); pg.wait_for_timeout(8000)
    ck('"cannot be smaller" stays on the page', pg.locator('#stay').is_visible() and 'Nothing was downloaded' in pg.inner_text('#stay'))
    if len(sys.argv) > 1: pg.screenshot(path=sys.argv[1] + '-small.png')
    pg.locator('input[type=file]').first.set_input_files(str(f)); pg.wait_for_timeout(1200); ck('it goes away with another file', not pg.locator('#stay').is_visible())
    ck('no page errors', not errs, errs); b.close()
print('FAILED ' + str(fails) if fails else 'ALL OK'); sys.exit(1 if fails else 0)
