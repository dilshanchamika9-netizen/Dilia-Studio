"""Where is it now?: clues for every city, the pick order, a full game won and lost, reload, share, both widths and themes. serve.py must run."""
import asyncio, datetime, json, pathlib, subprocess, sys
from playwright.async_api import async_playwright
B = 'http://127.0.0.1:8766/'; ROOT = pathlib.Path(__file__).resolve().parents[2]; n_ok = 0; bad = []
def ok(c, m):
    global n_ok
    if c: n_ok += 1
    else: bad.append(m); print('FAIL', m)
NODE = r"""
const R=process.cwd()+'/assets/';global.window=global;require(R+'cities.js');require(R+'citygeo.js');const S=require(R+'sunmath.js'),G=require(R+'playgen.js'),W=require(R+'where-game.js'),D=require(R+'countrydata.json').countries,C=DiliaCities,dn=new Intl.DisplayNames(['en'],{type:'region'});
const cl=(k,i)=>{const c=C[i];return W.clues(k,c,DiliaCityGeo[c[0]],S,D[c[2]],require(R+'holidays/'+c[2]+'.json'),dn.of(c[2])).map(x=>x[1])},out={n:C.length,bad:[],leak:[]};
for(const k of ['2026-12-24','2027-03-29','2027-07-01','2028-02-29','2030-10-15'])C.forEach((c,i)=>{const l=cl(k,i);if(l.length!==5||l.some(x=>!x||/undefined|NaN|null/.test(x)))out.bad.push(k+c[0]);if(l.slice(0,4).join(' ').replace(/noon in London/,'').includes(c[0])||l.slice(0,4).join(' ').includes(dn.of(c[2])))out.leak.push(k+c[0]+l[3])});
const day=d=>new Date(Date.UTC(2026,10,23+d)).toISOString().slice(0,10),r=[0,1,2].map(q=>Array.from({length:79},(_,d)=>W.pick(day(q*79+d),C,G)));
out.rounds=r.map(x=>new Set(x).size);out.same=JSON.stringify(r[0])===JSON.stringify(r[1]);out.skip=r.flat().some(i=>['Vancouver','Casablanca'].includes(C[i][0]));
const id=n=>C.findIndex(c=>c[0]===n),g=n=>DiliaCityGeo[n];out.dubai=cl('2026-12-24',id('Dubai'));out.dhaka=cl('2026-12-24',id('Dhaka'))[2];out.male=cl('2026-12-24',id('Male'))[2];out.akl=cl('2026-12-24',id('Auckland'))[0];out.ldn=cl('2026-07-01',id('Dubai'))[0];
out.d=Math.round(W.dist(g('London'),g('New York')));out.dir=[W.dir(g('London'),g('New York'))[1],W.dir(g('Dubai'),g('Moscow'))[1],W.dir(g('Tokyo'),g('Sydney'))[1]];console.log(JSON.stringify(out))"""
def data():
    r = subprocess.run(['node', '-e', NODE], cwd=ROOT, capture_output=True, text=True); assert r.returncode == 0, r.stderr[:400]; o = json.loads(r.stdout)
    ok(o['n'] == 81 and not o['bad'], f'clues complete {o["bad"][:4]}'); ok(not o['leak'], f'first four clues never name the place {o["leak"][:4]}')
    ok(o['rounds'] == [79] * 3 and not o['same'] and not o['skip'], f'every city once per round {o["rounds"]}')
    ok('16:00' in o['dubai'][0] and '07:01' in o['dubai'][1] and '17:35' in o['dubai'][1] and 'Saturday and Sunday' in o['dubai'][2] and '+971' in o['dubai'][4], f'Dubai {o["dubai"]}')
    ok('15:00' in o['ldn'], 'Dubai in summer time'); ok('next day' in o['akl'], o['akl']); ok('Friday and Saturday' in o['dhaka'] and 'Friday and Saturday' in o['male'], 'Dhaka and Male weekend')
    ok(5540 < o['d'] < 5600 and o['dir'][1] in ('north', 'northwest') and o['dir'][2] == 'south', f'distance {o["d"]} {o["dir"]}')
KEY = '2026-12-24'
async def fresh(br, w, e, when=KEY + 'T10:00:00', **k):
    ctx = await br.new_context(viewport={'width': w, 'height': 900}, timezone_id=k.pop('tz', 'Asia/Dubai'), **k); pg = await ctx.new_page(); await pg.clock.install(time=datetime.datetime.fromisoformat(when + '+04:00'))
    pg.on('pageerror', lambda x: e.append(str(x))); pg.on('console', lambda m: m.type == 'error' and e.append(m.text)); pg.on('request', lambda r: r.url.startswith(('http://127', 'data:', 'blob:')) or e.append('OUT ' + r.url)); return ctx, pg
async def until(pg, js):
    for _ in range(80):
        if await pg.evaluate(js): return
        await pg.wait_for_timeout(50)
    ok(False, 'never became true: ' + js)
async def load(pg): await pg.goto(B + 'where-is-it-now/'); await until(pg, "document.querySelector('#wclues .new span').textContent.startsWith('When')")
async def pick(pg, name):
    await pg.fill('#wq', name[:5]); await pg.locator('#wcity button', has_text=name).first.click(); ok(name in await pg.inner_text('#wgo'), 'button names the city'); await pg.click('#wgo')
