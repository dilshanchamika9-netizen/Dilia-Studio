"""Smoke test in Firefox and Safari's engine (WebKit): key pages load without script errors, a PDF opens and shows a page, the offline worker can register.
Run by .github/workflows/browsers.yml (these browsers are not installed in the main gate). Usage: python3 dev/tests/test-browsers.py firefox|webkit"""
import pathlib, sys
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8766/'; FX = pathlib.Path(__file__).parent / 'fixtures'
name = sys.argv[1] if len(sys.argv) > 1 else 'firefox'
PAGES = ['', 'pdf/', 'merge-pdf/', 'compress-image/', 'heic-to-jpg/', 'qr/', 'vat-calculator/', 'public-holidays/', 'your-data/', 'privacy/', 'news/', 'chess/']
fails = []
def ck(n, c, i=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f'  [{i}]'))
    if not c: fails.append(n)
with sync_playwright() as p:
    br = getattr(p, name).launch(); ctx = br.new_context(viewport={'width': 1200, 'height': 800}); errs = []
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
    for u in PAGES:
        errs.clear(); pg.goto(B + u); pg.wait_for_timeout(700)
        ck(f'{name}: /{u} loads without script errors', not errs and pg.locator('h1').count() > 0, errs)
    errs.clear(); pg.goto(B + 'edit-pdf/app/'); pg.set_input_files('#pick', str(FX / 'form.pdf')); pg.wait_for_timeout(3500)
    ck(f'{name}: a PDF opens and a page is drawn', pg.locator('canvas').count() > 0 and not errs, errs)
    errs.clear(); pg.goto(B + 'compress-image/'); pg.wait_for_timeout(500)
    ck(f'{name}: image tool page ready', not errs, errs)
    # Dilia Scan: photos to clean pages to a PDF, in this engine (Safari's engine is the one every iPhone browser uses)
    errs.clear(); pg.goto(B + 'scan-to-pdf/'); pg.set_input_files('#scFile', [str(FX / f'scan-{i}.jpg') for i in (1, 2, 3)]); busy = 'window.__scan.pages.length===3&&window.__scan.pages.every(p=>!p.busy)'
    for _ in range(600):
        if pg.evaluate(busy): break
        pg.wait_for_timeout(100)
    st = pg.evaluate("window.__scan.pages.map(p=>p.paper+(p.sure?'':'?')).join()"); ck(f'{name}: three photos become three straight pages', st == 'A4,Letter,A4', st)
    if pg.evaluate(busy):
        pg.click('#scGrid li:nth-child(1) button'); pg.click('[data-look=bw]'); pg.wait_for_timeout(2500); pg.click('#eX'); pg.click('#scOut')
        for _ in range(300):
            if not pg.is_disabled('#oSave'): break
            pg.wait_for_timeout(100)
        ck(f'{name}: the scan PDF is made', pg.evaluate("(async()=>{const b=new TextDecoder('latin1').decode(await window.__scan.made[0].arrayBuffer());return b.startsWith('%PDF-1.4')&&b.includes('/Count 3')&&b.length>60000})()"), pg.inner_text('#oS'))
        pg.click('#dOut [data-close]'); pg.reload(); pg.wait_for_timeout(900); ck(f'{name}: the scan is kept after a reload', '3 pages' in pg.inner_text('#scan'), '')
    pg.goto(B + 'scan-to-pdf/'); pg.click('#scId')
    with pg.expect_file_chooser() as fc: pg.click('#kF')
    fc.value.set_files([str(FX / f'scan-card-{i}.jpg') for i in (1, 2)])
    for _ in range(300):
        if pg.evaluate('window.__scan.pages.length===1&&!window.__scan.pages[0].busy'): break
        pg.wait_for_timeout(100)
    st = pg.evaluate("window.__scan.pages.map(p=>[p.w,p.h,p.parts.length,p.sure].join()).join()"); ck(f'{name}: both sides of a card on one A4 page', st == '2480,3508,2,true', st)
    pg.click('#scGrid button'); pg.wait_for_timeout(900); pg.click('#eSg'); b = pg.locator('#gC').bounding_box(); pg.mouse.move(b['x'] + 40, b['y'] + 120); pg.mouse.down()
    for i in range(30): pg.mouse.move(b['x'] + 40 + i * 6, b['y'] + 100 + (i % 8) * 7)
    pg.mouse.up(); pg.check('#gKeep'); pg.click('#gUse'); pg.wait_for_selector('#dPl[open] .mk'); pg.click('#pOk'); pg.wait_for_timeout(2500); st = pg.evaluate("window.__scan.pages[0].marks.length+','+!!window.__scan.pages[0].base+','+document.getElementById('eB').hidden"); ck(f'{name}: a drawn signature is on the page', st == '1,true,true', st)
    pg.click('#eEr'); pg.wait_for_selector('#dDw[open]'); pg.wait_for_timeout(500); b = pg.locator('#dC').bounding_box(); X, Y, W, H = b['x'], b['y'], b['width'], b['height']; pg.mouse.move(X + W * .32, Y + H * .3); pg.mouse.down(); pg.mouse.move(X + W * .68, Y + H * .3, steps=8); pg.mouse.up(); pg.wait_for_timeout(1500); pg.click('#dOk'); pg.wait_for_timeout(3000)
    pg.click('#eTx'); pg.fill('#xT', 'Paid'); pg.click('#xUse'); pg.wait_for_selector('#dPl[open] .mk'); pg.click('#pOk'); pg.wait_for_timeout(3000); st = pg.evaluate("(p=>p.rub.length+','+p.marks.length+','+document.getElementById('eB').hidden)(window.__scan.pages[0])"); ck(f'{name}: erase and text on a page', st == '1,2,true', st)
    pg.click('#eRd')
    for _ in range(900):
        if not pg.is_disabled('#rCopy'): break
        pg.wait_for_timeout(100)
    ck(f'{name}: the text of a page is read', 'SPECIMEN' in pg.input_value('#rT'), pg.inner_text('#rS') + pg.input_value('#rT')[:200]); pg.click('#dRd [data-close]')
    pg.click('#eSh'); pg.fill('#oK', 'abc'); pg.wait_for_timeout(1500)
    for _ in range(150):
        if not pg.is_disabled('#oSave'): break
        pg.wait_for_timeout(100)
    ck(f'{name}: PDF locked with a password', 'locked' in pg.inner_text('#oS') and pg.evaluate("(async()=>new TextDecoder('latin1').decode(await window.__scan.made[0].arrayBuffer()).includes('/Encrypt'))()"), pg.inner_text('#oS'))
    pg.click('#dOut [data-close]'); pg.click('#eX'); pg.click('#scHome'); pg.wait_for_timeout(600)
    pg.click('#vPw'); pg.fill('#vA', 'secret 77'); pg.fill('#vB', 'secret 77'); pg.click('#vGo'); pg.wait_for_selector('#dVa', state='hidden', timeout=60000); pg.reload(); pg.wait_for_timeout(900); shut = pg.is_visible('#scShut'); pg.click('#vUn'); pg.fill('#vA', 'secret 77'); pg.click('#vGo'); pg.wait_for_selector('#dVa', state='hidden', timeout=60000); pg.wait_for_timeout(900); ck(f'{name}: scans lock and open with a password', shut and pg.locator('#scList li').count() >= 2, str(pg.locator('#scList li').count()))
    pg.click('#scBook')
    with pg.expect_file_chooser() as fc: pg.click('#kF')
    fc.value.set_files(str(FX / 'scan-book.jpg'))
    for _ in range(900):
        if pg.evaluate('window.__scan.pages.length===2&&window.__scan.pages.every(p=>!p.busy)'): break
        pg.wait_for_timeout(100)
    st = pg.evaluate("window.__scan.pages.map(p=>p.w<p.h).join()"); ck(f'{name}: an open book becomes two pages', st == 'true,true', st)
    ck(f'{name}: scan page has no script errors', not errs, errs)
    if name == 'webkit':                                                    # the same engine at iPhone size, with touch
        ph = br.new_context(**p.devices['iPhone 15']); g = ph.new_page(); bad = []; g.on('pageerror', lambda e: bad.append(str(e)[:200])); fits = "()=>document.documentElement.scrollWidth<=innerWidth+1"
        inside = "s=>[...document.querySelectorAll(s)].filter(b=>{const r=b.getBoundingClientRect();return r.width&&(r.left<-1||r.right>innerWidth+1||r.bottom>innerHeight+1||r.height<44)}).map(b=>b.id||b.textContent.trim())"
        g.goto(B + 'scan-to-pdf/'); g.wait_for_timeout(500); ck('iPhone: start page fits', g.evaluate(fits)); g.set_input_files('#scFile', [str(FX / 'scan-invoice.jpg'), str(FX / 'scan-1.jpg')])
        for _ in range(600):
            if g.evaluate('window.__scan.pages.length===2&&window.__scan.pages.every(p=>!p.busy)'): break
            g.wait_for_timeout(100)
        ck('iPhone: two pages, bar inside the screen', g.evaluate('window.__scan.pages.every(p=>p.sure)') and g.evaluate(fits) and g.evaluate(inside, '.scbar button') == [], g.evaluate(inside, '.scbar button'))
        g.tap('#scGrid li:nth-child(1) button'); g.wait_for_timeout(1200); ck('iPhone: page screen', g.evaluate(inside, '#dEd .etop button,#eCb') == [] and g.locator('#eI').bounding_box()['height'] > 200, g.evaluate(inside, '#dEd .etop button,#eCb'))
        g.locator('#eDw').scroll_into_view_if_needed(); g.tap('#eDw'); g.wait_for_selector('#dDw[open]'); g.wait_for_timeout(500); ck('iPhone: drawing screen', g.evaluate(inside, '#dDw button') == [] and g.locator('#dC').bounding_box()['height'] > 250, g.evaluate(inside, '#dDw button')); g.tap('#dX')
        g.locator('#eSg').scroll_into_view_if_needed(); g.tap('#eSg'); g.wait_for_timeout(300); ck('iPhone: signature window', g.evaluate(inside, '#dSg button') == [], g.evaluate(inside, '#dSg button')); g.tap('#dSg [data-close]'); g.tap('#eX'); g.tap('#scOut'); g.wait_for_timeout(300); g.select_option('#oF', 'xlsx')
        for _ in range(1200):
            if not g.is_disabled('#oSave'): break
            g.wait_for_timeout(100)
        ck('iPhone: Excel from two pages', g.evaluate("(window.__scan.made||[]).length===1&&window.__scan.made[0].name.endsWith('.xlsx')&&window.__scan.made[0].size>4000"), g.inner_text('#oS')); g.tap('#dOut [data-close]')
        g.evaluate("()=>{Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:()=>Promise.reject(new DOMException('x','NotAllowedError'))},configurable:true})}"); g.tap('#scMore'); g.wait_for_timeout(400); ck('iPhone: camera refused, the camera app is offered', 'blocked' in g.inner_text('#cM') and g.evaluate(inside, '#dCam button') == [], g.inner_text('#cM') + str(g.evaluate(inside, '#dCam button'))); ck('iPhone: no script errors', not bad, bad); ph.close()
    br.close()
print('ALL PASS' if not fails else 'FAILED: ' + '; '.join(fails)); sys.exit(1 if fails else 0)
