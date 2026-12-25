"""Life pages in the future look, in a real browser under the real _headers (port 8766)."""
import asyncio, json, re, sys
from playwright.async_api import async_playwright
B = 'http://127.0.0.1:8766/'
fails = []; n_ok = 0
def ok(c, m):
    global n_ok
    if c: n_ok += 1
    else: fails.append(m); print('FAIL', m)
async def ctx_page(br, w, theme):
    ctx = await br.new_context(viewport={'width': w, 'height': 1000}, reduced_motion='reduce', accept_downloads=True, locale='en-AE', timezone_id='Asia/Dubai'); errs = []
    await ctx.add_init_script(f"try{{if(!localStorage.getItem('dilia-theme'))localStorage.setItem('dilia-theme','{theme}')}}catch(e){{}}")
    pg = await ctx.new_page()
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' or 'Content Security' in m.text else None)
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('request', lambda r: errs.append('OUTSIDE ' + r.url) if not r.url.startswith((B, 'data:', 'blob:')) else None)
    return ctx, pg, errs
async def holidays(br, w, theme):
    ctx, pg, errs = await ctx_page(br, w, theme); t = f'hol {w}'
    await pg.goto(B + 'public-holidays/#c=AE&y=2027'); await pg.wait_for_selector('#phsum b'); await pg.wait_for_timeout(300)
    ok(await pg.evaluate('document.documentElement.scrollWidth') <= w, f'[{t}] no sideways scroll')
    s = await pg.evaluate('DiliaHolidays.state()'); ok(s['cfg']['c'] == 'AE' and len(s['groups']) >= 6, f'[{t}] UAE 2027 grouped holidays {len(s["groups"])}')
    txt = await pg.inner_text('#phlist'); ok('National Day' in txt and 'Eid al-Fitr' in txt, f'[{t}] cards list holidays')
    ok(await pg.locator('#phlist .phc').count() == len(s['groups']), f'[{t}] one card per holiday group')
    ok('may shift' in txt.lower(), f'[{t}] moon dates flagged')
    ok(await pg.locator('#phnote a[href="https://github.com/vacanza/holidays"]').count() == 1, f'[{t}] credit link')
    ok(len(await pg.inner_text('#phcd')) > 0 and 'Loading' not in await pg.inner_text('#phn'), f'[{t}] countdown hero filled')
    await pg.locator('#phlist .phc').first.click(); ok(len(await pg.inner_text('#phdet')) > 20, f'[{t}] tapping a card shows detail')
    await pg.locator('#phrv .cap').first.click(); ok('2027' in await pg.inner_text('#phdet'), f'[{t}] tapping a capsule shows detail')
    async with pg.expect_download() as d: await pg.click('#phcsv')
    dl = await d.value; ok(dl.suggested_filename == 'Dilia-holidays-AE-2027.csv', f'[{t}] csv name'); c = open(await dl.path()).read(); ok(c.startswith('Date,Holiday,Status') and '2027-12-02' in c and 'expected' in c, f'[{t}] csv content')
    async with pg.expect_download() as d: await pg.click('#phics')
    c = open(await (await d.value).path()).read(); ok(c.count('BEGIN:VEVENT') == sum(1 for l in open(await (await d.value).path()) if False) or c.count('BEGIN:VEVENT') >= 10, f'[{t}] ics events')
    ok('holiday-planner/#c=AE&y=2027' in await pg.get_attribute('#phplan', 'href'), f'[{t}] planner link carries country and year')
    await pg.select_option('#phx', 'IN'); await pg.wait_for_timeout(500); ok(await pg.locator('#phlist .bo').count() >= 1, f'[{t}] compare marks shared holidays')
    await pg.select_option('#phc', 'US'); await pg.wait_for_timeout(500); ok('Thanksgiving' in await pg.inner_text('#phlist'), f'[{t}] US has Thanksgiving'); ok('c=US' in await pg.evaluate('location.hash'), f'[{t}] hash follows')
    await pg.goto(B + 'public-holidays/#c=LK&y=2035'); await pg.wait_for_timeout(700); ok(not await pg.is_hidden('#phwarn') and 'Sri Lanka' in await pg.inner_text('#phwarn'), f'[{t}] Sri Lanka 2035 warns about missing data')
    await pg.goto(B + 'public-holidays/#c=AE&y=2024'); await pg.wait_for_timeout(700); ok('IN REVIEW' in await pg.inner_text('#phk'), f'[{t}] past year shows review')
    ok(await pg.locator('#phlist .phc.past').count() == await pg.locator('#phlist .phc').count(), f'[{t}] all past cards dimmed')
    if len(sys.argv) > 1: await pg.goto(B + 'public-holidays/#c=AE&y=2026'); await pg.wait_for_timeout(700); await pg.screenshot(path=f'/tmp/ph-{w}.png', full_page=True)
    ok(not errs, f'[{t}] errors {errs[:3]}'); await ctx.close()
