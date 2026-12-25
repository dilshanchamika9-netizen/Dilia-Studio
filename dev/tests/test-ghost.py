"""Ghost Race: code format (Node), a full race in both games, bad links, the page. python3 dev/tests/serve.py must run."""
import asyncio, datetime, json, pathlib, subprocess, sys
from playwright.async_api import async_playwright
B = 'http://127.0.0.1:8766/'; ROOT = pathlib.Path(__file__).resolve().parents[2]
n_ok = 0; bad = []
def ok(c, m):
    global n_ok
    if c: n_ok += 1
    else: bad.append(m); print('FAIL', m)
KEY = '2026-12-24'
def node(expr):
    r = subprocess.run(['node', '-e', f"const Q=require('./assets/ghost.js');console.log(JSON.stringify({expr}))"], cwd=ROOT, capture_output=True, text=True); assert r.returncode == 0, r.stderr[:300]; return json.loads(r.stdout)

def codes():
    T = list(range(0, 360, 10)); c = node(f"Q.encode('p','{KEY}',0,{json.dumps(T)})")
    ok(node(f"Q.decode('#{c}','{KEY}')") == {'game': 'p', 'key': KEY, 'hints': 0, 'times': T}, 'round trip')
    ok(len(c) < 150, f'path code length {len(c)}')
    ok(node(f"Q.decode('#{c}','2026-12-23')") is not None, 'one day ahead (time zones) is allowed')
    ok(node(f"Q.decode('#{c}','2026-12-22')") is None, 'two days ahead is refused')
    ok(node(f"Q.decode('#{c}','2027-03-01')") is not None, 'an old link still works')
    for x in ('', '#', '#r=', '#easy', c[:-30].replace('-0-', '-0-<script>'), c + '<img src=x>', c + '&x=1', c.replace('20261224', '20261324'), c.replace('20261224', '20260230'), c.replace('20261224', '20251224'), c.replace('r=1p', 'r=2p'), c.replace('r=1p', 'r=1z'), 'r=1p20261224-0-' + '.'.join(['zzzz'] * 36), 'r=1p20261224-0-' + '.'.join(['0'] * 36), 'r=1p20261224-0-' + '.'.join(['1'] * 400), 'A' * 100000):
        ok(node(f"Q.decode({json.dumps('#' + x)},'{KEY}')") is None, f'accepted: {x[:60]}')
    ok(node("Q.count([0,10,20],1)") == 2 and node("Q.count([0,10,20],0.5)") == 1, 'count at a time')
    ok(node("(()=>{const r=Q.recorder();r.at(3,1);r.at(2,5);r.at(5,4);return r.times})()") == [10, 10, 10, 40, 40], 'recorder never goes back')

CLIP = "navigator.share=undefined;window.__clip='';Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>{window.__clip=t;return Promise.resolve()}},configurable:true})"
async def fresh(br, w, errs, when=KEY + 'T10:00:00', **k):
    ctx = await br.new_context(viewport={'width': w, 'height': 900}, timezone_id='Asia/Dubai', **k); pg = await ctx.new_page()
    await pg.clock.install(time=datetime.datetime.fromisoformat(when + '+04:00'))
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text)); return ctx, pg

async def solve_path(pg, step=200, upto=None):
    Bd = await pg.evaluate('DiliaPathBoard()'); n = Bd['n']; p = Bd['path']
    await pg.focus('#board'); await pg.keyboard.press('ArrowRight')
    for a, b in list(zip(p, p[1:]))[:upto]:
        await pg.clock.run_for(step); await pg.keyboard.press({1: 'ArrowRight', -1: 'ArrowLeft', n: 'ArrowDown', -n: 'ArrowUp'}[b - a])
    return Bd
async def solve_sud(pg, step=300, upto=None):
    Bd = await pg.evaluate('DiliaSudokuBoard()'); todo = [i for i in range(81) if not Bd['grid'][i]]
    for i in todo[:upto]:
        await pg.locator('#sgrid .pcell').nth(i).click(); await pg.clock.run_for(step); await pg.keyboard.press(str(Bd['solution'][i]))
    return Bd
