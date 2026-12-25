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
                f'{"fetchpriority=" + chr(34) + "high" + chr(34) if big else "loading=" + chr(34) + "lazy" + chr(34)} decoding="async">{chip}')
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
MAG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>'
def mast(up, here):
    """One slim line under the menu: sections, search, date of the latest edition."""
    tabs = [('all', 'Top stories')] + [(t.lower(), t) for t in TOPICS if any(q['topic'] == t for q in POSTS)]
    if here == 'hub': nav = ''.join(f'<button type="button" class="ptab" data-sec="{k}" aria-pressed="{"true" if k == "all" else "false"}">{E(v)}</button>' for k, v in tabs)
    else: nav = ''.join(f'<a class="ptab{" on" if k == here else ""}" href="{up}{"" if k == "all" else "#" + k}">{E(v)}</a>' for k, v in tabs)
    return f'''<div class="pmast"><div class="pwrap pmrow"><nav class="psec" aria-label="Sections">{nav}</nav>
<div class="psrch" role="search"><input class="psi" type="search" placeholder="Search Pulse" aria-label="Search Pulse stories" autocomplete="off" maxlength="80"><button type="button" class="psgo" aria-label="Search Pulse">{MAG}</button></div>
<span class="plive" data-d="{POSTS[0]["date"]}">Latest: {FDS(POSTS[0]["date"])}</span></div></div>'''
FDS = lambda s: dt.date.fromisoformat(s).strftime('%-d %B')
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
    h = h.replace('blog.css', 'news.css').replace('</head>', f'<link rel="alternate" type="application/rss+xml" title="Dilia Pulse" href="{up}news/feed.xml">\n<script src="{up}assets/news-ui.js" defer></script>\n</head>', 1)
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
DATES = sorted({p['date'] for p in POSTS}, reverse=True)
TOP = 6                                                                    # top stories per day; news-ui.js picks another set every day
def mixed(ps):                                                             # one topic after the other, so a day's set is never all AI
    by = {}; [by.setdefault(p['topic'], []).append(p) for p in ps]; out = []
    while any(by.values()): out += [q.pop(0) for q in by.values() if q]
    return out
WEEK = [x for x in DATES if (dt.date.fromisoformat(DATES[0]) - dt.date.fromisoformat(x)).days <= 7]
EDITION = [p for x in WEEK for p in mixed([q for q in POSTS if q['date'] == x and q.get('beats')])]   # newest first, then the rest of the last seven days
for p in POSTS:
    if p['date'] == DATES[0]: assert len(p.get('beats') or []) == 5, p['slug'] + ': the edition needs beats (see check-posts.py)'
WORDS = ['', 'One story', 'Two stories', 'Three stories', 'Four stories', 'Five stories', 'Six stories', 'Seven stories', 'Eight stories', 'Nine stories', 'Ten stories', 'Eleven stories', 'Twelve stories', 'Thirteen stories', 'Fourteen stories', 'Fifteen stories', 'Sixteen stories', 'Seventeen stories', 'Eighteen stories', 'Nineteen stories', 'Twenty stories', 'Twenty-one stories', 'Twenty-two stories', 'Twenty-three stories', 'Twenty-four stories', 'Twenty-five stories', 'Twenty-six stories', 'Twenty-seven stories', 'Twenty-eight stories', 'Twenty-nine stories', 'Thirty stories']
def pic(p, first=False): return art(p, big=first) + ('<span class="pai">AI illustration</span>' if p.get('image') else '')
def edition(i, p):
    steps = ''.join(f'<button type="button" data-b="{k}" aria-label="Beat {k + 1} of 5: {EA(b[0])}"><i></i></button>' for k, b in enumerate(p['beats']))
    beats = ''.join(f'<div class="pbt{" on" if k == 0 else ""}" data-b="{k}"><p class="pbl">{E(b[0])}</p><p class="pbb">{E(b[1])}</p><p class="pbx">{E(b[2])}</p></div>' for k, b in enumerate(p['beats']))
    return (f'<article class="ped s-{SEC(p)}" data-i="{i}" data-d="{p["date"]}"{"" if i == 0 else " hidden"} aria-labelledby="ped{i}"><span class="pimg">{pic(p, i == 0)}</span><div class="pedp"><h2 id="ped{i}" class="pedt">{E(p["title"])}</h2>'
            f'<div class="psteps">{steps}</div><div class="pbeats">{beats}</div><div class="pedb"><button type="button" class="pnx">Next</button><button type="button" class="pbk">Back</button><a href="{p["slug"]}/">Read the full story</a></div></div></article>')
