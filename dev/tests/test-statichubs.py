"""The tool library pages must carry a plain-HTML link to every ready tool (the script replaces it on load), and only they may."""
import re, sys, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[2]
FAILS = []
def ok(c, m):
    if not c: FAILS.append(m)
tj = (ROOT / 'assets' / 'tools.js').read_text(encoding='utf-8')
slugs = {m.group(2) for m in re.finditer(r"\{ id: '([^']+)', slug: '([^']+)', name: '(?:[^'\\]|\\.)*'([^\n]*)", tj) if 'ready: 1' in m.group(3)}
ok(len(slugs) > 150, 'tools.js parse found only %d ready tools' % len(slugs))
blk = re.compile(r'<!--static-links-->(.*?)<!--/static-links-->', re.S)
def links(p):
    m = blk.search((ROOT / p).read_text(encoding='utf-8'))
    return None if not m else set(re.findall(r'href="(?:\.\./|\./)([^"/]+)/"', m.group(1)))
lib = {l for l in re.findall(r"slug: '([^']+)'", tj)}
allt = links('tools.html')
ok(allt is not None, 'tools.html has no static link list')
for hub, must in (('image', 'blur-image'), ('image', 'compress-jpg'), ('pdf', 'flatten-pdf'), ('pdf', 'bates-numbering-pdf'), ('text', 'word-counter'), ('text', 'reverse-text')):
    l = links(hub + '/index.html')
    ok(l is not None and must in l, '%s hub has no static link to %s' % (hub, must))
for p in ('blur-image/index.html', 'merge-pdf/index.html', 'index.html', 'blog/index.html'):
    if (ROOT / p).exists(): ok(blk.search((ROOT / p).read_text(encoding='utf-8')) is None, p + ' must not carry the library link list')
if allt:
    for s in ('blur-image', 'compress-jpg', 'heic-to-png', 'word-counter', 'flatten-pdf', 'jpg-to-png'):
        ok(s in allt, 'tools.html static list lacks ' + s)
    ok(len(allt) >= 150, 'tools.html static list has only %d tools' % len(allt))
print('FAILS', FAILS)
sys.exit(1 if FAILS else 0)
