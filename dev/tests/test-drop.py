# Real file drop onto the PDF workspace (Chrome drag events, not a script-made DataTransfer):
# the dropped PDF must open as a tab. Run: python3 dev/tests/test-drop.py  (server on 8766)
import sys, os
from playwright.sync_api import sync_playwright
PDF = os.path.join(os.path.dirname(__file__), '..', '..', 'desktop', 'test', 'fixtures', 'ten.pdf')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1366, 'height': 800})
    pg.goto('http://localhost:8766/pdf-reader/'); pg.wait_for_timeout(2500)
    cdp = pg.context.new_cdp_session(pg)
    for t in ('dragEnter', 'dragOver', 'dragOver', 'drop'):
        cdp.send('Input.dispatchDragEvent', {'type': t, 'x': 600, 'y': 400, 'data': {'items': [{'mimeType': 'text/plain', 'data': 'x'}], 'files': [os.path.abspath(PDF)], 'dragOperationsMask': 1}})
    pg.wait_for_timeout(3000)
    tabs = pg.evaluate('window.__reader ? __reader.tabs.map(t => t.name) : []')
    b.close()
ok = tabs == ['ten.pdf']
print(('PASS' if ok else 'FAIL'), 'dropped PDF opens as a tab:', tabs)
sys.exit(0 if ok else 1)
