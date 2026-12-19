#!/usr/bin/env python3
"""Which release-gate lane a change needs. Reads changed file names (one per line) on stdin, prints 'news' or 'full'.
'news' (light lane) only when EVERY changed file is Pulse data or its generated output: dev/news-posts.py, news/**, sitemap-pulse.xml.
Anything else, or nothing changed, or an unreadable list: 'full'. Used by dev/tests/run-gate.sh; tested by dev/tests/test-lane.py."""
import re, sys
PULSE_ONLY = re.compile(r'^(dev/news-posts\.py|news/[A-Za-z0-9._/-]+|sitemap-pulse\.xml)$')
def lane(files):
    files = [f.strip() for f in files if f.strip()]
    if not files:
        return 'full'
    return 'news' if all(PULSE_ONLY.match(f) and '..' not in f for f in files) else 'full'
if __name__ == '__main__':
    print(lane(sys.stdin.read().splitlines()))
