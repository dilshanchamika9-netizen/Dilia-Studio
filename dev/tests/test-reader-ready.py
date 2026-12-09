"""Ready screen after Apply, and reopening applied edits as live items (Back to editing / Your changes).
Run with "frame" to run the same steps on the frame fallback instead of the tools inside the workspace (Stage B)."""
import asyncio, io, sys
from playwright.async_api import async_playwright
from pypdf import PdfReader
B = 'http://localhost:8766/pdf-reader/'
FX = 'dev/tests/fixtures/edit-cid-bold.pdf'
fails, errs, csp = [], [], []
NATIVE = 'frame' not in sys.argv[1:]   # tools inside the workspace (the default since Stage B); "frame" runs the same steps on the frame fallback
def ck(n, c, i=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f'  [{i}]'))
    if not c: fails.append(n)
async def tab_bytes(pg):
    return bytes(await pg.evaluate("__reader.T.file.arrayBuffer().then(b=>Array.from(new Uint8Array(b)))"))
def text_of(b): return ''.join(p.extract_text() or '' for p in PdfReader(io.BytesIO(b)).pages)
async def frame(pg):
    if NATIVE:                                    # the tool is part of the page itself
        for _ in range(240):
            if await pg.evaluate("!!document.querySelector('.dmod-html:not(.wait)')"): return pg
            await pg.wait_for_timeout(50)
        return pg
    for _ in range(60):
        for f in reversed(pg.frames):
            if '?app=1' in f.url and not f.is_detached():
                try:
                    if await f.evaluate("document.readyState") == 'complete': return f
                except Exception: pass
        await pg.wait_for_timeout(150)
async def add_text(pg, f, words, fx=.25, fy=.3):
    await f.click('.etools [data-t=text]')
    await f.locator('.epage').nth(0).evaluate("(e,fy)=>e.scrollIntoView({block:'start'})", fy); await pg.wait_for_timeout(200)
    bb = await f.locator('.epage').nth(0).bounding_box()
    await pg.mouse.click(bb['x'] + bb['width'] * fx, bb['y'] + bb['height'] * fy); await pg.keyboard.type(words); await pg.keyboard.press('Escape')
    await pg.wait_for_timeout(200)