async def hub(br, w, theme):
    ctx, pg, errs = await ctx_page(br, w, theme); t = f'hub {w}'; st = lambda: pg.evaluate('LifeHub.state()')
    await pg.goto(B + 'life/'); await pg.wait_for_function('window.LifeHub && LifeHub.state().land'); await pg.wait_for_timeout(700)
    ok(await pg.evaluate('document.documentElement.scrollWidth') <= w, f'[{t}] no sideways scroll')
    # the chosen city: time, part of the day and holiday agree with the clock and the sun
    ok(await pg.locator('#lhchips button').count() == 8 and await pg.locator('#lhchips [aria-pressed=true]').count() == 1, f'[{t}] eight cities, one chosen')
    for c, z in (('Tokyo', 'Asia/Tokyo'), ('London', 'Europe/London'), ('Sydney', 'Australia/Sydney')):
        await pg.click(f'#lhchips [data-c="{c}"]'); await pg.wait_for_timeout(350)
        want = await pg.evaluate("z => new Intl.DateTimeFormat('en-US',{timeZone:z,hour:'numeric',minute:'2-digit'}).format(Date.now())", z); was = await pg.evaluate("z => new Intl.DateTimeFormat('en-US',{timeZone:z,hour:'numeric',minute:'2-digit'}).format(Date.now() - 60000)", z)   # the minute may turn between two readings
        ok(await pg.inner_text('#lhcity') == c and await pg.inner_text('#lhtime') in (want, was), f'[{t}] {c} time {await pg.inner_text("#lhtime")} want {want}')
        alt = await pg.evaluate("c => SunMath.altitude(Date.now(), ...DiliaCityGeo[c])", c); ph = await pg.inner_text('#lhphase')
        ok(ph.startswith('Daytime' if alt > 6 else 'Low sun' if alt > -.833 else 'Twilight' if alt > -12 else 'Night'), f'[{t}] {c} {ph} at sun height {alt:.1f}')
        ok(re.search(r'(\d+ [A-Z][a-z]{2}|today)', await pg.inner_text('#lhcityhol')), f'[{t}] {c} next holiday {await pg.inner_text("#lhcityhol")}')
        ok(abs((await st())['lon'] - (await pg.evaluate('c => DiliaCityGeo[c][1]', c))) < .5, f'[{t}] globe faces {c}')
    # tap a dot on the globe that has no neighbour close by
    d = (await st())['dots']; lone = [q for q in d if q[0] != 'Sydney' and all(q is r or ((q[1] - r[1]) ** 2 + (q[2] - r[2]) ** 2) ** .5 > 50 for r in d)][0]
    bx = await pg.locator('#lhglobe').bounding_box(); await pg.mouse.click(bx['x'] + lone[1], bx['y'] + lone[2]); await pg.wait_for_timeout(200); ok((await st())['sel'] == lone[0], f'[{t}] tapping {lone[0]} on the globe chooses it')
    a = (await st())['lon']; bx = await pg.locator('#lhglobe').bounding_box(); await pg.mouse.move(bx['x'] + bx['width'] / 2, bx['y'] + bx['height'] / 2); await pg.mouse.down(); await pg.mouse.move(bx['x'] + bx['width'] / 2 + 60, bx['y'] + bx['height'] / 2, steps=4); await pg.mouse.up(); ok((await st())['lon'] < a - 5, f'[{t}] dragging turns the globe')
    await pg.select_option('#lhmore', 'Colombo'); await pg.wait_for_timeout(150); ok(await pg.inner_text('#lhcity') == 'Colombo' and await pg.locator('#lhchips [aria-pressed=true]').count() == 0, f'[{t}] more cities')
    now = await pg.inner_text('#lhtime'); await sv(pg, 'lhshift', '-90'); ok(await pg.inner_text('#lhshiftl') == '1 h 30 min ago' and await pg.inner_text('#lhtime') != now, f'[{t}] time slider'); await pg.click('#lhback'); ok(await pg.inner_text('#lhshiftl') == 'Live now' and await pg.input_value('#lhshift') == '0', f'[{t}] back to now')
    ok(not (await st())['running'], f'[{t}] reduced motion: the globe does not turn by itself')
    # the year line
    ok(await pg.evaluate("document.getElementById('lhc').value") == 'AE', f'[{t}] country from locale (en-AE)')
    ok('Loading' not in await pg.inner_text('#lhhn') and len(await pg.inner_text('#lhcd')) > 0, f'[{t}] next holiday countdown')
    ok(re.search(r'day \d+ of 36[56] in \d{4}, week \d+', await pg.inner_text('#lhmeta')), f'[{t}] day of the year')
    await pg.select_option('#lhc', 'US'); await pg.wait_for_timeout(500)
    for b in range(2):
        await pg.locator('#lhyrs button').nth(b).click(); await pg.wait_for_timeout(250); y = await pg.locator('#lhyrs button').nth(b).inner_text()
        ok(await pg.get_attribute('#lhall', 'href') == f'../public-holidays/#c=US&y={y}' and await pg.inner_text('#lhy') == y, f'[{t}] {y}: link and heading')
        n = await pg.evaluate("y => fetch('../assets/holidays/US.json').then(r => r.json()).then(d => new Set(d[y].map(h => h[0])).size)", y)
        got = await pg.evaluate("[...document.querySelectorAll('#lhline .bh')].reduce((s, p) => s + (p.getAttribute('d').match(/V18/g) || []).length, 0)"); ok(got == n, f'[{t}] {y}: {got} pink lines for {n} holiday dates')
    # every ticket: the days off need exactly the leave it says
    bad = await pg.evaluate("""async () => { const y = +document.getElementById('lhy').textContent, d = await (await fetch('../assets/holidays/US.json')).json(), Y = DiliaHolPlan.buildYear(y, [6, 0], d[y]), M = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' '), day = (n, m) => Math.round((Date.UTC(y, M.indexOf(m), +n) - Date.UTC(y, 0, 1)) / 864e5);
        return [...document.querySelectorAll('#lhtix a')].filter(a => { const p = a.querySelector('small').textContent.match(/^(\\d+)(?: (\\w+))? to (\\d+) (\\w+)$/), A = day(p[1], p[2] || p[4]), B = day(p[3], p[4]), len = +a.querySelector('span:last-child b').textContent, leave = +a.querySelector('em').textContent.match(/\\d+/)[0]; return len !== B - A + 1 || leave !== Y.off.slice(A, B + 1).filter(o => !o).length; }).length; }""")
    ok(bad == 0 and await pg.locator('#lhtix a').count() == 3, f'[{t}] three breaks with true dates and leave days')
    bx = await pg.locator('#lhline').bounding_box(); await pg.evaluate("(() => { const e = document.getElementById('lhline'), b = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: b.left + b.width * (4 + 185 * 3.2438) / 1192, clientY: b.top + 20 })); })()"); ok('Independence Day' in await pg.inner_text('#lhpick'), f'[{t}] tapping the line names the holiday: {await pg.inner_text("#lhpick")}')
    await pg.reload(); await pg.wait_for_timeout(800); ok(await pg.evaluate("document.getElementById('lhc').value") == 'US', f'[{t}] country remembered')
    # a life in weeks
    await sv(pg, 'lhborn', '2000'); import datetime; T = datetime.date.today(); w0 = int((T - datetime.date(2000, 7, 1)).days / 7); got = int(re.sub(r'\D', '', await pg.inner_text('#lhlived'))); ok(abs(got - w0) <= 2, f'[{t}] weeks lived {got}, calendar says {w0}')
    async with pg.expect_download() as dl: await pg.click('#lhsave')
    f = await dl.value; raw = open(await f.path(), 'rb').read(); ok(f.suggested_filename == 'Dilia-life-in-weeks.png' and raw[:4] == b'\x89PNG' and len(raw) > 20000, f'[{t}] picture saved'); ok('2000' not in json.dumps(await pg.evaluate('({...localStorage})')), f'[{t}] birth year is not stored')
    hs = await pg.eval_on_selector_all('.hbdoors a', 'a => a.map(x => x.getAttribute("href"))'); ok(len(set(hs)) == 24, f'[{t}] 24 tools behind the doors')
    for h in hs: r = await pg.request.get(B + 'life/' + h); ok(r.status == 200, f'[{t}] door {h} -> {r.status}')
    ok(await pg.locator('.lroad li').count() == 0, f'[{t}] no public roadmap (DR-02 D14)')
    bg = "getComputedStyle(document.body).backgroundColor"; one = await pg.evaluate(bg); ok(one == ('rgb(6, 9, 20)' if theme == 'dark' else 'rgb(255, 255, 255)'), f'[{t}] page follows the {theme} theme ({one})')
    await pg.evaluate("document.querySelector('.themebtn').click()"); await pg.wait_for_timeout(200); ok(await pg.evaluate(bg) != one, f'[{t}] theme switch changes the page')
    ok(not errs, f'[{t}] errors {errs[:3]}'); await ctx.close()
