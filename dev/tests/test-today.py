"""Public holidays today, sitemap dates and Google News tags. serve.py must run."""
import asyncio, datetime, json, pathlib, re, sys
from playwright.async_api import async_playwright
B = 'http://127.0.0.1:8766/'; ROOT = pathlib.Path(__file__).resolve().parents[2]; n_ok = 0; bad = []
def ok(c, m):
    global n_ok
    if c: n_ok += 1
    else: bad.append(m); print('FAIL', m)
def files():
    IDX = json.loads((ROOT / 'assets/holidays/index.json').read_text())['countries']
    H = {f.stem: json.loads(f.read_text()) for f in (ROOT / 'assets/holidays').glob('??.json') if f.stem in IDX}; D = {f.stem: json.loads(f.read_text()) for f in (ROOT / 'assets/holidays/day').glob('*.json')}
    ok(len(D) == 48, f'48 months {len(D)}')
    a = {(c, f'{y}-{r[0]}') for c, h in H.items() for y, l in h.items() if '2026' <= y <= '2029' for r in l}; b = {(r[0], f'{m}-{d}') for m, x in D.items() for d, l in x.items() for r in l}
    ok(a == b, f'day files hold exactly the country lists {len(a ^ b)}'); ok(max(f.stat().st_size for f in (ROOT / 'assets/holidays/day').glob('*.json')) < 30000, 'month file under 30 KB')
    s = (ROOT / 'sitemap-pulse.xml').read_text(); dates = re.findall(r'<loc>[^<]*/news/[^/<]+/</loc><lastmod>([\d-]+)</lastmod>', s); new = max(dates)
    ok(len(dates) == s.count('<url>') - 1 and f'/news/</loc><lastmod>{new}</lastmod>' in s, 'every story has its date, the front page the newest')
    pub = re.findall(r'<news:publication_date>([\d-]+)</news:publication_date>', s); ok(pub and all((datetime.date.fromisoformat(new) - datetime.date.fromisoformat(d)).days <= 1 for d in pub) and len(pub) == sum(1 for d in dates if (datetime.date.fromisoformat(new) - datetime.date.fromisoformat(d)).days <= 1), 'news tags on the newest two days only')
    import xml.etree.ElementTree as ET
    for f in ROOT.glob('sitemap*.xml'): ET.parse(f)
    M = json.loads((ROOT / 'dev/lastmod.json').read_text()); ok(not any(u.startswith('news/') or not u for u in M), 'news and Home are not in the date list'); ok(all(re.fullmatch(r'|\d{4}-\d\d-\d\d', v[1]) for v in M.values()), 'dates are dates')
async def fresh(br, w, e, when='2026-12-25T10:00:00', **k):
    ctx = await br.new_context(viewport={'width': w, 'height': 900}, timezone_id='Asia/Dubai', **k); pg = await ctx.new_page(); await pg.clock.install(time=datetime.datetime.fromisoformat(when + '+04:00'))
    pg.on('pageerror', lambda x: e.append(str(x))); pg.on('console', lambda m: m.type == 'error' and e.append(m.text)); return ctx, pg
async def main():
    files()
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome'); D = json.loads((ROOT / 'assets/holidays/day/2026-12.json').read_text())
        for w in (390, 1280):
            e = []; ctx, pg = await fresh(br, w, e); await pg.goto(B + 'public-holidays-today/'); await pg.wait_for_timeout(500); T = lambda s: pg.inner_text(s)
            ok(await T('#htk') == 'TODAY' and str(len(D['25'])) in await T('#hth') and '25 December 2026' in await T('#htd'), f'[{w}] today {await T("#hth")}'); ok(await pg.locator('#htlist a').count() == len(D['25']), f'[{w}] every country listed')
            ok(await pg.evaluate("(()=>{const a=[...document.querySelectorAll('#htlist a')].map(x=>x.textContent);return new Set(a).size===a.length})()"), 'no country twice'); ok((await T('#htlist h2')).startswith('Christmas Day'), 'biggest group first'); ok(await pg.locator('#htweek li').count() == 7, 'week'); ok(await pg.evaluate('document.documentElement.scrollWidth') <= w, f'[{w}] sideways scroll')
            await pg.click('#htn'); await pg.wait_for_timeout(200); ok(await T('#htk') == 'TOMORROW' and '#d=2026-12-26' in pg.url and await pg.is_visible('#htt'), 'next day'); await pg.click('#htt'); await pg.wait_for_timeout(200); ok('#' not in pg.url and await T('#htk') == 'TODAY', 'back to today')
            await pg.fill('#htdate', '2027-01-01'); await pg.wait_for_timeout(300); ok("New Year's Day" in await T('#htlist h2') and await T('#htk') == 'ON THIS DAY', 'date box, other month')
            await pg.locator('#htweek button').first.click(); await pg.wait_for_timeout(200); ok('2 January 2027' in await T('#htd'), 'week button')
            await pg.goto(B + 'life/'); await pg.goto(B + 'public-holidays-today/#d=2028-02-29'); await pg.wait_for_timeout(300); ok('29 February 2028' in await T('#htd'), 'link to a date')
            for x in ('#d=2027-02-30', '#d=<img>', '#d=2099-01-01'): await pg.goto(B + 'life/'); await pg.goto(B + 'public-holidays-today/' + x); await pg.wait_for_timeout(200); ok(await T('#htk') == 'TODAY', f'bad date ignored {x}')
            href = await pg.locator('#htlist a').first.get_attribute('href'); await pg.goto(B + href.replace('../', '')); await pg.wait_for_timeout(500); ok(await pg.evaluate("[...document.querySelectorAll('select')].some(s=>s.value===new URLSearchParams(location.hash.slice(1)).get('c'))"), f'[{w}] country link opens that country')
            await pg.goto(B + 'public-holidays/austria/2027/'); await pg.wait_for_timeout(300); hs = await pg.evaluate("[...document.querySelectorAll('.gtext .hylinks a')].map(a=>a.href)"); ok(len(hs) == 5 and hs[0].endswith('country-card/#c=AT') and 'y=2027' in hs[1], f'country page links {hs}')
            await pg.goto(hs[0]); await pg.wait_for_timeout(500); ok(await T('#ccname') == 'Austria', 'country card opens Austria'); await ctx.close(); ok(not e, f'[{w}] errors {e[:2]}')
        await br.close()
    print(f'today: {n_ok} ok, {len(bad)} failed'); sys.exit(bool(bad))
asyncio.run(main())
