"""Dilia Scan (/scan-to-pdf/): camera, photos, order, looks, sides, retake, PDF and JPG, share, storage, phones, dark. python3 dev/tests/serve.py must run (port 8766)."""
import asyncio, pathlib, re, sys, tempfile
from playwright.async_api import async_playwright
B = 'http://127.0.0.1:8766/'; FX = pathlib.Path(__file__).parent / 'fixtures'; F = [str(FX / f'scan-{i}.jpg') for i in (1, 2, 3)]; TMP = pathlib.Path(tempfile.mkdtemp()); n_ok = 0; bad = []
def ok(c, m):
    global n_ok
    if c: n_ok += 1
    else: bad.append(m); print('FAIL', m)
async def new(br, w=390, h=844, e=None, **k):
    ctx = await br.new_context(viewport={'width': w, 'height': h}, has_touch=w < 800, is_mobile=w < 800, accept_downloads=True, **k); pg = await ctx.new_page()
    if e is not None: pg.on('pageerror', lambda x: e.append(str(x))); pg.on('console', lambda m: m.type == 'error' and e.append(m.text)); pg.on('request', lambda r: r.url.startswith((B, 'blob:', 'data:')) or e.append('OUT ' + r.url))
    return ctx, pg
async def idle(pg, n=None):
    for _ in range(1200):
        if await pg.evaluate("n=>{const p=window.__scan.pages;return p.length>0&&(n===null||p.length===n)&&p.every(x=>!x.busy)&&document.getElementById('eB').hidden}", n): await pg.wait_for_timeout(60); return
        await pg.wait_for_timeout(50)
    ok(False, f'pages never finished ({n})')
async def go(pg): await pg.goto(B + 'scan-to-pdf/'); await pg.wait_for_timeout(250)
async def ready(pg):
    for _ in range(400):
        if not await pg.is_disabled('#oSave'): return
        await pg.wait_for_timeout(50)
    ok(False, 'the file was never ready')
INFO = "async()=>{const f=window.__scan.made[0],d=await PDFLib.PDFDocument.load(await f.arrayBuffer());return{n:d.getPageCount(),s:d.getPages().map(p=>[Math.round(p.getWidth()),Math.round(p.getHeight())]),t:d.getTitle(),kb:f.size/1024,name:f.name}}"
SHARE = "window.__sh=[];navigator.canShare=o=>!!(o&&o.files);navigator.share=o=>{window.__sh.push(o.files.map(f=>f.name+'|'+f.type));return window.__no?Promise.reject(new DOMException('x',window.__no)):Promise.resolve()}"