async def globe_motion(br):
    ctx = await br.new_context(viewport={'width': 1200, 'height': 900}, reduced_motion='no-preference', locale='en-US'); pg = await ctx.new_page(); st = lambda: pg.evaluate('LifeHub.state()')
    await pg.goto(B + 'life/'); await pg.wait_for_function('window.LifeHub && LifeHub.state().land'); a = (await st())['lon']; await pg.wait_for_timeout(1200); ok((await st())['lon'] > a + 1, '[globe] turns slowly by itself')
    await pg.evaluate('scrollTo(0, 2400)'); await pg.wait_for_timeout(400); a = await st(); await pg.wait_for_timeout(500); ok(not a['running'] and (await st())['lon'] == a['lon'], '[globe] stops off screen')
    await pg.evaluate('scrollTo(0, 0)'); await pg.wait_for_timeout(400); ok((await st())['running'], '[globe] starts again on screen')
    await pg.click('#lhchips [data-c="Tokyo"]'); await pg.wait_for_timeout(2500); a = await st(); await pg.wait_for_timeout(500); ok(abs(a['lon'] - 139.7) < .5 and not a['running'] and (await st())['lon'] == a['lon'], '[globe] goes to the city and stays there'); await ctx.close()
async def sv(pg, i, v):
    await pg.evaluate("([i,v])=>{const e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}", [i, v]); await pg.wait_for_timeout(120)
