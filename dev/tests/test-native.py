"""Stage B: PDF tools that run inside the workspace (assets/host.js) instead of a frame.
Tools switched on for native (or for ?native=1 testing) open with no frame, get the document, apply results back to it,
open and close repeatedly without leftovers, keep their keys, follow the theme, work on a phone, and fall back to the frame
when anything fails. ?native=0 keeps the frames."""
import asyncio, re, pathlib
from playwright.async_api import async_playwright
B = 'http://localhost:8766/pdf-reader/'; R = pathlib.Path(__file__).resolve().parents[2]
FX = 'dev/tests/fixtures/invoice-table.pdf'
fails, errs = [], []
def ck(n, c, i=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f'  [{i}]'))
    if not c: fails.append(n)
JS = (R / 'assets' / 'reader.js').read_text()
def ids(name):
    m = re.search(name + r" = new Set\(\[([^\]]*)\]\)", JS); return re.findall(r"'([a-z0-9]+)'", m.group(1)) if m else []
TOOLS = sorted(set(ids('NATIVE_ON') + ids('NATIVE_TEST')))
READY = "(()=>{const d=document.querySelector('.dmod-html');return !!(d&&d.querySelector('#ws:not([data-state=empty])'))})()"

async def until(pg, js, n=300):
    for _ in range(n):
        if await pg.evaluate(js): return True
        await pg.wait_for_timeout(25)
    return False

async def start(br, q='?native=1', vp=None, dark=False):
    ctx = await br.new_context(viewport=vp or {'width': 1366, 'height': 860}, color_scheme='dark' if dark else 'light',
                               has_touch=bool(vp and vp['width'] < 500), is_mobile=bool(vp and vp['width'] < 500))
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    await pg.goto(B + q); await pg.wait_for_timeout(500)
    await pg.set_input_files('#rpick', FX); await until(pg, "__reader.tabs.length === 1 && !!document.querySelector('.rp canvas')")
    return ctx, pg

async def shut(pg):     # a tool's own dialog (Sign opens one) is closed first, as a person would
    await pg.evaluate("document.querySelectorAll('.dmod dialog[open]').forEach(d => d.close())")

async def outcome(br, tool, nat):     # open the tool, press its main button with the default settings, record what came out
    ctx = await br.new_context(viewport={'width': 1366, 'height': 860}, accept_downloads=True); pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(f'PAGEERROR {tool}: ' + str(e)))
    await pg.goto(B + ('?native=1' if nat else '?native=0')); await pg.wait_for_timeout(300)
    await pg.set_input_files('#rpick', FX); await until(pg, "__reader.tabs.length === 1 && !!document.querySelector('.rp canvas')")
    await pg.evaluate(f"__reader.openTool('{tool}')")
    if nat: ok = await until(pg, READY); sc = pg.locator('.dmod')
    else:
        sc = None
        for _ in range(300):
            f = next((f for f in pg.frames if '?app=1' in f.url and not f.is_detached()), None)
            try:
                if f and await f.evaluate("!!document.querySelector('#ws:not([data-state=empty])')"): sc = f.locator('body'); break
            except Exception: pass
            await pg.wait_for_timeout(25)
        ok = sc is not None
    out = {'opened': ok}
    if ok:
        await pg.wait_for_timeout(600); g = sc.locator('#go')
        out['go'] = await g.count() > 0 and await g.is_enabled()
        if out['go']:
            try:
                async with pg.expect_download(timeout=8000) as di: await pg.click('#rGo')
                d = await di.value; out['download'] = d.suggested_filename
            except Exception:
                await until(pg, "!document.querySelector('.dmod') && !document.querySelector('iframe.rtoolf')", 200)
                out['tabs'] = await pg.evaluate("__reader.tabs.length")
                out['pages'] = await pg.evaluate("(async()=>{const d=await pdfjsLib.getDocument({data:new Uint8Array(await __reader.T.file.arrayBuffer())}).promise;return d.numPages})()")
    await ctx.close(); return out

