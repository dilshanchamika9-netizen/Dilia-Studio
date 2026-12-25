#!/usr/bin/env python3
"""Pulse story rules, enforced by code (offline, runs in the release gate).
Mirrors dilia-hq/05-compliance/PULSE-CONTENT-RULES.md. Exit 1 on any breach.
Checks: quote length and count, source count and quality, allegation wording for legal stories,
conflict note for stories about Claude's maker, no investment-advice phrasing, disclosure on built pages."""
import importlib.util, json, os, re, sys
from urllib.parse import urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QUOTE = re.compile(r'[“"]([^“”"\n]{1,400})[”"]')
LEGAL = re.compile(r'\b(sues?|sued|lawsuits?|suits?|accus\w+|charged|indict\w+|investigat\w+|probe|fraud)\b', re.I)
ADVICE = re.compile(r'\b(you should (buy|sell)|(?<!Best )buy now|sell now|price target|guaranteed (return|profit)s?|can\'t lose)\b', re.I)
MAKER = re.compile(r'\b(anthropic|claude)\b', re.I)
OFFICIAL_HOST = re.compile(r'(^|\.)(sec\.gov|europa\.eu|blog\.google|esa\.int|wam\.ae)$|\.gov$|\.gov\.[a-z]{2}$|^(investors?|ir|corporate|press|newsroom)\.')

# Rules version 2026-12-02: source tiers (dev/news-sources.json). A story that carries rules_ack is checked against the
# approved-source list. Stories dated after ACK_FROM must carry it. Older stories are only reported (--report), not failed.
ACK_FROM = '2026-12-02'
SRC = json.load(open(os.path.join(ROOT, 'dev', 'news-sources.json'), encoding='utf-8'))
LINKS = json.load(open(os.path.join(ROOT, 'dev', 'news-links.json'), encoding='utf-8')) if os.path.exists(os.path.join(ROOT, 'dev', 'news-links.json')) else {}
MAX_LINKS = 5
IMG_DIR = os.path.join(ROOT, 'news', 'img')       # story illustrations (AI-generated), one WebP per story: <slug>.webp
IMG_W, IMG_H, IMG_MAX = 1200, 630, 150 * 1024
SHARE_MAX = 300 * 1024                            # <slug>.jpg: the same picture as the link preview on social media and messengers


def webp_size(b):
    """(width, height) of a WebP file from its header, or None if it is not a WebP."""
    if len(b) < 30 or b[:4] != b'RIFF' or b[8:12] != b'WEBP':
        return None
    k = b[12:16]
    if k == b'VP8 ':
        return int.from_bytes(b[26:28], 'little') & 0x3FFF, int.from_bytes(b[28:30], 'little') & 0x3FFF
    if k == b'VP8L':
        v = int.from_bytes(b[21:25], 'little')
        return (v & 0x3FFF) + 1, ((v >> 14) & 0x3FFF) + 1
    if k == b'VP8X':
        return int.from_bytes(b[24:27], 'little') + 1, int.from_bytes(b[27:30], 'little') + 1
    return None


def jpeg_size(b):
    """(width, height) of a JPEG from its first SOF marker, or None."""
    if b[:3] != b'\xff\xd8\xff':
        return None
    i = 2
    while i + 9 < len(b):
        if b[i] != 0xFF:
            return None
        m = b[i + 1]
        if m in (0xC0, 0xC1, 0xC2):
            return int.from_bytes(b[i + 7:i + 9], 'big'), int.from_bytes(b[i + 5:i + 7], 'big')
        i += 2 + int.from_bytes(b[i + 2:i + 4], 'big')
    return None


def image_errors(p):
    img, alt = p.get('image'), p.get('image_alt')
    if not img:
        return ['image_alt without image'] if alt else []
    errs = []
    if img != p['slug'] + '.webp':
        errs.append(f'image must be named {p["slug"]}.webp')
    if not alt or not (20 <= len(alt) <= 250):
        errs.append('image needs image_alt of 20 to 250 characters describing what the picture shows')
    path = os.path.join(IMG_DIR, img)
    if not os.path.exists(path):
        return errs + [f'image file missing: news/img/{img}']
    b = open(path, 'rb').read()
    wh = webp_size(b)
    if wh is None:
        errs.append('image is not a WebP file')
    elif wh != (IMG_W, IMG_H):
        errs.append(f'image is {wh[0]}x{wh[1]}, must be {IMG_W}x{IMG_H}')
    if len(b) > IMG_MAX:
        errs.append(f'image is {len(b) // 1024} KB, limit is {IMG_MAX // 1024} KB')
    jp = os.path.join(IMG_DIR, p['slug'] + '.jpg')
    if not os.path.exists(jp):
        errs.append(f'share image missing: news/img/{p["slug"]}.jpg (the same picture as a JPEG for link previews)')
    else:
        jb = open(jp, 'rb').read(); js = jpeg_size(jb)
        if js is None:
            errs.append('share image is not a JPEG file')
        elif js != (IMG_W, IMG_H):
            errs.append(f'share image is {js[0]}x{js[1]}, must be {IMG_W}x{IMG_H}')
        if len(jb) > SHARE_MAX:
            errs.append(f'share image is {len(jb) // 1024} KB, limit is {SHARE_MAX // 1024} KB')
    return errs