async def res(pg): return (await pg.inner_text('#lcres')).replace('\xa0', ' ')
async def calcs(br, w, theme):
    ctx, pg, errs = await ctx_page(br, w, theme); t = f'calc {w}'
    async def go(slug):
        await pg.goto(B + slug + '/'); await pg.wait_for_timeout(500)
        ok(await pg.evaluate('document.documentElement.scrollWidth') <= w, f'[{t}] {slug} no sideways scroll'); ok('Working' not in await res(pg), f'[{t}] {slug} first result shown')
    await go('date-difference-calculator'); await sv(pg, 'd1', '2000-01-01'); await sv(pg, 'd2', '2026-11-21'); r = await res(pg)
    ok('9,821' in r and '26 years, 10 months, 20 days' in r, f'[{t}] datediff {r[:160]}'); ok(await pg.locator('#lcviz .ltick').count() >= 5, f'[{t}] datediff timeline ticks')
    await sv(pg, 'd1', '2026-11-21'); await sv(pg, 'd2', '2026-11-20'); ok('swapped' in await res(pg) and '1 day' in await res(pg), f'[{t}] datediff swap')
    await sv(pg, 'd1', ''); ok('Pick a valid date' in await res(pg), f'[{t}] datediff empty')
    await go('add-days-to-date'); await sv(pg, 'd1', '2026-11-21'); await sv(pg, 'nd', '100'); ok('Monday 1 March 2027' in await res(pg), f'[{t}] add 100 {(await res(pg))[:90]}')
    await pg.click('[data-op="-"]'); await pg.wait_for_timeout(100); ok('Thursday 13 August 2026' in await res(pg), f'[{t}] sub 100'); await sv(pg, 'nd', '1.5'); ok('whole numbers' in await res(pg), f'[{t}] add frac')
    await sv(pg, 'd1', '2026-01-31'); await pg.click('[data-op="+"]'); await sv(pg, 'nd', '0'); await sv(pg, 'nm', '1'); ok('28 February 2026' in await res(pg), f'[{t}] add month clamp'); ok(await pg.locator('#lcviz .lmo').count() == 2, f'[{t}] add two calendars')
    await go('age-calculator'); await sv(pg, 'd1', '1990-05-15'); await sv(pg, 'd2', '2026-11-21'); r = await res(pg); ok('36 years, 6 months, 6 days' in r and '175 days' in r and 'Tuesday' in r, f'[{t}] age {r[:200]}')
    ok(await pg.locator('#lwc').count() == 1, f'[{t}] life in weeks drawn'); await sv(pg, 'd1', '2030-01-01'); ok('after the date' in await res(pg), f'[{t}] age future')
    await go('day-of-the-week-calculator'); await sv(pg, 'd1', '2026-11-21'); r = await res(pg); ok('Saturday' in r and 'Day 325 of 365' in r and 'Week 47' in r, f'[{t}] weekday {r[:120]}'); ok(await pg.locator('#lcviz .lmg span.h').count() == 1, f'[{t}] weekday highlighted')
    await go('working-days-calculator'); await pg.wait_for_timeout(400); await sv(pg, 'd1', '2026-11-16'); await sv(pg, 'd2', '2026-11-22'); r = await res(pg); ok('WORKING DAYS\n5' in r and 'WEEKEND DAYS\n2' in r, f'[{t}] work 5 {r[:160]}')
    await pg.click('[data-wp="5.6"]'); await pg.wait_for_timeout(150); ok('WORKING DAYS\n5' in await res(pg), f'[{t}] work fri/sat')
    await pg.click('[data-wp="6.0"]'); await sv(pg, 'd1', '2026-12-01'); await sv(pg, 'd2', '2026-12-04'); await pg.select_option('#lccc', 'AE'); await pg.wait_for_timeout(600); r = await res(pg)
    ok('WORKING DAYS\n2' in r and 'National Day' in r and 'holidays library' in r, f'[{t}] work AE holidays {r[:240]}'); ok(await pg.locator('#lcviz .lmg span.h').count() == 2, f'[{t}] holidays lit on calendar')
    await sv(pg, 'd2', '2040-01-01'); await pg.wait_for_timeout(600); ok('does not cover' in await res(pg), f'[{t}] work out of range')
    await go('time-zone-converter'); await pg.evaluate("DiliaTZ.set(['Asia/Dubai','Asia/Colombo','Europe/London','America/New_York'])"); await sv(pg, 'lcwhen', '2026-11-21T12:00'); r = await res(pg)
    ok('13:30' in r and '08:00' in r and '03:00' in r and 'UTC+5:30' in r and 'UTC-5' in r, f'[{t}] tz {r[:300]}'); ok(await pg.locator('#lcviz .lstrip').count() == 4, f'[{t}] tz strips')
    ok(await pg.locator('#lcviz .lstrip span').count() == 96, f'[{t}] 24 hours per strip')
    await pg.locator('#lstrips').scroll_into_view_if_needed(); box = await pg.locator('#lstrips').bounding_box(); lab = await pg.evaluate("document.querySelector('.lstrip b').getBoundingClientRect().width")
    await pg.mouse.click(box['x'] + lab + (box['width'] - lab) * 0.75 + 0.3, box['y'] + 10); await pg.wait_for_timeout(200); ok((await pg.evaluate("document.getElementById('lcwhen').value")).endswith('T18:00'), f'[{t}] tapping the strip sets the time')
    await pg.click('#lcadd'); await pg.wait_for_timeout(150); ok(await pg.locator('#lczones select').count() == 5, f'[{t}] add a city')
    await pg.evaluate("DiliaTZ.set(['America/New_York','Asia/Dubai'])"); await sv(pg, 'lcwhen', '2026-03-08T02:30'); ok('does not exist' in await res(pg), f'[{t}] tz nonexistent'); await sv(pg, 'lcwhen', '2026-11-01T01:30'); ok('happens twice' in await res(pg), f'[{t}] tz ambiguous')
    await go('uae-gratuity-calculator'); await sv(pg, 'basic', '10000'); await sv(pg, 'd1', '2019-01-01'); await sv(pg, 'd2', '2025-12-31'); await sv(pg, 'unp', '0'); r = await res(pg); ok('AED 55,054.79' in r and '7 years' in r, f'[{t}] grat {r[:200]}')
    ok(await pg.locator('#lcviz .lgbar').count() == 2, f'[{t}] grat bars'); await sv(pg, 'd2', '2019-12-30'); ok('Not yet' in await res(pg), f'[{t}] grat <1y')
    await sv(pg, 'd1', '1985-01-01'); await sv(pg, 'd2', '2025-12-31'); r = await res(pg); ok('Capped' in r and 'AED 240,000.00' in r, f'[{t}] grat cap {r[:200]}'); await sv(pg, 'basic', '-5'); ok('basic salary' in (await res(pg)).lower(), f'[{t}] grat neg')
    if len(sys.argv) > 1:
        for s in ['date-difference-calculator', 'add-days-to-date', 'age-calculator', 'day-of-the-week-calculator', 'working-days-calculator', 'time-zone-converter', 'uae-gratuity-calculator']:
            await pg.goto(B + s + '/'); await pg.wait_for_timeout(700); await pg.screenshot(path=f'/tmp/lc-{s}-{w}.png', full_page=True)
    ok(not errs, f'[{t}] errors {errs[:3]}'); await ctx.close()
