"""Builds Dilia Pulse, the news area at /news/: a front page and one page per story, from dev/news-posts.py.
Every story graphic is drawn here as an inline SVG from the story's own figures (no photos, no outside images).
Run after make-pages.py: python3 dev/make-news.py"""
import html, pathlib, re, datetime as dt, hashlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
ns = {}; exec((ROOT / 'dev' / 'news-posts.py').read_text(), ns)
TOPICS = ['AI', 'Tech', 'Business', 'Markets', 'Policy', 'Startups', 'Innovation']   # a section tab shows only once it has at least 1 story (SHOWN below)
ACC = {'AI': ('#8b5cff', '#140a33'), 'Tech': ('#22d3ee', '#03222c'), 'Business': ('#ffb020', '#2b1b03'), 'Markets': ('#22e39b', '#032a1d'), 'Policy': ('#ff4d8d', '#2c0717'), 'Startups': ('#a3e635', '#1a2503'), 'Innovation': ('#fb7185', '#2c0a10')}
E = lambda t: html.escape(str(t), quote=False); EA = lambda t: html.escape(str(t), quote=True)
POSTS = ns['POSTS']
import json
LINKS = json.load(open(ROOT / 'dev' / 'news-links.json', encoding='utf-8'))   # phrase -> story slug; first mention only, max 5 per story
MAXL = 5
PA_SCENES = {'ceo-return', 'datacenter', 'ipo-bell', 'shields', 'escape', 'two-models', 'speed', 'laptop', 'todo', 'podium', 'servers-up', 'oil', 'bull', 'store', 'gate', 'orbit', 'tractor', 'basket', 'week', 'gauge', 'omaha', 'pause', 'profile', 'method', 'succession', 'ticker', 'shares', 'typo'}
for p in POSTS:
    assert re.fullmatch(r'[a-z0-9-]+', p['slug']) and re.fullmatch(r'\d{4}-\d\d-\d\d', p['date']) and p['topic'] in TOPICS, p['slug']
    assert p['sources'] and all(u.startswith('https://') for _, u in p['sources']) and 3 <= len(p['facts']) <= 4 and p['art']['kind'] in ('stat', 'bars') and p.get('scene') in PA_SCENES, p['slug']
