"""Dilia Check: main page, eight tests, report, camera and microphone rules, phone menu. python3 dev/tests/serve.py must run (port 8766, real headers)."""
import asyncio, json, pathlib, re, sys, urllib.request
from playwright.async_api import async_playwright
B = 'http://127.0.0.1:8766/'; ROOT = pathlib.Path(__file__).resolve().parents[2]; n_ok = 0; bad = []
def ok(c, m):
    global n_ok
    if c: n_ok += 1
    else: bad.append(m); print('FAIL', m)
P = ['check', 'keyboard-test', 'mouse-test', 'screen-test', 'touch-screen-test', 'speaker-test', 'webcam-test', 'microphone-test', 'gamepad-test']
def headers():
    pp = lambda u: urllib.request.urlopen(B + u).headers.get_all('Permissions-Policy')
    ok(pp('microphone-test/') == ['camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), interest-cohort=()'], f'microphone page policy {pp("microphone-test/")}')
    for u in ('', 'check/', 'webcam-test/', 'speaker-test/', 'merge-pdf/', 'assets/check-media.js', 'pdf-reader/'): h = pp(u); ok(len(h) == 1 and 'microphone=()' in h[0], f'microphone must stay closed on /{u}: {h}')
    ok((ROOT / '_headers').read_text().count('microphone=(self)') == 1, 'the microphone is open in one place only')
CLIP = "window.__c='';Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>{window.__c=t;return Promise.resolve()}},configurable:true})"
async def new(br, w=1280, e=None, **k):
    ctx = await br.new_context(viewport={'width': w, 'height': 900}, **k); pg = await ctx.new_page()
    if e is not None:
        pg.on('pageerror', lambda x: e.append(str(x))); pg.on('console', lambda m: m.type == 'error' and e.append(m.text)); pg.on('request', lambda r: r.url.startswith((B, 'blob:', 'data:')) or e.append('OUT ' + r.url))
    return ctx, pg
async def keys(br, w):
    e = []; ctx, pg = await new(br, w, e); T = pg.inner_text; await pg.goto(B + 'keyboard-test/')
    ok(await T('#kt') == '104' and await pg.locator('#kb .key').count() == 104, f'[{w}] 104 keys'); y = await pg.evaluate('scrollY')
    for k in ('a', 'Space', 'ArrowDown', 'F5', 'Slash', 'Backspace', 'NumpadAdd'): await pg.keyboard.press(k)
    ok(await T('#kn') == '7' and pg.url.endswith('/keyboard-test/') and await pg.evaluate('scrollY') == y, f'[{w}] keys counted, page did not scroll, reload or open search')
    await pg.keyboard.down('q'); await pg.keyboard.down('w'); await pg.keyboard.down('e'); ok(await T('#kh') == '3' and await T('#km') == '3' and await pg.locator('.key.down').count() == 3, 'three held'); await pg.keyboard.up('q'); await pg.keyboard.up('w'); await pg.keyboard.up('e'); ok(await T('#kh') == '0', 'released')
    f = "(gap)=>new Promise(r=>{const g=(t)=>dispatchEvent(new KeyboardEvent(t,{code:'KeyM',key:'m',bubbles:true}));g('keydown');g('keyup');setTimeout(()=>{g('keydown');g('keyup');r()},gap)})"
    await pg.evaluate('(' + f + ')(120)'); ok(await T('#kf') == '', 'a normal second press is no fault'); await pg.wait_for_timeout(80)
    for _ in range(2): await pg.evaluate('(' + f + ')(1)'); await pg.wait_for_timeout(80)
    ok('M sent double presses' in await T('#kf'), f'worn key found {await T("#kf")!r}')
    await pg.evaluate("dispatchEvent(new KeyboardEvent('keydown',{code:'KeyQ',key:'й',bubbles:true}))"); ok(await pg.evaluate("[...document.querySelectorAll('#kb .key')].some(k=>k.textContent==='Й')"), 'the key shows the letter of the visitor\'s layout')
    await pg.evaluate("dispatchEvent(new KeyboardEvent('keydown',{code:'IntlBackslash',key:'<',bubbles:true}))"); ok(await pg.is_visible('#kother') and await T('#kol') == '<', 'extra keys are listed'); await pg.evaluate("dispatchEvent(new Event('blur'))"); ok(await T('#kh') == '0', 'leaving the window lets go of all keys')
    await pg.click('#ckv [data-s=ok]'); ok('works' in await T('#ckvs') and 'keys tested' in await T('#ckvs'), 'answer saved'); await pg.keyboard.press('Tab'); ok(await pg.evaluate("document.activeElement.dataset.s==='bad'"), 'Tab still moves on'); await pg.keyboard.press('Enter'); ok('has a problem' in await T('#ckvs'), 'Enter still presses a button')
    st = await pg.evaluate("localStorage.getItem('dilia-check-v1')"); ok('KeyQ' not in st and 'й' not in st, 'no typed keys are saved'); await pg.click('#kreset'); ok(await T('#kn') == '0' and await pg.locator('.key.seen').count() == 0, 'start again'); await ctx.close(); ok(not e, f'[{w}] keyboard errors {e[:3]}')
