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
    ck('106 tools in the four toolkits', len(ids) == 106, len(ids))
    for k in ('image', 'qr', 'text', 'calc'):
        h = (R / k / 'index.html').read_text(); ck(f'/{k}/: toolkit page has the workspace', 'data-tws-hub="%s"' % k in h and 'assets/tws.js' in h)

    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx, pg = await page(br, 'compress-image/')
        ck('PDF-workspace layout: slim top bar, tool rail, no deck, tabs or right panel', await pg.is_visible('.twfrail') and await pg.is_visible('.twfkits') and not await pg.is_visible('.twdeck') and not await pg.is_visible('.twflow') and not await pg.is_visible('.twtabs'))
        ck('top bar: the four toolkits and PDF', await pg.evaluate("[...document.querySelectorAll('.twfkits .twfk')].map(e=>e.textContent).join(',')") == 'Image,QR,Calc,Text,PDF')
        ck('rail: this tool is lit', await pg.evaluate("document.querySelector('.twfrail .twft.on').dataset.tool") == 'pxcompress')
        await pg.click('.twfrail .twfall'); ck('All tools drawer lists every tool of every toolkit', await pg.is_visible('.twfsheet') and await pg.locator('.twfsheet .twft').count() == 106)
        await pg.keyboard.press('Escape'); ck('drawer closes with Esc', not await pg.is_visible('.twfsheet'))
        ck('heading: first word in the toolkit colour', await pg.locator('.twpane .ws-head h1 .twgrad').count() == 1)
        ck('no step labels in the workspace', not await pg.is_visible('.twpane .steps'))
        ck('empty: the drop stage has the width, no empty numbers', not await pg.is_visible('.twpane #ws .side') and await pg.evaluate("document.querySelector('.twpane .dropzone').getBoundingClientRect().width > innerWidth * .8"))
        await pg.set_input_files('.twpane #pick', PHOTO); await until(pg, "!document.querySelector('.twpane #go').disabled")
        ck('file in: settings sit in the side panel, the button is on screen', await pg.locator('.twpane .side .optbar.inside').count() == 1 and await pg.evaluate("(()=>{const r=document.querySelector('.twpane #go').getBoundingClientRect();return r.bottom<=innerHeight&&r.top>0})()"))
        async with pg.expect_download() as d: await pg.click('.twpane #go')
        await d.value
        ck('after the result: a Next bar', await until(pg, "document.querySelector('.twfoot.on') && /Saved/.test(document.querySelector('.twfoot').textContent)"))
        await pg.click('.twfoot .twsend button:has-text("Resize image")')
        ok = await until(pg, "location.pathname.endsWith('/resize-image/') && !!document.querySelector('.twpane[data-tool=pxresize]:not([hidden]) .dmod-html #ws:not([data-state=empty])')", 600)
        ck('Next: Resize image opens with the result in it', ok)
        ck('title and address follow', 'Resize' in await pg.title())
        await pg.go_back(); ok = await until(pg, "location.pathname.endsWith('/compress-image/') && !document.querySelector('.twpane[data-tool=pxcompress]').hidden")
        ck('Back returns to the first tool, its work still there', ok and await pg.evaluate("document.querySelector('.twpane[data-tool=pxcompress] #ws').dataset.state") != 'empty')
        # deck groups and the toolkit home
        await pg.click('.twfrail .twfall'); await pg.fill('.twfsheet .twfq', 'heic'); ck('drawer search finds tools', await pg.locator('.twfsheet .twft').count() >= 2)
        await pg.click('.twfsheet .twft[data-tool=pxheic]'); ck('a drawer tool opens', await until(pg, "__tws.state.active === 'pxheic' && location.pathname.endsWith('/heic-to-jpg/')"))
        ck('rail lights the open tool', await until(pg, "document.querySelector('.twfrail .twft.on') && document.querySelector('.twfrail .twft.on').dataset.tool === 'pxheic'"))
        await pg.click('.twfkits .twfk[aria-current=true]'); await until(pg, "!document.querySelector('.twhome').hidden")
        ck('All shows the toolkit home', await pg.locator('.twhome .twt').count() == 29 and await pg.locator('.twhome .twt kbd').count() == 9)
        await pg.click('.twhome .twfil button:has-text("Convert")'); ck('filter by group', await pg.locator('.twhome .twt').count() == 13)
        await pg.keyboard.press('2'); ok = await until(pg, "__tws.state.active === 'pxheic'")
        ck('number key opens that tool', ok)
        # text: work kept when switching toolkits, then Send your text to another text tool
        await pg.click('.twfkits .twfk:has-text("Text")'); await until(pg, "!document.querySelector('.twhome').hidden"); await pg.click('.twhome .twt[data-tool=txcount]')
        await until(pg, "!!document.querySelector('.twpane[data-tool=txcount] #tIn')")
        await pg.fill('.twpane[data-tool=txcount] #tIn', 'one two three four five')
        ck('text tool counts', await until(pg, "/5/.test(document.querySelector('.twpane[data-tool=txcount] #tOut').textContent)"))
        await pg.click('.twfkits .twfk:has-text("Image")'); await until(pg, "(__tws.state.active||'').startsWith('px')")
        await pg.click('.twfkits .twfk:has-text("Text")'); await until(pg, "__tws.state.active === 'txcount'")
        ck('switching toolkits keeps the typed text', await pg.input_value('.twpane[data-tool=txcount] #tIn') == 'one two three four five')
        await pg.click('.twfoot .twsend button:has-text("Case converter")')
        ok = await until(pg, "(document.querySelector('.twpane[data-tool=txcase] #tIn')||{}).value === 'one two three four five'", 600)
        ck('Send your text to: the next text tool gets it', ok)
        ck('at most five tools kept open', len(await pg.evaluate("__tws.state.tabs")) <= 5)
        await pg.click('.twfkits .twfk:has-text("Calc")'); await until(pg, "!document.querySelector('.twhome').hidden"); await pg.click('.twhome .twt[data-tool=cvat]')
        ck('calculator works', await until(pg, "/1,050/.test((document.querySelector('.twpane[data-tool=cvat] #cOut')||{}).textContent||'')", 600))
        tabs = await pg.evaluate("__tws.state.tabs.join(',')"); await pg.reload(); await until(pg, "!!window.__tws")
        ck('refresh keeps the open tools', await pg.evaluate("__tws.state.tabs.join(',')") == tabs, tabs)
        await pg.click('.twfkits .twfk[aria-current=true]'); await until(pg, "!document.querySelector('.twhome').hidden"); await pg.click('.twhome .twt[data-tool=dage]'); await pg.wait_for_url('**/age-calculator/')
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

        # a text file dropped on a text tool stays in that tool (it used to jump to the Word counter)
        for slug, tid in (('text-to-excel/', 'txexcel'), ('text-cleaner/', 'txclean')):
            ctx, pg = await page(br, slug)
            await pg.evaluate("""() => { const f = new File(['a\\tb\\n1\\t2'], 'notes.txt', { type: 'text/plain' }); const dt = new DataTransfer(); dt.items.add(f);
                const t = document.querySelector('.twmain'); t.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true })); t.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }""")
            ok = await until(pg, "(document.querySelector('.twpane:not([hidden]) #tIn')||{}).value === 'a\\tb\\n1\\t2'", 600)
            ck('a .txt dropped on %s stays in that tool and fills its box' % tid, ok and await pg.evaluate("__tws.state.active") == tid, await pg.evaluate("__tws.state.active"))
            await ctx.close()

        # toolkit page, phone, dark
        ctx, pg = await page(br, 'qr/')
        ck('toolkit page shows the toolkit home with one H1', await pg.is_visible('.twhome') and await pg.locator('h1').count() == 1 and await pg.locator('.twhome .twt').count() == 18)
        await pg.click('.twhome .twt[data-tool=qrwifi]')
        ck('toolkit page: a card opens the tool', await until(pg, "__tws.state.active === 'qrwifi'"))
        await ctx.close()
        ctx, pg = await page(br, 'word-counter/', (390, 844))
        ck('phone: slim top bar and bottom dock like the PDF editor, no deck, rail or right panel', await pg.is_visible('.twfkits') and await pg.is_visible('.twdock') and not await pg.is_visible('.twdeck') and not await pg.is_visible('.twfrail') and not await pg.is_visible('.twflow'))
        ck('phone: nothing runs off the side', await pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
        await ctx.close()
        ctx, pg = await page(br, 'vat-calculator/', (390, 844))
        ck('phone: the answer comes first', await pg.evaluate("(()=>{const o=document.querySelector('.twpane #cOut').getBoundingClientRect().top,i=document.querySelector('.twpane #cIn').getBoundingClientRect().top;return o<i})()"))
        await ctx.close()
        ctx, pg = await page(br, 'compress-image/', dark=True)
        await pg.evaluate("document.documentElement.dataset.theme='dark'")
        bg = await pg.evaluate("getComputedStyle(document.querySelector('.twdeck')).backgroundColor")
        ck('dark theme: the deck is dark', not bg.startswith('rgba(255, 255, 255') and bg != 'rgb(255, 255, 255)', bg)
        await ctx.close()
        await br.close()
    ck('no page errors', not errs, errs[:5]); ck('nothing requested from another site', not outside, outside[:3])
    print('ALL PASS' if not fails else f'{len(fails)} FAILED')
    raise SystemExit(1 if fails else 0)

asyncio.run(main())
