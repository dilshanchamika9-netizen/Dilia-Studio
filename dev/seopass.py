"""SEO base layer (DR-02 §11.1, Phase 1). Runs at the end of every page generator (via navpass.run) and is idempotent.

Per indexable page: title <= 60 chars, description <= 155 chars, canonical, Open Graph + Twitter tags with the area share
image, JSON-LD (Organization + WebSite on Home; WebApplication on tools, planners and games; NewsArticle on Pulse stories;
Article on guides; FAQPage where the page has a <details> FAQ; BreadcrumbList everywhere).
Site files: robots.txt, sitemap.xml (index) + sitemap-<area>.xml, _redirects (301 plan for the old flat addresses; live once
the site moves to Cloudflare in Phase 2, GitHub Pages ignores it).

SITE_URL is https://getdilia.com/ (domain live since 28 Nov 2026; the old GitHub address only redirects to it)."""
import html, json, os, pathlib, re

GUIDES_UPDATED = '2026-12-10'   # change only when the guides' content is actually reviewed or edited
SITE_URL = 'https://getdilia.com/'
ROOT = pathlib.Path(__file__).resolve().parent.parent
SKIP = {'dev', 'desktop', 'node_modules', '.git', '.github'}
START, END = '<!-- seo -->', '<!-- /seo -->'
BLOCK = re.compile(re.escape(START) + r'.*?' + re.escape(END) + r'\n?', re.S)

# lockup line name -> (area, area url, line hub name, line hub url, sitemap file, share image)
LINES = {
    'PDF': ('Tools', 'tools.html', 'PDF', 'pdf/', 'tools', 'tools'), 'Image': ('Tools', 'tools.html', 'Image', 'image/', 'tools', 'tools'),
    'Text': ('Tools', 'tools.html', 'Text', 'text/', 'tools', 'tools'), 'QR': ('Tools', 'tools.html', 'QR codes', 'qr/', 'tools', 'tools'),
    'Calc': ('Tools', 'tools.html', 'Calculators', 'calc/', 'tools', 'tools'),
    'Convert': ('Tools', 'tools.html', 'Converters', 'convert/', 'tools', 'tools'),
    'Scan': ('Tools', 'tools.html', 'PDF', 'pdf/', 'tools', 'tools'),
    'Life': ('Life', 'life/', None, None, 'life', 'life'), 'Play': ('Play', 'play/', None, None, 'play', 'play'),
    'Check': ('Check', 'check/', None, None, 'check', 'check'),
    'Pulse': ('Pulse', 'news/', None, None, 'pulse', 'pulse'), 'Guides': ('Guides', 'blog/', None, None, 'guides', 'guides'),
}
# Cloudflare Pages serves tools.html at /tools and redirects /tools.html there, so the public address is /tools
PUBLIC = {'tools.html': 'tools'}
pub = lambda u: PUBLIC.get(u, u)
HUBS = {'tools.html', 'pdf/', 'image/', 'text/', 'qr/', 'calc/', 'convert/', 'life/', 'play/', 'news/', 'blog/', 'check/'}
E = lambda s: html.escape(s, quote=True)
U = lambda s: html.unescape(re.sub(r'<[^>]+>', '', s)).strip()