def pick(i, p): return f'<button type="button" class="ppk" data-i="{i}"{"" if i < TOP else " hidden"} aria-pressed="{"true" if i == 0 else "false"}"><b>{i + 1}</b><span><strong>{E(p["title"])}</strong><small>{E(p["topic"])}, {dt.date.fromisoformat(p["date"]).strftime("%-d %b")}, {MINS(p)} min read</small></span></button>'
LINE = DATES[:3]; span = (dt.date.fromisoformat(LINE[0]) - dt.date.fromisoformat(LINE[-1])).days
def day(k, day_):
    ps = [p for p in POSTS if p['date'] == day_]
    return (f'<div class="pday{" now" if k == len(LINE) - 1 else ""}"><i aria-hidden="true"></i><h3><time datetime="{day_}">{dt.date.fromisoformat(day_).strftime("%-d %b")}</time></h3>'
            + ''.join(f'<a class="pdc" href="{p["slug"]}/"><span class="pimg">{art(p)}</span><strong>{E(p["title"])}</strong><small>{E(p["topic"])}</small></a>' for p in ps[:3])
            + (f'<a class="pdm" href="#parch">{len(ps) - 3} more from this day</a>' if len(ps) > 3 else '') + '</div>')
LONG = [p for p in POSTS if p['date'] not in LINE and MINS(p) >= 3][:2]
n = min(TOP, len(EDITION))
hub = f'''<main class="ws-page pulse phub">
{mast('', 'hub')}
<div id="pedition" data-day="{DATES[0]}" data-top="{TOP}">
<section class="pwrap ptop"><div class="phd"><h1>{WORDS[n] if n < len(WORDS) else str(n) + " stories"}. <br>Then you’re done.</h1><p><span id="ptd">The top stories of <time datetime="{DATES[0]}">{FDS(DATES[0])}</time>.</span> New ones every day. Tech and business news in five short beats, written from the source.</p></div>
<div class="peds">{''.join(edition(i, p) for i, p in enumerate(EDITION))}</div>
<div class="ppks" role="group" aria-label="Stories in this edition">{''.join(pick(i, p) for i, p in enumerate(EDITION))}</div>
<p class="vh" id="psay" role="status"></p></section>
<section class="pwrap pwk"><h2>{"The week on one line" if span <= 7 else "The last editions on one line"}</h2><div class="pline">{''.join(day(k, x) for k, x in enumerate(reversed(LINE)))}</div></section>
<section class="pwrap pend"><div class="pendb"><div><h2>That is today’s set.</h2><p>No endless feed. Follow by RSS, or come back tomorrow for the next set.</p><button type="button" id="prss" data-u="https://getdilia.com/news/feed.xml">Copy the RSS link</button><span id="prssm" role="status"></span></div>
{('<div><h3>Worth a longer read</h3>' + ''.join(f'<a href="{p["slug"]}/">{E(p["title"])}</a>' for p in LONG) + '</div>') if LONG else ''}</div></section>
</div>
<section class="pwrap parch"><details id="parch"><summary><span id="pgh">Every story so far</span> <small id="pcnt">{len(POSTS)}</small></summary>
<div class="pgrid" id="pgrid">{''.join(card(p) for p in POSTS)}</div>
<p class="pempty" id="pempty" hidden>No stories in this section yet.</p></details>
{ABOUT}<p class="pguides">Looking for how-to guides? <a href="../blog/">Read the Dilia guides</a>.</p></section>
</main>'''
import email.utils
RFC = lambda s: email.utils.format_datetime(dt.datetime.combine(dt.date.fromisoformat(s), dt.time(12), dt.timezone.utc))
(d / 'feed.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>Dilia Pulse</title><link>https://getdilia.com/news/</link><description>Tech and business news, written from the source.</description><language>en</language>'
    '<atom:link href="https://getdilia.com/news/feed.xml" rel="self" type="application/rss+xml"/>\n'
    + ''.join(f'<item><title>{E(p["title"])}</title><link>https://getdilia.com/news/{p["slug"]}/</link><guid isPermaLink="true">https://getdilia.com/news/{p["slug"]}/</guid><pubDate>{RFC(p["date"])}</pubDate><category>{E(p["topic"])}</category><description>{E(p["desc"])}</description></item>\n' for p in POSTS[:30]) + '</channel></rss>\n')
(d / 'index.html').write_text(h + hub + t)
# the same daily set for the big Pulse card on the home page (home.js reads this small file)
(d / 'top.json').write_text(json.dumps({'day': DATES[0], 'top': TOP, 'set': [{'s': p['slug'], 't': p['title'], 'd': p['desc'], 'k': p['topic'], 'i': 1 if p.get('image') else 0} for p in EDITION]}, ensure_ascii=False, separators=(',', ':')) + '\n')

