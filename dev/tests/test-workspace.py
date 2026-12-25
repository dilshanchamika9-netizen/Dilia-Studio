"""One PDF workspace: every PDF tool address opens the workspace with that tool ready; tools open inside it with the
tabs and ribbon still in reach; several files go to merge; tool screens live at /<slug>/app/ (noindex)."""
import asyncio, re, sys, pathlib
from playwright.async_api import async_playwright
import sys as _sys, pathlib as _pl
_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent)); from nativeframe import native_frame
NATIVE = 'frame' not in _sys.argv[1:]   # tools inside the workspace (the default since Stage B); "frame" runs the same steps on the frame fallback
B = 'http://localhost:8766/'; R = pathlib.Path(__file__).resolve().parents[2]
FX = 'dev/tests/fixtures/invoice-table.pdf'; FX2 = 'dev/tests/fixtures/ten.pdf'
fails, errs = [], []
def ck(n, c, i=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f'  [{i}]'))
    if not c: fails.append(n)
JS = (R / 'assets' / 'reader.js').read_text()
IDS = re.findall(r"'([a-z0-9]+)'", JS.split('const APPTOOLS = [', 1)[1].split('];', 1)[0])
TJS = (R / 'assets' / 'tools.js').read_text(); SL = dict(re.findall(r"id: '([^']+)', slug: '([^']+)'", TJS))
async def frame(pg):
    if NATIVE: return await native_frame(pg)
    for _ in range(80):
        for f in reversed(pg.frames):
            if '?app=1' in f.url and not f.is_detached():
                try:
                    if await f.evaluate("document.readyState") == 'complete': return f
                except Exception: pass
        await pg.wait_for_timeout(150)