# Titles and descriptions rewritten from what people actually typed in Google (Search Console, 1 Dec 2026). Page address -> (title, description).
OVERRIDES = {
    'edit-pdf/': ('Edit PDF Online Free - Change Text, No Upload', 'Edit text in a PDF, add images, shapes and signatures. Free, no upload, no sign-up, no watermark. Runs in your browser.'),
    'pdf/': ('Free PDF Tools Online - Edit, Merge, Sign, Compress | Dilia PDF', 'Edit, merge, sign, compress, convert and protect PDFs free. Files stay on your device. No upload, no account.'),
    'merge-pdf/': ('Merge PDF Files Free - No Upload, No Sign-up', 'Combine PDF files into one in your browser. Free, no upload, no account, no watermark. Reorder pages before you save.'),
    'blog/rotate-pdf-pages/': ('How to Rotate a PDF and Save It (Free, Online)', 'Rotate PDF pages and save the file so they stay rotated. Turn one page or the whole PDF in your browser. Free, no upload, no sign-up.'),
    'rotate-pdf/': ('Rotate PDF Pages Online and Save - Free', 'Rotate one page or a whole PDF and save it so it stays rotated. Free, private, runs in your browser. No upload, no sign-up.'),
    'quiz-maker/': ('Free Quiz Maker: Make a Multiple-Choice Quiz Online', 'Make a multiple-choice question quiz, play it on one screen with a score, and save it as a file to share. Free, no ads, no sign-up.'),
    'crossword/': ('Free Online Crossword Puzzles - Play in Your Browser', 'Play free crossword puzzles online in three sizes. Type your answers, check them and track your time. No ads, no sign-up.'),
    'uppercase-converter/': ('Uppercase Converter - Capital Letter Converter Online', 'Convert text to UPPERCASE or capital letters online. Paste, click, copy. Free, private, nothing is uploaded.'),
    'date-difference-calculator/': ('Date Difference Calculator - Days Between Two Dates', 'Find the days, weeks, months and years between two dates with this free date difference calculator. Private, in your browser.'),
}
GUIDE_START, GUIDE_END = '<!-- guide -->', '<!-- /guide -->'
GUIDE = re.compile(re.escape(GUIDE_START) + r'.*?' + re.escape(GUIDE_END) + r'\n?', re.S)


def guide_links():
    """Every tool page that has a how-to guide links to it (guide pages already link to their tool)."""
    ns = {}; exec((ROOT / 'dev' / 'blog-posts.py').read_text(), ns); n = 0
    for p in ns['POSTS']:
        f = ROOT / p['tool'] / 'index.html' if p['tool'] else None
        if not f or not f.exists(): continue
        s = f.read_text(); t = GUIDE.sub('', s)
        blk = f'{GUIDE_START}<p class="guidelink" style="text-align:center;margin:18px auto;font-size:15px">Need help? Read the guide: <a href="../blog/{p["slug"]}/">{E(p["title"])}</a></p>{GUIDE_END}\n'
        if '</main>' in t: t = t.replace('</main>', blk + '</main>', 1)
        if t != s: f.write_text(t); n += 1
    return n


# ---- Questions block (traffic plan move 1, 19 Dec 2026): short questions people type, a direct answer, one checkable privacy answer.
# Answers come from the page's own guide FAQ (already reviewed) or from sentences the page itself already states; nothing new is claimed.
QA_START, QA_END = '<!-- qa -->', '<!-- /qa -->'
QA_RE = re.compile(re.escape(QA_START) + r'.*?' + re.escape(QA_END) + r'\n?', re.S)
PRIV_LINK = '<a href="../how-privacy-works/">How privacy works</a>'
QA_FILE = [("Is my file uploaded to a server?", "No. The file is opened and processed inside your browser, and Dilia does not upload its contents or its name. You can check it yourself: open your browser's developer tools (F12), choose the Network tab, run the tool, and you will see only plain downloads of this site's own files. Details and the automated test: " + PRIV_LINK + "."),
           ("Does it work without an internet connection?", "Once the page has finished loading, yes. Turn off your connection and the tool still works. The first visit needs the internet to load the page."),
           ("Is it free, and do I need an account?", "It is free and needs no account or sign-up.")]
