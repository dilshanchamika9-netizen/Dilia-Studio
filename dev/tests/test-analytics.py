"""Visit counting (Cloudflare Web Analytics): it loads and can send ONLY on the allow-listed pages of the live host.
Browser requests for https://getdilia.com are answered from the strict local server (port 8766, real _headers);
Cloudflare is replaced by a stand-in script, so nothing leaves this machine.
Run: python3 dev/tests/serve.py &  then  python3 dev/tests/test-analytics.py"""
import sys, pathlib, importlib.util, urllib.request, urllib.error
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parents[2]
s = importlib.util.spec_from_file_location('analytics', str(ROOT / 'dev' / 'analytics.py')); AN = importlib.util.module_from_spec(s); s.loader.exec_module(AN)
FAKE = "const t=document.querySelector('script[data-cf-beacon]').dataset.cfBeacon;fetch('https://cloudflareinsights.com/cdn-cgi/rum',{method:'POST',body:t})"
n = 0; bad = []
def check(ok, what):
    global n; n += 1
    if not ok: bad.append(what)
def site(route):
    u = route.request.url.replace('https://getdilia.com/', 'http://127.0.0.1:8766/')
    try: r = urllib.request.urlopen(u)
    except urllib.error.HTTPError as e: r = e
    h = {}
    for k, v in r.headers.items():
        k = k.lower()
        if k != 'content-length': h[k] = h[k] + ', ' + v if k in h else v
    route.fulfill(status=r.status, headers=h, body=r.read())
YES = ['privacy/', 'tools.html', 'pdf/', 'play/', 'life/', 'news/', 'blog/', 'blog/merge-pdf-files/', 'public-holidays/', 'public-holidays/germany/2027/', 'chess/', 'stopwatch/'] + sorted(p.replace('index.html', '') for p in AN.PAGES)
YES = list(dict.fromkeys(YES))
NO = ['', 'merge-pdf/', 'compress-pdf/', 'compress-image/', 'word-counter/', 'wifi-qr-code-generator/', 'age-calculator/', 'pdf-reader/', 'trip-planner/', 'holiday-planner/', 'world-clock/', 'country-card/', 'daily-sudoku/', 'daily-path/', 'path-puzzle/', 'wheel-spinner/', 'score-keeper/', 'document-expiry/', 'no-such-page/']
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    def visit(path):
        ctx = br.new_context(service_workers='block'); seen = []; csp = []
        ctx.route('**/*', lambda r: r.abort())
        ctx.route('https://getdilia.com/**', site)
        ctx.route('https://static.cloudflareinsights.com/**', lambda r: (seen.append('script'), r.fulfill(status=200, headers={'content-type': 'text/javascript', 'access-control-allow-origin': '*'}, body=FAKE)))
        ctx.route('https://cloudflareinsights.com/**', lambda r: (seen.append('send ' + r.request.method), r.fulfill(status=204, headers={'access-control-allow-origin': '*'})))
        g = ctx.new_page()
        g.on('console', lambda m: csp.append(m.text) if 'Content Security' in m.text else None)
        g.goto('https://getdilia.com/' + path, wait_until='load'); g.wait_for_timeout(700)
        return ctx, g, seen, csp
    for path in YES:
        ctx, g, seen, csp = visit(path)
        check(seen == ['script', 'send POST'], f'{path}: expected one load and one send, got {seen}')
        check(not csp, f'{path}: policy error {csp[:1]}')
        ctx.close()
    for path in NO:
        ctx, g, seen, csp = visit(path)
        check(seen == [], f'/{path}: analytics must not run, got {seen}')
        check(g.locator('script[data-cf-beacon]').count() == 0, f'/{path}: beacon tag present')
        if path != 'pdf-reader/':   # even if something tried, the page policy blocks both hosts
            g.evaluate("""async () => { const s = document.createElement('script'); s.src = 'https://static.cloudflareinsights.com/beacon.min.js'; document.head.append(s);
              try { await fetch('https://cloudflareinsights.com/cdn-cgi/rum', {method: 'POST', body: 'x'}) } catch (e) {} await new Promise(r => setTimeout(r, 300)) }""")
            check(seen == [], f'/{path}: policy did not block analytics hosts: {seen}')
        ctx.close()
    for path in ('public-holidays/#c=AE&y=2027', 'tools.html?q=salary', 'news/#ai'):
        ctx, g, seen, csp = visit(path); check(seen == [], f'{path}: must skip shared state and searches, got {seen}'); ctx.close()
    ctx = br.new_context(); g = ctx.new_page(); out = []
    g.on('request', lambda r: out.append(r.url) if 'cloudflare' in r.url else None)
    g.goto('http://127.0.0.1:8766/chess/'); g.wait_for_timeout(600); check(out == [], 'runs outside the live host'); ctx.close()
    br.close()
for p_ in AN.PAGES: check((ROOT / p_).exists(), 'listed page missing: ' + p_)
print(n, 'checks,', len(bad), 'failed')
for b in bad: print(' ', b)
sys.exit(1 if bad else 0)