async def newlife(br, w, theme):
    ctx, pg, errs = await ctx_page(br, w, theme); t = f'new {w}'
    # world clock
    await pg.goto(B + 'world-clock/#c=Dubai|London|Tokyo'); await pg.wait_for_timeout(900)
    ok(await pg.evaluate('document.documentElement.scrollWidth') <= w, f'[{t}] clock no sideways scroll')
    ok(await pg.locator('#wccards .wcc').count() == 3, f'[{t}] clock cities from address')
    a = await pg.inner_text('#wctime'); await pg.wait_for_timeout(1100); ok(a != await pg.inner_text('#wctime'), f'[{t}] clock ticks')
    tk = await pg.inner_text('#wccards .wcc:nth-child(3) .t'); ok(len(tk) == 5 and ':' in tk, f'[{t}] Tokyo time shown {tk}')
    ok('ahead' in await pg.inner_text('#wccards .wcc:nth-child(3) .dd') or 'behind' in await pg.inner_text('#wccards .wcc:nth-child(3) .dd'), f'[{t}] difference shown')
    await pg.select_option('#cadd', 'Colombo'); await pg.wait_for_timeout(300); ok(await pg.locator('#wccards .wcc').count() == 4, f'[{t}] add city')
    await pg.locator('#wccards .wcc .x').first.click(); await pg.wait_for_timeout(300); ok(await pg.locator('#wccards .wcc').count() == 3, f'[{t}] remove city')
    ok('meeting-planner/#c=' in await pg.get_attribute('#wcmeet', 'href'), f'[{t}] meeting link carries cities')
    # meeting planner: Dubai + London, a known week with UAE National Day (2 Dec 2026, Wed) and the Fri/Sat... UAE weekend is Sat/Sun
    await pg.goto(B + 'meeting-planner/#c=Dubai|London'); await pg.wait_for_timeout(600)
    await pg.evaluate("(()=>{const e=document.getElementById('mpd');e.value='2026-11-30';e.dispatchEvent(new Event('change'))})()"); await pg.wait_for_timeout(600)
    best = await pg.evaluate('DiliaClock.best()'); days = sorted(set(d for d, h in best))
    ok('2026-12-02' not in days and '2026-12-03' not in days, f'[{t}] UAE National Day skipped {days}')
    ok('2026-12-05' not in days and '2026-12-06' not in days, f'[{t}] weekend skipped')
    ok('2026-11-30' in days and all(13 <= h <= 20 for d, h in best), f'[{t}] Monday has common hours inside both work days {best[:4]}')
    ok(await pg.locator('#mpgrid .mpr').count() == 7 and await pg.locator('#mpgrid .mpc.all').count() == len(best), f'[{t}] grid matches best hours')
    await pg.locator('#mpgrid .mpc.all').first.click(); ok('2 of 2' in await pg.inner_text('#mpdet'), f'[{t}] hour detail')
    await pg.locator('#mpgrid .mpr').nth(2).locator('.mpc').nth(14).click(); ok('holiday' in (await pg.inner_text('#mpdet')).lower(), f'[{t}] holiday reason shown')
    # festivals
    await pg.goto(B + 'festival-calendar/'); await pg.wait_for_timeout(900)
    ok(await pg.evaluate('document.documentElement.scrollWidth') <= w, f'[{t}] fest no sideways scroll')
    s = await pg.evaluate('DiliaFestUI.state()'); names = [f['name'] for f in s['list']]
    ok(all(n in names for n in ['Eid al-Fitr', 'Diwali', 'Christmas', 'Chinese New Year', 'Easter Sunday', 'Hanukkah begins', 'Vesak']), f'[{t}] main festivals present')
    ok(len(await pg.inner_text('#fscd')) > 0, f'[{t}] countdown')
    await pg.select_option('#fsy', '2027'); await pg.wait_for_timeout(400); s = await pg.evaluate('DiliaFestUI.state()'); ok(any(f['id'] == 'easter' and f['date'] == '2027-03-28' for f in s['list']), f'[{t}] Easter 2027')
    ok(any(f['id'] == 'cny' and f['date'] == '2027-02-06' for f in s['list']), f'[{t}] CNY 2027')
    await pg.click('[data-tr="Islamic"]'); await pg.wait_for_timeout(300); s = await pg.evaluate('DiliaFestUI.state()'); ok(not any(f['trad'] == 'Islamic' for f in s['list']), f'[{t}] filter off')
    await pg.reload(); await pg.wait_for_timeout(700); ok('Islamic' not in (await pg.evaluate('DiliaFestUI.state()'))['on'], f'[{t}] filter remembered')
    await pg.click('[data-all="1"]'); await pg.wait_for_timeout(300)
    await pg.locator('#fslist .fc').first.click(); ok(len(await pg.inner_text('#fsdet')) > 20, f'[{t}] festival detail')
    async with pg.expect_download() as d: await pg.click('#fsics')
    c = open(await (await d.value).path()).read(); ok(c.count('BEGIN:VEVENT') >= 15, f'[{t}] festival ics')
    if len(sys.argv) > 1:
        for sl in ['world-clock', 'meeting-planner', 'festival-calendar']: await pg.goto(B + sl + '/'); await pg.wait_for_timeout(900); await pg.screenshot(path=f'/tmp/nl-{sl}-{w}.png', full_page=True)
    ok(not errs, f'[{t}] errors {errs[:3]}'); await ctx.close()