QA_FREE = ("Is it free, and do I need an account?", "It is free and needs no account or sign-up.")
QA_STD = {
    'file': QA_FILE,
    'qr': [("Is anything I type uploaded?", "No. The code is made in this tab. Nothing is uploaded or stored."), QA_FREE],
    'text': [("Is the text I paste uploaded?", "No. Your text stays in this tab. Nothing is uploaded or stored."), QA_FREE],
    'data': [("Is what I enter uploaded?", "No. Nothing you enter is uploaded."), QA_FREE],
    'life': [("Is anything I type sent anywhere?", "No. Everything is worked out in your browser. Nothing you type is sent anywhere."), QA_FREE],
    'play': [("Is anything I enter uploaded?", "No. Nothing you enter is uploaded."), QA_FREE],
}
# page -> (kind, own questions or None to use the page's guide FAQ, max guide questions)
QA_PAGES = {
    'compress-pdf': 'file', 'rotate-pdf': 'file', 'merge-pdf': 'file', 'edit-pdf': 'file', 'split-pdf': 'file', 'pdf-to-word': 'file',
    'protect-pdf': 'file', 'unlock-pdf': 'file', 'sign-pdf': 'file', 'jpg-to-pdf': 'file', 'compress-image': 'file',
    'qr-code-generator': 'qr', 'wifi-qr-code-generator': 'qr', 'case-converter': 'text',
    'quiz-maker': 'play', 'crossword': 'play', 'working-days-calculator': 'life', 'date-difference-calculator': 'life',
    'invoice-generator': 'data', 'resume-builder': 'data',
}
QA_OWN = {
    'date-difference-calculator': [("Is the first day counted?", "The result counts the days after the first date up to and including the second, so 1 January to 2 January is one day."),
                                   ("What if the first date is later than the second?", "The dates are swapped."),
                                   ("How are months counted?", "Months are counted on the calendar, so 31 January to 28 February is 28 days.")],
    'invoice-generator': [("Can I save the invoice as a PDF?", "Yes. Print it and choose to save as PDF, or print it on paper."),
                          ("Can I make a quote or a receipt, not only an invoice?", "Yes. The page makes an invoice, a quote or a receipt, using the tax rules of your country.")],
    'resume-builder': [("Can I save the resume as a PDF?", "Yes. Print it and choose to save as PDF, or print it on paper."),
                       ("Can I add my photo and choose my colours?", "Yes. There are 6 templates, and you can add your photo and pick your colours.")],
}
QA_MAX = 5


def qa_blocks():
    ns = {}; exec((ROOT / 'dev' / 'blog-posts.py').read_text(), ns)
    faq_by = {}
    for p in ns['POSTS']:
        if p.get('tool') and p.get('faq') and p['tool'] not in faq_by: faq_by[p['tool']] = p['faq']
    n = 0
    for slug, kind in QA_PAGES.items():
        f = ROOT / slug / 'index.html'
        if not f.exists(): continue
        s = f.read_text(); t = QA_RE.sub('', s)
        ws = 'rwsabout' in t   # PDF workspace pages: the screen is the app; the block goes inside the hidden about section (crawlable text, no FAQPage markup)
        own = QA_OWN.get(slug) or [tuple(x) for x in faq_by.get(slug, [])][:QA_MAX]
        std = QA_STD[kind]
        if any('uploaded' in q for q, _ in std): own = [(q, a) for q, a in own if 'uploaded' not in q]   # the standard answer is the fuller one
        items = own + std
        seen, rows = set(), []
        for q, a in items:
            if q in seen: continue
            seen.add(q); rows.append(f'<details><summary>{E(q)}</summary><p>{a if "<a " in a else E(a)}</p></details>')
        blk = QA_START + '<section class="qa wrap" aria-label="Questions"><h2>Questions people ask</h2>' + ''.join(rows) + '</section>' + QA_END + '\n'
        if ws:
            j = t.find('</section>', t.find('rwsabout'))
            t = t[:j] + blk.replace('<section class="qa wrap"', '<div class="qa"').replace('</section>' + QA_END, '</div>' + QA_END) + t[j:]
        else:
            i = t.find(GUIDE_START)
            t = t[:i] + blk + t[i:] if i >= 0 else t.replace('</main>', blk + '</main>', 1)
        if t != s: f.write_text(t); n += 1
    return n


def pages():
    for f in sorted(ROOT.rglob('*.html')):
        rel = f.relative_to(ROOT)
        if rel.parts[0] in SKIP or 'vendor' in rel.parts or rel.name == '404.html': continue
        yield f, rel


def url_of(rel):
    p = rel.as_posix()
    if p == 'index.html': return ''
    return p[:-len('index.html')] if p.endswith('/index.html') else p


def is_redirect(s): return 'http-equiv="refresh"' in s
def is_noindex(s): return re.search(r'<meta name="robots" content="[^"]*noindex', s) is not None