assert len({p['slug'] for p in POSTS}) == len(POSTS) and sum(1 for p in POSTS if p.get('lead')) <= 1
POSTS = sorted(POSTS, key=lambda p: (not p.get('lead'), p['date']), reverse=False)
POSTS = sorted(POSTS, key=lambda p: p['date'], reverse=True)          # newest first (stable: list order breaks ties)
LEAD = next((p for p in POSTS if p.get('lead')), POSTS[0] if POSTS else None)
FD = lambda s: dt.date.fromisoformat(s).strftime('%-d %b %Y')
FDL = lambda s: dt.date.fromisoformat(s).strftime('%A %-d %B %Y')
MINS = lambda p: max(1, -(-len(' '.join(p['body']).split()) // 200))
SEC = lambda p: p['topic'].lower()

# ---------- story pictures (cartoon scenes from dev/pulse-art.py) ----------
import importlib.util as _iu
_sp = _iu.spec_from_file_location('pulseart', str(ROOT / 'dev' / 'pulse-art.py')); PA = _iu.module_from_spec(_sp); _sp.loader.exec_module(PA)
assert PA_SCENES - {'typo'} == set(PA.SCENES)
_N = [0]
# D13: each scene drawing belongs to one story only (the newest that uses it); older stories with the same scene get a typographic card
_FIRST = {}
for _p in POSTS:
    if _p['scene'] != 'typo': _FIRST.setdefault(_p['scene'], _p['slug'])
def art(p, big=False, up=''):
    if p.get('image'):                                                      # AI-generated illustration (a WebP in news/img/, checked by check-posts.py)
        chip = '' if big else '<span class="pai">AI illustration</span>'
        return (f'<img class="pgfx pimgf" src="{up}img/{p["image"]}" width="1200" height="630" alt="{EA(p["image_alt"])}" '
                f'loading="{"eager" if big else "lazy"}" decoding="async">{chip}')
    _N[0] += 1; uid = 'g' + hashlib.sha1(p['slug'].encode()).hexdigest()[:6] + str(_N[0])
    if p.get('info') and p['scene'] != 'typo' and _FIRST[p['scene']] == p['slug']:
        return PA.rich(p['topic'], p['scene'], uid, p['info'], p['title'] + '. ' + ' '.join(f'{v} {l}.' for v, l in p['info']['callouts']) + ' ' + ' '.join(f'{w}: {t}.' for w, t in p['info']['timeline']))
    if p['scene'] == 'typo' or _FIRST[p['scene']] != p['slug']: return PA.typographic(p['topic'], uid, p.get('badge'), p['kicker'], p['title'] + '. ' + p['art']['label'])
    return PA.picture(p['topic'], p['scene'], uid, p.get('badge'), p['title'] + '. ' + p['art']['label'])

def linked_body(p):
    """Escaped body paragraphs with first mentions of known names turned into links to our own stories."""
    paras = [x for x in p['body']]
    out = [E(x[3:]) if x.startswith('## ') else E(x) for x in paras]
    done = 0
    for phrase in sorted(LINKS, key=len, reverse=True):
        target = LINKS[phrase]
        if target == p['slug'] or done >= MAXL: continue
        rx = re.compile(r'(?<![\w-])' + re.escape(E(phrase)) + r'(?![\w-])')
        for i, x in enumerate(paras):
            if x.startswith('## '): continue
            parts = re.split(r'(<a .*?</a>)', out[i]); hit = False
            for k in range(0, len(parts), 2):
                if rx.search(parts[k]):
                    parts[k] = rx.sub(lambda m: f'<a class="plk" href="../{target}/">{m.group(0)}</a>', parts[k], count=1); hit = True; break
            if hit: out[i] = ''.join(parts); done += 1; break
    return [(f'<h2>{o}</h2>' if x.startswith('## ') else f'<p>{o}</p>') for x, o in zip(paras, out)]

def recommended(p):
    """Up to 3 other stories: most shared names first, then same section, then newest."""
    mine = {k for k in LINKS if re.search(r'(?<![\w-])' + re.escape(k) + r'(?![\w-])', ' '.join(p['body']) + ' ' + p['title'])}
    def score(q):
        theirs = {k for k in LINKS if re.search(r'(?<![\w-])' + re.escape(k) + r'(?![\w-])', ' '.join(q['body']) + ' ' + q['title'])}
        return (-len(mine & theirs), q['topic'] != p['topic'])
    others = [q for q in POSTS if q is not p]
    return sorted(others, key=score)[:3]          # stable sort keeps newest-first order inside equal scores

# ---------- page parts ----------
MARK = '<svg class="pmark" viewBox="0 0 64 32" aria-hidden="true"><defs><linearGradient id="pmg" x1="0" x2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset=".5" stop-color="#8b5cff"/><stop offset="1" stop-color="#ff4d8d"/></linearGradient></defs><polyline points="2,18 16,18 21,6 28,28 34,12 38,18 62,18" fill="none" stroke="url(#pmg)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
MARK2 = MARK.replace('<defs><linearGradient id="pmg" x1="0" x2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset=".5" stop-color="#8b5cff"/><stop offset="1" stop-color="#ff4d8d"/></linearGradient></defs>', '')
def mast(up, here):
    tabs = [('all', 'Top stories')] + [(t.lower(), t) for t in TOPICS if any(q['topic'] == t for q in POSTS)]
    if here == 'hub': nav = ''.join(f'<button type="button" class="ptab" data-sec="{k}" aria-pressed="{"true" if k == "all" else "false"}">{E(v)}</button>' for k, v in tabs)
    else: nav = ''.join(f'<a class="ptab{" on" if k == here else ""}" href="{up}{"" if k == "all" else "#" + k}">{E(v)}</a>' for k, v in tabs)
    upd = FDL(POSTS[0]['date']) if POSTS else ''
    return f'''<section class="pmast"><div class="pwrap">
<div class="pmrow">{'<h1 class="ph1">' if here == 'hub' else ''}<a class="plogo" href="{up or './'}" >{MARK}<span class="pword">DILIA <b>PULSE</b></span></a>{'</h1>' if here == 'hub' else ''}
<p class="ptag">Tech and business news, written from the source</p><div class="psrch" role="search"><input class="psi" type="search" placeholder="Search Pulse" aria-label="Search Pulse stories" autocomplete="off" maxlength="80"><button type="button" class="psgo" aria-label="Search Pulse"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></div><p class="pupd"><i class="plight"></i>Updated {upd.split(' ', 1)[1]}</p></div>
<nav class="psec" aria-label="Sections">{nav}</nav></div>
<div class="ptick" aria-label="Latest headlines"><span class="plive" data-d="{str(POSTS[0]["date"])[:10] if POSTS else ""}">LATEST · {_short(POSTS[0]["date"]) if POSTS else ""}</span><div class="ptrack"><div class="pmove">{ticker(up)}{ticker(up, True)}</div></div></div></section>'''
def _short(d):
    import datetime
    x = datetime.date.fromisoformat(str(d)[:10]); return f'{x.day} {x.strftime("%b")}'
def ticker(up, dup=False):
    hide = ' tabindex="-1" aria-hidden="true"' if dup else ''
    return ''.join(f'<a href="{up}{p["slug"]}/"{hide}><i class="pdot s-{SEC(p)}"></i>{E(p["title"])}</a>' for p in POSTS[:10])
def meta(p): return f'<span class="pmt"><time datetime="{p["date"]}">{FD(p["date"])}</time><span>{MINS(p)} min read</span></span>'
def kick(p): return f'<span class="pkick s-{SEC(p)}"><i class="pdot"></i>{E(p["topic"])}<span>{E(p["kicker"])}</span></span>'
def card(p, up='', cls='', extra=''):
    q = EA(re.sub(r'\s+', ' ', ' '.join([p['title'], p['desc'], p['kicker'], p['topic']] + list(p['facts']))).lower())
    return (f'<a class="pcd s-{SEC(p)} {cls}"{extra} href="{up}{p["slug"]}/" data-sec="{SEC(p)}" data-q="{q}"><span class="pimg">{art(p, up=up)}</span>'
            f'<span class="pbody">{kick(p)}<b class="ptitle">{E(p["title"])}</b><span class="pdesc">{E(p["desc"])}</span>{meta(p)}</span></a>')

base = (ROOT / 'blog' / 'index.html').read_text(); head, rest = base.split('<main', 1); tail = rest.split('</main>', 1)[1]
def shell(depth, title, desc):
    h, t = head, tail
    if depth == 2: h = h.replace('href="../', 'href="../../').replace('src="../', 'src="../../'); t = t.replace('href="../', 'href="../../').replace('src="../', 'src="../../')
    up = '../' * depth
    h = h.replace('blog.css', 'news.css').replace('</head>', f'<script src="{up}assets/news-ui.js" defer></script>\n</head>', 1)
    h = re.sub(r'<body class="[^"]*"', '<body class="pulse-page"', h, count=1)
    h = h.replace('<span class="l">Guides</span>', '<span class="l">Pulse</span>', 1)   # D6: lockup names this line
    t = re.sub(r'<div class="toasts".*?</div>\s*<div class="dropveil".*?</div></div>', '', t, flags=re.S)
    h = re.sub(r'<title>.*?</title>', f'<title>{EA(title)}</title>', h); h = re.sub(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{EA(desc)}">', h)
    return h, t
ABOUT = ('<div class="pabout"><h2>How Dilia Pulse works</h2><p>Every story is written from primary sources: company filings, official announcements and court or government documents, '
         'with independent reports where those are not available. Sources are listed at the end of each story. Stories are written with AI, and AI checks the figures against those sources before publishing. A person does not read every story first. '
         'Pictures are drawings made to explain the story. Some are made with AI and are labelled "AI-generated illustration". Nothing here is investment advice.</p></div>')

# ---------- front page ----------
d = ROOT / 'news'; d.mkdir(exist_ok=True)
for old in d.iterdir():                                                    # remove pages of stories that no longer exist
    if old.is_dir() and old.name != 'img' and old.name not in {p['slug'] for p in POSTS}: [f.unlink() for f in old.iterdir()]; old.rmdir()
h, t = shell(1, 'Dilia Pulse: tech and business news', 'Dilia Pulse: tech, AI, business and markets news written from company filings and official sources, with every source listed.')
side, seen = [], {LEAD['topic']} if LEAD else set()
for p in POSTS:                                                          # three more top stories, each from a different section
    if p is not LEAD and p['topic'] not in seen and len(side) < 3: side.append(p); seen.add(p['topic'])
for p in POSTS:
    if p is not LEAD and p not in side and len(side) < 3: side.append(p)
TOP = {id(LEAD)} | {id(p) for p in side}
stats = [p for p in POSTS if p['art']['kind'] == 'stat'][:4]
nums = ''.join(f'<a class="pnm s-{SEC(p)}" href="{p["slug"]}/"><b>{E(p["art"]["value"])}</b><span>{E(p["art"]["label"])}</span></a>' for p in stats)
brief = ''.join(f'<li><a href="{p["slug"]}/"><span class="pkick s-{SEC(p)}"><i class="pdot"></i>{E(p["topic"])}</span>{E(p["title"])}</a></li>' for p in POSTS[:6])
hub = f'''<main class="ws-page pulse">
{mast('', 'hub')}
<section class="phero"><div class="pwrap phgrid">
{card(LEAD, '', 'plead') if LEAD else ''}
<div class="pside">{''.join(card(p, '', 'prow') for p in side)}
<section class="pnms" aria-label="Numbers that matter"><h2 class="psh">Numbers that matter</h2><div class="pnrow">{nums}</div></section></div>
</div></section>
<section class="pwrap pmain"><div>
<h2 class="psh" id="pgh">Latest</h2>
<div class="pgrid" id="pgrid">{''.join(card(p, '', 'ptop' if id(p) in TOP else '', ' hidden' if id(p) in TOP else '') for p in POSTS)}</div>
<p class="pempty" id="pempty" hidden>No stories in this section yet.</p>
</div>
<aside class="prail"><h2 class="psh">Briefing</h2><ol class="pbrief">{brief}</ol>{ABOUT}
<p class="pguides">Looking for how-to guides? <a href="../blog/">Read the Dilia guides</a>.</p></aside>
</section>
</main>'''
(d / 'index.html').write_text(h + hub + t)

# ---------- story pages ----------
for p in POSTS:
    h, t = shell(2, f'{p["title"]} | Dilia Pulse', p['desc'])
    body = ''.join(linked_body(p))
    src = ''.join(f'<li><a href="{EA(u)}" rel="noopener noreferrer" target="_blank">{E(l)}</a></li>' for l, u in p['sources'])
    facts = ''.join(f'<li>{E(f)}</li>' for f in p['facts'])
    more = recommended(p)
    note = f'<p class="pnt">{E(p["note"])}</p>' if p.get('note') else ''
    page = f'''<main class="ws-page pulse pstory">
{mast('../', SEC(p))}
<article class="pwrap part s-{SEC(p)}">
<header class="phead"><p class="pcrumb"><a href="../../">Dilia</a><span>/</span><a href="../">Pulse</a><span>/</span>{E(p["topic"])}</p>
{kick(p)}<h1>{E(p["title"])}</h1><p class="pdeck">{E(p["desc"])}</p>
<p class="pby"><span class="pdesk">{MARK2}Dilia Pulse desk</span><time datetime="{p["date"]}">{FDL(p["date"])}</time><span>{MINS(p)} min read</span></p></header>
<figure class="pfig">{art(p, True, '../')}<figcaption>{'AI-generated illustration, made to explain this story.' if p.get('image') else 'Illustration: Dilia Pulse. ' + E(p["art"]["label"]) + '.'}</figcaption></figure>
<div class="pcols"><div class="ptext">
{body}
{note}
<section class="pmore prec"><h2 class="psh">Recommended for you</h2><div class="pgrid">{''.join(card(q, '../') for q in more)}</div></section>
<section class="psrcs"><h2>Sources</h2><ol>{src}</ol></section>
<p class="pdisc">Written with AI from the sources above and checked before publishing. Figures are as reported in those sources on the date shown. This is not investment advice.</p>
</div>
<aside class="pfacts"><h2>Key facts</h2><ul>{facts}</ul></aside></div>
</article>
</main>'''
    dd = d / p['slug']; dd.mkdir(parents=True, exist_ok=True); (dd / 'index.html').write_text(h + page + t)
import importlib.util as _nu
_s = _nu.spec_from_file_location('navpass', str(ROOT / 'dev' / 'navpass.py')); _n = _nu.module_from_spec(_s); _s.loader.exec_module(_n)
print('news pages:', len(POSTS) + 1, '| menu updated on', _n.run(), 'pages')