async def travel(br, w, theme):
    ctx, pg, errs = await ctx_page(br, w, theme); t = f'travel {w}'
    await pg.goto(B + 'flight-time/'); await pg.wait_for_timeout(500)
    ok(await pg.evaluate('document.documentElement.scrollWidth') <= w, f'[{t}] flight no sideways scroll')
    await sv(pg, 'flwhen', '2026-11-25T08:30'); await sv(pg, 'flh', '7'); await sv(pg, 'flm', '40'); r = await res(pg)
    ok('12:10' in r and 'Wed 25 Nov' in r and '7h 40m' in r and '−4h' in r, f'[{t}] Dubai to London {r[:200]}'); ok('Jet-lag plan' in await pg.inner_text('#fljet') and 'back' in await pg.inner_text('#fljet'), f'[{t}] jet lag west')
    ok(await pg.locator('#lcviz .frow').count() == 2 and await pg.locator('#lcviz .fb').count() == 1, f'[{t}] two clocks, one flight bar')
    await pg.click('#fllay'); await pg.select_option('#flhub', 'Doha'); await sv(pg, 'flh', '1'); await sv(pg, 'flm', '10'); await sv(pg, 'flnext', '21:30'); await sv(pg, 'flh2', '6'); await sv(pg, 'flm2', '0'); r = await res(pg)
    ok('00:30' in r and '+1 day' in r and '12h 50m' in r and 'Long layover' in r, f'[{t}] connection {r[:300]}'); ok(await pg.locator('#lcviz .frow').count() == 3 and await pg.locator('#lcviz .fb').count() == 2, f'[{t}] three clocks, two bars')
    await pg.click('#fllay'); await pg.select_option('#flfrom', 'London'); await pg.select_option('#flto', 'New York'); await sv(pg, 'flwhen', '2026-03-28T10:00'); await sv(pg, 'flh', '8'); await sv(pg, 'flm', '0'); r = await res(pg)
    ok('14:00' in r, f'[{t}] US daylight saving already on 28 Mar {r[:160]}')
    await sv(pg, 'flh', '0'); await sv(pg, 'flm', '0'); ok('how long' in (await res(pg)).lower(), f'[{t}] zero length refused')
    await pg.select_option('#flfrom', 'Dubai'); await pg.select_option('#flto', 'Doha'); await sv(pg, 'flh', '1'); ok('Little or no jet lag' in await pg.inner_text('#fljet'), f'[{t}] short shift no jet lag')
    # trip planner
    await pg.goto(B + 'trip-planner/'); await pg.wait_for_timeout(500); ok(not await pg.is_hidden('#trempty'), f'[{t}] empty state')
    await pg.click('#trstart0'); await pg.wait_for_timeout(200); ok(await pg.locator('.trday').count() == 5, f'[{t}] new trip has 5 days')
    await sv(pg, 'trname', 'Sri Lanka'); await pg.evaluate("document.getElementById('trname').dispatchEvent(new Event('change'))")
    await pg.locator('.tradd').first.click(); await pg.fill('#trftitle', 'Flight EK 650'); await pg.fill('#trftime', '09:15'); await pg.fill('#trfref', 'ABC123'); await pg.click('#trfkind [data-k="flight"]'); await pg.click('#trform button[type=submit]'); await pg.wait_for_timeout(200)
    ok(await pg.locator('.trline li').count() == 1 and 'ABC123' in await pg.inner_text('#trdays'), f'[{t}] stop added')
    await pg.locator('.tradd').nth(1).click(); await pg.fill('#trftitle', 'Galle Fort'); await pg.click('#trform button[type=submit]'); await pg.wait_for_timeout(200)
    await pg.locator('[data-ed]').first.click(); await pg.fill('#trftitle', 'Flight EK 652'); await pg.click('#trform button[type=submit]'); await pg.wait_for_timeout(200); ok('EK 652' in await pg.inner_text('#trdays') and 'EK 650' not in await pg.inner_text('#trdays'), f'[{t}] stop edited')
    await pg.reload(); await pg.wait_for_timeout(500); ok(await pg.locator('.trline li').count() == 2 and 'SRI LANKA' in await pg.inner_text('#trpass'), f'[{t}] trip kept after reload')
    ics = await pg.evaluate('DiliaTrip.ics()'); ok(ics.count('BEGIN:VEVENT') == 3 and 'T091500' in ics and 'Ref: ABC123' in ics, f'[{t}] trip ics')
    async with pg.expect_download() as d: await pg.click('#trbackup')
    bp = await (await d.value).path()
    await pg.locator('[data-del]').first.click(); await pg.wait_for_timeout(200); ok(await pg.locator('.trline li').count() == 1, f'[{t}] stop deleted')
    await pg.set_input_files('#trimport', bp); await pg.wait_for_timeout(400); ok(len(await pg.evaluate('DiliaTrip.trips()')) == 2 and 'added' in await pg.inner_text('#trsaved'), f'[{t}] backup restored as a second trip')
    await pg.click('#trdelete'); await pg.click('#trdelete'); await pg.wait_for_timeout(200); ok(len(await pg.evaluate('DiliaTrip.trips()')) == 1, f'[{t}] delete needs two taps')
    ok(await pg.evaluate('document.documentElement.scrollWidth') <= w, f'[{t}] trip no sideways scroll')
    if len(sys.argv) > 1:
        await pg.screenshot(path=f'/tmp/tr-{w}.png', full_page=True); await pg.goto(B + 'flight-time/'); await pg.wait_for_timeout(600); await pg.screenshot(path=f'/tmp/fl-{w}.png', full_page=True)
    ok(not errs, f'[{t}] errors {errs[:3]}'); await ctx.close()
