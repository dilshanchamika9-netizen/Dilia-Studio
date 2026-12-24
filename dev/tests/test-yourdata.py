"""Your data page: lists what is kept and the erase button removes every dilia- key, database and cache. Pulse shows a stale notice when old."""
import asyncio
from playwright.async_api import async_playwright
B = 'http://localhost:8766/'
fails, errs = [], []
def ck(n, c, i=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f'  [{i}]'))
    if not c: fails.append(n)
async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await (await br.new_context(viewport={'width': 1200, 'height': 900})).new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(B + 'privacy/'); 
        ck('privacy page links to Your data', await pg.locator('a[href="../your-data/"]').count() >= 1)
        await pg.evaluate("()=>{localStorage.setItem('dilia-theme','dark');localStorage.setItem('dilia-docs-v1','[1]');localStorage.setItem('other','keep');new Promise(r=>{const q=indexedDB.open('dilia-reader',1);q.onsuccess=()=>{q.result.close();r()};q.onerror=()=>r()})}")
        await pg.goto(B + 'your-data/'); await pg.wait_for_timeout(600)
        t = await pg.inner_text('#yd-list'); ck('lists saved settings', '2 saved settings' in t, t)
        await pg.click('#yd-erase'); await pg.wait_for_timeout(1200)
        left = await pg.evaluate("()=>({k:Object.keys(localStorage).filter(k=>k.startsWith('dilia-')).length,o:localStorage.getItem('other')})")
        ck('all dilia- keys erased, other keys untouched', left['k'] == 0 and left['o'] == 'keep', left)
        ck('status says done', 'erased' in (await pg.inner_text('#yd-status')))
        # Pulse stale notice: tested against a fixed clock relative to the newest story, so it does not depend on today's date
        await pg.goto(B + 'news/'); await pg.wait_for_timeout(300)
        newest = await pg.evaluate("()=>document.querySelector('.plive').dataset.d")
        for label, hours, stale in (('fresh (1 day old)', 24, False), ('one quiet run (4 days old)', 96, False), ('stale (5 days old)', 120, True)):
            await pg.add_init_script("(()=>{const t=Date.parse('%sT12:00:00Z')+%d*3600000;Date.now=()=>t;})()" % (newest, hours))
            await pg.goto(B + 'news/'); await pg.wait_for_timeout(500)
            txt = await pg.inner_text('.plive'); n = await pg.locator('.pstale').count()
            if stale: ck('Pulse %s: stale notice shown and LAST UPDATE label' % label, n == 1 and 'LAST UPDATE' in txt, txt)
            else: ck('Pulse %s: no stale notice and LATEST label' % label, n == 0 and 'LATEST' in txt, txt)
        await pg.goto(B + 'privacy/'); await pg.keyboard.press('Tab')
        ck('first Tab offers Skip to content', (await pg.evaluate("document.activeElement.textContent")) == 'Skip to content')
        await pg.keyboard.press('Enter'); await pg.wait_for_timeout(200)
        ck('Enter moves focus into the page content', await pg.evaluate("document.activeElement.tagName") == 'MAIN')
        ck('no page errors', not errs, errs)
        await br.close()
asyncio.run(main()); print('ALL PASS' if not fails else 'FAILED: ' + ', '.join(fails)); raise SystemExit(1 if fails else 0)