async def mouse(br):
    e = []; ctx, pg = await new(br, 1280, e); T = pg.inner_text; await pg.goto(B + 'mouse-test/'); b = await pg.locator('#mpad').bounding_box(); x, y = b['x'] + 60, b['y'] + 60; await pg.mouse.move(x, y)
    for k in ('left', 'middle', 'right'): await pg.mouse.click(x, y, button=k); await pg.wait_for_timeout(120)
    ok([await T('#c' + i) for i in ('mL', 'mM', 'mR')] == ['1', '1', '1'], 'three buttons'); sy = await pg.evaluate('scrollY'); await pg.mouse.wheel(0, 100); await pg.mouse.wheel(0, -100); await pg.wait_for_timeout(150); ok(await T('#cmU') == '1' and await T('#cmD') == '1' and await pg.evaluate('scrollY') == sy, 'wheel both ways, page stays')
    ok(await T('#mfault') == '', 'normal clicks are no fault'); await pg.mouse.dblclick(x, y); await pg.wait_for_timeout(200); await pg.mouse.dblclick(x, y); ok('Possible fault' in await T('#mfault'), f'very fast double clicks found {await T("#mfault")!r}')
    for b_ in (3, 4): await pg.evaluate("b=>document.getElementById('mpad').dispatchEvent(new MouseEvent('mousedown',{button:b,bubbles:true,cancelable:true}))", b_)
    ok(await T('#cmB') == '1' and await T('#cmF') == '1' and pg.url.endswith('mouse-test/'), 'back and forward')
    for i in range(90): await pg.mouse.move(x + i % 40 * 4, y + i % 30 * 3); await pg.wait_for_timeout(8)
    ok('per second' in await T('#mhz'), f'movement reports {await T("#mhz")}'); await pg.click('#mreset'); ok(await T('#cmL') == '0' and await T('#mfault') == '', 'start again'); await ctx.close(); ok(not e, f'mouse errors {e[:3]}')
async def screens(br):
    e = []; ctx, pg = await new(br, 1280, e, device_scale_factor=2); T = pg.inner_text; await pg.goto(B + 'screen-test/'); await pg.wait_for_timeout(2600); ok(await T('#sres') == '2560 × 1800' and await T('#sdpr') == '200%' and 'Hz' in await T('#shz'), f'screen facts {await T("#sres")} {await T("#shz")}')
    await pg.click('#sgo'); await pg.wait_for_timeout(300); col = lambda: pg.evaluate("getComputedStyle(document.getElementById('sfull')).backgroundColor"); ok(await pg.is_visible('#sfull') and await col() == 'rgb(255, 255, 255)', 'starts white'); seen = [await col()]
    for _ in range(4): await pg.keyboard.press('ArrowRight'); seen.append(await col())
    ok(seen == ['rgb(255, 255, 255)', 'rgb(0, 0, 0)', 'rgb(255, 0, 0)', 'rgb(0, 255, 0)', 'rgb(0, 0, 255)'], f'colours {seen}'); await pg.mouse.click(300, 300); ok('Grey, 6 of 8' in await T('#sname'), 'click goes on')
    r = await pg.locator('#sfull').bounding_box(); ok(r['x'] <= 0 and r['y'] <= 0 and r['width'] >= 1280 and r['height'] >= 900, 'covers the whole screen'); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300); ok(not await pg.is_visible('#sfull'), 'Esc ends it')
    await pg.click('[data-sc="2"]'); ok(await col() == 'rgb(255, 0, 0)', 'a colour button starts there'); await pg.click('#sx'); await pg.wait_for_timeout(200); ok(not await pg.is_visible('#sfull') and await pg.evaluate("document.activeElement.dataset.sc") == '2', 'End test returns to the button'); await ctx.close()
    ctx, pg = await new(br, 390, e, has_touch=True, is_mobile=True); T = pg.inner_text; await pg.goto(B + 'touch-screen-test/'); await pg.click('#tgo'); await pg.wait_for_timeout(300); c = await ctx.new_cdp_session(pg)
    t = lambda k, pts: c.send('Input.dispatchTouchEvent', {'type': k, 'touchPoints': [{'x': a, 'y': b, 'id': i} for i, (a, b) in enumerate(pts)]})
    await t('touchStart', [(60, 200), (200, 400)]); await pg.wait_for_timeout(60); ok(await T('#tnow') == '2 fingers' and await T('#tmost') == '2', f'two fingers {await T("#tnow")}'); await t('touchEnd', [])
    sz = await pg.evaluate("({w:document.getElementById('tfull').clientWidth,h:document.getElementById('tfull').clientHeight})"); y = 4
    await t('touchStart', [(3, y)])
    while y < sz['h']: await t('touchMove', [(sz['w'] - 3, y)]); await t('touchMove', [(sz['w'] - 3, min(sz['h'] - 2, y + 25))]); await t('touchMove', [(3, min(sz['h'] - 2, y + 25))]); await t('touchMove', [(3, min(sz['h'] - 2, y + 50))]); y += 50
    await t('touchEnd', []); ok(await T('#tpct') == '100%' and 'Every part' in await T('#tmsg'), f'whole screen {await T("#tpct")}'); await pg.click('#tx'); await pg.wait_for_timeout(200); ok('100%' in await T('#tres') and not await pg.is_visible('#tfull'), 'touch result stays'); await ctx.close(); ok(not e, f'screen errors {e[:3]}')