async def ccard(br, w, theme):
    ctx, pg, errs = await ctx_page(br, w, theme); t = f'card {w}'
    await pg.goto(B + 'country-card/#c=LK&h=AE'); await pg.wait_for_timeout(900)
    ok(await pg.evaluate('document.documentElement.scrollWidth') <= w, f'[{t}] no sideways scroll')
    f = await pg.inner_text('#ccfields'); ok('LKR' in f and '+94' in f and 'Saturday and Sunday' in f and 'Sinhala' in f, f'[{t}] Sri Lanka facts {f[:200]}')
    ok('ahead of you' in await pg.inner_text('#ccdiff') or 'behind' in await pg.inner_text('#ccdiff') or 'same' in await pg.inner_text('#ccdiff'), f'[{t}] time difference')
    c = await pg.inner_text('#cccmp'); ok('AED' in c and '+971' in c and 'LKR' in c, f'[{t}] compare table')
    ok(len(await pg.inner_text('#cchn')) > 2 and 'Loading' not in await pg.inner_text('#cchn'), f'[{t}] next holiday')
    await pg.select_option('#ccc', 'SA'); await pg.wait_for_timeout(500); f = await pg.inner_text('#ccfields'); ok('SAR' in f and '+966' in f and 'Friday and Saturday' in f, f'[{t}] Saudi facts {f[:160]}')
    ok('Different weekends' in await pg.inner_text('#cccmp'), f'[{t}] weekend difference noted')
    await pg.select_option('#ccc', 'BG'); await pg.wait_for_timeout(500); ok('Not shown' in await pg.inner_text('#ccfields'), f'[{t}] disputed currency not guessed')
    ok('c=BG' in await pg.evaluate('location.hash'), f'[{t}] hash follows')
    if len(sys.argv) > 1: await pg.goto(B + 'country-card/#c=LK&h=AE'); await pg.wait_for_timeout(900); await pg.screenshot(path=f'/tmp/cc-{w}.png', full_page=True)
    ok(not errs, f'[{t}] errors {errs[:3]}'); await ctx.close()
CASES = [holidays, hub, calcs, newlife, travel, ccard]
async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for fn in CASES: await fn(br, 1280, 'dark'); await fn(br, 390, 'light')
        await globe_motion(br); await br.close()
    print('FAILS', fails, 'ok', n_ok); sys.exit(1 if fails else 0)
asyncio.run(main())