async def photos(br):
    e = []; ctx, pg = await new(br, e=e); await go(pg); T = pg.inner_text
    ok(await T('h1') == 'Scan to PDF' and await pg.is_visible('#scCam') and not await pg.is_visible('#scDoc') and not await pg.is_visible('#scLib'), 'start screen')
    await pg.set_input_files('#scFile', F); await idle(pg, 3); ok('3 pages' in await T('#scSum'), f'three pages ({await T("#scSum")})')
    st = await pg.evaluate("window.__scan.pages.map(p=>({s:p.sure,p:p.paper,w:p.w,h:p.h,b:p.soft}))"); ok([x['p'] for x in st] == ['A4', 'Letter', 'A4'] and all(x['s'] for x in st), f'sides found, sizes known {st}'); ok(st[2]['w'] > st[2]['h'] and st[0]['w'] < st[0]['h'], 'a wide page stays wide')
    white = await pg.evaluate("async()=>{const b=await createImageBitmap(window.__scan.pages[0].out),c=document.createElement('canvas');c.width=b.width;c.height=b.height;const g=c.getContext('2d');g.drawImage(b,0,0);let n=0,w=0;for(let y=.03;y<.97;y+=.02)for(const x of[.03,.96]){const p=g.getImageData(x*b.width|0,y*b.height|0,1,1).data;n++;if(p[0]>240&&p[2]>236)w++}return w/n}"); ok(white > .96, f'clean margins {white:.2f}')
    # one page: looks, turn, sides
    await pg.click('#scGrid li:nth-child(1) button'); ok(await T('#eT') == 'Page 1 of 3' and await pg.is_disabled('#ePrev'), 'page editor'); await pg.wait_for_timeout(1500)
    ok(await pg.evaluate("[...document.querySelectorAll('.elooks canvas')].every(c=>{const d=c.getContext('2d').getImageData(0,0,90,110).data;let k=0;for(let i=0;i<d.length;i+=4)if(d[i]<120)k++;return k>20})"), 'five looks shown as pictures')
    a = await pg.evaluate("window.__scan.pages[0].out.size"); await pg.click('[data-look=bw]'); await idle(pg); ok(await pg.get_attribute('[data-look=bw]', 'aria-checked') == 'true' and await pg.evaluate("window.__scan.pages[0].look") == 'bw' and await pg.evaluate("window.__scan.pages[0].out.size") != a, 'look changed')
    w, h = await pg.evaluate("[window.__scan.pages[0].w,window.__scan.pages[0].h]"); await pg.click('#eR'); await idle(pg); ok(await pg.evaluate("[window.__scan.pages[0].w,window.__scan.pages[0].h]") == [h, w], 'turned right'); await pg.click('#eL'); await idle(pg); ok(await pg.evaluate("[window.__scan.pages[0].w,window.__scan.pages[0].h]") == [w, h], 'turned back')
    q0 = await pg.evaluate("window.__scan.pages[0].quad"); await pg.click('#eCrop'); await pg.wait_for_timeout(400); b = await pg.locator('[data-h="0"]').bounding_box(); await pg.mouse.move(b['x'] + 26, b['y'] + 26); await pg.mouse.down(); await pg.mouse.move(b['x'] + 60, b['y'] + 66, steps=5); ok(await pg.is_visible('#sZ'), 'enlarged spot while dragging'); await pg.mouse.up(); ok(not await pg.is_visible('#sZ'), 'and gone after')
    await pg.click('#sOk'); await pg.wait_for_timeout(100); await idle(pg); await pg.wait_for_timeout(300); q1 = await pg.evaluate("window.__scan.pages[0].quad"); ok(q1[0][0] > q0[0][0] + .03 and abs(q1[2][0] - q0[2][0]) < .001, f'corner moved {q0[0]} {q1[0]}')
    await pg.click('#eCrop'); await pg.wait_for_timeout(300); await pg.focus('[data-h="4"]'); await pg.keyboard.press('Shift+ArrowUp'); await pg.keyboard.press('Shift+ArrowUp'); await pg.click('#sOk'); await pg.wait_for_timeout(100); await idle(pg); await pg.wait_for_timeout(200); q2 = await pg.evaluate("window.__scan.pages[0].quad"); ok(q2[0][1] < q1[0][1] - .01 and q2[1][1] < q1[1][1] - .01, 'a whole side moves with the keyboard')
    await pg.click('#eCrop'); await pg.wait_for_timeout(300); await pg.click('#sAll'); await pg.click('#sOk'); await pg.wait_for_timeout(100); await idle(pg); ok(await pg.evaluate("window.__scan.pages[0].quad.flat().join()") == '0,0,1,0,1,1,0,1', 'whole photo'); await pg.click('#eCrop'); await pg.wait_for_timeout(300); await pg.click('#sAuto'); await pg.wait_for_timeout(100); await idle(pg); q3 = await pg.evaluate("window.__scan.pages[0].quad"); ok(abs(q3[0][0] - q0[0][0]) < .01, 'sides found again')
    await pg.click('#eCrop'); await pg.wait_for_timeout(200); await pg.keyboard.press('Escape'); ok(await pg.is_visible('#dEd') and not await pg.is_visible('#dSd'), 'Esc closes only the side window')
    await pg.click('#eNext'); ok(await T('#eT') == 'Page 2 of 3', 'next page'); await pg.click('#eDel'); ok('cannot be undone' in await T('#dAsk'), 'delete asks first'); await pg.click('#aN'); ok(await pg.evaluate("window.__scan.pages.length") == 3, 'kept'); await pg.click('#eX')
    # look for all, order
    await pg.click('#scLook'); await pg.click('[data-all=grey]'); await idle(pg, 3); ok(await pg.evaluate("window.__scan.pages.every(p=>p.look==='grey')"), 'one look for all'); await pg.click('#scLook'); await pg.click('[data-all=auto]'); await idle(pg, 3)
    ids = await pg.evaluate("window.__scan.pages.map(p=>p.id)"); await pg.evaluate("()=>{const g=document.getElementById('scGrid');g.insertBefore(g.children[2],g.children[0]);Sortable.get(g).options.onEnd()}"); ok(await pg.evaluate("window.__scan.pages.map(p=>p.id)") == [ids[2], ids[0], ids[1]] and [x.strip() for x in await pg.locator('#scGrid b').all_inner_texts()] == ['1', '2', '3'], 'order changed and numbered')
    # file
    await pg.fill('#scName', 'Rent contract / 2026'); await pg.press('#scName', 'Enter'); await pg.click('#scOut'); await ready(pg); await pg.add_script_tag(url=B + 'assets/vendor/pdf-lib.min.js'); i = await pg.evaluate(INFO); ok(i['n'] == 3 and i['s'] == [[842, 595], [595, 842], [612, 792]], f'PDF pages and sizes {i}'); ok('Rent contract' in i['name'] and '/' not in i['name'] and i['name'].endswith('.pdf') and i['kb'] < 1200, f'name and size {i["name"]} {i["kb"]:.0f} KB'); ok('no share menu' in await T('#oS') and not await pg.is_visible('#oShare'), 'no share menu here, said plainly')
    async with pg.expect_download() as d: await pg.click('#oSave')
    p = TMP / 'a.pdf'; await (await d.value).save_as(p); r = p.read_bytes(); x = int(re.search(rb'startxref\n(\d+)', r).group(1)); offs = re.findall(rb'(\d{10}) 00000 n', r); ok(r.startswith(b'%PDF-1.4') and r[x:x + 4] == b'xref' and all(re.match(rb'%d 0 obj' % (k + 1), r[int(o):int(o) + 12]) for k, o in enumerate(offs)), 'the PDF table is exact')
    await pg.select_option('#oP', 'a4'); await ready(pg); i = await pg.evaluate(INFO); ok(i['s'] == [[842, 595], [595, 842], [595, 842]], f'all A4 {i["s"]}'); big = i['kb']; await pg.select_option('#oQ', 'small'); await ready(pg); ok((await pg.evaluate(INFO))['kb'] < big, 'small file is smaller')
    await pg.select_option('#oF', 'jpg'); await ready(pg); m = await pg.evaluate("window.__scan.made.map(f=>f.name+'|'+f.type)"); ok(len(m) == 3 and m[1].endswith(' 2.jpg|image/jpeg') and not await pg.is_visible('#oP'), f'three pictures {m}'); await pg.click('#dOut [data-close]')
    # kept after a reload, opened again, deleted
    await pg.wait_for_timeout(300); await pg.reload(); await pg.wait_for_timeout(500); ok(await pg.is_visible('#scLib') and '3 pages' in await T('#scList'), 'the scan is still there after a reload'); await pg.click('.lo'); await pg.wait_for_timeout(300); ok(await pg.evaluate("window.__scan.pages.map(p=>p.id)") == [ids[2], ids[0], ids[1]] and await pg.input_value('#scName') == 'Rent contract / 2026', 'same pages, same order, same name')
    await pg.click('#scGrid li:nth-child(1) button'); await pg.click('[data-look=light]'); await idle(pg); ok(await pg.evaluate("window.__scan.pages[0].look") == 'light', 'an old scan can still be changed'); await pg.click('#eDel'); await pg.click('#aY'); await pg.wait_for_timeout(300); ok(await T('#eT') == 'Page 1 of 2', 'page deleted, next one shown'); await pg.click('#eX')
    await pg.click('#scHome'); await pg.wait_for_timeout(300); await pg.click('.ld'); await pg.click('#aY'); await pg.wait_for_timeout(300); ok(not await pg.is_visible('#scLib'), 'scan deleted'); n = await pg.evaluate("new Promise(r=>{const o=indexedDB.open('dilia-scan');o.onsuccess=()=>{const q=o.result.transaction('pages').objectStore('pages').count();q.onsuccess=()=>r(q.result)}})"); ok(n == 0, f'no page left behind in storage ({n})')
    await ctx.close(); ok(not e, f'errors {e[:4]}')