async def run(vp, name):
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await br.new_context(viewport=vp, accept_downloads=True)
        await ctx.add_init_script("try { localStorage.setItem('dilia-native', '%s'); } catch (e) {}" % ('1' if NATIVE else '0'))   # tools inside the workspace, or with "frame" the frame fallback
        pg = await ctx.new_page()
        pg.on('console', lambda m: (csp.append(m.text) if ('Content Security' in m.text or 'Refused' in m.text) else None, errs.append(m.text) if m.type == 'error' and 'qpdf' not in m.text else None))
        pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
        await pg.goto(B); await pg.wait_for_timeout(500)
        await pg.set_input_files('#rpick', FX); await pg.wait_for_timeout(1500)
        orig = text_of(await tab_bytes(pg))
        # 1) edit + apply -> ready screen
        await pg.evaluate("__reader.openTool('edit')"); f = await frame(pg); await f.wait_for_selector('.epage'); await pg.wait_for_timeout(1200)
        await add_text(pg, f, 'First note 111')
        await pg.click('#rGo'); await pg.wait_for_timeout(2500)
        ck(f'{name}: ready screen shows', await pg.is_visible('.rready'))
        ck(f'{name}: heading', 'ready' in (await pg.inner_text('#rReadyH')).lower())
        big = await pg.inner_text('.rrbig')
        ck(f'{name}: website button is Download', 'Download' in big, big)
        ck(f'{name}: Save as and Print', await pg.locator('.rrsec').count() == 2)
        ck(f'{name}: Back to editing shown', await pg.is_visible('.rrback'))
        rows = await pg.locator('.rrch').all_inner_texts()
        ck(f'{name}: change list names the edit', any('First note 111' in r for r in rows), rows)
        ck(f'{name}: next tools shown', await pg.locator('.rrtile').count() >= 3)
        await pg.wait_for_timeout(800)
        fvi = await pg.evaluate("(()=>{const p=document.querySelector('.rrpages'),c=document.querySelector('.rrp canvas'),r=document.querySelector('.rready');return {boxes:document.querySelectorAll('.rrp').length, cw:c?c.getBoundingClientRect().width:0, pw:p.clientWidth, head:document.querySelector('.rrvh').getBoundingClientRect().top-r.getBoundingClientRect().top, hasEdit:false}})()")
        ck(f'{name}: final view has a box per page', fvi['boxes'] == await pg.evaluate('__reader.T.n'), fvi)
        ck(f'{name}: final view page fills the width (readable)', fvi['cw'] >= fvi['pw'] - 40 and fvi['cw'] > 300, fvi)
        ck(f'{name}: final view header visible at the top', 0 <= fvi['head'] < 160, fvi)
        await pg.click('.rrzb.in'); await pg.wait_for_timeout(700)
        zl = await pg.inner_text('.rrzl'); ck(f'{name}: zoom in shows a percent', zl.endswith('%') and int(zl[:-1]) > 0, zl)
        ck(f'{name}: zoomed page scrolls sideways inside the view', await pg.evaluate("(()=>{const p=document.querySelector('.rrpages');return p.scrollWidth>p.clientWidth})()"))
        await pg.click('.rrzb.fit'); await pg.wait_for_timeout(400); ck(f'{name}: fit width resets', await pg.inner_text('.rrzl') == 'Fit')
        sw = await pg.evaluate("(()=>{const r=document.querySelector('.rready');return [r.scrollWidth,r.clientWidth,getComputedStyle(r).overflowX, [...r.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>r.getBoundingClientRect().right+1).map(e=>e.className).slice(0,5)]})()")
        ck(f'{name}: nothing cut off at the right', not sw[3], sw)
        # download works
        async with pg.expect_download() as d: await pg.click('.rrbig')
        dl = await d.value; data = open(await dl.path(), 'rb').read()
        ck(f'{name}: download has the edit', 'First note 111' in text_of(data))
        bt = await pg.inner_text('.rrbig span'); ck(f'{name}: button confirms', 'Downloaded' in bt, bt)
        # 1b) website: ribbon/dock says Download; a changed file opens the final view first; a saved file downloads at once
        await pg.click('.rrx'); await pg.wait_for_timeout(300)
        ck(f'{name}: ribbon says Download', await pg.evaluate("document.querySelector('#rSave').getAttribute('aria-label')") == 'Download')
        if name == 'phone': ck(f'{name}: dock says Download', 'Download' in await pg.inner_text('.rdock .rdk.save'))
        await pg.evaluate("__reader.T.dirty = true")
        await (pg.click('.rdock .rdk.save') if name == 'phone' else pg.click('#rGo')); await pg.wait_for_timeout(1200)
        ck(f'{name}: changed file: Download opens the final view first', await pg.is_visible('.rready'))
        ck(f'{name}: reopened final view keeps the change list', await pg.locator('.rrch').count() == 1)
        async with pg.expect_download() as d: await pg.click('.rrbig')
        await d.value; await pg.click('.rrx'); await pg.wait_for_timeout(300)
        async with pg.expect_download() as d: await (pg.click('.rdock .rdk.save') if name == 'phone' else pg.click('#rGo'))
        await d.value; ck(f'{name}: saved file: Download goes straight to the file', await pg.locator('.rready').count() == 0)
        await pg.evaluate("__reader.T.dirty = true")
        if name == 'desktop':
            await pg.keyboard.press('Control+s'); await pg.wait_for_timeout(1200)
            ck(f'{name}: Ctrl S on a changed file opens the final view', await pg.is_visible('.rready'))
            await pg.keyboard.press('Control+='); await pg.wait_for_timeout(500)
            ck(f'{name}: Ctrl + zooms the final view', (await pg.inner_text('.rrzl')).endswith('%'))
            async with pg.expect_download() as d: await pg.keyboard.press('Control+s')
            await d.value; ck(f'{name}: Ctrl S again downloads', True)
        else:
            await pg.click('.rdock .rdk.save'); await pg.wait_for_timeout(1200)
        # 2) click the change -> editor reopens with the edit still a live item
        await pg.locator('.rrch').first.click(); f = await frame(pg); await f.wait_for_selector('.epage'); await pg.wait_for_timeout(1500)
        ck(f'{name}: ready screen closed', await pg.locator('.rready').count() == 0)
        live = await f.evaluate("[...document.querySelectorAll('.obj')].map(o=>o.textContent).join('|')")
        ck(f'{name}: edit is live again', 'First note 111' in live, live)
        ck(f'{name}: it is selected', await f.locator('.obj.sel').count() == 1)
        # 3) change it, add another, apply: old text gone, no duplicate
        o = f.locator('.obj.sel'); await o.dblclick(); await pg.keyboard.press('Control+a'); await pg.keyboard.type('Second note 222'); await pg.keyboard.press('Escape')
        await add_text(pg, f, 'Third note 333', .6, .36)
        await pg.click('#rGo'); await pg.wait_for_timeout(2500)
        t = text_of(await tab_bytes(pg))
        ck(f'{name}: changed text saved', 'Second note 222' in t, t[-200:])
        ck(f'{name}: old text gone', 'First note 111' not in t)
        ck(f'{name}: new item saved', 'Third note 333' in t)
        ck(f'{name}: original text kept', orig.split()[0] in t)
        ck(f'{name}: no duplicate', t.count('Third note 333') == 1 and t.count('Second note 222') == 1)
        ck(f'{name}: list now 2 changes', await pg.locator('.rrch').count() == 2, await pg.locator('.rrch').all_inner_texts())
        # 4) Back to editing then Esc closes ready screen
        await pg.click('.rrback'); f = await frame(pg); await f.wait_for_selector('.epage'); await pg.wait_for_timeout(1200)
        n = await f.evaluate("document.querySelectorAll('.obj').length")
        ck(f'{name}: back to editing keeps both items', n == 2, n)
        await pg.click('#rGo'); await pg.wait_for_timeout(2500)
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
        ck(f'{name}: Esc closes ready screen', await pg.locator('.rready').count() == 0)
        # 5) a non-editor tool: ready screen without change list or Back
        await pg.evaluate("__reader.openTool('number')"); f = await frame(pg); await f.wait_for_selector('#go:not([disabled])', state='attached', timeout=20000)
        await pg.wait_for_timeout(800); await pg.click('#rGo'); await pg.wait_for_timeout(2500)
        ck(f'{name}: page numbers show ready screen', await pg.is_visible('.rready'))
        ck(f'{name}: page numbers: no change list', await pg.locator('.rrch').count() == 0)
        # 6) after page numbers the old edit session is stale (file changed): editor opens fresh
        await pg.keyboard.press('Escape')
        await pg.evaluate("__reader.openTool('edit')"); f = await frame(pg); await f.wait_for_selector('.epage'); await pg.wait_for_timeout(1200)
        ck(f'{name}: stale session not reused', await f.evaluate("document.querySelectorAll('.obj').length") == 0)
        await br.close()
async def main():
    await run({'width': 1366, 'height': 860}, 'desktop')
    await run({'width': 390, 'height': 844}, 'phone')
    ck('no page errors', not errs, errs[:5]); ck('no CSP errors', not csp, csp[:3])
    print('FAILED:', fails) if fails else print('ALL PASS')
    sys.exit(1 if fails else 0)
asyncio.run(main())