def orphan_images(posts):
    if not os.path.isdir(IMG_DIR):
        return []
    used = {p.get('image') for p in posts} | {p['slug'] + '.jpg' for p in posts if p.get('image')}
    return [f'news/img/{f}: not used by any story' for f in sorted(os.listdir(IMG_DIR)) if f not in used]


def host_of(u):
    return (urlparse(u).hostname or '').lower()


def in_domains(h, domains):
    return any(h == d or h.endswith('.' + d) for d in domains)


def tier(u):
    h = host_of(u)
    if in_domains(h, SRC['banned']['domains']):
        return 'banned'
    t1 = SRC['tier1_primary']
    if in_domains(h, t1['domains']) or any(re.search(x, h) for x in t1['host_patterns']):
        return 1
    if in_domains(h, SRC['tier2_major_outlets']['domains']):
        return 2
    if in_domains(h, SRC['tier3_extra_only']['domains']):
        return 3
    return None


def source_report(p):
    """Problems with a story's sources under the 2026-12-02 rules."""
    errs = []
    tiers = []
    for label, u in p['sources']:
        t = tier(u)
        tiers.append(t)
        if t == 'banned':
            errs.append(f'banned source domain: {host_of(u)}')
        elif t is None:
            errs.append(f'source domain not on the approved list: {host_of(u)}')
    if 1 not in tiers:
        errs.append('no Tier 1 (primary) source')
    return errs


def link_errors(slug, slugs):
    errs = []
    for phrase, target in LINKS.items():
        if target not in slugs:
            errs.append(f'news-links.json: "{phrase}" points to a story that does not exist ({target})')
    return errs


NUM = re.compile(r'\d[\d,]*(?:\.\d+)?')


def nums(t):
    return {x.replace(',', '').rstrip('.') for x in NUM.findall(t)}


def info_errors(p):
    """Picture numbers (number cards and timeline) must all appear in the story's own text."""
    info = p.get('info')
    if not info:
        return []
    errs = []
    cs, tl = info.get('callouts', []), info.get('timeline', [])
    if len(cs) != 3:
        errs.append('picture needs exactly 3 number cards')
    if not 3 <= len(tl) <= 5:
        errs.append('picture timeline needs 3 to 5 steps')
    have = nums(' '.join([p['title'], p['desc']] + list(p['facts']) + list(p['body'])))
    for v, lab in cs:
        if len(lab) > 60 or len(v) > 11:
            errs.append(f'number card too long: {v} {lab}')
    for w, t in tl:
        if len(t) > 44 or len(w) > 12:
            errs.append(f'timeline step too long: {w} {t}')
    for t in [x for pair in cs + tl for x in pair]:
        for n in nums(t) - have:
            errs.append(f'picture number {n} ("{t}") is not in the story text')
    return errs


BEATS_FROM = '2026-12-21'      # stories from this date carry five beats: the edition on the Pulse front page is made of them


def beat_errors(p):
    """Five short beats per story: (label, big word or number, one plain sentence). Every number must be in the story text."""
    b = p.get('beats')
    if b is None:
        return ['story needs beats: five (label, big, text) steps for the edition'] if p['date'] >= BEATS_FROM else []
    if len(b) != 5 or any(len(x) != 3 or not all(isinstance(t, str) and t.strip() == t and t for t in x) for x in b):
        return ['beats must be exactly 5 steps of (label, big, text)']
    errs = []
    have = nums(' '.join([p['title'], p['desc']] + list(p['facts']) + list(p['body'])))
    for lab, big, text in b:
        if len(lab) > 22 or len(big) > 9 or not 20 <= len(text) <= 130:
            errs.append(f'beat size: label up to 22, big up to 9, text 20 to 130 characters ("{lab}": {len(lab)}, {len(big)}, {len(text)})')
        for n in sorted(nums(big + ' ' + text) - have):
            errs.append(f'beat number {n} ("{lab}") is not in the story text')
    if len({x[0] for x in b}) != 5:
        errs.append('beat labels repeat')
    if b[0][0] != 'What happened' or b[4][0] != 'What to watch':
        errs.append('beats start with "What happened" and end with "What to watch"')
    return errs