def short_title(t):
    """<= 60 chars without changing the meaning: drop the line from the brand suffix, then any (aside), then the brand."""
    if len(t) <= 60: return t
    t2 = re.sub(r' \| Dilia (blog|PDF|Play|Life|QR|Text|Image|Calc|Pulse|Guides)$', ' | Dilia', t)
    if len(t2) <= 60: return t2
    t3 = re.sub(r'\s*\([^)]*\)', '', t2)
    if len(t3) <= 60: return t3
    t4 = re.sub(r' \| Dilia$', '', t3)
    if len(t4) <= 60: return t4
    cut = t4[:58].rsplit(' ', 1)[0].rstrip(' ,:-–')
    return cut + '…'


def short_desc(d):
    """<= 155 chars: drop whole trailing sentences first; cut at a word only if one sentence is too long."""
    if len(d) <= 155: return d
    parts = re.split(r'(?<=[.!?])\s+', d)
    while len(parts) > 1 and len(' '.join(parts)) > 155: parts.pop()
    out = ' '.join(parts)
    if len(out) <= 155: return out
    return out[:152].rsplit(' ', 1)[0].rstrip(' ,;:') + '…'


def faq(s):
    if 'rwsabout' in s: return None   # hidden on screen: no FAQ markup
    main = s.split('<main', 1)[-1].split('</main>', 1)[0]
    if QA_START in main: main = main.split(QA_START, 1)[1].split(QA_END, 1)[0]
    qa = re.findall(r'<details[^>]*>\s*<summary>(.*?)</summary>\s*(.*?)</details>', main, re.S)
    qa = [(U(q), U(a)) for q, a in qa if U(q) and U(a)]
    if len(qa) < 2: return None
    return {'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in qa]}


def crumbs(items):
    return {'@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': SITE_URL + pub(u)} for i, (n, u) in enumerate(items)]}


def h1_text(s):
    m = re.search(r'<h1[^>]*>(.*?)</h1>', s, re.S)
    return re.sub(r'\s+', ' ', U(m.group(1))) if m else ''


def area_of(s, url):
    m = re.search(r'<span class="wm"><span class="w">Dilia</span> ?<span class="l">([^<]*)</span>', s)
    line = m.group(1) if m else None
    if url.startswith('news/'): line = 'Pulse'
    if url.startswith('blog/'): line = 'Guides'
    return line