async def sound(br):
    e = []; ctx, pg = await new(br, 1280, e); T = pg.inner_text; await pg.goto(B + 'speaker-test/')
    for s, t in (('left', 'left only'), ('right', 'right only'), ('both', 'both sides')): await pg.click(f'[data-play={s}]'); ok(t in await T('#amsg') and await pg.locator('.ckspk.on').count() == (2 if s == 'both' else 1), f'plays {s}')
    ok(await T('#ahzo') == '440 Hz', f'starts at 440 Hz {await T("#ahzo")}'); await pg.click('#atone'); ok((await pg.evaluate('CheckSpeaker.state()'))['tone'] and await T('#atone') == 'Stop tone', 'tone on')
    await pg.evaluate("(()=>{const r=document.getElementById('ahz');r.value=r.max;r.dispatchEvent(new Event('input'))})()"); ok(await T('#ahzo') == '20 kHz', 'up to 20 kHz'); await pg.evaluate("(()=>{const r=document.getElementById('avol');r.value=100;r.dispatchEvent(new Event('input'))})()"); ok((await pg.evaluate('CheckSpeaker.state()'))['gain'] <= .5, 'never louder than half of full scale')
    await pg.click('[data-play=left]'); ok(not (await pg.evaluate('CheckSpeaker.state()'))['tone'], 'the chime stops the tone')
    # left really is left: render the same graph offline
    lr = await pg.evaluate("(async()=>{const c=new OfflineAudioContext(2,4410,44100),o=c.createOscillator(),p=c.createStereoPanner();p.pan.value=-1;o.connect(p).connect(c.destination);o.start();const b=await c.startRendering(),m=i=>Math.max(...b.getChannelData(i).map(Math.abs));return[m(0),m(1)]})()"); ok(lr[0] > .5 and lr[1] < .001, f'left channel {lr}'); await ctx.close(); ok(not e, f'speaker errors {e[:3]}')
