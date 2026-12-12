# Reader batch 1 (friend feedback 3 Dec 2026): Menu button, empty New tab, close cross on the left panels, visible Save as, PDF to Word in the app.
# Needs the test server (dev/tests/serve.py) on :8766.
import asyncio, os, sys
from playwright.async_api import async_playwright
import sys as _sys, pathlib as _pl
_sys.path.insert(0, str(_pl.Path(__file__).resolve().parent)); from nativeframe import native_frame
NATIVE = 'frame' not in _sys.argv[1:]   # tools inside the workspace (the default since Stage B); "frame" runs the same steps on the frame fallback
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

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await br.new_context(viewport={'width': 1400, 'height': 900}, accept_downloads=True)
        await ctx.add_init_script("try { localStorage.setItem('dilia-native', '%s'); } catch (e) {}" % ('1' if NATIVE else '0'))   # tools inside the workspace, or with "frame" the frame fallback
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
        await pg.goto(B); await pg.wait_for_timeout(600)

        # Command deck with no document: tools visible, Open usable, no hidden Menu button
        ck('No Menu button (everything is on the deck)', not await pg.is_visible('#rMenu'))
        ck('Editor layout on the start screen: tool rail and All tools visible', await pg.is_visible('.rrail') and await pg.is_visible('.rrail .rrtools'))
        ck('Open is on the deck', await pg.is_visible('#rOpen') and 'Open' in await pg.inner_text('#rOpen'))
        await pg.evaluate('window.showOpenFilePicker = undefined')
        async with pg.expect_file_chooser() as fc: await pg.click('.rrail .rdt[data-tool=compress]')
        ck('A tool without a document opens the file picker', fc is not None)
        await (await fc.value).set_files(os.path.join(FX, 'edge.pdf')); await until(pg, '__reader.tabs.length === 1 && (document.querySelector(".rp[data-n=\\"1\\"] canvas") || document.querySelector(".dmod"))')   # a tool inside the workspace covers the pages, which are drawn when it closes
        await pg.wait_for_timeout(800)
        ck('then the chosen tool opens with the file', await pg.is_visible('.rtool') and '/compress-pdf/app/' in (await pg.evaluate("__reader.toolSrc||''")))
        await pg.click('#rToolBack'); await pg.wait_for_timeout(300)

        # Close cross on the left panels
        ck('Close cross is in the left pane', await pg.is_visible('#rSideX') and await pg.is_visible('#rside'))
        await pg.click('#rSideX'); await pg.wait_for_timeout(150)
        ck('Cross hides the left pane', not await pg.is_visible('#rside'))
        await pg.keyboard.press('F4'); await pg.wait_for_timeout(150)
        ck('F4 brings it back', await pg.is_visible('#rside'))

        # Save as button
        ck('Save as button is visible with its label', await pg.is_visible('#rSaveAs') and 'Save as' in await pg.inner_text('#rSaveAs'))
        await pg.evaluate("(() => { window.__sp = 0; window.showSaveFilePicker = async () => { window.__sp++; throw new DOMException('x', 'AbortError'); }; })()")
        await pg.click('#rSaveAs'); await pg.wait_for_timeout(300)
        ck('Save as opens the save-to-another-file picker', await pg.evaluate('window.__sp') == 1)
        await pg.keyboard.press('Control+k'); await pg.keyboard.type('save as'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(300)
        ck('Ctrl K > Save as does the same', await pg.evaluate('window.__sp') == 2)

        # New tab opens an empty tab first, no file dialog
        await pg.evaluate("(() => { window.__fc = 0; window.showOpenFilePicker = async () => { window.__fc++; throw new DOMException('x', 'AbortError'); }; })()")
        await pg.click('#rNewTab'); await pg.wait_for_timeout(250)
        st = await pg.evaluate("document.querySelector('#rd').dataset.state")
        ck('+ shows an empty "New tab" and does not open the file dialog', st == 'start' and await pg.evaluate('window.__fc') == 0 and await pg.locator('.rtab.blank').count() == 1, (st, await pg.evaluate('window.__fc')))
        ck('tab strip stays visible with both tabs', await pg.is_visible('#rtabs') and await pg.locator('.rtab').count() == 2)
        ck('start screen shows in the new tab', await pg.is_visible('#rstart'))
        await pg.click('#rNewTab'); await pg.wait_for_timeout(150)
        ck('+ again does not add a second empty tab', await pg.locator('.rtab.blank').count() == 1)
        await pg.set_input_files('#rpick', os.path.join(FX, 'ann.pdf')); await until(pg, '__reader.tabs.length === 2 && document.querySelector("#rd").dataset.state === "doc"')
        names = await pg.evaluate("[...document.querySelectorAll('.rtab .rtn')].map(x => x.textContent)")
        ck('the file fills the empty tab, in its place', names == ['edge', 'ann'] and await pg.locator('.rtab.blank').count() == 0, names)
        ck('new document is the active tab', await pg.evaluate("__reader.T.name") == 'ann.pdf')

        # Ctrl+T, then close the empty tab with its cross: back to the document
        await pg.keyboard.press('Control+t'); await pg.wait_for_timeout(200)
        ck('Ctrl+T makes an empty tab', await pg.locator('.rtab.blank').count() == 1 and await pg.evaluate("document.querySelector('#rd').dataset.state") == 'start')
        await pg.locator('.rtab.blank .rtx').click(); await pg.wait_for_timeout(250)
        ck('closing the empty tab returns to the last document', await pg.locator('.rtab.blank').count() == 0 and await pg.evaluate("document.querySelector('#rd').dataset.state") == 'doc' and await pg.evaluate("__reader.T.name") == 'ann.pdf')
        # clicking a document tab while an empty tab is open keeps the empty tab
        await pg.click('#rNewTab'); await pg.wait_for_timeout(150)
        await pg.locator('.rtab:not(.blank)').first.click(); await pg.wait_for_timeout(250)
        ck('picking a document tab leaves the empty tab waiting', await pg.locator('.rtab.blank').count() == 1 and await pg.evaluate("__reader.T.name") == 'edge.pdf')
        await pg.locator('.rtab.blank').click(); await pg.wait_for_timeout(150)
        ck('clicking the empty tab shows the start screen again', await pg.evaluate("document.querySelector('#rd').dataset.state") == 'start')
        await pg.locator('.rtab.blank .rtx').click(); await pg.wait_for_timeout(200)

        # PDF to Word / PowerPoint in the app tools
        await pg.click('.rrtools'); await pg.wait_for_timeout(300)
        ids = await pg.evaluate("[...document.querySelectorAll('.rsheet .rdt[data-tool]')].filter(b => b.offsetParent).map(b => b.dataset.tool)")
        ck('All tools drawer offers PDF to Word and PDF to PowerPoint', 'pdf2word' in ids and 'pdf2ppt' in ids, ids)
        await pg.locator('.rsheet .rdt[data-tool="pdf2word"]').first.click(); await pg.wait_for_timeout(600)
        src = await pg.evaluate("__reader.toolSrc")
        ck('PDF to Word opens inside the app', bool(src) and 'pdf-to-word' in src and 'app=1' in src, src)
        await pg.click('#rToolBack'); await pg.wait_for_timeout(200)
        await pg.keyboard.press('Control+k'); await pg.keyboard.type('pdf to word'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(500)
        ck('Ctrl K > PDF to Word opens it too', bool(await pg.evaluate("__reader.toolSrc.includes('pdf-to-word')")))
        await pg.click('#rToolBack'); await pg.wait_for_timeout(200)

        # closing the last document with an empty tab open lands on that empty tab
        await pg.click('#rNewTab'); await pg.wait_for_timeout(150)
        for _ in range(2): await pg.locator('.rtab:not(.blank) .rtx').first.click(); await pg.wait_for_timeout(300)
        ck('last document closed: the empty tab is what you see', await pg.evaluate("__reader.tabs.length") == 0 and await pg.locator('.rtab.blank').count() == 1 and await pg.is_visible('#rstart'))
        ck('no page errors', not errs, errs[:3])
        await br.close()
    print('\nFAILED: ' + ', '.join(fails) if fails else '\nall passed'); sys.exit(1 if fails else 0)
asyncio.run(main())
