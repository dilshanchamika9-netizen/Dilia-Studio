"""Country-year holiday pages: list matches the checked dates, calendar file, countdown, links, phone and desktop layout.
Run: python3 dev/tests/serve.py &  then  python3 dev/tests/test-holiday-pages.py"""
import json, pathlib, re, sys, datetime as D
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]; B = 'http://127.0.0.1:8766/'
CFG = json.loads((ROOT / 'dev' / 'holiday-pages.json').read_text())
n = 0; bad = []
def ok(c, m):
    global n; n += 1
    if not c: bad.append(m)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for w, theme in ((390, 'light'), (320, 'dark'), (1440, 'light')):
        ctx = br.new_context(viewport={'width': w, 'height': 900}, accept_downloads=True); pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.clock.set_fixed_time(D.datetime(2026, 12, 1, 12))
        for P in CFG['pages']:
            y = P['year']; u = f"{B}public-holidays/{P['slug']}/{y}/"; t = f"{P['cc']} {w}"
            pg.goto(u); 
            if theme == 'dark': pg.evaluate("document.documentElement.dataset.theme='dark'")
            pg.wait_for_function("document.getElementById('hycd').children.length === 4")
            rows = pg.eval_on_selector_all('#hyrows tr', 'a => a.map(r => r.dataset.d)')
            want = [f'{y}-{d}' for d in P['dates']]
            if P.get('merge'):   # one row per day off: the calendar date is dropped where an observed day replaces it
                ok(set(rows) <= set(want) and len(rows) == len(set(rows)) and all(D.date.fromisoformat(d).weekday() < 5 for d in rows), f'{t}: US rows {rows}')
            else: ok(rows == want, f'{t}: rows differ from checked dates: {rows}')
            cal = pg.eval_on_selector_all('.hym', "a => a.flatMap((m, i) => [...m.querySelectorAll('.hyg b')].map(b => String(i+1).padStart(2,'0') + '-' + String(b.textContent).padStart(2,'0')))")
            ok(cal == [d[5:] for d in rows], f'{t}: calendar days differ from the list')
            ok(pg.evaluate('document.documentElement.scrollWidth - innerWidth') <= 0, f'{t}: sideways scroll')
            ok(pg.inner_text('#hyk') == f'FIRST HOLIDAY OF {y}', f'{t}: countdown label {pg.inner_text("#hyk")}')
            with pg.expect_download() as dl: pg.click('#hyics')
            ics = pathlib.Path(dl.value.path()).read_text()
            ok([f'{a[:4]}-{a[4:6]}-{a[6:]}' for a in re.findall(r'DTSTART;VALUE=DATE:(\d{8})', ics)] == rows, f'{t}: calendar file dates differ')
            ok(pg.locator('details.hyq').count() == 4, f'{t}: questions missing')
            ok(f"#c={P['cc']}&y={y}" in pg.get_attribute('#hyplan', 'href'), f'{t}: planner link not pre-set')
            ok(pg.get_attribute('.hysrc a', 'href') == P['source'][1], f'{t}: source link')
            txt = pg.inner_text('main'); ok('undefined' not in txt and 'NaN' not in txt, f'{t}: broken text')
        pg.clock.set_fixed_time(D.datetime(2027, 6, 30, 12)); pg.goto(f'{B}public-holidays/japan/2027/')
        ok(pg.inner_text('#hyk') == 'NEXT HOLIDAY' and pg.inner_text('#hyn') == 'Marine Day', f'mid-year next holiday: {pg.inner_text("#hyn")}')
        pg.clock.set_fixed_time(D.datetime(2028, 1, 5, 12)); pg.reload()
        ok(pg.inner_text('#hyk') == '2027 IS OVER', 'past year label')
        pg.goto(B + 'public-holidays/')
        ok(pg.locator('.hylinks a').count() == len(CFG['pages']), 'links on the public holidays page')
        for h in pg.eval_on_selector_all('.hylinks a', 'a => a.map(x => x.href)'): ok(pg.request.get(h).status == 200, f'broken link {h}')
        ok(pg.evaluate('document.documentElement.scrollWidth - innerWidth') <= 0, f'{w}: hub sideways scroll')
        pg.click('.hylinks a >> text=Germany'); pg.wait_for_url('**/germany/2027/'); ok(True, '')
        ok(not errs, f'{w}: errors {errs[:3]}'); ctx.close()
    br.close()
print('\n'.join(bad)); print(f'{n} checks, {len(bad)} failed'); sys.exit(1 if bad else 0)
