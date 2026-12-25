"""Cloudflare Web Analytics: ONLY on the pages listed here (owner, 29 Nov 2026, Dilia Studio 06).
Check pages added on 25 Dec 2026 (owner). The keyboard test stays out (typed text), the webcam and microphone tests too (no outside script beside an open camera or microphone).
Never on the Home page, on pages that take files or typed text, or in the Dilia PDF app.
navpass calls apply() after it has put the strict policy on every page; allowed pages get the two extra hosts and the loader."""
import pathlib, re
ROOT = pathlib.Path(__file__).resolve().parent.parent
SCRIPT_HOST, SEND_HOST = 'https://static.cloudflareinsights.com', 'https://cloudflareinsights.com'
FOLDERS = ('blog/', 'news/', 'public-holidays/')
PAGES = {'tools.html'} | {f'{d}/index.html' for d in '''privacy pdf image text qr calc convert life play
 day-night-map festival-calendar stopwatch
 check mouse-test screen-test touch-screen-test speaker-test gamepad-test
 aim-trainer backgammon bingo-caller brick-breaker checkers chess coin-flip connect-four crossword daily-chess-puzzle daily-merge
 daily-minesweeper daily-solitaire dash freecell hop ludo mahjong memory-game merge nonogram
 pong pyramid reaction-time reversi sliding-puzzle snake solitaire spider stack tripeaks word-search'''.split()}
TAG = re.compile(r'<script src="[./]*assets/analytics\.js" defer></script>\n')
def allowed(rel): return rel in PAGES or (rel.startswith(FOLDERS) and rel.endswith('index.html'))
def loosen(csp): return csp.replace("script-src 'self'", f"script-src 'self' {SCRIPT_HOST}").replace("connect-src 'self'", f"connect-src 'self' {SEND_HOST}")
def strict(csp): return csp.replace(' ' + SCRIPT_HOST, '').replace(' ' + SEND_HOST, '')
def apply():
    n = 0
    for f in sorted(ROOT.rglob('*.html')):
        rel = f.relative_to(ROOT).as_posix()
        if rel.split('/')[0] in ('dev', 'desktop', 'node_modules', '.git') or '/vendor/' in rel: continue
        s = f.read_text(); t = TAG.sub('', s)
        if allowed(rel) and 'http-equiv="refresh"' not in t:
            t = re.sub(r'(<meta http-equiv="Content-Security-Policy" content=")([^"]*)', lambda m: m.group(1) + loosen(strict(m.group(2))), t, count=1)
            t = t.replace('</body>', f'<script src="{"../" * rel.count("/")}assets/analytics.js" defer></script>\n</body>', 1); n += 1
        if t != s: f.write_text(t)
    return n