async def media(br):
    e = []
    for w in (390, 1280):
        ctx, pg = await new(br, w, e, accept_downloads=True); T = pg.inner_text; await pg.goto(B + 'webcam-test/'); ok(await pg.is_disabled('#xshot'), 'no photo before the start'); await pg.click('#xgo'); await pg.wait_for_timeout(2600)
        ok(re.match(r'\d+ × \d+', await T('#xres')) and 'frames per second' in await T('#xfps') and await T('#xlight') != 'Not started', f'[{w}] webcam {await T("#xres")} {await T("#xfps")} {await T("#xlight")}')
        async with pg.expect_download() as d: await pg.click('#xshot')
        ok((await d.value).suggested_filename == 'webcam-test.jpg', 'photo saved'); await pg.evaluate("window.__t=document.getElementById('xvid').srcObject.getTracks()[0]"); await pg.click('#xgo'); ok(await pg.evaluate("__t.readyState") == 'ended' and 'off' in await T('#xmsg') and not await pg.evaluate("document.body.classList.contains('live')"), 'stop really stops the webcam')
        ok(await pg.evaluate("navigator.mediaDevices.getUserMedia({audio:true}).then(()=>'open',x=>x.name)") == 'NotAllowedError', 'the webcam page cannot open the microphone'); await ctx.close()
        ctx, pg = await new(br, w, e); T = pg.inner_text; await pg.goto(B + 'microphone-test/'); await pg.click('#xgo'); await pg.wait_for_timeout(2600); ok('we can hear it' in await T('#xmsg') and '%' in await T('#xpeak'), f'[{w}] microphone {await T("#xmsg")}')
        await pg.click('#xrec'); ok('Recording' in await T('#xrec') and await pg.is_disabled('#xrec'), 'recording'); await pg.wait_for_timeout(5800); ok(await pg.is_visible('#xaud') and (await pg.get_attribute('#xaud', 'src')).startswith('blob:'), 'recording can be played'); ok(await pg.evaluate("fetch(document.getElementById('xaud').src).then(r=>r.blob()).then(b=>b.size)") > 1000, 'recording has sound in it')
        await pg.click('#xgo'); ok(await T('#xlev') == 'Off' and await pg.is_disabled('#xrec'), 'microphone off'); await ctx.close()
    ctx, pg = await new(br, 1280, e); await pg.goto(B + 'check/'); ok(await pg.evaluate("navigator.mediaDevices.getUserMedia({audio:true}).then(()=>'open',x=>x.name)") == 'NotAllowedError', 'the main page cannot open the microphone'); await ctx.close(); e = [x for x in e if 'Permissions policy' not in x]; ok(not e, f'media errors {e[:3]}')
async def denied(br):
    for u, w in (('webcam-test/', 'webcam'), ('microphone-test/', 'microphone')):
        ctx, pg = await new(br); await pg.add_init_script("navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('no',window.__err||'NotAllowedError'))"); await pg.goto(B + u); await pg.click('#xgo'); await pg.wait_for_timeout(150); m = await pg.inner_text('#xmsg'); ok('not allowed' in m and w in m, f'{w} refused is explained')
        for n, t in (('NotFoundError', 'was found'), ('NotReadableError', 'Another app'), ('OddError', 'Reload the page')): await pg.evaluate(f"window.__err='{n}'"); await pg.click('#xgo'); await pg.wait_for_timeout(100); ok(t in await pg.inner_text('#xmsg'), f'{w} {n}')
        await ctx.close()
PAD = "window.__p={index:0,id:'Xbox 360 Controller (STANDARD GAMEPAD Vendor: 045e Product: 028e)',mapping:'standard',buttons:Array.from({length:17},()=>({pressed:false,value:0})),axes:[0,0,.2,0],vibrationActuator:{playEffect:()=>{window.__v=1;return Promise.resolve()}}};window.__on=false;navigator.getGamepads=()=>window.__on?[window.__p]:[null]"
async def pad(br):
    e = []; ctx, pg = await new(br, 1280, e); T = pg.inner_text; await pg.add_init_script(PAD); await pg.goto(B + 'gamepad-test/'); ok(await pg.is_visible('#gwait'), 'waits'); await pg.evaluate("window.__on=true;dispatchEvent(new Event('gamepadconnected'))"); await pg.wait_for_timeout(2200)
    ok(await T('#gname') == 'Xbox 360 Controller' and await pg.locator('.gb').count() == 17, f'gamepad shown {await T("#gname")}'); em = await pg.locator('.gs em').all_inner_texts(); ok('middle' in em[0] and em[1].startswith('Drift: 20%'), f'drift {em}')
    await pg.evaluate("__p.buttons[0]={pressed:true,value:1};__p.axes[0]=.8"); await pg.wait_for_timeout(150); ok(await pg.locator('.gb.down').count() == 1 and (await T('#gcount')).startswith('1 of 17') and '0.80' in await pg.locator('.gs span').first.inner_text(), 'button and stick'); await pg.click('#gvib'); ok(await pg.evaluate('window.__v') == 1, 'vibration')
    await pg.click('#ckv [data-s=bad]'); ok('stick drift found' in await T('#ckvs'), 'drift goes into the report'); await pg.evaluate("window.__on=false"); await pg.wait_for_timeout(150); ok(await pg.is_visible('#gwait'), 'unplugged'); await ctx.close(); ok(not e, f'gamepad errors {e[:3]}')
