"""Command deck (ribbon tabs, pins, Ctrl K search, bottom bar) and the phone thumb dock with the all-tools sheet."""
import asyncio, sys
from playwright.async_api import async_playwright
import sys as _sys, pathlib as _pl
_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent)); from nativeframe import native_frame
NATIVE = 'frame' not in _sys.argv[1:]   # tools inside the workspace (the default since Stage B); "frame" runs the same steps on the frame fallback
B = 'http://localhost:8766/pdf-reader/'
FX = 'dev/tests/fixtures/edit-cid-bold.pdf'
fails, errs, csp = [], [], []
def ck(n, c, i=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f'  [{i}]'))
    if not c: fails.append(n)
async def tool_src(pg):
    for _ in range(20):
        s = await pg.evaluate("__reader.toolSrc||''")
        if s: return s
        await pg.wait_for_timeout(100)
    return ''
async def back(pg):
    await pg.click('#rToolBack'); await pg.wait_for_timeout(200)
async def desktop(p):
    br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = await br.new_context(viewport={'width': 1366, 'height': 860}); pg = await ctx.new_page()
    await ctx.add_init_script("try { localStorage.setItem('dilia-native', '%s'); } catch (e) {}" % ('1' if NATIVE else '0'))   # tools inside the workspace, or with "frame" the frame fallback
    pg.on('console', lambda m: (csp.append(m.text) if ('Content Security' in m.text or 'Refused' in m.text) else None, errs.append(m.text) if m.type == 'error' else None))
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    await pg.goto(B); await pg.wait_for_timeout(500)
    ck('desk: deck shown on start screen', await pg.is_visible('.rdeck'))
    ck('desk: bottom bar hidden on start screen', not await pg.is_visible('.rstat'))
    # start screen (no document): ribbon tabs list every tool; pins
    seen = set()
    for t in ['Home', 'Edit', 'Pages', 'Stamp', 'Protect', 'Convert', 'View']:
        await pg.click(f'.rdtab[data-tab={t}]'); await pg.wait_for_timeout(80)
        ck(f'desk: tab {t} selected', await pg.get_attribute(f'.rdtab[data-tab={t}]', 'aria-selected') == 'true')
        seen |= set(await pg.evaluate("[...document.querySelectorAll('#rdkPanel .rdt[data-tool]')].filter(b=>b.offsetParent).map(b=>b.dataset.tool)"))
    ready = set(await pg.evaluate("(window.__reader && window.__reader.appTools) ? window.__reader.appTools() : []"))
    ck('desk: every app tool is on a tab', ready and ready <= seen, sorted(ready - seen))
    await pg.click('.rdtab[data-tab=Stamp]'); await pg.click('#rdkPanel .rdt[data-tool=watermark]', button='right'); await pg.wait_for_timeout(150)
    await pg.click('.rdtab[data-tab=Home]'); await pg.wait_for_timeout(100)
    pins = await pg.evaluate("[...document.querySelectorAll('.risl.pins .rdt[data-tool]')].map(b=>b.dataset.tool)")
    ck('desk: right-click pins a tool', 'watermark' in pins, pins)
    await pg.reload(); await pg.wait_for_timeout(800)
    pins = await pg.evaluate("[...document.querySelectorAll('.risl.pins .rdt[data-tool]')].map(b=>b.dataset.tool)")
    ck('desk: pins kept after reload', 'watermark' in pins, pins)
    # focus mode: open a document
    await pg.set_input_files('#rpick', FX); await pg.wait_for_timeout(1500)
    ck('focus: site menu and footer hidden', not await pg.is_visible('header.nav') and not await pg.is_visible('footer'))
    ck('focus: ribbon replaced by top bar and rail', not await pg.is_visible('.rdeck') and await pg.is_visible('.rfbar') and await pg.is_visible('.rrail'))
    ck('focus: logo goes to the site', await pg.get_attribute('.rflogo', 'href') == '../')
    ck('focus: no page-wide sideways scroll', await pg.evaluate("document.documentElement.scrollWidth <= innerWidth"))
    vh = await pg.evaluate("document.querySelector('.rview').getBoundingClientRect().height")
    ck('focus: the page area is tall (>= 780 of 860)', vh >= 780, vh)
    rail = await pg.evaluate("[...document.querySelectorAll('.rrail .rdt[data-tool]')].map(b=>b.dataset.tool)")
    ck('focus: rail starts with the pins, up to 8 tools', rail[:1] == ['edit'] and 'watermark' in rail and 4 <= len(rail) <= 8, rail)
    for want in ['Open', 'Save as', 'Print']:
        ck(f'focus: top bar has {want}', want in await pg.inner_text('.rffile'))
    ck('focus: main button says Download', 'Download' in await pg.inner_text('#rGo'))
    ck('desk: bottom bar has page and zoom', await pg.is_visible('.rstat #rPg') and await pg.is_visible('.rstat #rZoom'))
    ck('desk: dock hidden on desktop', not await pg.is_visible('.rdock'))
    # All tools drawer
    await pg.click('.rrtools'); await pg.wait_for_timeout(250)
    ck('focus: All tools opens the drawer', await pg.is_visible('.rsheet'))
    n = set(await pg.evaluate("[...document.querySelectorAll('.rsheet .rdt[data-tool]')].map(b=>b.dataset.tool)"))
    ck('focus: drawer lists every app tool', ready <= n, sorted(ready - n))
    await pg.fill('.rshq', 'protect'); await pg.wait_for_timeout(100)
    await pg.locator('.rsheet .rdt[data-tool=protect]').first.click()
    ck('focus: drawer tool opens inside the app, drawer closes', 'app=1' in await tool_src(pg) and not await pg.is_visible('.rsheet'))
    ck('focus: rail marks the open tool', await pg.evaluate("[...document.querySelectorAll('.rrail .rdt.on')].map(b=>b.dataset.tool).join()") in ('protect', ''))
    ck('focus: Back to document in the top bar', await pg.is_visible('.rfbar #rToolBack')); await back(pg)
    await pg.click('.rrail .rdt[data-tool=rotate]')
    ck('focus: rail tool opens', 'rotate' in await tool_src(pg))
    ck('focus: rail marks the open tool', await pg.evaluate("[...document.querySelectorAll('.rrail .rdt.on')].map(b=>b.dataset.tool).join()") == 'rotate'); await back(pg)
    await pg.click('.rrtools'); await pg.wait_for_timeout(200); await pg.mouse.click(1200, 400); await pg.wait_for_timeout(150)
    ck('focus: clicking outside closes the drawer', not await pg.is_visible('.rsheet'))
    # night from the floating bar
    await pg.click('.rstat #rNight'); await pg.wait_for_timeout(150)
    ck('desk: Night button works in the bottom bar', await pg.get_attribute('#rNight', 'aria-pressed') == 'true')
    await pg.click('.rstat #rNight')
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
    # right-click in the rail unpins
    await pg.click('.rrail .rdt[data-tool=watermark]', button='right'); await pg.wait_for_timeout(150)
    ck('focus: right-click in the rail unpins', 'watermark' not in await pg.evaluate("[...document.querySelectorAll('.rrail .rdt[data-tool]')].map(b=>b.dataset.tool)"))
    # unsaved status
    ck('desk: status says saved', 'saved' in (await pg.inner_text('.rdst')).lower())
    await pg.keyboard.press('Control+k'); await pg.keyboard.type('page numbers'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(2500)
    f = await native_frame(pg); await f.wait_for_selector('#go:not([disabled])', state='attached', timeout=20000); await pg.click('#rGo'); await pg.wait_for_timeout(2500)
    await pg.keyboard.press('Escape'); await pg.wait_for_timeout(200)
    ck('desk: status says not saved after a change', 'not saved' in (await pg.inner_text('.rdst')).lower(), await pg.inner_text('.rdst'))
    ck('focus: main button offers Preview & download', 'Preview' in await pg.inner_text('#rGo'))
    # closing the last tab keeps the workspace look (owner, 10 Dec: no old landing page after closing); a fresh visit with no PDF is the landing page
    await pg.click('.rtab[aria-selected=true] .rtx'); await pg.wait_for_timeout(300)
    if await pg.is_visible('#rdlg'): await pg.click('#rdlg button[value=drop]'); await pg.wait_for_timeout(300)
    st = (await pg.is_visible('.rfbar'), await pg.is_visible('.rdeck'), await pg.evaluate("(document.querySelector('#rstart h1')||{}).textContent"))
    ck('closed last tab: workspace stays with the empty start screen', st[0] and not st[1], st)
    ck('closed last tab: no tool page left on top', await pg.evaluate("!document.querySelector('.tooling')"))
    await br.close()
async def phone(p):
    br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = await br.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True); pg = await ctx.new_page()
    await ctx.add_init_script("try { localStorage.setItem('dilia-native', '%s'); } catch (e) {}" % ('1' if NATIVE else '0'))   # tools inside the workspace, or with "frame" the frame fallback
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    await pg.goto(B); await pg.wait_for_timeout(500)
    ck('phone: no dock on start screen', not await pg.is_visible('.rdock'))
    await pg.set_input_files('#rpick', FX); await pg.wait_for_timeout(1500)
    ck('phone: deck hidden, dock shown', not await pg.is_visible('.rdeck') and await pg.is_visible('.rdock'))
    ck('phone: slim top bar with the main button', await pg.is_visible('.rfbar') and await pg.is_visible('#rGo') and not await pg.is_visible('header.nav'))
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