RECEIPTS_FROM = '2026-12-26'   # stories from this date carry receipts: tap a figure, see its source


def extra_errors(p):
    """receipts: (exact words from the body, source number, one plain sentence), only for figures read in that source.
    guess: one slider question whose answer is in the body but not in the headline, the summary or the key facts."""
    errs, r, g, body = [], p.get('receipts'), p.get('guess'), [x for x in p['body'] if not x.startswith('## ')]
    if r is None and p['date'] >= RECEIPTS_FROM:
        errs.append('story needs receipts: at least 3 figures with their source')
    if r is not None:
        if not 3 <= len(r) <= 10: errs.append('receipts: 3 to 10 per story')
        for x in r:
            if len(x) != 3 or not isinstance(x[1], int) or not 1 <= x[1] <= len(p['sources']): errs.append(f'receipt must be (words, source number, sentence): {x}'); continue
            if not any(x[0] in t for t in body): errs.append(f'receipt words are not in the story: "{x[0]}"')
            if not re.search(r'\d', x[0]): errs.append(f'receipt has no figure: "{x[0]}"')
            if len(x[0]) > 24 or not 15 <= len(x[2]) <= 110: errs.append(f'receipt size: words up to 24 (the figure and its unit), sentence 15 to 110 characters: "{x[0]}"')
            for n in sorted(nums(x[2]) - nums(' '.join(p['body']))): errs.append(f'receipt number {n} is not in the story: "{x[2]}"')
        if len({x[0] for x in r}) != len(r): errs.append('receipt words repeat')
        for a in r:
            for b in r:
                if a is not b and a[0] in b[0]: errs.append(f'receipts overlap: "{a[0]}" and "{b[0]}"')
    if g is not None:
        if set(g) != {'q', 'lo', 'hi', 'step', 'answer', 'pre', 'post', 'source', 'after'}: return errs + ['guess needs q, lo, hi, step, answer, pre, post, source, after']
        ans = str(g['answer'])
        if not g['lo'] < g['answer'] < g['hi'] or not 1 <= g['source'] <= len(p['sources']): errs.append('guess: answer must be between lo and hi, source must exist')
        if abs(round((g['answer'] - g['lo']) / g['step']) * g['step'] + g['lo'] - g['answer']) > 1e-9: errs.append('guess: the slider cannot reach the answer')
        if abs(g['answer'] - (g['lo'] + g['hi']) / 2) < .08 * (g['hi'] - g['lo']): errs.append('guess: the answer is where the slider starts (the middle); change lo or hi')
        if ans not in nums(' '.join(p['body'])): errs.append(f'guess answer {ans} is not in the story')
        if ans in nums(' '.join([p['title'], p['desc'], g['q']] + list(p['facts']))): errs.append(f'guess answer {ans} is already in the headline, summary, key facts or question')
        if len(g['q']) > 130 or not g['q'].endswith('?') or len(g['after']) > 110: errs.append('guess: question up to 130 characters ending with "?", after up to 110')
    return errs


def load_posts():
    s = importlib.util.spec_from_file_location('np', os.path.join(ROOT, 'dev', 'news-posts.py'))
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m.POSTS


def texts(p):
    return [p['title'], p['desc'], p.get('note', '')] + list(p['facts']) + list(p['body']) + [x[2] for x in p.get('beats', []) if len(x) == 3] + [x[2] for x in p.get('receipts') or [] if len(x) == 3] + ([p['guess'].get('q', ''), p['guess'].get('after', '')] if p.get('guess') else [])


