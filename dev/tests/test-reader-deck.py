"""Command deck (ribbon tabs, pins, Ctrl K search, bottom bar) and the phone thumb dock with the all-tools sheet."""
import asyncio, sys
from playwright.async_api import async_playwright
B = 'http://localhost:8766/pdf-reader/'
FX = 'dev/tests/fixtures/edit-cid-bold.pdf'
fails, errs, csp = [], [], []
def ck(n, c, i=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f'  [{i}]'))
    if not c: fails.append(n)
async def tool_src(pg):
    for _ in range(20):
        s = await pg.evaluate("(document.querySelector('.rtoolf')||{}).src||''")
        if s: return s
        await pg.wait_for_timeout(100)
    return ''
async def back(pg):
    await pg.click('#rToolBack'); await pg.wait_for_timeout(200)
async def desktop(p):
    br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = await br.new_context(viewport={'width': 1366, 'height': 860}); pg = await ctx.new_page()
    pg.on('console', lambda m: (csp.append(m.text) if ('Content Security' in m.text or 'Refused' in m.text) else None, errs.append(m.text) if m.type == 'error' else None))
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    await pg.goto(B); await pg.wait_for_timeout(500)
    ck('desk: deck shown on start screen', await pg.is_visible('.rdeck'))
    ck('desk: bottom bar hidden on start screen', not await pg.is_visible('.rstat'))
    await pg.set_input_files('#rpick', FX); await pg.wait_for_timeout(1500)
    ck('desk: no Menu button', not await pg.is_visible('#rMenu'))
    ck('desk: bottom bar has page and zoom', await pg.is_visible('.rstat #rPg') and await pg.is_visible('.rstat #rZoom'))
    ck('desk: dock hidden on desktop', not await pg.is_visible('.rdock'))
    ck('desk: whole deck fits, no page-wide sideways scroll', await pg.evaluate("document.documentElement.scrollWidth <= innerWidth"))
    # Home: pins, file, pages, document, all tools; every label visible
    home = await pg.evaluate("[...document.querySelectorAll('#rdkPanel .rdt')].filter(b=>b.offsetParent).map(b=>b.textContent.trim())")
    ck('desk: Home shows labelled buttons', all(x for x in home) and len(home) >= 14, home)
    for want in ['Open', 'Download', 'Save as', 'Print', 'Edit text', 'All tools']:
        ck(f'desk: Home has {want}', want in home, home)
    ck('desk: Save as label not doubled', home.count('Save as') == 1 and not any('Save asSave as' in h for h in home))
    # every tab: every ready PDF tool reachable in at most 2 clicks
    seen = set()
    for t in ['Home', 'Edit', 'Pages', 'Stamp', 'Protect', 'Convert', 'View']:
        await pg.click(f'.rdtab[data-tab={t}]'); await pg.wait_for_timeout(80)
        ck(f'desk: tab {t} selected', await pg.get_attribute(f'.rdtab[data-tab={t}]', 'aria-selected') == 'true')
        seen |= set(await pg.evaluate("[...document.querySelectorAll('#rdkPanel .rdt[data-tool]')].filter(b=>b.offsetParent).map(b=>b.dataset.tool)"))
    ready = set(await pg.evaluate("(window.__reader && window.__reader.appTools) ? window.__reader.appTools() : []"))
    ck('desk: every app tool is on a tab', ready and ready <= seen, sorted(ready - seen))
    # View tab proxies keep the bottom bar buttons in place and sync state
    await pg.click('.rdtab[data-tab=View]'); await pg.click('#rdkPanel .rdt[data-proxy=rNight]'); await pg.wait_for_timeout(200)
    ck('desk: View > Night toggles night reading', await pg.get_attribute('#rNight', 'aria-pressed') == 'true' and await pg.get_attribute('#rdkPanel .rdt[data-proxy=rNight]', 'aria-pressed') == 'true')
    await pg.click('#rdkPanel .rdt[data-proxy=rNight]'); await pg.wait_for_timeout(150)
    ck('desk: Night button stays in the bottom bar', await pg.is_visible('.rstat #rNight'))
    # tool button opens the tool in the app
    await pg.click('.rdtab[data-tab=Protect]'); await pg.click('#rdkPanel .rdt[data-tool=protect]')
    ck('desk: Protect opens inside the app', 'app=1' in await tool_src(pg)); await back(pg)
    # Ctrl K
    await pg.keyboard.press('Control+k'); await pg.wait_for_timeout(100)
    ck('desk: Ctrl K focuses the search box', await pg.evaluate("document.activeElement.id") == 'rCmd')
    ck('desk: site search overlay did not open', not await pg.evaluate("!!document.querySelector('.pal:not([hidden]), .palette:not([hidden])')"))
    await pg.keyboard.type('comp'); await pg.wait_for_timeout(100)
    opts = await pg.locator('.rcmdi .n').all_inner_texts()
    ck('desk: typing comp lists Compress first', opts[:1] == ['Compress'], opts)
    await pg.keyboard.press('Enter')
    ck('desk: Enter runs it', 'compress' in await tool_src(pg)); await back(pg)
    await pg.keyboard.press('Control+k'); await pg.keyboard.type('zzqq'); await pg.wait_for_timeout(100)
    ck('desk: no match says so', 'No tool matches' in await pg.inner_text('#rCmdList'))
    await pg.keyboard.press('Escape'); await pg.wait_for_timeout(100)
    ck('desk: Escape closes the list', not await pg.is_visible('#rCmdList'))
    await pg.keyboard.press('Control+k'); await pg.keyboard.type('fit width'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(300)
    ck('desk: Ctrl K runs an action (Fit width)', await pg.evaluate("__reader.T.zoom") == 'width', await pg.evaluate("__reader.T.zoom"))
    # pins: right-click to pin, survives reload, Pin a tool button
    await pg.click('.rdtab[data-tab=Stamp]'); await pg.click('#rdkPanel .rdt[data-tool=watermark]', button='right'); await pg.wait_for_timeout(150)
    await pg.click('.rdtab[data-tab=Home]'); await pg.wait_for_timeout(100)
    pins = await pg.evaluate("[...document.querySelectorAll('.risl.pins .rdt[data-tool]')].map(b=>b.dataset.tool)")
    ck('desk: right-click pins a tool', 'watermark' in pins, pins)
    await pg.reload(); await pg.wait_for_timeout(800)
    pins = await pg.evaluate("[...document.querySelectorAll('.risl.pins .rdt[data-tool]')].map(b=>b.dataset.tool)")
    ck('desk: pins kept after reload', 'watermark' in pins, pins)
    await pg.click('.risl.pins .rdt[data-tool=watermark]', button='right'); await pg.wait_for_timeout(150)
    ck('desk: right-click again unpins', 'watermark' not in await pg.evaluate("[...document.querySelectorAll('.risl.pins .rdt[data-tool]')].map(b=>b.dataset.tool)"))
    await pg.click('.rdadd'); await pg.keyboard.type('crop'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(150)
    ck('desk: Pin a tool adds via search', 'crop' in await pg.evaluate("[...document.querySelectorAll('.risl.pins .rdt[data-tool]')].map(b=>b.dataset.tool)"))
    # fold
    await pg.set_input_files('#rpick', FX); await pg.wait_for_timeout(1200)
    await pg.click('.rdfold'); await pg.wait_for_timeout(150)
    ck('desk: fold hides the buttons', not await pg.is_visible('#rdkPanel'))
    await pg.click('.rdtab[data-tab=Pages]'); await pg.wait_for_timeout(150)
    ck('desk: clicking a tab opens them again', await pg.is_visible('#rdkPanel'))
    # unsaved status
    ck('desk: status says saved', 'saved' in (await pg.inner_text('.rdst')).lower())
    await pg.keyboard.press('Control+k'); await pg.keyboard.type('page numbers'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(2500)
    f = [f for f in pg.frames if '?app=1' in f.url][-1]; await f.wait_for_selector('#go:not([disabled])', timeout=20000); await f.click('#go'); await pg.wait_for_timeout(2500)
    ck('desk: status says not saved after a change', 'not saved' in (await pg.inner_text('.rdst')).lower(), await pg.inner_text('.rdst'))
    await br.close()
async def phone(p):
    br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = await br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True); pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    await pg.goto(B); await pg.wait_for_timeout(500)
    ck('phone: no dock on start screen', not await pg.is_visible('.rdock'))
    await pg.set_input_files('#rpick', FX); await pg.wait_for_timeout(1500)
    ck('phone: deck hidden, dock shown', not await pg.is_visible('.rdeck') and await pg.is_visible('.rdock'))
    h = await pg.evaluate("document.querySelector('.rstat').getBoundingClientRect().height")
    ck('phone: bottom bar is one row', h < 56, h)
    dk = await pg.evaluate("document.querySelector('.rdock').getBoundingClientRect().bottom")
    ck('phone: dock at the bottom of the app', dk <= 844 + 1, dk)
    await pg.click('.rdk.main'); await pg.wait_for_timeout(250)
    ck('phone: All tools opens the sheet', await pg.is_visible('.rsheet'))
    n = await pg.evaluate("new Set([...document.querySelectorAll('.rsheet .rdt[data-tool]')].map(b=>b.dataset.tool)).size")
    ready = await pg.evaluate("__reader.appTools().length")
    ck('phone: sheet lists every app tool', n == ready, (n, ready))
    sz = await pg.evaluate("Math.min(...[...document.querySelectorAll('.rsheet .rdt')].map(b=>b.getBoundingClientRect().height))")
    ck('phone: buttons big enough to tap', sz >= 44, sz)
    await pg.fill('.rshq', 'sign'); await pg.wait_for_timeout(100)
    ck('phone: sheet search filters', await pg.evaluate("[...document.querySelectorAll('.rsheet .rdt[data-tool]')].map(b=>b.dataset.tool).includes('sign')"))
    await pg.click('.rsheet .rdt[data-tool=sign]')
    ck('phone: tapping a tool opens it', 'sign' in await tool_src(pg) and not await pg.is_visible('.rsheet')); await back(pg)
    await pg.click('.rdk.main'); await pg.wait_for_timeout(200); await pg.mouse.click(200, 120); await pg.wait_for_timeout(150)
    ck('phone: tapping outside closes the sheet', not await pg.is_visible('.rsheet'))
    await br.close()
async def main():
    async with async_playwright() as p:
        await desktop(p); await phone(p)
    ck('no page errors', not errs, errs[:5]); ck('no CSP errors', not csp, csp[:3])
    print('FAILED:', fails) if fails else print('ALL PASS')
    sys.exit(1 if fails else 0)
asyncio.run(main())
