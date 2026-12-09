"""Phase 2: the Tools workspace on the Image, QR, Calc and Text tool pages and their toolkit pages (mockups A-F).
Toolkits rail, toolkit home with 1-9 keys, tool tabs that keep their work, Send the result to (files and text), Recent,
drop files anywhere (a PDF goes to the PDF workspace), address and Back follow the tab, refresh keeps the tab list,
Life pages keep their own look, phone dock, dark theme, no errors and nothing sent anywhere."""
import asyncio, re, pathlib
from playwright.async_api import async_playwright
B = 'http://localhost:8766/'; R = pathlib.Path(__file__).resolve().parents[2]
fails, errs, outside = [], [], []
def ck(n, c, i=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f'  [{i}]'))
    if not c: fails.append(n)
PHOTO = '/tmp/tws-photo.png'

async def until(pg, js, n=400):
    for _ in range(n):
        try:
            if await pg.evaluate(js): return True
        except Exception: pass
        await pg.wait_for_timeout(25)
    return False

async def page(br, url, vp=(1366, 860), dark=False):
    m = vp[0] < 500
    ctx = await br.new_context(viewport={'width': vp[0], 'height': vp[1]}, has_touch=m, is_mobile=m, accept_downloads=True, color_scheme='dark' if dark else 'light')
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.on('console', lambda x: errs.append(x.text) if x.type == 'error' else None)
    pg.on('request', lambda r: outside.append(r.url) if not r.url.startswith((B, 'data:', 'blob:', 'about:')) else None)
    await pg.goto(B + url); await until(pg, "!!window.__tws")
    return ctx, pg