def build(s, url):
    title = short_title(U(re.search(r'<title>(.*?)</title>', s, re.S).group(1)))
    desc = short_desc(U(re.search(r'<meta name="description" content="([^"]*)"', s).group(1)))
    line = area_of(s, url)
    L = LINES.get(line)
    image = SITE_URL + 'assets/share/' + (L[5] if L else 'home') + '.jpg'
    if os.path.exists(os.path.join(ROOT, 'assets', 'share', url.strip('/') + '.jpg')) and url.count('/') == 1: image = SITE_URL + 'assets/share/' + url.strip('/') + '.jpg'   # a feature with its own share picture
    _m = re.match(r'news/([a-z0-9-]+)/$', url)                       # Pulse story with its own AI illustration: share it as the link preview
    if _m and os.path.exists(os.path.join(ROOT, 'news', 'img', _m.group(1) + '.jpg')): image = SITE_URL + 'news/img/' + _m.group(1) + '.jpg'
    name = h1_text(s) or title.split(' | ')[0].split(' - ')[0]
    graph = []
    if url == '':
        graph += [{'@type': 'Organization', '@id': SITE_URL + '#org', 'name': 'Dilia', 'url': SITE_URL, 'logo': SITE_URL + 'assets/share/logo.png'},
                  {'@type': 'WebSite', '@id': SITE_URL + '#site', 'name': 'Dilia', 'url': SITE_URL, 'publisher': {'@id': SITE_URL + '#org'},
                   'potentialAction': {'@type': 'SearchAction', 'target': {'@type': 'EntryPoint', 'urlTemplate': SITE_URL + 'tools?q={search_term_string}'}, 'query-input': 'required name=search_term_string'}}]
        trail = [('Home', '')]
    else:
        trail = [('Home', '')]
        if L:
            if url != L[1]: trail.append((L[0], L[1]))
            if L[2] and url not in (L[3], L[1]): trail.append((L[2], L[3]))
        if url == 'tools.html': here = 'All tools'
        elif url in HUBS and L: here = L[2] if url == L[3] else L[0]
        else: here = name
        trail.append((here, url))
        if url in HUBS:
            graph.append({'@type': 'CollectionPage', 'name': title, 'url': SITE_URL + pub(url), 'description': desc, 'isPartOf': {'@id': SITE_URL + '#site'}})
        elif line == 'Pulse':
            d = re.search(r'<time datetime="(\d{4}-\d{2}-\d{2})"', s)
            art = {'@type': 'NewsArticle', 'headline': name[:110], 'description': desc, 'url': SITE_URL + pub(url), 'image': [image],
                   'author': {'@type': 'Organization', 'name': 'Dilia Pulse desk', 'url': SITE_URL + 'news/'},
                   'publisher': {'@type': 'Organization', 'name': 'Dilia', 'logo': {'@type': 'ImageObject', 'url': SITE_URL + 'assets/share/logo.png'}}}
            if d: art['datePublished'] = art['dateModified'] = d.group(1)
            graph.append(art)
        elif line == 'Guides':
            graph.append({'@type': 'Article', 'headline': name[:110], 'description': desc, 'url': SITE_URL + pub(url), 'image': [image],
                          'author': {'@type': 'Organization', 'name': 'Dilia'}, 'publisher': {'@type': 'Organization', 'name': 'Dilia'},
                          'dateModified': GUIDES_UPDATED})
        elif line in LINES:
            cat = {'Play': 'GameApplication', 'Life': 'LifestyleApplication', 'Calc': 'FinanceApplication'}.get(line, 'UtilitiesApplication')
            graph.append({'@type': 'WebApplication', 'name': name, 'url': SITE_URL + pub(url), 'description': desc, 'applicationCategory': cat,
                          'operatingSystem': 'Any (runs in the web browser)', 'isAccessibleForFree': True,
                          'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'USD'}})
        else:
            graph.append({'@type': 'WebPage', 'name': title, 'url': SITE_URL + pub(url), 'description': desc})
    graph.append(crumbs(trail))
    f = faq(s)
    if f: graph.append(f)
    ld = json.dumps({'@context': 'https://schema.org', '@graph': graph}, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
    ogtype = 'article' if line in ('Pulse', 'Guides') and url not in HUBS else 'website'
    block = '\n'.join([START,
        f'<link rel="canonical" href="{E(SITE_URL + pub(url))}">',
        '<meta name="robots" content="max-image-preview:large">',   # lets Google show the large 1200x630 picture (needed for Discover)
        f'<meta property="og:type" content="{ogtype}">', '<meta property="og:site_name" content="Dilia">',
        f'<meta property="og:title" content="{E(title)}">', f'<meta property="og:description" content="{E(desc)}">',
        f'<meta property="og:url" content="{E(SITE_URL + pub(url))}">', f'<meta property="og:image" content="{E(image)}">',
        '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">',
        '<meta name="twitter:card" content="summary_large_image">', f'<meta name="twitter:title" content="{E(title)}">',
        f'<meta name="twitter:description" content="{E(desc)}">', f'<meta name="twitter:image" content="{E(image)}">',
        f'<script type="application/ld+json">{ld}</script>', END]) + '\n'
    return title, desc, block, (L[4] if L else 'main')


def not_found():
    """D18: custom 404 built from the privacy page shell. GitHub Pages serves it for any missing address at any depth, so every
    link and asset uses the site's absolute path."""
    from urllib.parse import urlparse
    base = urlparse(SITE_URL).path
    s = (ROOT / 'privacy' / 'index.html').read_text()
    s = BLOCK.sub('', s)
    s = s.replace('href="../', f'href="{base}').replace('src="../', f'src="{base}').replace('href="./"', f'href="{base}"')
    s = re.sub(r'<title>.*?</title>', '<title>Page not found | Dilia</title>', s, count=1, flags=re.S)
    s = re.sub(r'<meta name="description" content="[^"]*">', '<meta name="description" content="This page moved or never existed. Search Dilia or open a popular tool.">\n<meta name="robots" content="noindex">', s, count=1)
    pop = [('Merge PDF', 'merge-pdf/'), ('Compress PDF', 'compress-pdf/'), ('PDF to JPG', 'pdf-to-jpg/'), ('JPG to PDF', 'jpg-to-pdf/'), ('Compress image', 'compress-image/'), ('QR code generator', 'qr-code-generator/')]
    main = ('<main class="nf wrap" id="lib"><p class="kicker">Error 404</p><h1>This page moved or never existed.</h1>'
            '<p class="sub">Search for what you need, or open one of the most used tools.</p>'
            '<div class="nfs" role="search"><label for="q"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>'
            '<input id="q" type="text" placeholder="Search tools, planners and games" spellcheck="false" autocomplete="off" autofocus aria-label="Search Dilia"></label><div class="plist" id="plist"></div></div>'
            '<h2>Most used tools</h2><ul class="nfpop">' + ''.join(f'<li><a href="{base}{u}">{n}</a></li>' for n, u in pop) + '</ul></main>')
    s = re.sub(r'<section class="lib-hero">.*?</section>\n*', '', s, count=1, flags=re.S)
    s = re.sub(r'<main class="lib wrap legal-doc" id="lib">.*?</main>', lambda m: main, s, count=1, flags=re.S)
    s = s.replace(f'<script src="{base}assets/common.js"></script>', f'<script src="{base}assets/common.js"></script>\n<script src="{base}assets/notfound.js"></script>', 1)
    assert 'notfound.js' in s and 'Error 404' in s
    return s


# Last-changed dates for the sitemaps. A page's date moves only when the words inside <main> change (menus, styles and scripts do not
# count), so the dates stay true. dev/lastmod.json keeps {address: [fingerprint, date]}; a page without a date has not changed since
# this began (24 Dec 2026) and gets no date. Pulse uses the story dates; Home is left out because it shows the latest story.
LASTMOD = ROOT / 'dev' / 'lastmod.json'
def words_mark(s):
    import hashlib
    m = re.search(r'<main\b.*?</main>', s, re.S); t = re.sub(r'<(script|style|svg)\b.*?</\1>', ' ', m.group(0) if m else s, flags=re.S)
    return int(hashlib.sha1(' '.join(re.sub(r'<[^>]+>', ' ', t).split()).encode()).hexdigest()[:12], 16)   # a plain number: as text the secret scan takes it for a password
def story_date(s):
    m = re.search(r'<time datetime="(\d{4}-\d{2}-\d{2})"', s); return m.group(1) if m else ''


def run():
    import datetime
    try: seen = json.loads(LASTMOD.read_text())
    except FileNotFoundError: seen = {}
    now, dates, stories = {}, {}, {}
    last = os.environ.get('DILIA_LAST_PASS') == '1'   # set by make-news.py, the last script. Before that pages are half built, so no date moves
    changed, maps, redirects = guide_links() + qa_blocks(), {}, [('/dilia-pdf-windows/', '/free-pdf-editor-for-windows/'), ('/daily-word/', '/play/')]
    for f, rel in pages():
        s = f.read_text(); url = url_of(rel)
        if is_redirect(s):
            m = re.search(r'http-equiv="refresh" content="0;\s*url=([^"]+)"', s)
            if m:
                tgt = (rel.parent / m.group(1)).as_posix()
                tgt = re.sub(r'(^|/)\./', r'\1', tgt)
                while '/../' in '/' + tgt: tgt = re.sub(r'[^/]+/\.\./', '', tgt, count=1)
                redirects.append(('/' + url, '/' + tgt + ('/' if m.group(1).endswith('/') and not tgt.endswith('/') else '')))
            continue
        if is_noindex(s) or '<title>' not in s or 'name="description"' not in s: continue
        t = BLOCK.sub('', s)
        if url in OVERRIDES:
            ot, od = OVERRIDES[url]
            t = re.sub(r'<title>.*?</title>', lambda m: f'<title>{E(ot)}</title>', t, count=1, flags=re.S)
            t = re.sub(r'<meta name="description" content="[^"]*">', lambda m: f'<meta name="description" content="{E(od)}">', t, count=1)
        t = re.sub(r'<script type="application/ld\+json">.*?</script>\n?', '', t, flags=re.S)   # older hand-written JSON-LD
        t = re.sub(r'<link rel="canonical"[^>]*>\n?', '', t)
        title, desc, block, smap = build(t, url)
        t = re.sub(r'<title>.*?</title>', lambda m: f'<title>{E(title)}</title>', t, count=1, flags=re.S)
        t = re.sub(r'<meta name="description" content="[^"]*">', lambda m: f'<meta name="description" content="{E(desc)}">', t, count=1)
        t = re.sub(r'(<meta name="description" content="[^"]*">\n?)', lambda m: m.group(1).rstrip('\n') + '\n' + block, t, count=1)
        if t != s: f.write_text(t); changed += 1
        maps.setdefault(smap, []).append(url)
        if smap == 'pulse':
            d = story_date(t) if url != 'news/' else ''
            if d: dates[url] = d; h = re.search(r'<h1[^>]*>(.*?)</h1>', t, re.S); stories[url] = (d, re.sub(r'<[^>]+>', '', h.group(1)).strip() if h else title)
        elif url:
            k = words_mark(t); old = seen.get(url); now[url] = old if old and (old[0] == k or not last) else [k, str(datetime.date.today())]
            if now[url][1]: dates[url] = now[url][1]
    if stories: dates['news/'] = max(d for d, _ in stories.values())
    js = '{\n' + ',\n'.join(f'{json.dumps(u)}: {json.dumps(now[u])}' for u in sorted(now)) + '\n}\n'
    if last and (not LASTMOD.exists() or LASTMOD.read_text() != js): LASTMOD.write_text(js); changed += 1
    # Google News tags: only stories from the newest two days, as Google asks. Counted from the newest story, not the clock, so a rebuild gives the same file.
    fresh = {u for u, (d, _) in stories.items() if (datetime.date.fromisoformat(dates['news/']) - datetime.date.fromisoformat(d)).days <= 1}
    def entry(u):
        x = f'<url><loc>{E(SITE_URL + pub(u))}</loc>' + (f'<lastmod>{dates[u]}</lastmod>' if dates.get(u) else '')
        if u in fresh: x += f'<news:news><news:publication><news:name>Dilia Pulse</news:name><news:language>en</news:language></news:publication><news:publication_date>{stories[u][0]}</news:publication_date><news:title>{stories[u][1]}</news:title></news:news>'
        return x + '</url>\n'
    files = {}
    for name, urls in sorted(maps.items()):
        body, ns = ''.join(entry(u) for u in sorted(urls)), ' xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"' if name == 'pulse' else ''
        files[f'sitemap-{name}.xml'] = f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"{ns}>\n{body}</urlset>\n'
    files['sitemap.xml'] = ('<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                            + ''.join(f'<sitemap><loc>{SITE_URL}sitemap-{n}.xml</loc></sitemap>\n' for n in sorted(maps)) + '</sitemapindex>\n')
    files['robots.txt'] = 'User-agent: *\nAllow: /\nDisallow: /dev/\n\nSitemap: ' + SITE_URL + 'sitemap.xml\n'
    files['_redirects'] = ('# www goes to the bare domain; 301 plan for the old flat addresses (DR-02 D15). Cloudflare Pages reads this file.\n'
                           + 'https://www.getdilia.com/* https://getdilia.com/:splat 301\n'
                           + ''.join(f'{a} {b} 301\n' for a, b in sorted(redirects)))
    files['404.html'] = not_found()
    for n, body in files.items():
        p = ROOT / n
        if not p.exists() or p.read_text() != body: p.write_text(body); changed += 1
    return changed


if __name__ == '__main__': print('seo pass changed', run(), 'files')