async def hub(br, w):
    e = []; ctx, pg = await new(br, w, e); T = pg.inner_text; await pg.goto(B + 'check/'); ok(not await pg.is_visible('#hrep') and await pg.locator('.ckl li').count() == 8, f'[{w}] eight checks, no report yet'); await pg.keyboard.press('k'); ok(await T('#hbig') == 'K' and '1 key answers' in await T('#row-keyboard .st') and await pg.locator('#hkb .seen').count() == 1, 'the drawing answers'); await pg.mouse.move(200, 300); await pg.mouse.move(210, 320); ok('Moves' in await T('#row-mouse .st'), 'mouse answers'); await pg.wait_for_timeout(1700); ok('Hz' in await T('#row-screen .st'), 'screen measured')
    for i, u in enumerate(P[1:]): await pg.goto(B + u + '/'); await pg.click('#ckv [data-s=' + ('bad' if i == 5 else 'ok') + ']'); nx = await pg.get_attribute('#ckvn', 'href'); ok(nx == '../' + P[1:][(i + 1) % 8] + '/', f'next after {u}')
    await pg.goto(B + 'check/'); ok('8 of 8 checked, 1 problem' in await T('#hsum') and await pg.is_visible('#hrep') and 'Has a problem' in await T('#row-webcam .st'), f'[{w}] sum {await T("#hsum")}'); await pg.fill('#hname', 'HP <b>laptop</b>'); await pg.evaluate(CLIP); await pg.click('#hcopy'); await pg.wait_for_timeout(50); r = await pg.evaluate('__c'); ok('HP <b>laptop</b>' in r and 'Webcam: HAS A PROBLEM' in r and 'Keyboard: works' in r and 'Filled in by the person' in r, f'report {r!r}')
    await pg.reload(); ok(await pg.input_value('#hname') == 'HP <b>laptop</b>', 'name kept'); await pg.evaluate("localStorage.setItem('dilia-check-v1','{\"r\":{\"keyboard\":{\"s\":\"x\"},\"mic\":5},\"name\":7}')"); await pg.reload(); ok('Nothing checked' in await T('#hsum'), 'broken saved data is ignored')
    await pg.goto(B + 'keyboard-test/'); await pg.click('#ckv [data-s=ok]'); await pg.goto(B + 'check/'); await pg.click('#hclear'); ok('again' in await T('#hclear') and '1 of 8' in await T('#hsum'), 'asks before clearing'); await pg.click('#hclear'); ok(await pg.evaluate("localStorage.getItem('dilia-check-v1')") is None and not await pg.is_visible('#hrep'), 'cleared'); await ctx.close(); ok(not e, f'[{w}] main page errors {e[:3]}')
OVER = """()=>{const h=document.querySelector('header.nav');if(!h||!h.offsetHeight)return[];const v=[...h.querySelectorAll('.brand .wm .w,.brand svg,.links a,.links button,.wrap>button,.wrap>a.st-nav')].filter(x=>x.getBoundingClientRect().width).map(x=>{const g=document.createRange();g.selectNodeContents(x);const a=x.getBoundingClientRect(),b=x.closest('.links')?g.getBoundingClientRect():a;return{n:x.textContent.trim().slice(0,8)||x.tagName,l:Math.min(a.left,b.left),r:Math.max(a.right,b.right),t:a.top,b:a.bottom}}),o=[];for(let i=0;i<v.length;i++){if(v[i].r>innerWidth+1||v[i].l<0)o.push(v[i].n+' outside');for(let j=i+1;j<v.length;j++){const A=v[i],B=v[j];if(A.l<B.r-1&&B.l<A.r-1&&A.t<B.b-1&&B.t<A.b-1)o.push(A.n+' over '+B.n)}}return o}"""
async def menu(br):
    for w in (320, 360, 390, 430, 480, 481, 600, 640, 641, 700, 768, 1024):
        ctx, pg = await new(br, w)
        for u in ('', 'scan-to-pdf/', 'check/', 'play/', 'life/', 'news/', 'tools.html', 'qr/', 'blog/'):
            await pg.goto(B + u); await pg.wait_for_timeout(100); o = await pg.evaluate(OVER); ok(not o, f'[{w}] menu on /{u}: {o[:3]}')
        await pg.goto(B + 'check/'); ok(await pg.get_attribute('nav.links a.area-c', 'aria-current') == 'page', 'Check is marked in the menu'); 
        for u in P: await pg.goto(B + u + '/'); ok(await pg.evaluate('document.documentElement.scrollWidth') <= w, f'[{w}] {u} sideways scroll')
        await ctx.close()
async def main():
    headers()
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'])
        for w in (390, 1280): await keys(br, w); await hub(br, w)
        await mouse(br); await screens(br); await sound(br); await media(br); await denied(br); await pad(br); await menu(br); await br.close()
    print(f'check: {n_ok} ok, {len(bad)} failed'); sys.exit(bool(bad))
asyncio.run(main())
