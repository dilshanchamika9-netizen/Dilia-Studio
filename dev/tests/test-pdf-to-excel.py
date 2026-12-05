"""PDF to Excel keeps every table value in its own cell, in one Excel column per table column, with numbers as numbers,
even when headings, address blocks and a footer cross the table's columns (the owner's invoice failed this before)."""
import sys, io, zipfile
import openpyxl
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8766/pdf-to-excel/app/'
FX = 'dev/tests/fixtures/invoice-table.pdf'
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
    with pg.expect_download(timeout=30000) as d: pg.click('#go')
    data = open(d.value.path(), 'rb').read()
    br.close()
z = zipfile.ZipFile(io.BytesIO(data))
ck('workbook has styles', 'xl/styles.xml' in z.namelist())
ck('A4 page setup', b'paperSize="9"' in z.read('xl/worksheets/sheet1.xml'))
wb = openpyxl.load_workbook(io.BytesIO(data))
ck('one sheet per page', wb.sheetnames == ['Page 1', 'Page 2'], wb.sheetnames)
want = ['NO', 'ITEM', 'DESCRIPTION', 'HS Code', 'QTY', 'UNIT', 'UNIT PRICE', 'NET AMOUNT']
n = q = 0; amt = 0.0; bad = []
for ws in wb:
    hdr = None
    for row in ws.iter_rows():
        vals = {c.column_letter: c for c in row if c.value is not None}
        texts = [c.value for c in vals.values()]
        if 'QTY' in texts:
            hdr = {c.value: k for k, c in vals.items()}
            ck(f'{ws.title}: every heading in its own cell', all(h in hdr for h in want), list(hdr))
            continue
        if hdr and isinstance(vals.get(hdr.get('NO'), None) and vals[hdr['NO']].value, int):
            r = {h: vals[hdr[h]].value if hdr[h] in vals else None for h in want}
            n += 1; q += r['QTY'] or 0; amt += r['NET AMOUNT'] or 0
            if not (isinstance(r['QTY'], int) and isinstance(r['UNIT PRICE'], float) and isinstance(r['NET AMOUNT'], (int, float)) and r['UNIT'] == 'PC' and str(r['DESCRIPTION']).startswith('ITEM DESCRIPTION')):
                bad.append(r)
            if vals[hdr['QTY']].number_format != ('#,##0' if r['QTY'] >= 1000 else '0'): bad.append(('fmt', r['QTY'], vals[hdr['QTY']].number_format))
            if vals[hdr['NO']].alignment.horizontal != 'center': bad.append(('NO not centred', r['NO']))
ck('all 30 rows found', n == 30, n)
ck('every row has each value in the right column', not bad, bad[:3])
ck('quantities add up to the invoice total', q == 63705, q)
ck('amounts add up to the invoice total', round(amt, 2) == 49689.9, round(amt, 2))
ws = wb['Page 1']
cells = {c.value: c for row in ws.iter_rows() for c in row if c.value is not None}
ck('blocks above the table keep their own cells', all(k in cells for k in ['BILL TO', 'SHIP TO', 'PAYMENT DETAILS', 'Sales Person :', 'Sample Person']))
ck('SHIP TO and PAYMENT DETAILS in different columns', cells['SHIP TO'].column != cells['PAYMENT DETAILS'].column)
ck('title keeps its larger font', cells['COMMERCIAL INVOICE'].font.sz >= 15, cells['COMMERCIAL INVOICE'].font.sz)
w2 = {c.value: c for row in wb['Page 2'].iter_rows() for c in row if c.value is not None}
ck('bold kept', w2['Total Value'].font.b)
ck('total value is a number', w2.get(49689.9) is not None)
ck('column widths set', len(ws.column_dimensions) >= 8)
ck('no page errors', not errs, errs[:3])
print('FAILED:', fails) if fails else print('ALL PASS')
sys.exit(1 if fails else 0)