async def challenge(pg):
    await pg.evaluate(CLIP); await pg.click('#chal'); await pg.clock.run_for(100); return await pg.evaluate('window.__clip')

async def race(br, w, path, solve, name):
    e = []; ctx, pg = await fresh(br, w, e); await pg.goto(B + path); await pg.clock.run_for(300)
    ok(not await pg.is_visible('#race') and not await pg.is_visible('#chal'), f'[{w}] {name}: race parts hidden in a normal game')
    await solve(pg, 300); await pg.clock.run_for(300)
    ok(await pg.is_visible('#chal') and await pg.is_visible('#share'), f'[{w}] {name}: challenge button after the win')
    text = await challenge(pg); url = text.split(' ')[-1]
    ok(url.startswith(B + path + '#r=1') and 'Race my ghost' in text and name in text, f'[{w}] {name}: link text {text[:120]}')
    await pg.goto(B + 'play/'); await pg.goto(B + path + ('#easy' if 'sudoku' in path else '')); await pg.clock.run_for(300)
    ok(await challenge(pg) == text, f'[{w}] {name}: same link after coming back')
    if path == 'daily-sudoku/':
        sol = ''.join(map(str, (await pg.evaluate('DiliaSudokuBoard()'))['solution'])); ok(sol not in url, 'solution not in the link')
    await ctx.close()
    # the friend, two days later, wins
    ctx, pg = await fresh(br, w, e, '2026-12-26T09:00:00'); await pg.goto(url); await pg.clock.run_for(300)
    ok(await pg.is_visible('#race') and 'first move' in await pg.inner_text('#race .gr-m'), f'[{w}] {name}: race panel shown')
    ok(await pg.evaluate("document.documentElement.scrollWidth") <= w, f'[{w}] {name}: no sideways scroll')
    ok('24 Dec' in await pg.inner_text('#race') or 'December 24' in await pg.inner_text('#race') or 'Dec 24' in await pg.inner_text('#race'), f'[{w}] {name}: board date {await pg.inner_text("#race")}')
    await pg.clock.run_for(5000); ok(await pg.evaluate("document.querySelector('.gr-r.gh i').style.width") in ('', '0%'), f'[{w}] {name}: ghost waits for the first move')
    await solve(pg, 100, 6); await pg.clock.run_for(100); ok('ahead' in await pg.inner_text('#race .gr-m') or 'Neck' in await pg.inner_text('#race .gr-m'), f'[{w}] {name}: live line {await pg.inner_text("#race .gr-m")}')
    good = False
    for _ in range(12):                                  # the bars glide to their length; a busy machine needs longer
        await pg.wait_for_timeout(300); await pg.clock.run_for(50); good = await pg.evaluate("[...document.querySelectorAll('.gr-b')].every(b=>Math.abs(b.firstChild.getBoundingClientRect().width/b.getBoundingClientRect().width*100-parseFloat(b.firstChild.style.width||0))<1)")
        if good: break
    ok(good, f'[{w}] {name}: bars drawn at their true length')
    await pg.reload(); await pg.clock.run_for(300); await solve(pg, 100); await pg.clock.run_for(300)
    ok('You beat the ghost by' in await pg.inner_text('#race .gr-m'), f'[{w}] {name}: win line {await pg.inner_text("#race .gr-m")}')
    ok('Send your own ghost back' in await pg.inner_text('#dline') and not await pg.is_visible('#share') and await pg.is_visible('#chal'), f'[{w}] {name}: end panel')
    ok(not await pg.evaluate("(JSON.parse(localStorage.getItem('dilia-play-v1')||'{}').days||{})['2026-12-24']"), f'[{w}] {name}: an old board is only a race')
    back = (await challenge(pg)).split(' ')[-1]; ok('#r=1' in back and '20261224' in back and back != url, f'[{w}] {name}: ghost sent back')
    await ctx.close()
    # same day, slower, first time: loses and it counts as today's puzzle; a second race does not change the result
    ctx, pg = await fresh(br, w, e); await pg.goto(url); await pg.clock.run_for(300); await solve(pg, 500); await pg.clock.run_for(300)
    ok('The ghost was' in await pg.inner_text('#race .gr-m') and 'faster' in await pg.inner_text('#race .gr-m'), f'[{w}] {name}: loss line {await pg.inner_text("#race .gr-m")}')
    d1 = await pg.evaluate("localStorage.getItem('dilia-play-v1')"); ok(d1 and KEY in d1 and await pg.is_visible('#share'), f'[{w}] {name}: counts for today')
    await pg.reload(); await pg.clock.run_for(300); await solve(pg, 100); await pg.clock.run_for(300)
    ok(await pg.evaluate("localStorage.getItem('dilia-play-v1')") == d1, f'[{w}] {name}: second race leaves the result alone')
    await ctx.close(); ok(not e, f'[{w}] {name} errors {e[:3]}')

