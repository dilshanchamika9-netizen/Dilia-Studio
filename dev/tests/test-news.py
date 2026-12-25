"""Dilia Pulse (news) front page and story pages (port 8766). No outside requests are allowed."""
import asyncio, sys, re, pathlib, html, datetime as dt
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]; B = 'http://127.0.0.1:8766/'
ns = {}; exec((ROOT / 'dev' / 'news-posts.py').read_text(), ns); POSTS = ns['POSTS']; N = len(POSTS)
NEW = dt.datetime.fromisoformat(max(p['date'] for p in POSTS)).replace(tzinfo=dt.timezone.utc); TOP = 6
POOL = [p for p in POSTS if p.get('beats') and (NEW.date() - dt.date.fromisoformat(p['date'])).days <= 7]
fails = []; n_ok = 0
def ok(c, m):
    global n_ok
    if c: n_ok += 1
    else: fails.append(m); print('FAIL', m)
async def mk(br, w=1366, theme='light', day=0):
    ctx = await br.new_context(viewport={'width': w, 'height': 900})
    await ctx.add_init_script(f"try{{localStorage.setItem('dilia-theme','{theme}')}}catch(e){{}}")
    pg = await ctx.new_page(); errs = []
    await pg.clock.set_fixed_time(NEW + dt.timedelta(days=day, hours=9))      # the edition depends on the date
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' or 'Content Security' in m.text else None)
    pg.on('request', lambda r: errs.append('OUTSIDE ' + r.url) if not r.url.startswith((B, 'data:', 'blob:')) else None)
    pg.on('request', lambda r: errs.append('OLD DATA ' + r.url) if 'news.json' in r.url else None)
    return ctx, pg, errs
