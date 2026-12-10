"""HEIC to JPG with libheif 1.23 in a worker: real HEIC files give correct JPGs (size, colours, portrait stays portrait),
a damaged file gives a clear message and does not hang, and nothing leaves the device."""
import asyncio, io, pathlib
from playwright.async_api import async_playwright
from PIL import Image
B = 'http://localhost:8766/'; FX = pathlib.Path(__file__).resolve().parent / 'fixtures'
fails, errs, outside = [], [], []
def ck(n, c, i=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f'  [{i}]'))
    if not c: fails.append(n)

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await br.new_context(accept_downloads=True); pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.on('request', lambda r: outside.append(r.url) if not r.url.startswith((B, 'data:', 'blob:', 'about:')) else None)
        await pg.goto(B + 'heic-to-jpg/'); await pg.wait_for_timeout(1500)
        await pg.set_input_files('input[type=file]', [str(FX / 'sample.heic'), str(FX / 'portrait.heic')]); await pg.wait_for_timeout(1500)
        async with pg.expect_download(timeout=60000) as d: await pg.click('text=Convert and download')
        dl = await d.value; path = '/tmp/heic-out.bin'; await dl.save_as(path); data = open(path, 'rb').read()
        if data[:2] == b'PK':
            import zipfile; z = zipfile.ZipFile(path); names = sorted(z.namelist()); ck('two JPG files in the ZIP', len(names) == 2 and all(n.endswith('.jpg') for n in names), names)
            imgs = {n: Image.open(io.BytesIO(z.read(n))) for n in names}
        else:
            ck('JPG download', data[:2] == b'\xff\xd8'); imgs = {dl.suggested_filename: Image.open(io.BytesIO(data))}
        sizes = sorted(i.size for i in imgs.values()); ck('sizes 320x200 and 200x320', sizes == [(200, 320), (320, 200)], sizes)
        s = next((i for i in imgs.values() if i.size == (320, 200)), None)
        if s: px = s.convert('RGB').getpixel((80, 60)); ck('colours kept (magenta block)', px[0] > 180 and px[1] < 80 and px[2] > 80, px)
        # damaged file: clear message, no hang
        bad = '/tmp/bad.heic'; open(bad, 'wb').write(b'\x00\x00\x00\x1cftypheic' + b'\x00' * 64)
        pg2 = await ctx.new_page(); await pg2.goto(B + 'heic-to-jpg/'); await pg2.wait_for_timeout(1200)
        await pg2.set_input_files('input[type=file]', bad); await pg2.wait_for_timeout(4000)
        t = await pg2.evaluate('document.body.innerText'); ck('damaged HEIC gives a clear message', 'could not' in t.lower() or 'damaged' in t.lower(), t[-200:])
    ck('nothing left the device', not outside, outside[:3])
    print('FAILED: ' + ', '.join(fails) if fails else 'ALL PASS'); raise SystemExit(1 if fails else 0)
asyncio.run(main())
