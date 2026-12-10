"""PDF to Excel keeps how the page looks: coloured bands, text colour, table lines, blank bordered rows and pictures (synthetic price-list fixture)."""
import sys, io, zipfile
import openpyxl
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8766/pdf-to-excel/app/'
FX = 'dev/tests/fixtures/banded-table.pdf'
fails = []
def ck(n, c, i=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f'  [{i}]'))
    if not c: fails.append(n)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = br.new_context(accept_downloads=True).new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B); pg.wait_for_timeout(600)
    pg.set_input_files('input[type=file]', FX); pg.wait_for_timeout(2500)
    with pg.expect_download(timeout=60000) as d: pg.click('#go')
    data = open(d.value.path(), 'rb').read()
    br.close()
z = zipfile.ZipFile(io.BytesIO(data)); names = z.namelist()
ck('picture is carried over', any(n.startswith('xl/media/') and n.endswith('.png') for n in names) and 'xl/drawings/drawing1.xml' in names, names)
wb = openpyxl.load_workbook(io.BytesIO(data)); ws = wb.active
cells = {}
for row in ws.iter_rows():
    for c in row:
        if c.value is not None: cells.setdefault(str(c.value), c)
rgb = lambda c: (c.fill.fgColor.rgb or '')[-6:] if c.fill and c.fill.fill_type == 'solid' else None
ck('red heading band', rgb(cells['SI No']) == 'FF3300', rgb(cells['SI No']))
fc = (cells['SI No'].font.color.rgb or '')[-6:] if cells['SI No'].font.color else ''
ck('heading text is white', len(fc) == 6 and all(int(fc[i:i + 2], 16) >= 0xF0 for i in (0, 2, 4)), fc)
ck('yellow group band', rgb(cells['GROUP ONE']) == 'FFFF00', rgb(cells['GROUP ONE']))
g = rgb(cells['1-POLE']); ck('grey band', g is not None and g[:2] == g[2:4] == g[4:] and g != 'FFFFFF', g)
ck('plain cells stay unfilled', rgb(cells['100-1101']) is None)
c1 = cells['100-1103']
ck('data cells have table lines', c1.border.bottom.style is not None and c1.border.top.style is not None, (c1.border.top.style, c1.border.bottom.style))
ck('outer frame kept (left edge)', cells['1'].border.left.style is not None or cells['SI No'].border.left.style is not None)
ck('prices are numbers', isinstance(cells['2.0'].value if '2.0' in cells else cells['2'].value, (int, float)) or isinstance(cells['2'].value, (int, float)))
# a blank bordered row sits between the heading band and the yellow band
rows = {r: [c for c in ws[r] if c.value is not None] for r in range(1, ws.max_row + 1)}
hr, gr = cells['SI No'].row, cells['GROUP ONE'].row
mid = [r for r in range(hr + 1, gr) if not rows[r]]
ck('blank bordered row between heading and group', len(mid) >= 1 and any(c.border.left.style or c.border.bottom.style for c in ws[mid[0]]), (hr, gr, mid))
ck('row heights set', all(ws.row_dimensions[r].height for r in range(1, 6)))
ck('no page errors', not errs, errs[:3])
print('FAILED:', fails) if fails else print('ALL PASS')
sys.exit(1 if fails else 0)
