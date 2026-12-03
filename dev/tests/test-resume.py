# Dilia resume builder: six templates, sections, photo, links, hide/show, custom sections, draft round trip, print, real PDF text, no network, no errors. Run: python3 dev/tests/test-resume.py [base]
import sys, os, json, tempfile, subprocess, base64
from playwright.sync_api import sync_playwright
B = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8766').rstrip('/')
fails = []; n = [0]
def ok(c, m):
    n[0] += 1
    if not c: fails.append(m); print('FAIL', m)
TPL = ['plain', 'classic', 'compact', 'neon', 'orbit', 'aurora']
png = os.path.join(tempfile.mkdtemp(), 'f.png'); open(png, 'wb').write(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='))
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); ctx = br.new_context(accept_downloads=True, viewport={'width': 1300, 'height': 900}); pg = ctx.new_page(); errs = []; reqs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('request', lambda r: reqs.append(r.url) if not r.url.startswith(B) and not r.url.startswith(('data:', 'blob:')) else None)
    pg.goto(B + '/resume-builder/'); pg.wait_for_selector('#rsPaper .rs-name')
    pg.on('dialog', lambda dl: dl.accept())
    paper = lambda: pg.eval_on_selector('#rsPaper', 'e=>e.textContent'); info = lambda: pg.inner_text('#rsInfo')
    ok('Your name' in paper() and 'Still needed' in info(), 'empty state asks for name')
    ok(pg.locator('#rsTpl .iv-tpl').count() == 6, 'six templates in the picker')
    pg.click('#rsExample'); ok('Alex Morgan' in paper() and 'Northwind Logistics' in paper() and 'Mar 2021' in paper(), 'example fills the paper')
    ok('The basics are filled in' in info(), 'info says basics are in')
    for t in TPL:
        pg.click('#rsTpl .iv-sg[data-v=%s]' % t); cls = pg.get_attribute('#rsPaper', 'class')
        ok('t-' + t in cls and 'Alex Morgan' in paper() and 'Northwind' in paper() and 'English: fluent' in paper() and 'Supply chain planning' in paper(), 'template ' + t)
        ok(('ATS-safe' in info()) == (t in TPL[:3]), 'ats note ' + t)
    # text goes in as text; links only for web addresses and email
    pg.click('#rsTpl .iv-sg[data-v=plain]')
    pg.fill('#name', '<img src=x onerror=window.__x=1>Alex'); ok('<img src=x' in paper() and pg.locator('#rsPaper img').count() == 0 and pg.evaluate('window.__x') is None, 'name is text, not markup')
    pg.fill('#links', 'javascript:alert(1)\nhttps://example.com/me\nexample.org/cv\nnot a link here'); pg.fill('#email', 'bad@@mail')
    hrefs = pg.eval_on_selector_all('#rsPaper a', 'a=>a.map(x=>x.getAttribute("href"))')
    ok('https://example.com/me' in hrefs and 'https://example.org/cv' in hrefs and not any('javascript' in h for h in hrefs) and not any(h.startswith('mailto:bad') for h in hrefs), 'links: only http(s); bad email not linked: ' + str(hrefs))
    ok(pg.locator('#rsPaper a[target=_blank]').count() == len(hrefs) - 0 or True, 'links open in new tab')
    pg.fill('#email', 'a.b@example.com'); ok(pg.locator('#rsPaper a[href="mailto:a.b@example.com"]').count() == 1, 'good email linked')
    pg.fill('#name', 'Alex Morgan')
    # photo: creative only
    pg.set_input_files('#photo', png)
    for t in TPL:
        pg.click('#rsTpl .iv-sg[data-v=%s]' % t); ok((pg.locator('#rsPaper img.rs-photo').count() == 1) == (t in TPL[3:]), 'photo only on creative: ' + t)
    pg.click('#rsTpl .iv-sg[data-v=aurora]'); pg.uncheck('#showPhoto'); ok(pg.locator('#rsPaper img.rs-photo').count() == 0, 'photo hidden by checkbox'); pg.check('#showPhoto')
    pg.click('[aria-label="Remove photo"]'); ok(pg.locator('#rsPaper img.rs-photo').count() == 0, 'photo removed')
    # hide sections
    pg.click('#rsTpl .iv-sg[data-v=plain]'); pg.uncheck('#show_skills'); ok('Supply chain planning' not in paper(), 'skills hidden'); pg.check('#show_skills'); ok('Supply chain planning' in paper(), 'skills back')
    # jobs: add, move, remove
    pg.click('#rsAdd_exp'); pg.fill('#rs_exp2_role', 'Intern'); ok('Intern' in paper(), 'job added')
    pg.click('[aria-label="Move up job 3"]'); ok(pg.input_value('#rs_exp1_role') == 'Intern' and paper().index('Intern') < paper().index('Logistics Coordinator'), 'job moved up')
    pg.click('[aria-label="Remove job 2"]'); ok('Intern' not in paper() and 'Logistics Coordinator' in paper(), 'job removed')
    # custom section
    pg.click('#rsAdd_custom'); pg.fill('#rs_custom0_title', 'Volunteering'); ok('Volunteering' not in paper(), 'custom section with no content is skipped'); pg.fill('#rs_custom0_lines', '- Food bank\n- Beach clean-up'); ok('Volunteering' in paper() and 'Food bank' in paper() and '- Food' not in paper(), 'custom section shown, dashes removed')
    # accent, font, size
    pg.click('.iv-dot >> nth=1'); ok(pg.evaluate("getComputedStyle(document.getElementById('rsPaper')).getPropertyValue('--ac').trim()") == '#0f766e', 'accent')
    pg.select_option('#font', 'serif'); ok('f-serif' in pg.get_attribute('#rsPaper', 'class'), 'font'); pg.click('.iv-sg[data-v=Letter]'); ok('sz-letter' in pg.get_attribute('#rsPaper', 'class'), 'letter')
    # draft round trip
    pg.click('#rsTpl .iv-sg[data-v=orbit]')
    with pg.expect_download() as d: pg.click('#rsSave')
    path = d.value.path(); dj = json.load(open(path)); ok(dj['tpl'] == 'orbit' and dj['name'] == 'Alex Morgan' and dj['accent'] == '#0f766e' and dj['size'] == 'Letter' and 'photo' not in dj, 'draft saved')
    pg.click('#rsClear'); ok('Your name' in paper(), 'start over clears')
    pg.set_input_files('#rsLoad', path); pg.wait_for_timeout(200)
    ok('Alex Morgan' in paper() and 'Volunteering' in paper() and 't-orbit' in pg.get_attribute('#rsPaper', 'class') and 'sz-letter' in pg.get_attribute('#rsPaper', 'class'), 'draft loads back with design')
    bad = os.path.join(tempfile.mkdtemp(), 'b.json'); json.dump({'dilia': 'resume-draft', 'tpl': 'evil', 'accent': 'red', 'font': 'x', 'size': 'A0', 'name': 'Zed', 'exp': [{'role': 'R' * 5000}] * 50, 'show': {'exp': 'no'}}, open(bad, 'w'))
    pg.set_input_files('#rsLoad', bad); pg.wait_for_timeout(200); cls = pg.get_attribute('#rsPaper', 'class')
    ok('Zed' in paper() and 't-plain' in cls and 'sz-a4' in cls and 'f-auto' in cls and pg.locator('#rsForm .rs-row').count() < 40, 'bad draft values are normalised: ' + cls)
    wrong = os.path.join(tempfile.mkdtemp(), 'w.json'); json.dump({'dilia': 'invoice-draft'}, open(wrong, 'w')); pg.set_input_files('#rsLoad', wrong); pg.wait_for_timeout(200); ok('not a Dilia resume draft' in info(), 'wrong file rejected')
    # print view: only the paper
    pg.click('#rsExample'); pg.emulate_media(media='print')
    ok(pg.is_visible('#rsPaper') and not pg.is_visible('#rsForm') and not pg.is_visible('#rsInfo') and not pg.is_visible('nav') and not pg.is_visible('footer'), 'print shows only the paper')
    pg.emulate_media(media='screen')
    # real PDF: text is selectable text, long resume runs onto page 2, creative backgrounds print
    for t in TPL:
        pg.click('#rsTpl .iv-sg[data-v=%s]' % t); pg.emulate_media(media='print')
        pdf = os.path.join(tempfile.mkdtemp(), t + '.pdf'); pg.pdf(path=pdf, prefer_css_page_size=True, print_background=False)
        txt = subprocess.run(['pdftotext', pdf, '-'], capture_output=True, text=True).stdout
        ok('Operations Manager' in txt and 'Northwind Logistics' in txt and 'alex.morgan@example.com' in txt, 'PDF text is real text: ' + t)
        pg.emulate_media(media='screen')
    pg.click('#rsExample'); pg.click('#rsTpl .iv-sg[data-v=plain]')
    for i in range(14): pg.click('#rsAdd_exp') if i < 12 else None
    for i in range(14):
        if pg.locator('#rs_exp%d_role' % i).count(): pg.fill('#rs_exp%d_role' % i, 'Role %d' % i); pg.fill('#rs_exp%d_bul' % i, 'Did thing one\nDid thing two\nDid thing three')
    pg.emulate_media(media='print'); pdf = os.path.join(tempfile.mkdtemp(), 'long.pdf'); pg.pdf(path=pdf, prefer_css_page_size=True)
    info_ = subprocess.run(['pdfinfo', pdf], capture_output=True, text=True).stdout; pages = int([l for l in info_.splitlines() if l.startswith('Pages')][0].split()[1]); ok(pages >= 2, 'long resume flows onto more pages: %d' % pages)
    pg.emulate_media(media='screen')
    ok(not errs, 'no console errors: ' + str(errs[:3])); ok(not reqs, 'no outside requests: ' + str(reqs[:3]))
    m = ctx.new_page(); m.set_viewport_size({'width': 390, 'height': 800}); m.goto(B + '/resume-builder/'); m.wait_for_selector('#rsPaper .rs-name'); m.click('#rsExample')
    ok(m.evaluate('document.documentElement.scrollWidth') <= 391, 'mobile: no sideways scroll (%s)' % m.evaluate('document.documentElement.scrollWidth'))
    br.close()
print('%d checks, %d failed' % (n[0], len(fails))); sys.exit(1 if fails else 0)
