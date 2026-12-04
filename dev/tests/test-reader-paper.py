"""Print paper defaults to A4 (Letter only where Letter is the local paper, by time zone), an old Letter setting the person never
chose moves to A4 once, a size the person picks is kept, and the current page size is always shown in the bottom bar."""
import asyncio, sys
from playwright.async_api import async_playwright
B = 'http://localhost:8766/pdf-reader/'
FX = 'dev/tests/fixtures/invoice-table.pdf'
DESK = "window.diliaDesktop={open:async()=>{},write:async()=>true,saveAs:async()=>null,onOpen(){},dropped(){},forget:async()=>{},reopen:async()=>false,printers:async()=>[{name:'p1',label:'Office printer',def:true}],print:async()=>true}"
fails, errs = [], []
def ck(n, c, i=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f'  [{i}]'))
    if not c: fails.append(n)
async def paper(br, tz, lang, init='', desk=False):
    ctx = await br.new_context(timezone_id=tz, locale=lang, viewport={'width': 1366, 'height': 900}); pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    if desk: await pg.add_init_script(DESK)
    if init: await pg.add_init_script(init)
    await pg.goto(B); await pg.wait_for_timeout(400)
    await pg.set_input_files('#rpick', FX); await pg.wait_for_timeout(1200)
    await pg.keyboard.press('Control+p'); await pg.wait_for_timeout(1500)
    v = await pg.evaluate("(document.querySelector('select[name=paper]')||{}).value")
    return pg, ctx, v
async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg, ctx, v = await paper(br, 'Asia/Dubai', 'en-US', desk=True); ck('Windows app in Dubai with English (US): A4', v == 'a4', v)
        ck('paper choice is at the top, next to the printer', await pg.evaluate("(()=>{const f=document.querySelector('.rpset .rfs');return !!f && !!f.querySelector('select[name=paper]') && !!f.querySelector('select[name=printer]')})()"))
        b = await pg.evaluate("[...document.querySelectorAll('.rpd .rdb .btn')].filter(x=>x.offsetParent).map(x=>Math.round(x.getBoundingClientRect().height))")
        ck('dialog buttons are one height', len(set(b)) == 1, b)
        tops = await pg.evaluate("[...document.querySelectorAll('.rpd .rdb .btn')].filter(x=>x.offsetParent).map(x=>Math.round(x.getBoundingClientRect().top))")
        ck('dialog buttons line up', len(set(tops)) == 1, tops)
        await ctx.close()
        pg, ctx, v = await paper(br, 'Asia/Dubai', 'en-US'); ck('website in Dubai: A4', v == 'a4', v)
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(200)
        chip = await pg.inner_text('.rpsz')
        ck('page size shown in the bottom bar', chip.startswith('A4') and '210 × 297 mm' in chip, chip)
        await ctx.close()
        pg, ctx, v = await paper(br, 'America/New_York', 'en-US'); ck('New York, English (US): Letter', v == 'letter', v); await ctx.close()
        pg, ctx, v = await paper(br, 'Europe/London', 'en-GB'); ck('London: A4', v == 'a4', v); await ctx.close()
        old = "localStorage.setItem('dilia-print', JSON.stringify({paper:'letter', size:'fit'}))"
        pg, ctx, v = await paper(br, 'Asia/Dubai', 'en-US', init=old, desk=True); ck('an old Letter setting the person never chose moves to A4', v == 'a4', v); await ctx.close()
        picked = "localStorage.setItem('dilia-print', JSON.stringify({paper:'legal', paperPicked:true}))"
        pg, ctx, v = await paper(br, 'Asia/Dubai', 'en-US', init=picked, desk=True); ck('a size the person picked is kept', v == 'legal', v); await ctx.close()
        await br.close()
    ck('no page errors', not errs, errs[:3])
    print('FAILED:', fails) if fails else print('ALL PASS')
    sys.exit(1 if fails else 0)
asyncio.run(main())
