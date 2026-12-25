#!/usr/bin/env python3
"""Tests for the Pulse rule checks: each rule must catch a deliberately bad story and pass a good one."""
import copy, importlib.util, os, sys
R = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
def load(name, f):
    s = importlib.util.spec_from_file_location(name, os.path.join(R, 'dev', f)); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
C = load('c', 'check-posts.py'); V = load('v', 'verify-numbers.py')
good = dict(slug='t', date='2026-11-20', title='Acme reports sales of $5.0 billion', desc='Sales rose.', facts=['a', 'b', 'c'],
            body=['Acme said revenue was $5.0 billion, up 10 per cent.'],
            sources=[('r', 'https://investors.acme.com/q3'), ('n', 'https://news.example.com/a')])
fails = []
def expect(label, post, needle):
    errs = C.check(post)
    ok = (needle in ' '.join(errs)) if needle else (not errs)
    print('ok  ' if ok else 'FAIL', label, errs if not ok else '')
    if not ok: fails.append(label)
expect('good story passes', good, None)
p = copy.deepcopy(good); p['body'] = ['He said "' + ' '.join(['word'] * 16) + '" today.']; expect('long quote caught', p, 'quote of 16 words')
p = copy.deepcopy(good); p['body'] = ['"one two three four" and "five six seven eight" and "nine ten eleven twelve"']; expect('quote per source caught', p, 'one quote per source')
p = copy.deepcopy(good); p['body'] = ['He said "spicy mode" and "ok then".']; expect('short scare quotes allowed', p, None)
p = copy.deepcopy(good); p['sources'] = [('n', 'https://news.example.com/a')]; expect('single news source caught', p, 'needs 2+ sources')
p = copy.deepcopy(good); p['sources'] = [('s', 'https://www.sec.gov/Archives/x.htm')]; expect('single SEC source allowed', p, None)
p = copy.deepcopy(good); p['sources'] = [('a', 'https://news.example.com/a'), ('b', 'https://news.example.com/a')]; expect('duplicate source caught', p, 'duplicate')
p = copy.deepcopy(good); p['title'] = 'State sues Acme'; expect('lawsuit without allegation caught', p, 'alleg')
p = copy.deepcopy(good); p['title'] = 'State sues Acme'; p['body'].append('The state alleges harm.'); expect('lawsuit with allegation passes', p, None)
p = copy.deepcopy(good); p['body'] = ['Investors should buy now.']; expect('advice caught', p, 'investment-advice')
p = copy.deepcopy(good); p['body'] = ['Best Buy now expects growth.']; expect('Best Buy not flagged', p, None)
p = copy.deepcopy(good); p['title'] = 'Anthropic launches a tool'; expect('maker note required', p, 'Anthropic/Claude')
p = copy.deepcopy(good); p['title'] = 'Anthropic launches a tool'; p['note'] = 'Dilia writes with Claude, made by Anthropic.'; expect('maker note passes', p, None)
p = copy.deepcopy(good); p['sources'] = [('Acme: results, 20 Nov 2026 ' + 'Acme also said that ' * 8, 'https://investors.acme.com/q3')]; expect('story text pasted into a source name caught', p, 'source name of')
# five beats (from 21 Dec 2026): right number, right size, only numbers from the story
BT = [('What happened', '$5.0B', 'is what Acme sold in the quarter.'), ('The change', '10%', 'is how much sales grew over the year.'), ('Why', 'Demand', 'Acme said customers ordered more parts.'), ('Who', 'Acme', 'is a maker of parts for other companies.'), ('What to watch', 'Orders', 'The company did not say how orders look now.')]
gb = copy.deepcopy(good); gb['beats'] = BT; gb['body'] = ['Acme said revenue was $5.0 billion, up 10% on the year.']; expect('good beats pass', gb, None)
def bt(i, x): q = copy.deepcopy(gb); q['beats'][i] = x; return q
p = copy.deepcopy(gb); p['beats'] = BT[:4]; expect('four beats caught', p, 'exactly 5')
expect('invented beat number caught', bt(1, ('The change', '12%', 'is how much sales grew over the year.')), 'beat number 12')
expect('beat too long caught', bt(1, ('The change', '10%', 'word ' * 27 + 'end.')), 'beat size'); expect('big word too long caught', bt(2, ('Why', 'Extraordinary', 'Acme said customers ordered more parts.')), 'beat size')
expect('beat order caught', bt(4, ('Outlook', 'Orders', 'The company did not say how orders look now.')), 'What to watch'); expect('advice in a beat caught', bt(3, ('Who', 'Acme', 'Investors should buy now, one person said.')), 'investment-advice')
_f, C.BEATS_FROM = C.BEATS_FROM, '2026-11-01'; expect('missing beats caught on a new story', good, 'needs beats'); C.BEATS_FROM = _f
# receipts and guess first (from 26 Dec 2026)
rg = copy.deepcopy(gb); rg['title'] = 'Acme reports results'; rg['desc'] = 'Acme sold more parts.'; rg['facts'] = ['Acme sold more parts.']; rg['body'] = ['Acme said revenue was $5.0 billion, up 10% on the year.', 'It has 250 shops.']
rg['receipts'] = [('$5.0 billion', 1, 'Revenue in the quarter.'), ('up 10%', 1, 'Growth over the year.'), ('250 shops', 1, 'All shops at the end of the quarter.')]
rg['guess'] = dict(q='How many shops does Acme have?', lo=0, hi=400, step=10, answer=250, pre='', post=' shops', source=1, after='That is where its parts are sold.'); expect('good receipts and guess pass', rg, None)
def rr(i, x): q = copy.deepcopy(rg); q['receipts'][i] = x; return q
def gg(**k): q = copy.deepcopy(rg); q['guess'].update(k); return q
expect('receipt words not in the story caught', rr(0, ('$6.0 billion', 1, 'Revenue in the quarter.')), 'not in the story'); expect('receipt with a missing source caught', rr(0, ('$5.0 billion', 9, 'Revenue in the quarter.')), 'receipt must be')
expect('invented number in a receipt caught', rr(0, ('$5.0 billion', 1, 'Revenue, against 4 last year.')), 'receipt number 4'); expect('receipt without a figure caught', rr(0, ('Acme said', 1, 'Who said it, in the release.')), 'no figure')
expect('overlapping receipts caught', rr(1, ('was $5.0 billion', 1, 'Revenue in the quarter.')), 'overlap'); p = copy.deepcopy(rg); p['receipts'] = p['receipts'][:2]; expect('two receipts caught', p, '3 to 10')
expect('guess answer not in the story caught', gg(answer=260), 'not in the story'); expect('guess answer in the middle caught', gg(hi=500), 'slider starts'); expect('guess that the slider cannot reach caught', gg(step=30, lo=0), 'cannot reach'); p = copy.deepcopy(rg); p['facts'] = ['Acme has 250 shops.']; expect('guess already told in the key facts caught', p, 'already in')
_f, C.RECEIPTS_FROM = C.RECEIPTS_FROM, '2026-11-01'; expect('missing receipts caught on a new story', gb, 'needs receipts'); C.RECEIPTS_FROM = _f
# source tiers (rules 2026-12-02)
V0 = C.SRC['version']
good2 = copy.deepcopy(good); good2['date'] = '2026-12-03'; good2['rules_ack'] = V0
expect('new story with Tier 1 + Tier 2 passes', good2, None)
p = copy.deepcopy(good2); del p['rules_ack']; expect('new story without rules_ack caught', p, 'without rules_ack')
p = copy.deepcopy(good2); p['rules_ack'] = '2020-01-01'; expect('old rules_ack caught', p, 'rules_ack is')
p = copy.deepcopy(good2); p['sources'] = [('n', 'https://www.reuters.com/a'), ('m', 'https://www.cnbc.com/b')]; expect('no Tier 1 caught', p, 'no Tier 1')
p = copy.deepcopy(good2); p['sources'].append(('s', 'https://x.substack.com/p/1')); expect('banned domain caught', p, 'banned source domain')
p = copy.deepcopy(good2); p['sources'].append(('s', 'https://randomblog.example.org/p')); expect('unlisted domain caught', p, 'not on the approved list')
p = copy.deepcopy(good2); p['sources'].append(('y', 'https://finance.yahoo.com/news/x')); expect('Tier 3 extra source allowed beside Tier 1', p, None)
p = copy.deepcopy(good); p['date'] = '2026-11-20'; p['sources'] = [('n', 'https://x.substack.com/p/1'), ('m', 'https://news.example.com/a')]; expect('legacy story is not failed by new source rules', p, None)
# picture numbers
gi = copy.deepcopy(good); gi['info'] = dict(callouts=[('$5.0B', 'sales'), ('10%', 'growth'), ('$5.0B', 'again')], timeline=[('Q1', 'start'), ('Q2', 'middle'), ('Q3', 'end')])
gi['body'].append('In Q1, Q2 and Q3 it grew.'); expect('picture numbers from text pass', gi, None)
p = copy.deepcopy(gi); p['info']['callouts'][0] = ('$7.5B', 'sales'); expect('invented picture number caught', p, 'picture number 7.5')
p = copy.deepcopy(gi); p['info']['timeline'] = p['info']['timeline'][:2]; expect('short timeline caught', p, '3 to 5 steps')
# story images (AI-generated illustrations): WebP, 1200x630, 150 KB or less, named by slug, with alt text
import shutil, tempfile
_tmp = tempfile.mkdtemp(); _old = C.IMG_DIR; C.IMG_DIR = _tmp
_real = os.path.join(R, 'news', 'img'); _src = os.path.join(_real, sorted(f for f in os.listdir(_real) if f.endswith('.webp'))[0]) if os.path.isdir(_real) and os.listdir(_real) else None
assert _src, 'need one real story image in news/img for the image tests'
ALT = 'Cartoon illustration of a person reading a chart next to a stack of coins.'
gim = copy.deepcopy(good); gim['image'] = 't.webp'; gim['image_alt'] = ALT
shutil.copy(_src, os.path.join(_tmp, 't.webp')); _jsrc = _src[:-5] + '.jpg'; shutil.copy(_jsrc, os.path.join(_tmp, 't.jpg')); expect('good image passes', gim, None)
os.remove(os.path.join(_tmp, 't.jpg')); expect('missing share jpg caught', gim, 'share image missing'); shutil.copy(_jsrc, os.path.join(_tmp, 't.jpg'))
open(os.path.join(_tmp, 't.jpg'), 'wb').write(open(_src, 'rb').read()); expect('webp renamed to jpg caught', gim, 'not a JPEG'); shutil.copy(_jsrc, os.path.join(_tmp, 't.jpg'))
open(os.path.join(_tmp, 't.jpg'), 'wb').write(open(_jsrc, 'rb').read() + b'0' * (310 * 1024)); expect('oversize share jpg caught', gim, 'share image is'); shutil.copy(_jsrc, os.path.join(_tmp, 't.jpg'))
_jb = bytearray(open(_jsrc, 'rb').read()); _k = next(k for k in (_jb.find(b'\xff\xc0\x00\x11'), _jb.find(b'\xff\xc2\x00\x11')) if k > 0);   # baseline or progressive
_jb[_k + 5:_k + 7] = (500).to_bytes(2, 'big'); open(os.path.join(_tmp, 't.jpg'), 'wb').write(bytes(_jb)); expect('wrong share jpg size caught', gim, 'must be 1200x630'); shutil.copy(_jsrc, os.path.join(_tmp, 't.jpg'))
p = copy.deepcopy(gim); p['image'] = 'other.webp'; expect('wrong image name caught', p, 'must be named t.webp')
p = copy.deepcopy(gim); del p['image_alt']; expect('missing alt caught', p, 'image_alt')
p = copy.deepcopy(gim); p['image_alt'] = 'pic'; expect('too short alt caught', p, 'image_alt')
p = copy.deepcopy(good); p['image_alt'] = ALT; expect('alt without image caught', p, 'image_alt without image')
os.remove(os.path.join(_tmp, 't.webp')); expect('missing file caught', gim, 'image file missing'); shutil.copy(_src, os.path.join(_tmp, 't.webp'))
open(os.path.join(_tmp, 't.webp'), 'wb').write(b'\x89PNG\r\n\x1a\n' + b'0' * 100); expect('PNG renamed to webp caught', gim, 'not a WebP')
b = bytearray(open(_src, 'rb').read()); b[26:28] = (800).to_bytes(2, 'little'); open(os.path.join(_tmp, 't.webp'), 'wb').write(bytes(b)); expect('wrong dimensions caught', gim, 'must be 1200x630')
open(os.path.join(_tmp, 't.webp'), 'wb').write(open(_src, 'rb').read() + b'0' * (160 * 1024)); expect('oversize image caught', gim, 'limit is 150 KB')
shutil.copy(_src, os.path.join(_tmp, 'stray.webp')); ok = C.orphan_images([gim]) == ['news/img/stray.webp: not used by any story'] ; print('ok  ' if ok else 'FAIL', 'unused image file caught'); fails += [] if ok else ['orphan']
C.IMG_DIR = _old; shutil.rmtree(_tmp)
# number check
figs = V.figures(good); print('figures', figs)
assert '5.0' in figs and '10' in figs, figs
miss = V.verify(good, ['Revenue was 5.0 billion dollars, up 10 per cent.']); ok = miss == []; print('ok  ' if ok else 'FAIL', 'number found'); fails += [] if ok else ['num1']
miss = V.verify(good, ['Revenue was 4.9 billion dollars, up 10 per cent.']); ok = miss == ['5.0']; print('ok  ' if ok else 'FAIL', 'wrong number caught', miss); fails += [] if ok else ['num2']
ok = V.norm('<p>$54,900 million</p><script>9.9</script>') .count('9.9') == 0 and '54900' in V.norm('54,900'); print('ok  ' if ok else 'FAIL', 'normalise'); fails += [] if ok else ['norm']
print('FAILS', fails); sys.exit(1 if fails else 0)
