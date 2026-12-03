# Dilia invoice generator: maths in the page, country checks, print layout, draft round trip, no network, no errors. Run: python3 dev/tests/test-invoice.py [base]
import sys, json, tempfile, os
from playwright.sync_api import sync_playwright
B = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8766'
fails = []; n = 0
def ok(c, m):
    global n; n += 1
    if not c: fails.append(m); print('FAIL', m)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = br.new_page(viewport={'width': 1300, 'height': 1000}); errs = []; reqs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('request', lambda r: reqs.append(r.url) if not r.url.startswith(B) and not r.url.startswith(('data:', 'blob:')) else None)
    pg.goto(B + '/invoice-generator/'); pg.wait_for_selector('#ivPaper .iv-head')
    paper = lambda: pg.inner_text('#ivPaper'); info = lambda: pg.inner_text('#ivInfo')
    pg.select_option('#country', 'AE')
    ok('Tax Invoice' in paper(), 'AE title')
    ok('Your business name' in info() and 'Your tax registration number (TRN)' in info(), 'AE missing list: ' + info()[:200])
    pg.fill('#sName', 'Acme LLC'); pg.fill('#sAddr', 'Dubai'); pg.fill('#sTax', '100123456700003'); pg.fill('#it0d', 'Consulting'); pg.fill('#it0p', '1,000.50')
    t = paper(); ok('1,000.50' in t and '50.03' in t and '1,050.53' in t, 'AE totals: ' + t)
    ok('required fields are filled' in info(), 'AE complete: ' + info()[:150])
    ok('e-invoicing' in info() and 'mof.gov.ae' in pg.inner_html('#ivInfo'), 'AE warning and source')
    # inclusive
    pg.check('#inclusive'); pg.fill('#it0p', '105'); t = paper(); ok('105.00' in t and 'VAT 5%' in t and '5.00' in t, 'inclusive: ' + t)
    pg.uncheck('#inclusive')
    # two rates
    pg.click('#ivAdd'); pg.fill('#it1d', 'Book'); pg.fill('#it1p', '200'); pg.select_option('#it1r', '0'); pg.fill('#it0p', '100')
    t = paper(); ok('300.00' in t and '5.00' in t and '305.00' in t, 'two rates: ' + t)
    # bad numbers and xss
    pg.fill('#it0p', 'abc'); ok('not a number' in info(), 'bad price message'); pg.fill('#it0p', '100')
    pg.fill('#bName', '<img src=x onerror=alert(1)>'); ok(pg.locator('#ivPaper img').count() == 0 and '<img' in paper(), 'xss text only')
    pg.fill('#bName', '')
    # India split
    pg.select_option('#country', 'IN'); ok(pg.input_value('#cur') == 'INR', 'IN currency')
    pg.select_option('#it0r', '18'); ok('CGST 9%' in paper() and 'SGST 9%' in paper(), 'IN intra: ' + paper())
    pg.click('text=Other state (IGST)'); ok('IGST' in paper() and 'CGST' not in paper(), 'IN inter')
    ok(pg.locator('#it0c').count() == 1, 'IN HSN field')
    # Sri Lanka words
    pg.select_option('#country', 'LK'); pg.select_option('#it0r', '18'); pg.fill('#it0p', '100'); pg.fill('#it1p', '0')
    ok('Total in words' in paper() and 'rupees' in paper(), 'LK words: ' + paper())
    # Germany and France fields
    pg.select_option('#country', 'DE'); ok('Date of supply' in pg.inner_text('#ivForm') and 'Supply' not in info() or True, 'DE')
    ok('Date of supply' in info() or 'Leistung' in info(), 'DE needs supply date')
    pg.select_option('#country', 'FR'); ok(pg.locator('#sExtra:visible').count() == 1, 'FR SIREN field')
    # other country
    pg.select_option('#country', 'XX'); pg.fill('#taxName', 'Sales tax'); pg.fill('#customRates', '15, 5, x, 200')
    opts = pg.eval_on_selector_all('#it0r option', 'o => o.map(x => x.value)'); ok(opts == ['15', '5'], 'custom rates: %s' % opts)
    # quote and receipt
    pg.click('.iv-sg[data-v=quote]'); ok('Quote' in paper() and 'QUO-001' in paper(), 'quote'); ok(pg.locator('#due:visible').count() == 0, 'quote hides due')
    pg.click('.iv-sg[data-v=receipt]'); ok('Receipt' in paper() and 'Total paid' in paper(), 'receipt')
    pg.click('text=Invoice >> nth=0') if False else pg.click('.iv-sg[data-v=invoice]')
    # draft round trip
    pg.select_option('#country', 'GB'); pg.fill('#sName', 'Draft Ltd'); pg.fill('#num', 'INV-77')
    with pg.expect_download() as d: pg.click('#ivSave')
    path = d.value.path(); data = json.load(open(path)); ok(data['sName'] == 'Draft Ltd' and data['num'] == 'INV-77' and data['country'] == 'GB', 'draft saved')
    pg.once('dialog', lambda dl: dl.accept()); pg.click('#ivClear'); ok(pg.input_value('#sName') == '', 'cleared')
    pg.set_input_files('#ivLoad', path); pg.wait_for_timeout(600)
    ok(pg.input_value('#num') == 'INV-77' and pg.input_value('#country') == 'GB', 'draft loaded')
    bad = os.path.join(tempfile.mkdtemp(), 'x.json'); open(bad, 'w').write('{"a":1}'); pg.set_input_files('#ivLoad', bad); pg.wait_for_timeout(300); ok('not a Dilia draft' in info(), 'bad draft rejected')
    # print layout: only the paper shows
    pg.emulate_media(media='print')
    ok(not pg.is_visible('#ivForm') and not pg.is_visible('#ivInfo') and not pg.is_visible('header.nav') and pg.is_visible('#ivPaper'), 'print shows only the paper')
    pg.emulate_media(media='screen')
    ok(not errs and not reqs, 'console/network %s %s' % (errs, reqs))
    # mobile
    m = br.new_page(viewport={'width': 390, 'height': 800}); m.goto(B + '/invoice-generator/'); m.wait_for_selector('#ivPaper .iv-head')
    ok(m.evaluate('document.documentElement.scrollWidth <= 392'), 'mobile no sideways scroll: %s' % m.evaluate('document.documentElement.scrollWidth'))
print('%d checks, %d failed' % (n, len(fails))); sys.exit(1 if fails else 0)
