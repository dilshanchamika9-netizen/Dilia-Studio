# Reader batch 2 (friend feedback 3 Dec 2026): drag to reorder tabs, attach a file to a PDF, search highlight covers the whole word.
# Needs the test server (dev/tests/serve.py) on :8766.
import asyncio, os, sys, io, tempfile
from playwright.async_api import async_playwright
from pypdf import PdfReader
B = 'http://localhost:8766/pdf-reader/'
FX = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures')
fails, errs = [], []
def ck(name, cond, info=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else f'  [{info}]'))
    if not cond: fails.append(name)
async def until(pg, js, timeout=15000):
    t = 0
    while t < timeout:
        try:
            if await pg.evaluate(js): return True
        except Exception: pass
        await pg.wait_for_timeout(100); t += 100
    raise TimeoutError('timed out: ' + js[:80])
NAMES = "[...document.querySelectorAll('.rtab .rtn')].map(x => x.textContent.replace('• ', ''))"
ORDER = "__reader.tabs.map(t => t.name.replace('.pdf', ''))"

async def main():
    tmp = tempfile.mkdtemp(); note = os.path.join(tmp, 'notes.txt'); open(note, 'w').write('hello attachment')
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await br.new_context(viewport={'width': 1400, 'height': 900}, accept_downloads=True)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
        await pg.goto(B); await pg.wait_for_timeout(600)
        for i, f in enumerate(['edge.pdf', 'ann.pdf', 'form.pdf']):
            await pg.set_input_files('#rpick', os.path.join(FX, f)); await until(pg, f'__reader.tabs.length === {i + 1}'); await pg.wait_for_timeout(300)
        ck('three tabs open in the order they were opened', await pg.evaluate(NAMES) == ['edge', 'ann', 'form'])

        # drag the first tab onto the right half of the second
        tabs = pg.locator('.rtab'); b = await tabs.nth(1).bounding_box()
        await tabs.nth(0).drag_to(tabs.nth(1), target_position={'x': b['width'] - 8, 'y': b['height'] / 2}); await pg.wait_for_timeout(300)
        ck('dragging a tab onto the right half of another puts it after', await pg.evaluate(NAMES) == ['ann', 'edge', 'form'], await pg.evaluate(NAMES))
        ck('the document list follows the tab strip', await pg.evaluate(ORDER) == ['ann', 'edge', 'form'], await pg.evaluate(ORDER))
        ck('the active document did not change', await pg.evaluate('__reader.T.name') == 'form.pdf')
        b = await pg.locator('.rtab').nth(0).bounding_box()
        await pg.locator('.rtab').nth(2).drag_to(pg.locator('.rtab').nth(0), target_position={'x': 6, 'y': b['height'] / 2}); await pg.wait_for_timeout(300)
        ck('dragging onto the left half puts it before', await pg.evaluate(NAMES) == ['form', 'ann', 'edge'], await pg.evaluate(NAMES))
        # keyboard
        await pg.locator('.rtab').nth(0).focus(); await pg.keyboard.press('Alt+ArrowRight'); await pg.wait_for_timeout(150)
        ck('Alt+Right moves the focused tab one place right', await pg.evaluate(NAMES) == ['ann', 'form', 'edge'] and await pg.evaluate(ORDER) == ['ann', 'form', 'edge'], await pg.evaluate(NAMES))
        await pg.keyboard.press('Alt+ArrowLeft'); await pg.wait_for_timeout(150)
        ck('Alt+Left moves it back', await pg.evaluate(NAMES) == ['form', 'ann', 'edge'])
        await pg.keyboard.press('Alt+ArrowLeft'); await pg.wait_for_timeout(100)
        ck('the first tab cannot move further left', await pg.evaluate(NAMES) == ['form', 'ann', 'edge'])
        # a new tab from an empty New tab lands at its own place after reordering
        await pg.click('#rNewTab'); await pg.wait_for_timeout(150)
        await pg.set_input_files('#rpick', os.path.join(FX, 'locked.pdf')) if False else None
        await pg.locator('.rtab.blank .rtx').click(); await pg.wait_for_timeout(150)

        # closing a tab after reordering closes the right document
        await pg.locator('.rtab').nth(1).locator('.rtx').click(); await pg.wait_for_timeout(300)
        ck('closing the middle tab closes that document', await pg.evaluate(NAMES) == ['form', 'edge'] and await pg.evaluate(ORDER) == ['form', 'edge'], await pg.evaluate(ORDER))
        await pg.locator('.rtab').nth(1).click(); await pg.wait_for_timeout(500)

        # ---- attach a file
        await pg.click('.rsn[data-p="files"]'); await pg.wait_for_timeout(300)
        ck('Attachments panel has an Attach button even with no attachments', await pg.is_visible('.rattach'))
        async with pg.expect_file_chooser() as fc: await pg.click('.rattach')
        await (await fc.value).set_files(note); await until(pg, '__reader.T && __reader.T.dirty && document.querySelector(".rfn")'); await pg.wait_for_timeout(400)
        ck('the attached file is listed in the panel', 'notes.txt' in await pg.inner_text('.rfl'))
        ck('the document shows as changed (to save)', await pg.evaluate('__reader.T.dirty'))
        data = bytes(await pg.evaluate("__reader.T.file.arrayBuffer().then(b => Array.from(new Uint8Array(b)))"))
        att = PdfReader(io.BytesIO(data)).attachments
        ck('the PDF really carries the file with its content', att.get('notes.txt') == [b'hello attachment'], list(att))
        ck('the PDF still has its pages', len(PdfReader(io.BytesIO(data)).pages) == await pg.evaluate('__reader.T.n'))
        async with pg.expect_file_chooser() as fc: await pg.click('.rattach')
        await (await fc.value).set_files(note); await pg.wait_for_timeout(1500)
        data = bytes(await pg.evaluate("__reader.T.file.arrayBuffer().then(b => Array.from(new Uint8Array(b)))"))
        names = sorted(PdfReader(io.BytesIO(data)).attachments)
        ck('same name again is kept as a second file', names == ['notes (2).txt', 'notes.txt'], names)
        await pg.keyboard.press('Control+z'); await pg.wait_for_timeout(1500)
        data = bytes(await pg.evaluate("__reader.T.file.arrayBuffer().then(b => Array.from(new Uint8Array(b)))"))
        ck('Ctrl+Z takes the last attachment out again', sorted(PdfReader(io.BytesIO(data)).attachments) == ['notes.txt'])
        async with pg.expect_file_chooser() as fc: await pg.click('.rattach')
        big = os.path.join(tmp, 'big.bin'); open(big, 'wb').truncate(51 * 1048576); await (await fc.value).set_files(big); await pg.wait_for_timeout(800)
        data = bytes(await pg.evaluate("__reader.T.file.arrayBuffer().then(b => Array.from(new Uint8Array(b)))"))
        ck('a file over 50 MB is refused', 'big.bin' not in PdfReader(io.BytesIO(data)).attachments)

        # ---- search highlight covers the whole word
        await pg.locator('.rtab').nth(0).click(); await pg.wait_for_timeout(300)
        await pg.locator('.rtab').nth(1).click(); await pg.wait_for_timeout(300)   # edge.pdf (copied back): has long Helvetica lines
        await pg.evaluate("__reader.goTo(1)"); await until(pg, 'document.querySelectorAll(".rdoc:not([hidden]) .rp[data-n=\\"1\\"] .textLayer span").length > 5'); await pg.wait_for_timeout(500)
        await pg.keyboard.press('Control+f'); await pg.fill('#rq', 'quantity'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(1500)
        res = await pg.evaluate("""(() => {
          const out = [];
          for (const h of document.querySelectorAll('.rdoc:not([hidden]) .rp[data-n="1"] .rhl i')) {
            const hr = h.getBoundingClientRect();
            out.push([hr.left, hr.right, hr.top, hr.bottom]);
          }
          const tl = document.querySelector('.rdoc:not([hidden]) .rp[data-n="1"] .textLayer'); const words = [];
          for (const sp of tl.querySelectorAll('span')) {
            const tx = sp.firstChild; if (!tx || tx.nodeType !== 3) continue; let i = -1;
            while ((i = tx.data.indexOf('quantity', i + 1)) >= 0) { const r = document.createRange(); r.setStart(tx, i); r.setEnd(tx, i + 8); const b = r.getBoundingClientRect(); words.push([b.left, b.right, b.top, b.bottom]); }
          }
          return { hl: out, words };
        })()""")
        ck('search found the word on the page', len(res['hl']) >= 6 and len(res['words']) >= 6, (len(res['hl']), len(res['words'])))
        res['hl'].sort(key=lambda r: r[2]); res['words'].sort(key=lambda r: r[2])
        worst = max(max(abs(a[0] - w[0]), abs(a[1] - w[1])) for a, w in zip(res['hl'], res['words']))
        ck('every highlight starts and ends where the word does (within 1.5 px)', worst < 1.5, worst)
        ck('no page errors', not errs, errs[:3])
        await br.close()
    print('\nFAILED: ' + ', '.join(fails) if fails else '\nall passed'); sys.exit(1 if fails else 0)
asyncio.run(main())
