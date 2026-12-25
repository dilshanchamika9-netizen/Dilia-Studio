"""Home page (design system v1) and the Life / Play area hubs, under the real _headers (port 8766).
Checks: no script/CSP errors, no outside requests, no sideways scroll at 1440/820/390, today strip correct,
tool of the day and every link on these pages resolve, Tools door counts match the tool list, search and file drop still work.
Run: python3 dev/tests/serve.py &  then  python3 dev/tests/test-home.py"""
import asyncio, datetime, sys, urllib.request
from playwright.async_api import async_playwright
B = 'http://127.0.0.1:8766/'
fails, n = [], 0
def ok(cond, msg):
    global n; n += 1
    if not cond: fails.append(msg)
async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for path in ('', 'life/', 'play/'):
            for w in (1440, 820, 390):
                pg = await (await br.new_context(viewport={'width': w, 'height': 900}, timezone_id='Asia/Dubai')).new_page(); msgs = []
                pg.on('console', lambda m: msgs.append(m.text) if m.type == 'error' or 'Content Security' in m.text else None)
                pg.on('pageerror', lambda e: msgs.append(str(e)))
                pg.on('request', lambda r: msgs.append('OUTSIDE ' + r.url) if not r.url.startswith((B, 'data:', 'blob:', 'about:')) else None)
                r = await pg.goto(B + path, wait_until='load'); await pg.wait_for_timeout(500)
                ok(r.status == 200, f'{path or "/"} status {r.status}')
                ok(not msgs, f'{path or "/"} @{w}: {msgs[:2]}')
                sw = await pg.evaluate('document.documentElement.scrollWidth')
                ok(sw <= w, f'{path or "/"} @{w}: sideways scroll {sw}px')
                # tap targets in the doors / cards are visible and not clipped
                ok(await pg.evaluate("[...document.querySelectorAll('h1')].every(h=>h.getBoundingClientRect().right<=innerWidth+1)"), f'{path or "/"} @{w}: heading clipped')
                if w == 1440:
                    hrefs = await pg.evaluate("[...document.querySelectorAll('main a[href], footer a[href], header a[href]')].map(a=>a.href)")
                    for h in sorted(set(hrefs)):
                        if not h.startswith(B) or '#' in h: continue
                        try: code = urllib.request.urlopen(h).status
                        except Exception as e: code = str(e)
                        ok(code == 200, f'{path or "/"}: link {h} -> {code}')
                if path == '' and w == 1440:
                    import zoneinfo; now = datetime.datetime.now(zoneinfo.ZoneInfo('Asia/Dubai')).date()
                    ok(now.strftime('%A') in await pg.inner_text('#t-date'), 'today strip: weekday wrong')
                    ok(now.strftime('%B') in await pg.inner_text('#t-date'), 'today strip: month wrong')
                    cnt = int(await pg.evaluate("document.body.dataset.tools"))
                    ready = await pg.evaluate("DiliaSearch.all().filter(t=>t.ready && t.group!=='Play').length")
                    ok(cnt == ready and cnt > 100, f'tool count {cnt} vs {ready}')
                    items = await pg.evaluate("[...document.querySelectorAll('[data-count]')].map(l=>parseInt(l.textContent))")
                    ok(len(items) == 5 and sum(items) == ready, f'toolkit counts {items} sum != {ready}')
                    ok(await pg.locator('#mu a').count() == 8, 'most used tools missing')
                    tl = await pg.get_attribute('#t-tool', 'href')
                    ok(tl and tl.endswith('/') and (await pg.inner_text('#t-tn')).strip(), 'tool of the day missing')
                    ok(not await pg.is_visible('#plist'), 'search list shows before the box is used')
                    # Planets are gone (DR-02 D3); the live demo shows instead
                    ok(await pg.locator('.planet').count() == 0 and (await pg.locator('.ed-demo').is_visible() or w < 1000), 'demo / planets')
                    # Microsoft Store (owner 28 Nov 2026): shown to everyone, every Store link goes to the real listing in a new tab
                    st = await pg.evaluate("[...document.querySelectorAll('a[href*=\"apps.microsoft.com\"]')].map(a=>[a.href,a.target,a.rel])")
                    ok(len(st) == 2 and all(h == 'https://apps.microsoft.com/detail/9P8PSN4PBZ5H' and t == '_blank' and 'noopener' in r for h,t,r in st), f'store links {st}')
                    # owner 25 Dec 2026: Dilia Scan opens the page, Check has a live panel, the Store sits further down
                    ok(await pg.inner_text('h1') == 'Paper in.\nPDF out.' and await pg.get_attribute('.fx-main', 'href') == 'scan-to-pdf/#scCam', 'scan is not first')
                    ok(await pg.evaluate("document.querySelector('.fx-main').getBoundingClientRect().bottom") < 800, 'scan button not on the first screen')
                    ok(await pg.evaluate("[...document.querySelectorAll('header .links>*')].map(a=>a.textContent.trim()).join()") == 'Tools,Scan,Life,Play,Pulse,Check', 'menu order')
                    y = await pg.evaluate("['.fx-hero','#pl-drop','.fx-check','#h-today','.st-ms'].map(q=>document.querySelector(q).getBoundingClientRect().top)"); ok(y == sorted(y) and y[4] > 3000, f'order of the page {y}')
                    ok(await pg.locator('.fx-inst a').count() == 8 and await pg.locator('.fx-doors a').count() == 9, 'eight checks, nine doors')
                    await pg.wait_for_timeout(5600); ok(await pg.input_value('#fx-r') == '100', 'the paper finishes as a scan'); await pg.evaluate("()=>{const r=document.getElementById('fx-r');r.value=0;r.dispatchEvent(new Event('input'))}"); ok('100%' in await pg.evaluate("document.getElementById('fx-clean').style.clipPath"), 'the slider goes back to the photo')
                    await pg.keyboard.press('g'); ok(await pg.inner_text('#iv-key') == 'G' and 'works' in await pg.inner_text('#cv-key'), 'the Check panel answers to a key')
                    await pg.focus('#q'); await pg.keyboard.press('z'); ok(await pg.inner_text('#iv-key') == 'G', 'typing in the search box is not a key check'); await pg.fill('#q', ''); await pg.evaluate("document.activeElement.blur()")
                    ok(await pg.evaluate('document.documentElement.scrollWidth') <= w, 'page scrolls sideways')
                    ok('Emily Carter' in await pg.inner_html('.st-sig'), 'signature name')
                    # Today: life card shows a holiday (UAE time zone in this test), read card is a real guide
                    ok(await pg.get_attribute('#t-read', 'href') != 'blog/', 'guide of the day missing')
                    lt = await pg.inner_text('#t-lt'); ok(any(x in lt for x in (' in ', ' today', ' tomorrow')) and 'United Arab Emirates' in await pg.inner_text('#t-sub'), f'next holiday card: {lt}')
                    # the big card shows Pulse's top story of today with its picture and the next two (same daily set as the Pulse page)
                    await pg.evaluate("document.getElementById('h-today').scrollIntoView()"); await pg.wait_for_timeout(900)
                    import json as _j, datetime as _d
                    TP = _j.loads(urllib.request.urlopen('http://127.0.0.1:8766/news/top.json').read()); dd = await pg.evaluate("(() => { const n = new Date(); return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) / 864e5; })()"); k0 = max(0, dd - _d.date.fromisoformat(TP['day']).toordinal() + 719163); w0 = [TP['set'][int(k0 * min(TP['top'], len(TP['set'])) + j) % len(TP['set'])] for j in range(3)]
                    ok(await pg.inner_text('#t-nt') == w0[0]['t'] and (await pg.get_attribute('#t-big', 'href')) == 'news/' + w0[0]['s'] + '/', 'Pulse top story on Home'); ok(await pg.locator('#t-nimg img').count() == w0[0]['i'], 'Pulse picture on Home'); ok(await pg.locator('#t-next strong').all_inner_texts() == [x['t'] for x in w0[1:]], 'the next two stories')
                    ok(await pg.locator('#t-board svg text').count() >= 4 and 'Daily path #' in await pg.inner_text('#t-pz'), 'daily path card shows the board')
                    gs = await pg.evaluate("[...new Set([...document.querySelectorAll('#mu a, .kit, a.tdc, #t-pulse a, #t-read')].map(a=>a.href))]")
                    for h in gs:
                        try: code = urllib.request.urlopen(h).status
                        except Exception as e: code = str(e)
                        ok(code == 200, f'home link {h} -> {code}')
                    # Light by default; the switch turns dark and is remembered
                    ok(await pg.evaluate("document.documentElement.dataset.theme") is None, 'not light by default')
                    await pg.click('.themebtn'); await pg.reload(); await pg.wait_for_timeout(300)
                    ok(await pg.evaluate("document.documentElement.dataset.theme") == 'dark', 'dark not remembered')
                    await pg.click('.themebtn'); ok(await pg.evaluate("localStorage.getItem('dilia-theme')") == 'light', 'light not saved')
                    await pg.fill('#q', 'merge'); await pg.wait_for_timeout(200)
                    ok('Merge' in await pg.inner_text('#plist'), 'search: "merge" not found')
                    # drop a PDF on the page: the tool chooser opens with PDF tools
                    await pg.evaluate("""()=>{const dt=new DataTransfer();dt.items.add(new File(['%PDF-1.4'],'a.pdf',{type:'application/pdf'}));
                      for(const t of ['dragenter','drop'])window.dispatchEvent(new DragEvent(t,{dataTransfer:dt,bubbles:true,cancelable:true}));}""")
                    await pg.wait_for_timeout(200)
                    await pg.wait_for_timeout(1500)
                    ok('/edit-pdf/' in pg.url, f'file drop: a PDF did not go straight to the PDF editor ({pg.url})')
                await pg.close()
        await br.close()
    print(n, 'checks,', len(fails), 'failed')
    for f in fails: print('  FAIL', f)
    sys.exit(1 if fails else 0)
asyncio.run(main())