async def main():
    # source checks: generated HTML never carries raw story text that could become markup
    for p in POSTS:
        h = (ROOT / 'news' / p['slug'] / 'index.html').read_text()
        ok(html.escape(p['title'], quote=False) in h, f'{p["slug"]}: title escaped in page')
        ok(len(re.findall(r'<script\b(?! type="application/ld\+json")', h)) == len(re.findall(r'<script src="[^"]+"( defer)?></script>', h)), f'{p["slug"]}: only external scripts')
        ok(all(u.startswith('https://') for _, u in p['sources']) and len(p['sources']) >= 1, f'{p["slug"]}: https sources')
    async with async_playwright() as pw:
        br = await pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        dates = sorted({p['date'] for p in POSTS}, reverse=True); FR = [p for p in POSTS if p['date'] == dates[0]]; ED = POOL[:TOP]; W = 'Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen Twenty Twenty-one Twenty-two Twenty-three Twenty-four Twenty-five Twenty-six Twenty-seven Twenty-eight Twenty-nine Thirty'.split()
        for w in (1366, 390):
            ctx, pg, errs = await mk(br, w); await pg.goto(B + 'news/'); await pg.wait_for_timeout(300); t = f'[{w}]'
            ok((await pg.inner_text('h1')).startswith(W[len(ED)] + (' story.' if len(ED) == 1 else ' stories.')), f'{t} headline counts the edition: {await pg.inner_text("h1")!r}')
            ok(await pg.locator('.ped').count() == len(ED) == await pg.locator('.ppk').count(), f'{t} the edition shows {len(ED)} top stories'); order = await pg.locator('.pedt').evaluate_all('a => a.map(x => x.textContent)'); ok(len(set(order)) == len(order) and sum(x in [p['title'] for p in FR] for x in order) == min(TOP, len(FR)), f'{t} new stories lead on the day of the release'); ED = [p for x in order for p in POOL if p['title'] == x]
            by = {p['title']: p for p in ED}; ok(await pg.locator('.pbk:visible').is_disabled(), f'{t} Back is off at the start')
            for i, ti in enumerate(order):                                  # Next walks through every beat of every story, in order
                for k, (lab, big, text) in enumerate(by[ti]['beats']):
                    ok(await pg.locator('.ped:visible').count() == 1 and await pg.locator('.pbt:visible').count() == 1, f'{t} one story and one beat on screen')
                    got = await pg.locator('.pbt:visible p').all_inner_texts(); ok(got == [lab, big, text] and await pg.inner_text('.ped:visible .pedt') == ti, f'{t} story {i + 1} beat {k + 1}: {got}')
                    ok(await pg.locator('.ped:visible .psteps .on').count() == k + 1 and await pg.locator('.ppk[aria-pressed=true]').count() == 1 and await pg.get_attribute(f'.ppk >> nth={i}', 'aria-pressed') == 'true', f'{t} progress bar and story button')
                    ok(await pg.evaluate("(() => { const p = document.querySelector('.ped:not([hidden]) .pedp').getBoundingClientRect(); return [...document.querySelectorAll('.ped:not([hidden]) .pbt.on p')].every(e => { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); return r.right <= p.right && r.bottom <= p.bottom; }); })()"), f'{t} beat text stays inside the panel')
                    last = k == 4 and i == len(order) - 1; ok(await pg.inner_text('.pnx:visible') == ('Start again' if last else 'Next story' if k == 4 else 'Next'), f'{t} button words'); await pg.click('.pnx:visible')
            ok(await pg.inner_text('.ped:visible .pedt') == order[0] and await pg.locator('.pbt:visible').get_attribute('data-b') == '0', f'{t} Start again goes to the first story')
            await pg.focus('.pnx:visible'); await pg.keyboard.press('ArrowRight'); ok(await pg.locator('.pbt:visible').get_attribute('data-b') == '1' and by[order[0]]['beats'][1][2] in await pg.text_content('#psay'), f'{t} arrow key, and the beat is read out'); await pg.keyboard.press('ArrowLeft'); ok(await pg.locator('.pbt:visible').get_attribute('data-b') == '0', f'{t} arrow back')
            if len(ED) > 1: await pg.click('.ppk >> nth=1'); ok(await pg.inner_text('.ped:visible .pedt') == order[1], f'{t} story button'); await pg.click('.pbk:visible'); ok(await pg.inner_text('.ped:visible .pedt') == order[0] and await pg.locator('.pbt:visible').get_attribute('data-b') == '4', f'{t} Back returns to the story before')
            await pg.click('.ped:visible .psteps button >> nth=2'); ok(await pg.locator('.pbt:visible').get_attribute('data-b') == '2', f'{t} step button'); href = await pg.get_attribute('.ped:visible .pedb a', 'href'); ok(href == by[order[0]]['slug'] + '/', f'{t} full story link')
            ok(await pg.evaluate("[...document.querySelectorAll('.pday')].map(d => d.querySelector('time').getAttribute('datetime')).join()") == ','.join(reversed(dates[:3])) and await pg.locator('.pdc').count() == sum(min(3, sum(p['date'] == x for p in POSTS)) for x in dates[:3]), f'{t} last three editions on the line')
            ok(await pg.locator('.pimgf').count() == 0 or await pg.evaluate("[...document.querySelectorAll('.pimgf')].every(i => i.alt.length >= 20 && i.parentNode.querySelector('.pai'))"), f'{t} every AI picture on the front page is labelled')
            # archive: closed at first, a section or a search opens it and hides the edition
            ok(not await pg.evaluate("document.getElementById('parch').open") and await pg.locator('#pgrid .pcd').count() == N, f'{t} archive holds all {N} stories, closed')
            tabs = await pg.locator('.ptab[data-sec]').evaluate_all('a => a.map(x => x.dataset.sec)'); have = {p['topic'].lower() for p in POSTS}
            ok(all(x == 'all' or x in have for x in tabs) and all(x in tabs for x in have), f'{t} section tabs = sections that have stories {tabs}')
            await pg.click('.ptab[data-sec=ai]'); await pg.wait_for_timeout(200); n_ai = sum(p['topic'] == 'AI' for p in POSTS)
            ok(await pg.locator('#pgrid .pcd:visible').count() == n_ai and await pg.locator('#pedition').is_hidden() and await pg.inner_text('#pcnt') == str(n_ai), f'{t} AI tab shows {n_ai} AI stories only')
            ok(await pg.inner_text('#pgh') == 'AI' and pg.url.endswith('#ai') and await pg.get_attribute('.ptab[data-sec=ai]', 'aria-pressed') == 'true', f'{t} AI tab state + address')
            await pg.click('.ptab[data-sec=all]'); await pg.wait_for_timeout(200); ok(await pg.locator('#pedition').is_visible() and not await pg.evaluate("document.getElementById('parch').open"), f'{t} back to the edition')
            await pg.fill('.psi', 'micron'); await pg.wait_for_timeout(150); m = await pg.locator('#pgrid .pcd:visible').count(); ok(m >= 1 and await pg.inner_text('#pgh') == 'Search results' and await pg.locator('#pedition').is_hidden(), f'{t} search'); await pg.fill('.psi', 'zzzz'); await pg.wait_for_timeout(100); ok(await pg.is_visible('#pempty'), f'{t} empty search says so'); await pg.fill('.psi', ''); await pg.wait_for_timeout(100); ok(await pg.locator('#pedition').is_visible(), f'{t} search cleared')
            await pg.evaluate("Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => { window.__c = t; return Promise.resolve(); } }, configurable: true })"); await pg.click('#prss'); await pg.wait_for_timeout(100); ok(await pg.evaluate('window.__c') == 'https://getdilia.com/news/feed.xml' and await pg.inner_text('#prssm') == 'Copied.', f'{t} RSS link copied')
            ok(await pg.locator('nav.links a.opt:has-text("Pulse")').get_attribute('href') == '../news/', f'{t} menu Pulse points to news'); ok(not errs, f'{t} errors {errs[:3]}'); await ctx.close()
        ctx = await br.new_context(java_script_enabled=False); pg = await ctx.new_page(); await pg.goto(B + 'news/'); ok(await pg.locator('.ped:visible').count() == 1 and await pg.locator('.pdc').count() >= 3 and await pg.locator('.pbt:visible').count() == 1, 'front page is readable without scripts'); await ctx.close()
        seen, before, need = set(), None, -(-len(FR) // TOP)            # another set every day; every new story gets its day at the top
        for k in range(12):
            ctx, pg, errs = await mk(br, 390 if k % 2 else 1366, day=k); await pg.goto(B + 'news/'); await pg.wait_for_timeout(120)
            now = await pg.locator('.pedt').evaluate_all('a => a.map(x => x.textContent)'); d = (NEW + dt.timedelta(days=k)).strftime('%-d %B')
            ok(len(set(now)) == min(TOP, len(POOL)) == await pg.locator('.ppk:visible').count(), f'day {k}: {len(now)} top stories'); ok(await pg.locator('.ppk b').all_inner_texts() == [str(x + 1) for x in range(len(now))], f'day {k}: numbered from 1')
            ok(before is None or len(POOL) < 2 * TOP or not set(now) & set(before), f'day {k}: no story of the day before {set(now) & set(before or [])}'); ok(d in await pg.inner_text('#ptd'), f'day {k}: says {d}'); ok(not errs, f'day {k}: {errs[:2]}')
            seen |= set(now); before = now
            if k == need - 1: ok({p['title'] for p in FR} <= seen, f'all {len(FR)} new stories were on top after {need} days')
            await ctx.close()
        if any(sum(p['date'] == x for p in POSTS) > 3 for x in dates[:3]):
            ctx, pg, errs = await mk(br); await pg.goto(B + 'news/'); await pg.click('.pdm >> nth=0'); ok(await pg.evaluate("document.getElementById('parch').open"), 'more from this day opens the archive'); await ctx.close()
        for w, h in ((1484, 698), (1366, 650), (1024, 768), (1920, 940)):    # the story and its buttons fit into one screen on a computer
            ctx, pg, errs = await mk(br, w); await pg.set_viewport_size({'width': w, 'height': h}); await pg.goto(B + 'news/'); await pg.wait_for_timeout(250)
            bad = await pg.evaluate("[...document.querySelectorAll('.ped')].filter(e => { document.querySelectorAll('.ped').forEach(o => { o.hidden = o !== e; }); const p = e.getBoundingClientRect(), f = e.querySelector('.pedb').getBoundingClientRect(), x = [...e.querySelectorAll('.pbt')].some(t => t.lastChild.getBoundingClientRect().bottom > f.top + 1) || f.bottom > p.bottom || p.bottom > innerHeight; return x; }).map(e => e.querySelector('h2').textContent)")
            ok(not bad, f'{w}x{h}: the story fits into one screen {bad}'); await ctx.close()
        import xml.etree.ElementTree as ET
        f = ET.parse(ROOT / 'news' / 'feed.xml').getroot().find('channel').findall('item'); ok(len(f) == min(30, N) and all((ROOT / 'news' / x.find('link').text.rstrip('/').split('/')[-1] / 'index.html').exists() for x in f) and f[0].find('title').text in order, 'RSS feed: valid, newest first, every link has a page')
        ctx, pg, errs = await mk(br); await pg.goto(B + 'news/#policy'); await pg.wait_for_timeout(300)
        ok(await pg.locator('#pgrid .pcd:visible').count() == sum(p['topic'] == 'Policy' for p in POSTS), 'opens on #policy'); await ctx.close()
        ctx, pg, errs = await mk(br); await pg.goto(B + 'news/#nonsense<b>'); await pg.wait_for_timeout(300)
        ok(await pg.locator('#pedition').is_visible(), 'unknown hash falls back to the edition'); ok(not errs, f'hash errors {errs[:2]}'); await ctx.close()
        # story page
        p = next(q for q in POSTS if not q.get('image')); ctx, pg, errs = await mk(br); await pg.goto(B + f'news/{p["slug"]}/'); await pg.wait_for_timeout(300)
        ok(await pg.inner_text('h1') == p['title'], 'story title'); ok(await pg.locator('.pfacts li').count() == len(p['facts']), 'key facts')
        ok(await pg.locator('.psrcs a').count() == len(p['sources']), 'sources listed'); a = pg.locator('.psrcs a').first
        ok(await a.get_attribute('target') == '_blank' and 'noopener' in await a.get_attribute('rel'), 'source links open safely')
        ok('not investment advice' in await pg.inner_text('.pdisc'), 'disclosure'); ok(await pg.locator('.pmore .pcd').count() == 3, 'more stories')
        ok(await pg.locator('.pfig svg[role=img][aria-label]').count() == 1, 'graphic has a text label')
        ok(await pg.get_attribute('.ptab.on', 'href') == '../#' + p['topic'].lower(), 'section tab on story page')
        await pg.click('.pcrumb a:has-text("Pulse")'); await pg.wait_for_timeout(200); ok(pg.url.endswith('/news/'), 'crumb back to front page'); ok(not errs, f'story errors {errs[:3]}'); await ctx.close()
        for w in (390, 1366):   # receipts and guess first
            for p in [q for q in POSTS if q.get('receipts')]:
                ctx, pg, errs = await mk(br, w); await pg.goto(B + f'news/{p["slug"]}/'); await pg.wait_for_timeout(200); t = f'[{w}] {p["slug"][:18]}'
                ok(await pg.locator('.prc').count() == len(p['receipts']) and await pg.locator('.prcp:visible').count() == 0, t + ' receipts closed at the start')
                for k, (txt, n, what) in enumerate(p['receipts']):
                    await pg.click(f'[popovertarget=rc{k}].prc'); box = pg.locator(f'#rc{k}'); ok(await box.is_visible() and txt in await box.inner_text() and what in await box.inner_text() and await box.locator('a').get_attribute('href') == p['sources'][n - 1][1], f'{t} receipt {txt}')
                    if k % 2: await pg.keyboard.press('Escape')
                    else: await box.locator('.prcx').click()
                    ok(not await box.is_visible(), f'{t} receipt {txt} closes')
                g = p.get('guess')
                if g:
                    ok(await pg.is_visible('.pgs') and (await pg.inner_text('.pga')) == '', t + ' guess waits'); await pg.fill('#pgr', str(g['hi'])); await pg.click('.pgb'); a = await pg.inner_text('.pga'); real = f'{g["pre"]}{g["answer"]}{g["post"]}'
                    ok('Too high' in a and real in a and not await pg.is_visible('.pgb'), f'{t} guess {a}')
                    pos = await pg.evaluate("(()=>{const m=document.querySelector('.pgm').getBoundingClientRect(),i=document.querySelector('#pgr').getBoundingClientRect();return (m.x+1-i.x)/i.width})()"); ok(abs(pos - (g['answer'] - g['lo']) / (g['hi'] - g['lo'])) < .01, f'{t} marker {pos}')
                ok(await pg.evaluate('document.documentElement.scrollWidth') <= w, t + ' sideways scroll'); ok(not errs, f'{t} {errs[:2]}'); await ctx.close()
        ctx = await br.new_context(java_script_enabled=False); pg = await ctx.new_page(); await pg.goto(B + f'news/{next(q for q in POSTS if q.get("guess"))["slug"]}/'); ok(not await pg.is_visible('.pgs'), 'no guess box without scripts'); await ctx.close()
        an = next(q for q in POSTS if q.get('note')); ctx, pg, errs = await mk(br); await pg.goto(B + f'news/{an["slug"]}/'); ok(await pg.locator('.pnt').count() == 1, 'extra note shown'); await ctx.close()
        for th in ('dark', 'light'):
            for url in ('news/', f'news/{POSTS[0]["slug"]}/'):
                ctx, pg, errs = await mk(br, 390, th); await pg.goto(B + url); await pg.wait_for_timeout(300)
                ok(await pg.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), f'[{th} 390 {url}] no sideways scroll'); ok(not errs, f'[{th}] errors {errs[:2]}')
                if th == 'dark':
                    ok(await pg.evaluate("(() => { const L = c => { const a = c.match(/[\\d.]+/g).slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * a[0] + .7152 * a[1] + .0722 * a[2]; }, t = L(getComputedStyle(document.querySelector('.ptab')).color), b = L(getComputedStyle(document.querySelector('.pmast')).backgroundColor); return (t + .05) / (b + .05); })()") > 7, f'[dark {url}] sections readable')
                    ok(await pg.evaluate("getComputedStyle(document.querySelector('.ptitle, h1')).color") != 'rgb(11, 18, 32)', f'[dark {url}] text is light')
                await ctx.close()
        await br.close()
asyncio.run(main()); print('FAILS', fails, 'ok', n_ok); sys.exit(1 if fails else 0)
