"""Installed Dilia PDF app, no internet: all 53 tools open from the offline copy (no failed request), and a tool really runs (Grayscale, Compress)."""
import asyncio, pathlib
from playwright.async_api import async_playwright
B = 'http://localhost:8766/'; FX = pathlib.Path(__file__).resolve().parent / 'fixtures'
fails = []
def ck(n, c, i=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f'  [{i}]'))
    if not c: fails.append(n)

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await br.new_context(viewport={'width': 1366, 'height': 768}); pg = await ctx.new_page()
        await pg.goto(B + 'pdf-reader/'); await pg.evaluate('navigator.serviceWorker.ready.then(()=>1)'); await pg.wait_for_timeout(5000)
        await pg.reload(); await pg.wait_for_timeout(1500)
        ck('offline worker controls the page', await pg.evaluate('!!navigator.serviceWorker.controller'))
        await ctx.set_offline(True)
        failed = []
        pg.on('requestfailed', lambda r: None if 'ERR_ABORTED' in (r.failure or '') else failed.append(r.url.replace(B, '')))   # aborted = this test closed the tool while a slow machine was still loading it; no connection gives another error
        pg.on('response', lambda r: failed.append(f'{r.status} ' + r.url.replace(B, '')) if r.status >= 400 else None)
        await pg.reload(); await pg.wait_for_timeout(2000)
        await pg.set_input_files('input[type=file]', str(FX / 'ten.pdf')); await pg.wait_for_selector('[data-state=doc]', timeout=20000); await pg.wait_for_timeout(1500)
        ids = await pg.evaluate('window.__reader.appTools()'); ck('53 tools listed', len(ids) == 53, len(ids))
        bad = {}
        for i in ids:
            failed.clear()
            await pg.evaluate(f"window.__reader.openTool('{i}')"); await pg.wait_for_timeout(1800)
            if failed: bad[i] = sorted(set(failed))[:3]
            await pg.evaluate("document.querySelector('#rToolBack')&&document.querySelector('#rToolBack').click()"); await pg.wait_for_timeout(200)
        ck('every tool opens offline with no failed request', not bad, bad)
        for tid in ('compress', 'grayscale'):
            await pg.evaluate(f"window.__reader.openTool('{tid}')"); await pg.wait_for_timeout(2500)
            await pg.click('#rGo', force=True); await pg.wait_for_timeout(4000)
            ok = await pg.evaluate("document.body.innerText.includes('is ready')")
            if not ok: await pg.wait_for_timeout(5000); ok = await pg.evaluate("document.body.innerText.includes('is ready')")
            ck(f'{tid} runs offline and gives the result', ok, await pg.evaluate("document.body.innerText.slice(0,200)"))
            await pg.evaluate("[...document.querySelectorAll('button')].find(b=>b.offsetParent&&/^Close$/.test(b.innerText.trim()))?.click()"); await pg.wait_for_timeout(500)
        await br.close()
    print('FAILED: ' + ', '.join(fails) if fails else 'ALL PASS'); raise SystemExit(1 if fails else 0)
asyncio.run(main())