# ---------- story pages ----------
def receipts(p, body):
    """The first mention of each checked figure becomes a button that opens its receipt: what it is, which source, its date, a link."""
    pops = []
    for k, (txt, n, what) in enumerate(p.get('receipts') or []):
        lab, url = p['sources'][n - 1]; day = re.search(r',? (?:filed )?(\d{1,2} \w{3,9} \d{4})$', lab); name = lab[:day.start()] if day else lab
        parts, dep, hit = re.split(r'(<[^>]+>)', body), 0, False
        for i, x in enumerate(parts):
            if x.startswith('<'): dep += (x.startswith(('<a ', '<h2', '<button'))) - (x in ('</a>', '</h2>', '</button>')); continue
            if not dep and E(txt) in x:
                parts[i] = x.replace(E(txt), f'<button type="button" class="prc" popovertarget="rc{k}">{E(txt)}</button>', 1); hit = True; break
        assert hit, f'{p["slug"]}: receipt text not in the story: {txt}'
        body = ''.join(parts)
        pops.append(f'<div class="prcp" id="rc{k}" popover><p class="prch">Receipt</p><p class="prcb">{E(txt)}</p><p>{E(what)}</p><dl><dt>Source</dt><dd>{E(name)}</dd>' + (f'<dt>Dated</dt><dd>{E(day.group(1))}</dd>' if day else '') + f'</dl><a href="{EA(url)}" rel="noopener noreferrer" target="_blank">Open the original</a><button type="button" class="prcx" popovertarget="rc{k}" popovertargetaction="hide">Close</button></div>')
    hint = f'<p class="prcn">Tap an underlined figure to see where it comes from.</p>' if pops else ''
    return hint + body + ''.join(pops)
def guess(p):
    g = p.get('guess')
    if not g: return ''
    mid = g['lo'] + round((g['hi'] - g['lo']) / 2 / g['step']) * g['step']; dec = len(str(g['step']).split('.')[1]) if '.' in str(g['step']) else 0; f = lambda v: f'{g["pre"]}{v:.{dec}f}{g["post"]}'
    return (f'<section class="pgs" hidden data-a="{g["answer"]}" data-d="{dec}" data-pre="{EA(g["pre"])}" data-post="{EA(g["post"])}"><h2>Guess first</h2><label for="pgr">{E(g["q"])}</label>'
            f'<div class="pgt"><i class="pgm" hidden></i><input type="range" id="pgr" min="{g["lo"]}" max="{g["hi"]}" step="{g["step"]}" value="{mid:.{dec}f}" aria-valuetext="{EA(f(mid))}"></div><p class="pge"><span>{E(f(g["lo"]))}</span><output for="pgr">{E(f(mid))}</output><span>{E(f(g["hi"]))}</span></p>'
            f'<button type="button" class="pgb">Show the real figure</button><p class="pga" role="status" data-x="{EA(g["after"])}" data-s="{EA(p["sources"][g["source"] - 1][0].split(":")[0])}"></p></section>')
for p in POSTS:
    h, t = shell(2, f'{p["title"]} | Dilia Pulse', p['desc'])
    body = guess(p) + receipts(p, ''.join(linked_body(p)))
    src = ''.join(f'<li><a href="{EA(u)}" rel="noopener noreferrer" target="_blank">{E(l)}</a></li>' for l, u in p['sources'])
    facts = ''.join(f'<li>{E(f)}</li>' for f in p['facts'])
    more = recommended(p)
    note = f'<p class="pnt">{E(p["note"])}</p>' if p.get('note') else ''
    page = f'''<main class="ws-page pulse pstory">
{mast('../', SEC(p))}
<article class="pwrap part s-{SEC(p)}">
<header class="phead"><p class="pcrumb"><a href="../../">Dilia</a><span>/</span><a href="../">Pulse</a><span>/</span>{E(p["topic"])}</p>
{kick(p)}<h1>{E(p["title"])}</h1><p class="pdeck">{E(p["desc"])}</p>
<p class="pby"><span class="pdesk">Dilia Pulse desk</span><time datetime="{p["date"]}">{FDL(p["date"])}</time><span>{MINS(p)} min read</span></p></header>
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
import os; os.environ['DILIA_LAST_PASS'] = '1'   # the site is complete now: sitemap dates may move (dev/seopass.py)
print('news pages:', len(POSTS) + 1, '| menu updated on', _n.run(), 'pages')
