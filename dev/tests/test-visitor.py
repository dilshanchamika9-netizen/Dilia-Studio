"""Life starts from the visitor's own place (device time zone only), one holiday count everywhere, honest Pulse wording,
readable hub labels, and pages that do not jump while scripts fill them in."""
import asyncio, pathlib, sys
from playwright.async_api import async_playwright
R = pathlib.Path(__file__).resolve().parents[2]; B = 'http://127.0.0.1:8766/'; bad = []
def ck(n, ok, info=''): print(('PASS ' if ok else 'FAIL ') + n + ('' if ok else f'  [{info}]')); ok or bad.append(n)
CLS = "window.__c=0;new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)window.__c+=e.value}).observe({type:'layout-shift',buffered:true})"
SEL = lambda i: f"(document.querySelector('{i}').selectedOptions[0]||{{}}).value"
async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for tz, loc, city, cc in (('America/New_York', 'en-US', 'New York', 'US'), ('Asia/Dubai', 'en-US', 'Dubai', 'AE'), ('Asia/Tokyo', 'ja-JP', 'Tokyo', 'JP'), ('UTC', 'en-US', 'London', 'US')):
            ctx = await br.new_context(timezone_id=tz, locale=loc); errs = []
            async def v(u, js):
                g = await ctx.new_page(); g.on('pageerror', lambda e: errs.append(u + ' ' + str(e))); await g.goto(B + u); await g.wait_for_timeout(700); r = await g.evaluate(js); await g.close(); return r
            cards = await v('world-clock/', "[...document.querySelectorAll('#wccards .nm b')].map(e=>e.textContent)")
            ck(f'{tz}: world clock has the visitor\'s city and no other odd default', set(cards) <= {city, 'New York', 'London', 'Tokyo', 'Sydney'} and (tz == 'UTC' or city in cards), cards)
            ck(f'{tz}: day and night map', await v('day-night-map/', SEL('#dnsel')) == city); ck(f'{tz}: flight from', await v('flight-time/', SEL('#flfrom')) == city)
            c = await v('country-card/', '[' + SEL('#ccc') + ',' + SEL('#cch') + ']'); ck(f'{tz}: country card, home is the visitor\'s, the example is another country', c[1] == cc and c[0] != cc, c)
            for u, s in (('public-holidays/', '#phc'), ('team-leave-planner/', '#tlc'), ('printable-year-planner/', '#ypc'), ('life/', '#lhc')): got = await v(u, SEL(s)); ck(f'{tz}: {u} country', got == cc, got)
            t = await v('trip-planner/', "(()=>{document.getElementById('trstart0').click();return [trfrom.value,trto.value]})()"); ck(f'{tz}: a new trip starts at home, no invented destination', t == [city, ''], t)
            h = await v('life/', "document.getElementById('lhcity').textContent"); ck(f'{tz}: the globe starts at the visitor\'s city', h == city, h)
            ck(f'{tz}: no page errors', not errs, errs); await ctx.close()
        ctx = await br.new_context(timezone_id='America/New_York', locale='en-US'); pg = await ctx.new_page()
        for c, n in (('US', '12'), ('ZA', '12'), ('DE', '9')):
            got = []
            for u, s in ((f'public-holidays/#c={c}&y=2027', '#phsum .h'), (f'holiday-planner/#c={c}&y=2027&l=10&w=6.0&s=2', '#hpsum .h')):
                await pg.goto('about:blank'); await pg.goto(B + u); await pg.wait_for_timeout(700); got.append(await pg.inner_text(s))
            slug = {'US': 'united-states', 'ZA': 'south-africa', 'DE': 'germany'}[c]; page = (R / 'public-holidays' / slug / '2027/index.html').read_text()
            ck(f'{c} 2027: same holiday count on all three pages', got == [n, n] and f'<p class="lsub">{n} ' in page, got)
        await ctx.close()
        news = (R / 'news/index.html').read_text(); ck('Pulse does not claim a person checks each story', 'checked by a person' not in news and 'A person does not read every story first' in news)
        gone = [f.name for f in (R / 'daily-word', R / 'assets/word-game.js') if f.exists()]; ck('Daily word is removed (Wordle look, owner decision 24 Dec) and its address goes to Play', not gone and '/daily-word/ /play/ 301' in (R / '_redirects').read_text() and 'daily-word' not in (R / 'play/index.html').read_text(), gone)
        for u in ('world-clock', 'stack', 'crossword', 'todays-date-calendars', 'country-card', 'daily-path', 'daily-sudoku', 'minesweeper', 'chess', 'age-calculator', 'life', 'news'):
            for w, h in ((390, 844), (1440, 900)):
                ctx = await br.new_context(viewport={'width': w, 'height': h}, is_mobile=w < 500, has_touch=w < 500, timezone_id='America/New_York', locale='en-US'); g = await ctx.new_page(); cd = await ctx.new_cdp_session(g)
                await cd.send('Network.enable'); await cd.send('Network.emulateNetworkConditions', {'offline': False, 'latency': 150, 'downloadThroughput': 2e5, 'uploadThroughput': 93750})
                await g.add_init_script(CLS); await g.goto(B + u + '/'); await g.wait_for_timeout(1200); c = await g.evaluate('window.__c'); ck(f'/{u}/ {w}px: does not jump while loading', c <= .1, round(c, 3)); await ctx.close()
        # worst case for the big headlines: the site font arrives late and the device's own font is a wide one (as on the release server)
        async def late(r): await asyncio.sleep(1); await r.continue_()
        async def wide(r): q = await r.fetch(); await r.fulfill(response=q, body=(await q.text()).replace('system-ui', '"DejaVu Sans"'))
        for u in ('life', 'play', 'news'):
            for w in (390, 1024, 1440, 1920):
                ctx = await br.new_context(viewport={'width': w, 'height': 900}, timezone_id='America/New_York', locale='en-US'); g = await ctx.new_page()
                await g.route('**/*.woff2', late); await g.route('**/*.css', wide); await g.add_init_script(CLS); await g.goto(B + u + '/'); await g.wait_for_timeout(1800); c = await g.evaluate('window.__c'); ck(f'/{u}/ {w}px: does not jump when the font is late', c <= .1, round(c, 3)); await ctx.close()
        await br.close()
    print('ALL PASS' if not bad else f'{len(bad)} FAILED'); sys.exit(1 if bad else 0)
asyncio.run(main())
