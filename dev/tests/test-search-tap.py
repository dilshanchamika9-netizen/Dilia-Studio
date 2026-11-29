"""Home search: choosing a result by tap or click opens it, also in Safari (29 Nov 2026 bug, found by the owner on iPhone).
Safari does not give a link focus when it is tapped, so the search box lost focus and the result list hid before the click.
Chrome does focus links, so the test imitates Safari: a mousedown on a link blurs the box unless the page cancelled it.
Run: python3 dev/tests/serve.py &  then  python3 dev/tests/test-search-tap.py"""
import asyncio, sys
from playwright.async_api import async_playwright
B = 'http://127.0.0.1:8766/'
SAFARI = """addEventListener('mousedown', e => { if (!e.defaultPrevented && e.target.closest && e.target.closest('a')) document.activeElement.blur(); });"""
fails, n = [], 0
def ok(cond, msg):
    global n; n += 1
    if not cond: fails.append(msg)
async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for w, touch in ((390, True), (820, True), (1440, False)):
            ctx = await br.new_context(viewport={'width': w, 'height': 900}, has_touch=touch, is_mobile=w == 390)
            await ctx.add_init_script(SAFARI)
            for typed, slug in (('Holi', 'public-holidays'), ('', 'merge-pdf'), ('compress im', 'compress-image')):
                pg = await ctx.new_page(); await pg.goto(B, wait_until='load'); await pg.wait_for_timeout(300)
                await (pg.tap if touch else pg.click)('#q'); await pg.fill('#q', typed); await pg.wait_for_timeout(150)
                a = pg.locator('#plist a').first
                ok(slug in (await a.get_attribute('href')), f'@{w} "{typed}": first result is not {slug}')
                await (a.tap() if touch else a.click(timeout=3000)) if await a.is_visible() else asyncio.sleep(0)
                await pg.wait_for_timeout(700)
                ok(slug in pg.url, f'@{w} "{typed}": choosing the result stayed on {pg.url}')
                await pg.close()
            pg = await ctx.new_page(); await pg.goto(B, wait_until='load'); await pg.wait_for_timeout(300)
            await pg.click('#q'); ok(await pg.is_visible('#plist'), f'@{w}: list does not open')
            await pg.mouse.click(5, 300); await pg.wait_for_timeout(150)
            ok(not await pg.is_visible('#plist'), f'@{w}: list stays open after a tap outside')
            await pg.fill('#q', 'Holi'); await pg.press('#q', 'Enter'); await pg.wait_for_timeout(700)
            ok('public-holidays' in pg.url, f'@{w}: Enter does not open the result')
            await ctx.close()
        await br.close()
    print(n, 'checks,', len(fails), 'failed')
    for f in fails: print('  FAIL', f)
    sys.exit(1 if fails else 0)
asyncio.run(main())