async def wrong(br):
    ctx, pg = await new(br); await go(pg); (TMP / 'x.txt').write_text('no'); (TMP / 'b.jpg').write_bytes(b'nope'); (TMP / 'c.heic').write_bytes(b'nope')
    await pg.set_input_files('#scFile', str(TMP / 'x.txt')); await pg.wait_for_timeout(200); ok('Choose photos' in await pg.inner_text('#toasts') and not await pg.is_visible('#scDoc'), 'a text file is refused')
    await pg.set_input_files('#scFile', [str(TMP / 'b.jpg'), F[0], str(TMP / 'c.heic')]); await pg.wait_for_timeout(400); await idle(pg, 1); t = await pg.inner_text('#toasts'); ok('could not be read' in t and 'HEIC to JPG' in t, f'broken photos are named, the good one stays ({t!r})')
    await pg.evaluate("async()=>{const c=document.createElement('canvas');c.width=900;c.height=1200;const g=c.getContext('2d');g.fillStyle='#777';g.fillRect(0,0,900,1200);const b=await new Promise(r=>c.toBlob(r,'image/jpeg'));window.__scan.add([new File([b],'grey.jpg',{type:'image/jpeg'})])}"); await pg.wait_for_timeout(200); await idle(pg, 2); ok('Check the sides' in await pg.inner_text('#scGrid') and 'needs a look' in await pg.inner_text('#scSum'), 'no page in the photo: the app says so'); await pg.click('#scGrid li:nth-child(2) button'); ok(await pg.is_visible('#dSd'), 'and opens the sides at once'); await pg.click('#sAll'); await pg.click('#sOk'); await pg.wait_for_timeout(100); await idle(pg); ok('Check the sides' not in await pg.inner_text('#scGrid'), 'settled by hand'); await pg.click('#eX')
    await pg.evaluate("async f=>{const b=await createImageBitmap(await(await fetch(f)).blob()),c=document.createElement('canvas'),q=window.__scan.pages[0].quad,y=Math.round(b.height*(Math.max(q[0][1],q[1][1])+.08));c.width=b.width;c.height=b.height-y;c.getContext('2d').drawImage(b,0,-y);const o=await new Promise(r=>c.toBlob(r,'image/jpeg',.92));window.__scan.add([new File([o],'cut.jpg',{type:'image/jpeg'})])}", B + 'dev/tests/fixtures/scan-1.jpg'); await pg.wait_for_timeout(200); await idle(pg, 3); st = await pg.evaluate("(p=>[p.sure,p.cut,p.quad])(window.__scan.pages[2])"); ok(st[1] == 'top' and 'Cut off?' in await pg.inner_text('#scGrid'), f'paper outside the photo is named {st}')
    if st[0]: await pg.click('#scGrid li:nth-child(3) button'); ok('top of the paper is outside the photo' in await pg.inner_text('#eW'), 'and the page says what to do')
    await ctx.close()
