"""Paste a screenshot (Ctrl+V) in the editor: the picture lands on the page, selected, ready to move and resize. Typing fields keep their normal paste;
text on the clipboard adds nothing. Laptop and phone."""
import asyncio, base64, pathlib, struct, zlib
from playwright.async_api import async_playwright
B = 'http://localhost:8766/'; FX = pathlib.Path(__file__).resolve().parent / 'fixtures'
fails, errs = [], []
def ck(n, c, i=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f'  [{i}]'))
    if not c: fails.append(n)
def png(w=300, h=150):
    raw = b''.join(b'\x00' + bytes([200, 220, 250]) * w for _ in range(h))
    ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw)) + ch(b'IEND', b'')
B64 = base64.b64encode(png()).decode()
PASTE = """([b64, kind, target])=>{const dt=new DataTransfer();
 if(kind==='image'){const bin=atob(b64),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);dt.items.add(new File([u],'image.png',{type:'image/png'}));}
 else dt.setData('text/plain','hello');
 const t=target?document.querySelector(target):document.body; const ev=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}); t.dispatchEvent(ev); return ev.defaultPrevented}"""
async def run(br, vp):
    m = vp[0] < 500
    ctx = await br.new_context(viewport={'width': vp[0], 'height': vp[1]}, is_mobile=m, has_touch=m); pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    tag = f'[{vp[0]}] '
    await pg.goto(B + 'edit-pdf/'); await pg.wait_for_timeout(1200)
    await pg.set_input_files('#rpick', str(FX / 'invoice-table.pdf')); await pg.wait_for_timeout(4500)
    n = lambda: pg.evaluate("document.querySelectorAll('.oimg').length")
    ck(tag + 'starts with no picture', await n() == 0)
    await pg.evaluate(PASTE, [B64, 'text', None]); await pg.wait_for_timeout(600)
    ck(tag + 'text on the clipboard adds no picture', await n() == 0)
    d = await pg.evaluate(PASTE, [B64, 'image', None]); await pg.wait_for_timeout(1500)
    ck(tag + 'a pasted screenshot is placed on the page', await n() == 1 and d)
    ck(tag + 'it is selected, ready to resize', await pg.evaluate("!!document.querySelector('.oimg.sel')"))
    inside = await pg.evaluate("(()=>{const o=document.querySelector('.oimg').getBoundingClientRect(),p=document.querySelector('.oimg').closest('[data-page],.pg,.page')||document.querySelector('.oimg').parentElement,r=p.getBoundingClientRect();return o.width>20&&o.left>=r.left-1&&o.right<=r.right+1})()")
    ck(tag + 'it sits inside the page', inside)
    await pg.keyboard.press('Control+z'); await pg.wait_for_timeout(500)
    ck(tag + 'Undo removes it', await n() == 0)
    await ctx.close()
async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for vp in [(1366, 800), (390, 780)]: await run(br, vp)
        await br.close()
    ck('no page errors', not errs, errs[:3])
    print('ALL PASS' if not fails else f'{len(fails)} FAILED'); raise SystemExit(1 if fails else 0)
asyncio.run(main())
