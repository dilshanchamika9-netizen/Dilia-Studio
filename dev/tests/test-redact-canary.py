"""Redact: the redacted text is gone from the saved file (page content, document properties, XMP, bookmarks), the other page is untouched,
and the tool says what else changes."""
import asyncio, pathlib, re, zlib
from playwright.async_api import async_playwright
B = 'http://localhost:8766/'; FX = pathlib.Path(__file__).resolve().parent / 'fixtures'
fails = []
def ck(n, c, i=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f'  [{i}]'))
    if not c: fails.append(n)

def everything(b):                       # the raw file plus every inflated stream, so nothing hides in compression
    out = b
    for m in re.finditer(rb'stream\r?\n(.*?)\r?\nendstream', b, re.S):
        try: out += zlib.decompress(m.group(1))
        except Exception: pass
    return out

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await br.new_context(accept_downloads=True, viewport={'width': 1366, 'height': 800}); pg = await ctx.new_page()
        await pg.goto(B + 'redact-pdf/'); await pg.wait_for_timeout(1500)
        t = await pg.evaluate('document.body.innerText'); ck('tool page names properties, bookmarks and attachments', 'bookmarks' in t.lower() and 'attachments' in t.lower())
        await pg.set_input_files('input[type=file]', str(FX / 'redact-canary.pdf')); await pg.wait_for_timeout(3000)
        await pg.fill('#redq', 'CANARY-BODY'); await pg.wait_for_timeout(1500)
        await pg.click('text=Mark all matches'); await pg.wait_for_timeout(2500)
        await pg.click('#rGo'); await pg.wait_for_selector('text=is ready', timeout=60000); await pg.wait_for_timeout(1000)
        async with pg.expect_download(timeout=90000) as d: await pg.click('button:has-text("Download") >> visible=true')
        dl = await d.value; path = '/tmp/redacted.pdf'; await dl.save_as(path); b = open(path, 'rb').read(); allb = everything(b)
        for w in (b'CANARY-BODY', b'CANARY-META', b'CANARY-AUTHOR', b'CANARY-SUBJ', b'CANARY-OUTLINE'):
            ck(f'{w.decode()} is gone from the saved file', w not in allb)
        ck('page two text is still there', b'PAGE-TWO-OK' in allb)
        ck('still a 2-page PDF', len(re.findall(rb'/Type\s*/Page[^s]', allb)) == 2, len(re.findall(rb'/Type\s*/Page[^s]', allb)))
        await br.close()
    print('FAILED: ' + ', '.join(fails) if fails else 'ALL PASS'); raise SystemExit(1 if fails else 0)
asyncio.run(main())