async def camera(p):
    import struct
    j = pathlib.Path(F[1]).read_bytes(); (TMP / 'cam.mjpeg').write_bytes(j * 3)
    br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', f'--use-file-for-fake-video-capture={TMP / "cam.mjpeg"}']); e = []; ctx, pg = await new(br, e=e); await ctx.add_init_script(SHARE); await go(pg)
    await pg.evaluate("()=>{const g=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);window.__st=[];navigator.mediaDevices.getUserMedia=async c=>{window.__ask=JSON.stringify(c);const s=await g(c);window.__st.push(s);return s}}")
    await pg.click('#scCam')
    for _ in range(100):
        if not await pg.is_disabled('#cS'): break
        await pg.wait_for_timeout(50)
    a = await pg.evaluate('window.__ask'); ok('environment' in a and '"audio":false' in a, f'back camera, no sound {a}'); ok(await pg.is_disabled('#cD'), 'Done waits for a photo')
    f = await pg.evaluate("(()=>{const r=document.querySelector('.cframe').getBoundingClientRect(),m=document.getElementById('cS').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<m.top&&r.height>200})()"); ok(f, 'the frame is clear of the buttons')
    for i in range(3): await pg.click('#cS'); await pg.wait_for_timeout(900)
    ok(await pg.inner_text('#cN') == '3', 'three photos counted'); await pg.click('#cD'); await idle(pg, 3); ok(await pg.evaluate("window.__st.every(s=>s.getTracks().every(t=>t.readyState==='ended'))"), 'the camera is off after Done'); ok(await pg.evaluate("window.__scan.pages.every(p=>p.sure&&p.paper==='Letter')"), 'camera pages are straightened by themselves')
    await pg.click('#scOut'); await ready(pg); ok(await pg.is_visible('#oShare'), 'share button on phones'); await pg.click('#oShare'); await pg.wait_for_timeout(100); s = await pg.evaluate('window.__sh'); ok(len(s) == 1 and s[0][0].endswith('.pdf|application/pdf') and not await pg.is_visible('#dOut'), f'one PDF goes to the share menu {s}')
    await pg.click('#scOut'); await ready(pg); await pg.evaluate("window.__no='AbortError'"); await pg.click('#oShare'); await pg.wait_for_timeout(100); ok('did not open' not in await pg.inner_text('#oS'), 'closing the share menu is no error'); await pg.evaluate("window.__no='NotAllowedError'"); await pg.click('#oShare'); await pg.wait_for_timeout(100); ok('Save the file' in await pg.inner_text('#oS'), 'a blocked share says what to do'); await pg.click('#dOut [data-close]')
    await pg.evaluate("()=>{window.__no='';window.__sh=[]}"); await pg.click('#dOut [data-close]') if await pg.is_visible('#dOut') else None; await pg.click('#scGrid li:nth-child(2) button'); await pg.click('#eSh'); await ready(pg); ok(await pg.is_visible('#oW') and await pg.inner_text('#oS') != '' and '3 pages' in await pg.inner_text('#oS'), 'share from inside a page offers all pages'); await pg.select_option('#oW', 'one'); await ready(pg); ok('1 page' in await pg.inner_text('#oS'), 'only this page'); await pg.click('#oShare'); await pg.wait_for_timeout(100); s = await pg.evaluate('window.__sh'); ok(len(s) == 1 and len(s[0]) == 1 and s[0][0].endswith('.pdf|application/pdf') and await pg.is_visible('#dEd') and not await pg.is_visible('#dOut'), f'one page shared, back on the page {s}'); await pg.click('#eX'); await pg.click('#scOut'); await ready(pg); ok(not await pg.is_visible('#oW') and '3 pages' in await pg.inner_text('#oS'), 'Share PDF still means all pages'); await pg.click('#dOut [data-close]')
    old = await pg.evaluate("window.__scan.pages[1].orig.size"); await pg.click('#scGrid li:nth-child(2) button'); await pg.click('#eRe'); await pg.wait_for_timeout(1200); await pg.click('#cS'); await pg.wait_for_timeout(600); await idle(pg, 3); ok(await pg.is_visible('#dEd') and await pg.inner_text('#eT') == 'Page 2 of 3', 'retake replaces the same page'); await pg.click('#eX')
    await pg.click('#scMore'); await pg.wait_for_timeout(1000); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(150); ok(await pg.evaluate("window.__st.every(s=>s.getTracks().every(t=>t.readyState==='ended'))"), 'Esc also switches the camera off')
    p2 = await ctx.new_page(); await p2.goto(B + 'scan-to-pdf/#camera'); await p2.wait_for_timeout(1200); ok(await p2.is_visible('#dCam') and not await p2.is_disabled('#cS') and '#' not in p2.url, 'the home button opens the camera at once'); ok(await p2.get_attribute('nav.links a.area-s', 'aria-current') == 'page' and await p2.get_attribute('.mbtn', 'data-current') is None, 'Scan is marked in the menu'); await p2.close()
    await pg.evaluate("()=>{navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('x','NotAllowedError'))}"); await pg.click('#scMore'); await pg.wait_for_timeout(200); ok('blocked' in await pg.inner_text('#cM') and await pg.is_visible('#cApp'), 'blocked camera: the camera app is offered'); await br.close(); ok(not e, f'camera errors {e[:4]}')