async def broken(br):
    e = []
    for path, h in (('daily-path/', '#r=1p20261224-0-1.2.3.4'), ('daily-path/', '#r=<img src=x onerror=alert(1)>'), ('daily-sudoku/', '#r=1p20261224-0-1.2.3.4'), ('daily-sudoku/', '#r=1e20261224-0-1.2.3.4'), ('daily-path/', '#r=1p20271224-0-' + '.'.join(['5'] * 36))):
        ctx, pg = await fresh(br, 390, e); await pg.goto(B + path + h); await pg.clock.run_for(200)
        ok(not await pg.is_visible('#race') and 'not complete' in await pg.inner_text('#msg'), f'{path}{h[:30]}: says the link is not complete'); await ctx.close()
    ctx, pg = await fresh(br, 390, e); await pg.goto(B + 'path-puzzle/'); await pg.clock.run_for(200); await solve_path(pg, 50); await pg.clock.run_for(200)
    ok(await pg.is_visible('#done') and await pg.locator('#chal,#race').count() == 0, 'levels page has no race parts'); await ctx.close()
    # a save made before Ghost Race existed (no times) must not break
    ctx, pg = await fresh(br, 390, e); await pg.goto(B + 'daily-path/'); Bd = await solve_path(pg, 100, 5); k = f'dilia-play-save:path:{KEY}'
    await pg.evaluate(f"(()=>{{const s=JSON.parse(localStorage.getItem('{k}'));const o=s.d||s;delete o.g;localStorage.setItem('{k}',JSON.stringify(s))}})()"); await pg.reload(); await pg.clock.run_for(200)
    for a, b in list(zip(Bd['path'], Bd['path'][1:]))[5:]:
        await pg.focus('#board'); await pg.clock.run_for(50); await pg.keyboard.press({1: 'ArrowRight', -1: 'ArrowLeft', Bd['n']: 'ArrowDown', -Bd['n']: 'ArrowUp'}[b - a])
    await pg.clock.run_for(200); ok('#r=1p' in await challenge(pg), 'old save still gives a valid link'); await ctx.close()
    ok(not e, f'errors {e[:3]}')

async def page(br):
    for w in (390, 1280):
        for still in ('no-preference', 'reduce'):
            e = []; ctx, pg = await fresh(br, w, e, reduced_motion=still); await pg.goto(B + 'ghost-race/'); await pg.wait_for_timeout(400); await pg.clock.run_for(3000)
            a = await pg.evaluate("document.querySelector('.gr-r.you i').style.width"); await pg.clock.run_for(3000); b = await pg.evaluate("document.querySelector('.gr-r.you i').style.width")
            ok((a != b) if still == 'no-preference' else (a == b and a not in ('', '0%')), f'[{w} {still}] example {a} {b}')
            ok(await pg.evaluate('document.documentElement.scrollWidth') <= w, f'[{w}] page sideways scroll'); ok(not e, f'[{w}] page errors {e[:2]}'); await ctx.close()

async def main():
    codes()
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        for w in (390, 1280): await race(br, w, 'daily-path/', solve_path, 'Daily path'); await race(br, w, 'daily-sudoku/', solve_sud, 'Daily sudoku')
        await broken(br); await page(br); await br.close()
    print(f'ghost: {n_ok} ok, {len(bad)} failed'); sys.exit(bool(bad))
asyncio.run(main())
