"""Builds dev/tests/fixtures/invoice-table.pdf: a made-up two-page invoice laid out like a real commercial invoice
(blocks above the table, centred headings, right-aligned numbers, a footer that crosses every column)."""
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
W, H = A4
rows = [(i + 1, f'{100 + i}-{1000 + i * 7}', f'ITEM DESCRIPTION NUMBER {i + 1}', '8536.50.99' if i % 2 else '8536.69.90', (i + 1) * 137, round(0.2 + i * 0.03, 2)) for i in range(30)]
c = canvas.Canvas('dev/tests/fixtures/invoice-table.pdf', pagesize=A4)
def footer(n):
    c.setFont('Helvetica', 6)
    c.drawString(28, 35, 'EXAMPLE TRADING L.L.C.'); c.drawString(28, 27, 'Office 1, Example Street, Example City, Example Country,')
    c.drawString(258, 27, 'Tel: 0000000000'); c.drawString(359, 25, 'mail@example.com'); c.drawString(490, 25, 'WWW.EXAMPLE.COM'); c.drawString(548, 9, f'Page {n} of 2')
def head():
    c.setFont('Helvetica', 7.5)
    for x, t in [(31, 'NO'), (98, 'ITEM'), (224, 'DESCRIPTION'), (342, 'HS Code'), (400, 'QTY'), (437, 'UNIT'), (468, 'UNIT PRICE'), (524, 'NET AMOUNT')]: c.drawString(x, y0, t)
c.setFont('Helvetica', 16); c.drawString(21, 706, 'COMMERCIAL INVOICE')
c.setFont('Helvetica', 7)
c.drawString(433, 724, 'Invoice #'); c.drawString(498, 724, ':'); c.drawString(505, 724, 'INV-0001')
c.drawString(21, 668, 'Sales Person :'); c.drawString(94, 668, 'Sample Person')
for i, (a, b, d) in enumerate([('BILL TO', 'SHIP TO', 'PAYMENT DETAILS'), ('CUST01', 'CUST01', 'Payment Terms : 90 Days'), ('Customer Name', 'Customer Name', 'Delivery Terms : FOB')]):
    y = 638 - i * 12; c.drawString(28, y, a); c.drawString(213, y, b); c.drawString(384, y, d)
y0 = 542; head(); total = 0; qty = 0
y = 520
for n, (no, item, desc, hs, q, p) in enumerate(rows):
    if n == 26: footer(1); c.showPage(); c.setFont('Helvetica', 7); y0 = 780; head(); y = 760
    c.setFont('Helvetica', 7); amt = round(q * p, 2); total += amt; qty += q
    c.drawCentredString(33, y, str(no)); c.drawString(70, y, item); c.drawString(158, y, desc); c.drawString(340, y, hs)
    c.drawRightString(416, y, f'{q:,}'); c.drawString(441, y, 'PC'); c.drawRightString(506, y, f'{p:.2f}'); c.drawRightString(576, y, f'{amt:,.2f}')
    y -= 16
c.setFont('Helvetica-Bold', 7); c.drawString(468, y - 4, 'Total Value'); c.drawRightString(576, y - 4, f'{total:,.2f}')
c.setFont('Helvetica', 7); c.drawString(28, y - 30, 'Total Qty'); c.drawString(120, y - 30, f': {qty}')
footer(2); c.save()
print(round(total, 2), qty)
