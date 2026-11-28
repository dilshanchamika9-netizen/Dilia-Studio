"""Builds the tiny redirect-only site that stays on the old GitHub Pages address (owner decision A, 28 Nov 2026).
Every old page address answers with a small page that sends the visitor to the same address on https://getdilia.com/ (meta refresh,
canonical and script, so search engines treat it as a move). Run: python3 dev/make-redirect-site.py OUTDIR
OUTDIR becomes the root of the branch gh-redirect, which GitHub Pages serves. The real site is served by Cloudflare Pages from main."""
import pathlib, shutil, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
NEW = 'https://getdilia.com/'
SKIP = {'dev', 'desktop', 'node_modules', '.git', '.github'}
STUB = '''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Dilia has moved to getdilia.com</title>
<link rel="canonical" href="{t}"><meta http-equiv="refresh" content="0; url={t}">
<style>body{{margin:0;min-height:100vh;display:grid;place-items:center;font:18px/1.5 system-ui,sans-serif;color:#0b1220;background:#fbfbfc}}main{{text-align:center;padding:24px}}a{{color:#5b3df5;font-weight:700}}</style>
<script>location.replace("{t}"+location.search+location.hash)</script></head>
<body><main><h1>Dilia has moved</h1><p>Opening <a href="{t}">{t}</a></p></main></body></html>
'''
CATCH = '''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Dilia has moved to getdilia.com</title><meta http-equiv="refresh" content="3; url=''' + NEW + '''">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:18px/1.5 system-ui,sans-serif;color:#0b1220;background:#fbfbfc}main{text-align:center;padding:24px}a{color:#5b3df5;font-weight:700}</style>
<script>var p=location.pathname.replace(/^\\/Dilia-Studio\\/?/,"");location.replace("''' + NEW + '''"+p+location.search+location.hash)</script></head>
<body><main><h1>Dilia has moved</h1><p>Opening <a href="''' + NEW + '''">getdilia.com</a></p></main></body></html>
'''
# Old offline-mode worker of the PDF reader: remove itself and its caches so nobody stays on old files
SW = '''self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil((async()=>{for(const k of await caches.keys())await caches.delete(k);await self.registration.unregister();for(const c of await self.clients.matchAll())c.navigate("''' + NEW + '''pdf-reader/")})()));
'''
def url_of(rel):
    p = rel.as_posix()
    if p == 'index.html': return ''
    return p[:-len('index.html')] if p.endswith('/index.html') else p
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
n = 0
for f in sorted(ROOT.rglob('*.html')):
    rel = f.relative_to(ROOT)
    if rel.parts[0] in SKIP or 'vendor' in rel.parts or rel.name == '404.html': continue
    u = url_of(rel); dest = out / rel; dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(STUB.format(t=NEW + u)); n += 1
(out / '404.html').write_text(CATCH)
(out / 'pdf-reader').mkdir(exist_ok=True); (out / 'pdf-reader' / 'sw.js').write_text(SW)
(out / 'assets' / 'share').mkdir(parents=True, exist_ok=True)
for f in (ROOT / 'assets' / 'share').iterdir(): shutil.copy(f, out / 'assets' / 'share' / f.name)   # old link previews keep their pictures
(out / '.nojekyll').write_text('')
(out / 'robots.txt').write_text('User-agent: *\nAllow: /\n')
print(n, 'redirect pages written to', out)