async def sizes(br):
    for w, h in ((320, 640), (390, 844), (768, 1024), (1440, 900)):
        for dark in (0, 1):
            ctx, pg = await new(br, w, h); await ctx.add_init_script("try{localStorage.setItem('dilia-theme','%s')}catch(e){}" % ('dark' if dark else 'light')); await go(pg); over = "document.documentElement.scrollWidth>innerWidth+1"
            ok(not await pg.evaluate(over), f'[{w}] start page fits'); await pg.set_input_files('#scFile', F[0]); await idle(pg, 1); ok(not await pg.evaluate(over), f'[{w}] pages fit')
            cut = "(s=>[...document.querySelectorAll(s)].filter(b=>{const r=b.getBoundingClientRect();return r.width&&(r.left<-1||r.right>innerWidth+1||r.bottom>innerHeight+1||r.height<44)}).map(b=>b.id||b.textContent.trim()))"
            ok(await pg.evaluate(cut + "('.scbar button')") == [], f'[{w}] bar buttons {await pg.evaluate(cut + "(\'.scbar button\')")}'); await pg.click('#scGrid button'); await pg.wait_for_timeout(200); ok(await pg.evaluate(cut + "('.ebar button,.etop button')") == [], f'[{w}] editor buttons'); im = await pg.locator('#eI').bounding_box(); ok(im and im['height'] > h * .3, f'[{w}] the page is large enough')
            await pg.click('#eCrop'); await pg.wait_for_timeout(300); ok(await pg.evaluate(cut + "('#dSd .etop button,#dSd .ebar button,#sH button')") == [], f'[{w}] side handles inside the screen'); await pg.click('#sX'); await pg.click('#eX'); await pg.click('#scOut'); await ready(pg); ok(await pg.evaluate(cut + "('#dOut button')") == [] or h < 700, f'[{w}] share window'); await ctx.close()
async def site(br):
    ctx, pg = await new(br, 1366, 860); s = await (await ctx.request.get(B + 'scan-to-pdf/')).text(); ok('rel="canonical" href="https://getdilia.com/scan-to-pdf/"' in s and 'data-tool=' not in s and 'cloudflareinsights' not in s, 'own page, own address, not counted')
    await pg.goto(B + 'jpg-to-pdf/'); await pg.wait_for_timeout(800); await pg.evaluate("window.__reader.openTool('scan')"); await pg.wait_for_timeout(900); ok(pg.url == B + 'scan-to-pdf/', f'the PDF workspace leads here ({pg.url})'); await ctx.close()
async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); await photos(br); await wrong(br); await sizes(br); await site(br); await br.close(); await camera(p)
    print(f'{n_ok} ok' + (f', {len(bad)} FAILED' if bad else '')); sys.exit(1 if bad else 0)
asyncio.run(main())