async def main():
    ck('there are tools to test', len(TOOLS) > 0, TOOLS)
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx, pg = await start(br)
        FAM = [t for t in ['rotate', 'edit', 'sign', 'compress', 'mix', 'merge', 'pdf2word'] if t in TOOLS] or TOOLS[:1]   # one tool per engine; every tool's result is compared below
        for t in FAM:
            await pg.evaluate(f"__reader.openTool('{t}')")
            ok = await until(pg, READY)
            ck(f'{t}: opens inside the workspace with the document', ok and await pg.locator('iframe.rtoolf').count() == 0 and await pg.locator('.dmod').count() == 1)
            for k in range(3):                                   # close and open again: one tool area, no errors
                await shut(pg); await pg.click('#rToolBack'); await pg.wait_for_timeout(150)
                ck(f'{t}: closing leaves nothing behind ({k + 1})', await pg.locator('.dmod').count() == 0 and not await pg.evaluate("document.querySelector('.dmod-html')"))
                await pg.evaluate(f"__reader.openTool('{t}')"); await until(pg, READY)
            ck(f'{t}: reopened three times, one tool area', await pg.locator('.dmod').count() == 1)
            await shut(pg); await pg.click('#rToolBack'); await pg.wait_for_timeout(150)
            await pg.evaluate(f"__reader.openTool('{t}')"); await pg.wait_for_timeout(5); await pg.evaluate("document.getElementById('rToolBack').click()"); await pg.wait_for_timeout(1200)
            ck(f'{t}: Back while it is still opening leaves nothing behind', await pg.locator('.dmod').count() == 0 and await pg.locator('iframe.rtoolf').count() == 0)

        if 'rotate' in TOOLS:                                    # a real change comes back to the document
            await pg.evaluate("__reader.openTool('rotate')"); await until(pg, READY)
            await pg.click('.dmod button:has-text("All right")'); await pg.wait_for_timeout(300)
            await pg.click('#rGo'); await until(pg, "!document.querySelector('.dmod') && __reader.T && __reader.T.dirty")
            rot = await pg.evaluate("(async()=>{const d=await pdfjsLib.getDocument({data:new Uint8Array(await __reader.T.file.arrayBuffer())}).promise;const r=[];for(let i=1;i<=d.numPages;i++)r.push((await d.getPage(i)).rotate);return r})()")
            ck('rotate: Apply turns every page in the document', rot == [90, 90], rot)
            ck('rotate: the ready screen follows', await pg.evaluate("!!document.querySelector('#rGo') && __reader.T.lastTool === 'rotate'"))
            # keys typed inside the tool stay in the tool (Ctrl F does not open the document search)
            await pg.evaluate("__reader.openTool('rotate')"); await until(pg, READY)
            await pg.click('.dmod-html .board'); await pg.keyboard.press('Control+f'); await pg.wait_for_timeout(200)
            ck('rotate: keys inside the tool stay in the tool', await pg.evaluate("(()=>{const f=document.querySelector('.rfind');return !f||f.hidden||getComputedStyle(f).display==='none'})()"))
            # a native tool, then a frame tool, then native again
            await pg.click('#rToolBack'); await pg.wait_for_timeout(150)
            other = [i for i in re.findall(r"'([a-z0-9]+)'", JS.split('const APPTOOLS = [', 1)[1].split('];', 1)[0]) if i not in TOOLS]
            if other:                                            # while some tools still use frames: they open in a frame
                await pg.evaluate(f"__reader.openTool('{other[0]}')"); await pg.wait_for_timeout(1500)
                ck('a frame tool still opens in a frame', await pg.locator('iframe.rtoolf').count() == 1 and await pg.locator('.dmod').count() == 0)
                await pg.click('#rToolBack'); await pg.wait_for_timeout(150)
            await pg.evaluate("__reader.openTool('rotate')"); ok = await until(pg, READY)
            ck('then the native tool opens again', ok and await pg.locator('iframe.rtoolf').count() == 0)
        await ctx.close()

        # if the tool's code cannot run, the frame takes over
        ctx, pg = await start(br)
        await pg.evaluate("() => { window.DiliaMods = new Proxy({}, { get: () => () => { throw new Error('broken on purpose'); }, set: () => true }); }")
        await pg.evaluate(f"__reader.openTool('{TOOLS[0]}')"); await pg.wait_for_timeout(2500)
        ck('a tool that fails to start falls back to the frame', await pg.locator('iframe.rtoolf').count() == 1 and await pg.locator('.dmod').count() == 0)
        await ctx.close()
        # ?native=0 keeps the frames
        ctx, pg = await start(br, '?native=0')
        await pg.evaluate(f"__reader.openTool('{TOOLS[0]}')"); await pg.wait_for_timeout(1500)
        ck('?native=0 keeps the frame', await pg.locator('iframe.rtoolf').count() == 1)
        await ctx.close()
        # dark theme and phone
        ctx, pg = await start(br, dark=True)
        await pg.evaluate("document.documentElement.dataset.theme='dark'")
        await pg.evaluate(f"__reader.openTool('{TOOLS[0]}')"); await until(pg, READY)
        bg = await pg.evaluate("getComputedStyle(document.querySelector('.dmod-html')).backgroundColor")
        ck('dark theme: the tool area is dark', bg not in ('rgb(244, 245, 248)', 'rgb(255, 255, 255)'), bg)
        await ctx.close()
        ctx, pg = await start(br, vp={'width': 390, 'height': 780})
        await pg.evaluate(f"__reader.openTool('{TOOLS[0]}')"); ok = await until(pg, READY)
        w = await pg.evaluate("document.querySelector('.dmod-html').scrollWidth <= document.querySelector('.dmod-html').clientWidth + 1")
        ck('phone: the tool opens and nothing runs off the side', ok and w)
        await ctx.close()
        NODOC = {'img2pdf': 'jpg-to-pdf', 'scan': 'scan-to-pdf', 'html2pdf': 'html-to-pdf', 'ai2pdf': 'ai-to-pdf'}   # these start from other files, with no PDF open
        for t, slug in NODOC.items():
            c2 = await br.new_context(viewport={'width': 1366, 'height': 860}); q = await c2.new_page(); q.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
            await q.goto(B.replace('pdf-reader/', '') + slug + '/'); ok = await until(q, "!!document.querySelector('#rToolBody .dmod-html:not(.wait) #dropzone') && !document.querySelector('iframe.rtoolf')")
            ck(f'{t}: opens inside the workspace with its drop area, no PDF needed', ok)
            await c2.close()
        for t in [x for x in TOOLS if x not in NODOC]:           # every tool: the same result inside the workspace as in the frame
            n = await outcome(br, t, True); f = await outcome(br, t, False)
            ck(f'{t}: same result as the frame', n == f and n['opened'], f'native {n} frame {f}')
        await br.close()
    ck('no page errors', not errs, errs[:5])
    print('ALL PASS' if not fails else f'{len(fails)} FAILED')
    raise SystemExit(1 if fails else 0)

asyncio.run(main())
