"""Closing PDFs: the open tool closes with its PDF, and the empty screen keeps the workspace look (top bar, rail, 'Open a PDF'),
never the old landing page with its ribbon. Closing one of two PDFs keeps the other. Laptop and phone."""
import asyncio, pathlib
from playwright.async_api import async_playwright
B = 'http://localhost:8766/'; FX = pathlib.Path(__file__).resolve().parent / 'fixtures'
fails, errs = [], []
def ck(n, c, i=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f'  [{i}]'))
    if not c: fails.append(n)

STATE = """()=>({state:document.querySelector('[data-state]')?.dataset.state,tooling:!!document.querySelector('.tooling'),
 focus:!!document.querySelector('.rd.focus'),
 back:[...document.querySelectorAll('button')].some(b=>b.offsetParent&&b.innerText.includes('Back to document')),
 ribbon:!!document.querySelector('.rdk1')&&document.querySelector('.rdk1').offsetParent!==null,
 h1:(document.querySelector('#rstart h1')||{}).textContent,hs:document.documentElement.scrollWidth>innerWidth+1})"""

async def run(br, vp):
    m = vp[0] < 500
    ctx = await br.new_context(viewport={'width': vp[0], 'height': vp[1]}, is_mobile=m, has_touch=m)
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    tag = f'[{vp[0]}] '
    # direct visit, no PDF: the tool page opens in the editor layout (rail and slim top bar), start screen keeps the tool's words
    await pg.goto(B + 'edit-pdf/'); await pg.wait_for_timeout(1200)
    s = await pg.evaluate(STATE); ck(tag + 'direct visit opens the editor layout with the tool start screen', s['state'] == 'start' and s['focus'] and s['h1'] == 'Edit text', s)
    # open, tool open (Edit), close the only PDF
    await pg.set_input_files('input[type=file]', str(FX / 'ten.pdf')); await pg.wait_for_selector("[data-state=doc]", timeout=20000); await pg.wait_for_timeout(2500)
    await pg.click("button[aria-label^='Close ten']", force=True); await pg.wait_for_timeout(1200)
    s = await pg.evaluate(STATE)
    ck(tag + 'last PDF closed: start screen, tool closed, no Back button', s['state'] == 'start' and not s['tooling'] and not s['back'], s)
    ck(tag + 'empty screen is the workspace look', s['focus'] and s['h1'] == 'Open a PDF' and not s['hs'], s)
    # open again after closing
    await pg.set_input_files('input[type=file]', str(FX / 'ten.pdf')); await pg.wait_for_selector("[data-state=doc]", timeout=20000); await pg.wait_for_timeout(2000)
    s = await pg.evaluate(STATE); ck(tag + 'a new PDF opens again', s['state'] == 'doc', s)
    # two PDFs: close one, the other stays
    await pg.set_input_files('input[type=file]', str(FX / 'form.pdf')); await pg.wait_for_timeout(3500)
    n = await pg.evaluate("window.__reader.tabs.length"); ck(tag + 'two PDFs open', n == 2, n)
    await pg.evaluate("window.__reader.tabs[1].tabEl.querySelector('.rtx').click()"); await pg.wait_for_timeout(1500)
    s = await pg.evaluate(STATE); n = await pg.evaluate("window.__reader.tabs.length")
    ck(tag + 'closing one keeps the other open', n == 1 and s['state'] == 'doc', (n, s))
    await ctx.close()

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for vp in [(1366, 768), (390, 844)]: await run(br, vp)
        await br.close()
    ck('no page errors', not errs, errs[:3])
    print('FAILED: ' + ', '.join(fails) if fails else 'ALL PASS'); raise SystemExit(1 if fails else 0)
asyncio.run(main())
