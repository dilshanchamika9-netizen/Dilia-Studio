#!/usr/bin/env python3
"""The news-only light lane must never swallow a change that touches anything else."""
import importlib.util, os, sys
R = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
s = importlib.util.spec_from_file_location('lane', os.path.join(R, 'dev', 'tests', 'lane.py')); L = importlib.util.module_from_spec(s); s.loader.exec_module(L)
fails = []
def t(label, files, want):
    got = L.lane(files); ok = got == want; print(('ok   ' if ok else 'FAIL ') + label, '' if ok else f'got {got}, want {want}')
    if not ok: fails.append(label)
story = ['dev/news-posts.py', 'news/index.html', 'news/some-story/index.html', 'news/img/some-story.webp', 'sitemap-pulse.xml']
t('story release is the news lane', story, 'news')
t('nothing changed is the full lane', [], 'full')
t('story plus a workflow file is full', story + ['.github/workflows/gate.yml'], 'full')
t('story plus the gate script is full', story + ['dev/tests/run-gate.sh'], 'full')
t('story plus the generator is full', story + ['dev/make-news.py'], 'full')
t('story plus news css is full', story + ['assets/news.css'], 'full')
t('story plus a tool page is full', story + ['merge-pdf/index.html'], 'full')
t('story plus the service worker is full', story + ['pdf-reader/sw.js'], 'full')
t('check script alone is full', ['dev/check-posts.py'], 'full')
t('headers file is full', ['_headers'], 'full')
t('lookalike folder is full', ['news-tools/index.html'], 'full')
t('path trick is full', ['news/../assets/site.css'], 'full')
t('other sitemap is full', ['sitemap.xml'], 'full')
t('desktop app is full', ['desktop/main.js'], 'full')
print('FAILS', fails); sys.exit(1 if fails else 0)