async def play(br, w):
    e = []; ctx, pg = await fresh(br, w, e); await load(pg)
    A = await pg.evaluate("DiliaCities[WhereGame.answer()][0]"); wrong = [c for c in ('London', 'Tokyo', 'Lima', 'Cairo', 'Sydney', 'Oslo') if c != A]
    ok(await pg.locator('#wclues li:not(.shut)').count() == 1 and await pg.is_disabled('#wgo'), f'[{w}] one clue at the start')
    ok(A not in await pg.inner_text('main .gwrap > div:nth-child(2) #wclues'), 'no answer in the clues'); ok(await pg.evaluate('document.documentElement.scrollWidth') <= w, f'[{w}] sideways scroll')
    ok(await pg.evaluate("(()=>{const c=document.getElementById('wmap'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,s=new Set();for(let i=0;i<d.length;i+=4000)s.add(d[i]+','+d[i+1]);return s.size})()") >= 3, f'[{w}] map drawn')
    await pick(pg, wrong[0]); ok(await pg.locator('#wclues li:not(.shut)').count() == 2 and 'km away' in await pg.inner_text('#wguess') and await pg.inner_text('#wleft') == '4', f'[{w}] second clue and distance')
    await pg.fill('#wq', wrong[0]); ok(await pg.locator('#wcity button:disabled').count() == 1 and await pg.is_disabled('#wgo'), 'same city twice is refused')
    await pg.fill('#wq', 'zzz'); ok('No city' in await pg.inner_text('#wcity'), 'empty search explained'); await pg.fill('#wq', 'japan'); ok(await pg.inner_text('#wcity') == 'Tokyo', 'search by country')
    await pg.reload(); await until(pg, "document.querySelectorAll('#wclues li:not(.shut)').length===2"); ok(await pg.locator('#wguess li').count() == 1, f'[{w}] kept after reload')
    await pg.goto(B + 'play/'); await pg.wait_for_timeout(200); ok(await pg.inner_text('#s-where') == 'Continue', 'hub: continue'); await load0(pg)
    await pg.fill('#wq', A); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(300)
    ok(await pg.is_visible('#done') and A in await pg.inner_text('#dtime') and '2 guesses' in await pg.inner_text('#dline') and not await pg.is_visible('#wpick') and await pg.inner_text('#streak') == '1', f'[{w}] won')
    ok(await pg.evaluate("Celebrate && window.__celebrations") == 1, f'[{w}] win is celebrated')
    await pg.evaluate("navigator.share=undefined;navigator.canShare=undefined;window.__c='';Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>{window.__c=t;return Promise.resolve()}},configurable:true})"); await pg.click('#share'); await pg.wait_for_timeout(200); c = await pg.evaluate('window.__c')
    ok('2/5' in c and '🟩' in c and A not in c and 'where-is-it-now/' in c, f'[{w}] share keeps the secret {c!r}')
    href = await pg.get_attribute('#dcard', 'href'); await pg.goto(B + 'play/'); await pg.wait_for_timeout(200); ok('Found in 2' in await pg.inner_text('#s-where') and await pg.inner_text('#hjoin') == '0 of 6 joined', 'hub: found, the six are untouched')
    await pg.goto(B + href.replace('../', '')); await pg.wait_for_timeout(500); cc = href.split('#c=')[1]; ok(await pg.evaluate("document.getElementById('ccname').textContent") == await pg.evaluate(f"new Intl.DisplayNames(['en'],{{type:'region'}}).of('{cc}')"), 'country card opens the right country')
    await ctx.close()
    ctx, pg = await fresh(br, w, e); await load(pg)
    for c in wrong[:5]: await pick(pg, c)
    ok('Not this time' in (await pg.inner_text('#deb')).capitalize() and A in await pg.inner_text('#dtime') and await pg.inner_text('#streak') == '0' and not await pg.evaluate('window.__celebrations||0'), f'[{w}] lost: {await pg.inner_text("#deb")}')
    await pg.reload(); await until(pg, "document.getElementById('done').classList.contains('on')"); ok(not await pg.is_visible('#wpick'), 'lost game stays finished'); await ctx.close()
    ok(not e, f'[{w}] errors {e[:3]}')
async def load0(pg): await pg.goto(B + 'where-is-it-now/'); await until(pg, "document.querySelectorAll('#wclues li:not(.shut)').length===2")
async def same(br):
    e = []; seen = set()
    for tz in ('Asia/Dubai', 'America/New_York', 'Asia/Tokyo'):
        ctx, pg = await fresh(br, 390, e, tz=tz, when=KEY + 'T18:00:00'); await load(pg); seen.add(await pg.evaluate("DiliaPlay.today()+WhereGame.answer()") + await pg.inner_text('#wclues li:first-child span')); await ctx.close()
    ok(len(seen) == 1, f'same city and clue everywhere {seen}')
    ctx, pg = await fresh(br, 390, e); await pg.route('**/holidays/*.json', lambda r: r.abort()); await pg.goto(B + 'where-is-it-now/'); await pg.wait_for_timeout(600); ok('could not be loaded' in await pg.inner_text('#msg'), 'says when clues cannot load'); await ctx.close()
async def main():
    data()
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        for w in (390, 1280): await play(br, w)
        await same(br); await br.close()
    print(f'where: {n_ok} ok, {len(bad)} failed'); sys.exit(bool(bad))
asyncio.run(main())