def check(p):
    errs = []
    slug = p['slug']
    srcs = p['sources']
    urls = [u for _, u in srcs]
    if len(set(urls)) != len(urls):
        errs.append('duplicate source URL')
    official = any(OFFICIAL_HOST.search(urlparse(u).hostname or '') for u in urls)
    if len(srcs) < 2 and not official:
        errs.append('needs 2+ sources, or one primary source (SEC filing, government or company release)')
    # quotes: under 15 words; one quote per source; very short scare quotes (3 words or fewer) are terms, not quotes
    n_quotes = 0
    for t in texts(p):
        for q in QUOTE.findall(t):
            w = len(q.split())
            if w >= 15:
                errs.append(f'quote of {w} words (limit: under 15): "{q[:40]}..."')
            elif w >= 4:
                n_quotes += 1
    if n_quotes > len(srcs):
        errs.append(f'{n_quotes} quotes but only {len(srcs)} sources (one quote per source)')
    # legal wording
    blob = ' '.join(texts(p))
    head = ' '.join([p['title'], p['desc']] + p['body'])
    if LEGAL.search(head) and not re.search(r'alleg', blob, re.I):
        errs.append('legal or accusation story without "alleges/allegation" wording')
    # advice
    if ADVICE.search(blob):
        errs.append('investment-advice phrasing')
    # conflict note for the maker of the writing tool
    if MAKER.search(' '.join([p['title'], p['desc']])) and not re.search(r'anthropic', p.get('note', ''), re.I):
        errs.append('story about Anthropic/Claude needs a note that Dilia writes with Claude (made by Anthropic)')
    for label, _ in srcs:
        if len(label) > 140:
            errs.append(f'source name of {len(label)} characters (limit 140): a source name is only publisher, document and date')
    errs += info_errors(p)
    errs += beat_errors(p)
    errs += extra_errors(p)
    errs += image_errors(p)
    ack = p.get('rules_ack')
    if ack is not None and ack != SRC['version']:
        errs.append(f'rules_ack is {ack}, current rules are {SRC["version"]}: re-read PULSE-CONTENT-RULES.md and the sources list')
    if p['date'] > ACK_FROM and ack is None:
        errs.append('new story without rules_ack (set rules_ack to the version in dev/news-sources.json after reading PULSE-CONTENT-RULES.md)')
    if ack is not None:
        errs += source_report(p)
    return [f'{slug}: {e}' for e in errs]


def check_built(p):
    path = os.path.join(ROOT, 'news', p['slug'], 'index.html')
    if not os.path.exists(path):
        return [f"{p['slug']}: built page missing (run make-news.py)"]
    h = open(path, encoding='utf-8').read()
    errs = []
    if 'not investment advice' not in h.lower():
        errs.append('disclosure line missing on page')
    if 'AI' not in h:
        errs.append('AI disclosure missing')
    if p.get('image'):
        if 'AI-generated illustration' not in h:
            errs.append('image story page lacks the "AI-generated illustration" label')
        if f'src="../img/{p["image"]}"' not in h or 'alt="' not in h.split(f'src="../img/{p["image"]}"', 1)[-1][:400]:
            errs.append('image tag or alt text missing on page')
        if f'<meta property="og:image" content="https://getdilia.com/news/img/{p["slug"]}.jpg">' not in h:
            errs.append('link preview (og:image) does not use the story image')
    for m in re.finditer(r'<a class="plk" href="\.\./([a-z0-9-]+)/"', h):
        if m.group(1) == p['slug']:
            errs.append('in-text link points to the story itself')
        elif not os.path.exists(os.path.join(ROOT, 'news', m.group(1), 'index.html')):
            errs.append(f'in-text link to a missing story: {m.group(1)}')
    if len(re.findall(r'class="plk"', h)) > MAX_LINKS:
        errs.append(f'more than {MAX_LINKS} in-text links')
    rec = re.search(r'<section class="[^"]*pmore[^"]*".*?</section>', h, re.S)
    if rec:
        hrefs = re.findall(r'href="\.\./([a-z0-9-]+)/"', rec.group(0))
        if p['slug'] in hrefs:
            errs.append('recommended block lists the story itself')
        if len(hrefs) != len(set(hrefs)):
            errs.append('recommended block lists a story twice')
        for x in hrefs:
            if not os.path.exists(os.path.join(ROOT, 'news', x, 'index.html')):
                errs.append(f'recommended story missing: {x}')
    else:
        errs.append('recommended block missing')
    return [f"{p['slug']}: {e}" for e in errs]


def main():
    posts = load_posts()
    errs = link_errors('links', {p['slug'] for p in posts})
    if '--report' in sys.argv:        # report on stories without rules_ack: which sources would fail the new rules
        weak = {p['slug']: source_report(p) for p in posts if p.get('rules_ack') is None}
        weak = {k: v for k, v in weak.items() if v}
        for k, v in weak.items():
            print(k, '|', '; '.join(v))
        print(f'{len(weak)} of {len(posts)} stories would not meet the new source rules (report only, not a failure)')
        return 0
    for p in posts:
        errs += check(p)
        errs += check_built(p)
    errs += orphan_images(posts)
    print(f'{len(posts)} stories checked')
    for e in errs:
        print('FAIL', e)
    print('PULSE RULES OK' if not errs else f'{len(errs)} problem(s)')
    return 1 if errs else 0


if __name__ == '__main__':
    sys.exit(main())