async def main():
    from PIL import Image
    Image.new('RGB', (640, 480), (200, 80, 120)).save(PHOTO)
    # static: every tool page of the four toolkits that is built as a tool page has the workspace; Life pages keep their look
    tj = (R / 'assets' / 'tools.js').read_text(); slugs = dict(re.findall(r"id: '([^']+)', slug: '([^']+)'", tj))
    lines = tj.split('window.DILIA_LINES', 1)[1]; ids = []
    for k in ('image', 'qr', 'text', 'calc'):
        blk = lines.split("id: '%s'" % k, 1)[1].split('] },', 1)[0]; ids += [i for i in re.findall(r"'([a-z0-9]+)'", blk.split('cats:', 1)[1]) if i in slugs and i not in ids]
    ws, life = 0, 0
    for i in ids:
        h = (R / slugs[i] / 'index.html').read_text()
        if '<main class="ws-page"' in h: ws += 1; ck(f'{slugs[i]}: workspace added', 'data-tws' in h and 'assets/tws.js' in h and 'assets/tws.css' in h and h.count('<h1') == 1)
        else: life += 1; ck(f'{slugs[i]}: own look kept', 'assets/tws.js' not in h)
    ck('105 tools in the four toolkits', len(ids) == 105, len(ids))
    for k in ('image', 'qr', 'text', 'calc'):
        h = (R / k / 'index.html').read_text(); ck(f'/{k}/: toolkit page has the workspace', 'data-tws-hub="%s"' % k in h and 'assets/tws.js' in h)

    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx, pg = await page(br, 'compress-image/')
        ck('tool page: one tab, the tool, rail, right panel', await pg.locator('.twtab').count() == 1 and await pg.is_visible('.twrail') and await pg.is_visible('.twflow') and await pg.is_visible('.twpane #ws'))
        ck('rail lists the four toolkits with counts', await pg.evaluate("[...document.querySelectorAll('.twg em')].map(e=>e.textContent).join(',')") == '29,18,25,33')
        ck('heading: first word in the toolkit colour, related tools under it', await pg.locator('.twpane .ws-head h1 .twgrad').count() == 1 and await pg.locator('.twpane .twrel a').count() >= 3)
        ck('no step labels in the workspace', not await pg.is_visible('.twpane .steps'))
        # a real result: compress a photo, it shows on this tab and in Recent, then Send to Resize image
        await pg.set_input_files('.twpane #pick', PHOTO); await until(pg, "!document.querySelector('.twpane #go').disabled")
        async with pg.expect_download() as d: await pg.click('.twpane #go')
        await d.value
        ok = await until(pg, "[...document.querySelectorAll('.twflow .twfile small')].some(s=>/result/.test(s.textContent))")
        ck('result listed On this tab', ok)
        await pg.click('.twflow .twsend button:has-text("Resize image")')
        ok = await until(pg, "location.pathname.endsWith('/resize-image/') && !!document.querySelector('.twpane[data-tool=pxresize]:not([hidden]) .dmod-html #ws:not([data-state=empty])')", 600)
        ck('Send to: Resize image opens as a tab with the result in it', ok and await pg.locator('.twtab').count() == 2)
        ck('tab title and address follow', 'Resize' in await pg.title())
        await pg.go_back(); ok = await until(pg, "location.pathname.endsWith('/compress-image/') && !document.querySelector('.twpane[data-tool=pxcompress]').hidden")
        ck('Back returns to the first tab, its work still there', ok and await pg.evaluate("document.querySelector('.twpane[data-tool=pxcompress] #ws').dataset.state") != 'empty')
        # toolkit home: + shows it, 1-9 keys, cards open tabs
        await pg.click('.twadd'); await until(pg, "!document.querySelector('.twhome').hidden")
        ck('+ shows the toolkit home', await pg.locator('.twhome .twt').count() == 29 and await pg.locator('.twhome .twt kbd').count() == 9)
        await pg.click('.twhome .twfil button:has-text("Convert")'); ck('filter by group', await pg.locator('.twhome .twt').count() == 13)
        await pg.keyboard.press('2'); ok = await until(pg, "!!(__tws.state.active)")
        ck('number key opens that tool', ok and await pg.evaluate("__tws.state.active") == 'pxheic')
        # text: work kept across tabs, then Send to another text tool
        await pg.click('.twg:has-text("Text")'); await pg.click('.twhome .twt[data-tool=txcount]')
        await until(pg, "!!document.querySelector('.twpane[data-tool=txcount] #tIn')")
        await pg.fill('.twpane[data-tool=txcount] #tIn', 'one two three four five')
        ck('text tool counts inside a tab', await until(pg, "/5/.test(document.querySelector('.twpane[data-tool=txcount] #tOut').textContent)"))
        await pg.click('.twtab[data-tool=pxcompress] .twtl'); await pg.click('.twtab[data-tool=txcount] .twtl')
        ck('switching tabs keeps the typed text', await pg.input_value('.twpane[data-tool=txcount] #tIn') == 'one two three four five')
        await pg.click('.twflow .twsend button:has-text("Case converter")')
        ok = await until(pg, "(document.querySelector('.twpane[data-tool=txcase] #tIn')||{}).value === 'one two three four five'", 600)
        ck('Send to: text goes to the next text tool', ok)
        # calc, close tab, refresh keeps the tab list, Life tools open as their own page
        await pg.click('.twg:has-text("Calculators")'); await pg.click('.twhome .twt[data-tool=cvat]')
        ck('calculator works inside a tab', await until(pg, "/1,050/.test((document.querySelector('.twpane[data-tool=cvat] #cOut')||{}).textContent||'')", 600))
        n = await pg.locator('.twtab').count(); await pg.click('.twtab[data-tool=cvat] .twx')
        ck('closing a tab removes it and its tool', await pg.locator('.twtab').count() == n - 1 and await pg.locator('.twpane[data-tool=cvat]').count() == 0)
        tabs = await pg.evaluate("__tws.state.tabs.join(',')"); await pg.reload(); await until(pg, "!!window.__tws")
        ck('refresh keeps the tab list', await pg.evaluate("__tws.state.tabs.join(',')") == tabs, tabs)
        ck('recent results remembered (names only)', await pg.locator('.twflow button.twfile').count() >= 1)
        await pg.click('.twg:has-text("Calculators")'); await pg.click('.twhome .twt[data-tool=dage]'); await pg.wait_for_url('**/age-calculator/')
        ck('Life tools open as their own page', 'age-calculator' in pg.url and await pg.locator('.tws').count() == 0)
        await ctx.close()

        # a PDF dropped on an image tool goes to the PDF workspace
        ctx, pg = await page(br, 'resize-image/')
        buf = (R / 'dev' / 'tests' / 'fixtures' / 'invoice-table.pdf').read_bytes()
        await pg.evaluate("""async (b) => { const f = new File([new Uint8Array(b)], 'invoice.pdf', { type: 'application/pdf' }); const dt = new DataTransfer(); dt.items.add(f);
            const t = document.querySelector('.twmain'); t.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true })); t.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }""", list(buf))
        await pg.wait_for_url('**/edit-pdf/', timeout=15000)
        ck('a PDF dropped on an image tool opens in the PDF workspace', await until(pg, "window.__reader && __reader.tabs.length === 1", 600))
        await ctx.close()

        # toolkit page, phone, dark
        ctx, pg = await page(br, 'qr/')
        ck('toolkit page shows the toolkit home with one H1', await pg.is_visible('.twhome') and await pg.locator('h1').count() == 1 and await pg.locator('.twhome .twt').count() == 18)
        await pg.click('.twhome .twt[data-tool=qrwifi]')
        ck('toolkit page: a card opens the tool as a tab', await until(pg, "location.pathname.endsWith('/wi-fi-qr-code/') || __tws.state.active === 'qrwifi'") and await pg.locator('.twtab').count() == 1)
        await ctx.close()
        ctx, pg = await page(br, 'word-counter/', (390, 844))
        ck('phone: dock, toolkit chips, no rail or right panel', await pg.is_visible('.twdock') and await pg.is_visible('.twchips') and not await pg.is_visible('.twrail') and not await pg.is_visible('.twflow'))
        ck('phone: nothing runs off the side', await pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
        await pg.click('.twdock button:has-text("Toolkits")'); ck('phone: Toolkits shows the toolkit home', await pg.is_visible('.twhome'))
        await ctx.close()
        ctx, pg = await page(br, 'vat-calculator/', (390, 844))
        ck('phone: the answer comes first', await pg.evaluate("(()=>{const o=document.querySelector('.twpane #cOut').getBoundingClientRect().top,i=document.querySelector('.twpane #cIn').getBoundingClientRect().top;return o<i})()"))
        await ctx.close()
        ctx, pg = await page(br, 'compress-image/', dark=True)
        await pg.evaluate("document.documentElement.dataset.theme='dark'")
        bg = await pg.evaluate("getComputedStyle(document.querySelector('.twtab')).backgroundColor")
        ck('dark theme: tabs are dark', bg != 'rgb(255, 255, 255)', bg)
        await ctx.close()
        await br.close()
    ck('no page errors', not errs, errs[:5]); ck('nothing requested from another site', not outside, outside[:3])
    print('ALL PASS' if not fails else f'{len(fails)} FAILED')
    raise SystemExit(1 if fails else 0)

asyncio.run(main())