async def main():
    # static: every address is a workspace page with its own words; every tool screen is noindex
    sc = (R / 'scan-to-pdf' / 'index.html').read_text(); ck('scan-to-pdf: Dilia Scan has its own page, not the workspace', 'id="scCam"' in sc and 'data-tool=' not in sc and '<h1>Scan to PDF</h1>' in sc and 'href="https://getdilia.com/scan-to-pdf/"' in sc)
    PAGES = [i for i in IDS if i != 'scan']; ck('every other tool opens in the workspace', len(PAGES) == len(IDS) - 1)
    for i in PAGES:
        s = (R / SL[i] / 'index.html').read_text(); a = (R / SL[i] / 'app' / 'index.html').read_text()
        ck(f'{SL[i]}: workspace page', f'data-tool="{i}"' in s and '<h1>' in s and f'href="https://getdilia.com/{SL[i]}/"' in s and 'rwsabout' in s and 'manifest.webmanifest' not in s)
        ck(f'{SL[i]}: tool screen is noindex, no canonical', 'content="noindex"' in a and 'rel="canonical"' not in a and '"../../assets/' in a)
    sm = ''.join(p.read_text() for p in R.glob('sitemap*.xml'))
    ck('sitemap has no /app/ pages', '/app/' not in sm)
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await br.new_context(viewport={'width': 1366, 'height': 860}); pg = await ctx.new_page()
        await ctx.add_init_script("try { localStorage.setItem('dilia-native', '%s'); } catch (e) {}" % ('1' if NATIVE else '0'))   # tools inside the workspace, or with "frame" the frame fallback
        pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        for i in PAGES:                     # every address loads, shows its tool highlighted, no errors
            await pg.goto(B + SL[i] + '/'); await pg.wait_for_timeout(250)
            ok = await pg.evaluate(f"(()=>{{const b=[...document.querySelectorAll('.rdeck .rdt.wsf, .rrail .rdt.wsf')].filter(x=>x.offsetParent);return b.length>0&&b.every(x=>x.dataset.tool==='{i}')}})()")
            ck(f'{SL[i]}: tool highlighted in the rail', ok)
        # edit: open a file -> editor opens inside the workspace with tabs and ribbon visible
        await pg.goto(B + 'edit-pdf/'); await pg.wait_for_timeout(400)
        await pg.set_input_files('#rpick', FX); f = await frame(pg); await pg.wait_for_timeout(1500)
        ck('edit-pdf: file opens the editor at once', f is not None and '/edit-pdf/app/?app=1' in f.url)
        ck('edit-pdf: tool rail, tabs and Apply stay visible in the tool', await pg.is_visible('.rrail') and await pg.is_visible('#rGo') and await pg.is_visible('#rtabs') and await pg.is_visible('.rtool'))
        ck('edit-pdf: bottom bar hidden while a tool is open', not await pg.is_visible('.rstat'))
        # switching tool: no change made -> switches at once; with a change -> asks first
        await pg.click('.rrail .rdt[data-tool=compress]'); await pg.wait_for_timeout(800)
        ck('no change made: switching tool does not ask', not await pg.is_visible('#rdlg') and '/compress-pdf/app/' in (await frame(pg)).url)
        await pg.click('.rrail .rdt[data-tool=edit]'); await pg.wait_for_timeout(2500)
        await (await frame(pg)).evaluate("document.getElementById('go').disabled = false")
        await pg.click('.rrail .rdt[data-tool=rotate]'); await pg.wait_for_timeout(300)
        ck('switching tool asks before leaving', await pg.is_visible('#rdlg') and 'Leave' in await pg.inner_text('#rdlg'))
        await pg.click('#rdlg button[value=no]'); await pg.wait_for_timeout(200)
        ck('Stay keeps the editor', '/edit-pdf/app/' in (await frame(pg)).url)
        await pg.click('.rrail .rdt[data-tool=rotate]'); await pg.click('#rdlg button[value=ok]'); await pg.wait_for_timeout(800)
        ck('Leave opens the other tool', '/rotate-pdf/app/' in (await frame(pg)).url)
        # merge: two files -> merge gets both
        await pg.evaluate("sessionStorage.clear()")          # a fresh browser tab: the earlier test document is not brought back
        await pg.goto(B + 'merge-pdf/'); await pg.wait_for_timeout(400)
        await pg.set_input_files('#rpick', [FX, FX2]); f = await frame(pg); await pg.wait_for_timeout(2500)
        n = await f.evaluate("document.getElementById('sFiles').textContent.trim()") if f else 0
        ck('merge-pdf: both files reach merge', n == '2', n)
        # a tool with no file open: clicking it opens the picker and then that tool
        await pg.evaluate("sessionStorage.clear()")
        await pg.goto(B + 'pdf-reader/'); await pg.wait_for_timeout(300); await pg.evaluate('window.showOpenFilePicker = undefined')
        async with pg.expect_file_chooser() as fc: await pg.click('.rrail .rdt[data-tool=protect]')
        await (await fc.value).set_files(FX); f = await frame(pg); await pg.wait_for_timeout(800)
        ck('reader: tool before a file opens the picker, then the tool', f is not None and '/protect-pdf/app/' in f.url)
        # a PDF dropped on Home: the hand-off opens it in the workspace with the tool ready
        await pg.goto(B + 'edit-pdf/'); await pg.wait_for_timeout(300)
        await pg.evaluate("async()=>{const b=await (await fetch('/dev/tests/fixtures/invoice-table.pdf')).arrayBuffer();await DiliaHandoff.put([new File([b],'handed.pdf',{type:'application/pdf'})]);}")
        await pg.goto(B + 'compress-pdf/'); f = await frame(pg); await pg.wait_for_timeout(500)
        ck('home hand-off: dropped PDF opens Compress', f is not None and '/compress-pdf/app/' in f.url and 'handed' in await pg.inner_text('#rtabs'))
        # Home: Choose file with a PDF -> straight into the PDF workspace with the file open (no chooser in between)
        await pg.goto(B); await pg.wait_for_timeout(400)
        await pg.set_input_files('#pl-file', FX); await pg.wait_for_timeout(2500)
        ck('home: a chosen PDF opens in the PDF workspace at once', '/edit-pdf/' in pg.url and 'Edit text' in await pg.inner_text('.rtback') and 'invoice-table' in await pg.inner_text('#rtabs'))
        # private windows that refuse files in IndexedDB: the Cache route still carries the file
        await pg.goto(B); await pg.wait_for_timeout(400)
        await pg.evaluate("() => { indexedDB.open = () => { throw new Error('blocked in private mode'); }; }")
        await pg.set_input_files('#pl-file', FX2); await pg.wait_for_timeout(2500)
        ck('home: hand-off works when IndexedDB is blocked', '/edit-pdf/' in pg.url and 'ten' in await pg.inner_text('#rtabs'))
        # refresh: the open PDF comes back in this tab; closed PDFs do not; another tab (new session) starts empty
        await pg.evaluate("sessionStorage.clear()"); await pg.goto(B + 'edit-pdf/'); await pg.wait_for_timeout(300)
        await pg.set_input_files('input[type=file]', FX); await pg.wait_for_timeout(2500)
        await pg.reload(); await pg.wait_for_timeout(2500)
        ck('refresh: the open PDF comes back', 'invoice-table' in await pg.inner_text('#rtabs') and await pg.evaluate("document.querySelector('.rd').dataset.state") == 'doc')
        await pg.evaluate("sessionStorage.removeItem('dilia-sid')"); await pg.reload(); await pg.wait_for_timeout(1500)
        ck('refresh: a new browser tab does not get the PDF', await pg.evaluate("document.querySelector('.rd').dataset.state") == 'start')
        await pg.set_input_files('input[type=file]', FX); await pg.wait_for_timeout(2500)
        await pg.click('#rtabs .rtx'); await pg.wait_for_timeout(800)
        await pg.reload(); await pg.wait_for_timeout(1500)
        ck('refresh: a PDF closed on purpose stays closed', await pg.evaluate("document.querySelector('.rd').dataset.state") == 'start')
        # phone: the address shows its tool, dock present
        pctx = await br.new_context(viewport={'width': 390, 'height': 844})
        await pctx.add_init_script("try { localStorage.setItem('dilia-native', '0'); } catch (e) {}")   # this suite tests the frame path; test-native.py covers tools inside the workspace
        ph = await pctx.new_page()
        await ph.goto(B + 'sign-pdf/'); await ph.wait_for_timeout(300)
        ck('phone: heading and open button visible', await ph.is_visible('.rhero h1') and await ph.is_visible('#rStartOpen'))
        await ph.set_input_files('#rpick', FX); f = await frame(ph); ck('phone: file opens Sign', f is not None and '/sign-pdf/app/' in f.url)
        await br.close()
    ck('no page errors', not errs, errs[:5])
    print('FAILED:', fails) if fails else print('ALL PASS')
    sys.exit(1 if fails else 0)
asyncio.run(main())
