"""What's new (changelog) and Roadmap pages. Written for visitors: what changed for them, in plain words. No names, no dates for plans.
make-pages.py builds each entry with the same frame as the Terms page. Add new entries at the top of LOG when a visible change ships."""
UPDATED = '3 December 2026'

# (date label, [lines]) newest first. Only changes a visitor can see or use.
LOG = [
 ('3 December 2026', [
  '<b>Redact PDF:</b> form fields on pages you did not redact now keep working and keep their values. Fields on a redacted page are removed with the page content, so nothing hidden is left in the file.',
  '<b>Resume builder (new).</b> Make a CV or resume with six templates: three plain ones that job-site systems read well, and three creative ones (Neon, Orbit, Aurora). Add experience, education, projects, skills, languages, certifications, your own sections and an optional photo. Pick your colour and font, then print or save as a PDF. See the <a href="../resume-builder/">Resume builder</a>.',
  '<b>Invoice generator (new).</b> Make an invoice, quote, receipt, proforma invoice, credit note, purchase order or delivery note, then print it or save it as a PDF. Tax presets for the UAE, Saudi Arabia, the UK, Germany, France, India, Sri Lanka, Australia, Singapore and Canada, each with its official source and the date it was checked, or set your own tax name and rate. Nine templates, your own logo and footer image, accent colour, fonts, A4 or Letter. See the <a href="../invoice-generator/">Invoice generator</a>.',
  '<b>Compress PDF:</b> pick a target size (500 KB to 10 MB) and Dilia looks for the lightest setting that fits.',
  '<b>Reader:</b> a Menu button, a new empty tab, close crosses on panels, a visible Save as, PDF to Word and PowerPoint in the app tools, drag to reorder tabs, attach a file to a PDF, and search highlights now match the whole word.',
  '<b>Edit PDF:</b> drag a page by its handle to put it in a new place (arrow keys work too, and Undo brings the old order back). Shapes and marks are drawn only by dragging, and the tool returns to Select after one shape.',
  '<b>New pages:</b> Terms of use, Contact, How privacy works and Open-source licences. New guides on rotating PDFs and on whether online PDF tools upload your files.',
 ]),
 ('2 December 2026', [
  '<b>Edit PDF:</b> Annotate and Shapes menus (underline, strikeout, ellipse, line, arrow, fill), 19 more shapes, separate line and fill colours, a page bar to delete, zoom, rotate and insert pages, insert pages from another PDF, move pages, links, form fields you create, and an eyedropper that picks an exact colour from the page.',
  '<b>Edit text:</b> old words are removed from the page text, not just covered, and the original font is reused in more PDFs.',
  '<b>Pulse:</b> a search box, Startups and Innovation sections, and picture panels for the newest stories.',
  '<b>Guides:</b> eight new guides (quiz maker, date difference, uppercase converter, crossword, working days, age calculator, UAE gratuity and VAT).',
 ]),
 ('1 December 2026', [
  '<b>Edit text:</b> better handling of bold and slanted text, mixed fonts in one line, and PDFs made by Word or LaTeX.',
  '<b>Reader:</b> a cross on each page thumbnail removes the page, and Ctrl+Z brings it back.',
 ]),
 ('30 November 2026', [
  '<b>Offline:</b> PDF tools keep working if your connection drops after the page has loaded.',
  '<b>Convert:</b> a Dilia Convert line with PDF to Word, PDF to PowerPoint, PDF to PNG and AI to PDF.',
 ]),
 ('29 November 2026', [
  '<b>Public holidays:</b> 14 country pages for 2027, each checked against an official source.',
  '<b>Home search:</b> tapping a result now opens it on iPhone and Safari.',
 ]),
 ('28 November 2026', [
  '<b>New look:</b> a new home page, header and footer, and the tool pages in the same style.',
  '<b>New address:</b> Dilia is now at getdilia.com.',
 ]),
 ('27 November 2026', [
  '<b>Dilia PDF for Windows 1.0.4:</b> a privacy page, uninstall removes the app data, and clearer messages if the app freezes or crashes.',
 ]),
 ('25 November 2026', [
  '<b>Pulse:</b> a news site of sourced stories on technology and business, with a cartoon picture and number badge on each story.',
 ]),
 ('23 and 24 November 2026', [
  '<b>Play:</b> chess with its own engine at four levels, checkers, reversi, Connect Four, Ludo, backgammon, FreeCell, Spider, Pyramid, TriPeaks, mahjong solitaire, daily puzzles and many more games.',
  '<b>Life:</b> holiday planner, public holidays, world clock, meeting planner, trip planner, flight time and jet lag, country card, countdown timer, stopwatch, day and night map, and printable planners.',
 ]),
]

# (status, title, one line)
PLAN = [
 ('Next', 'Edit PDF: floating toolbar', 'A small toolbar that appears next to the item you select.'),
 ('Planned', 'Redact PDF: form fields', 'Remove the contents of form fields as well as the page text.'),
 ('Planned', 'Reader: re-editable edits', 'Reopen a PDF and change marks you made earlier.'),
 ('Planned', 'Reader: pin favourite tools', 'Pin the tools you use most and choose a vertical or horizontal toolbar.'),
 ('Looking at it', 'Background remover', 'Remove the background from a picture on your device.'),
 ('Looking at it', 'Sinhala text in Edit PDF', 'Add and edit Sinhala text in a PDF.'),
]

def _log_main():
    out = ['<main class="lib wrap legal-doc" id="lib">']
    for d, lines in LOG:
        out.append(f'<h2>{d}</h2>\n<ul>\n' + ''.join(f'<li>{x}</li>\n' for x in lines) + '</ul>')
    out.append('<p>Plans are on the <a href="../roadmap/">roadmap</a>. Found a problem? <a href="../contact/">Tell us</a>.</p>\n</main>')
    return '\n'.join(out)

def _plan_main():
    out = ['<main class="lib wrap legal-doc" id="lib">', '<p>This is a list of ideas, not a promise. There are no dates, and the order can change.</p>']
    for st in ('Next', 'Planned', 'Looking at it'):
        out.append(f'<h2>{st}</h2>\n<ul>\n' + ''.join(f'<li><b>{t}.</b> {d}</li>\n' for s, t, d in PLAN if s == st) + '</ul>')
    out.append('<h2>Not planned</h2>\n<ul>\n<li>Accounts or sign-in.</li>\n<li>Sending your files to a server.</li>\n<li>Ads.</li>\n</ul>')
    out.append('<p>Want something added? <a href="../contact/">Send a suggestion</a>. See what has already shipped in <a href="../changelog/">What\'s new</a>.</p>\n</main>')
    return '\n'.join(out)

PAGES = [
 dict(slug='changelog', title="What's new | Dilia", kicker="What's new", h1="What's new",
  desc='Recent changes to the free Dilia tools: new tools, new features and fixes, newest first.',
  sub=f'Last updated {UPDATED}.', main=_log_main()),
 dict(slug='roadmap', title='Roadmap | Dilia', kicker='Roadmap', h1='Roadmap',
  desc='What Dilia is working on next, and what it will not do. No dates, no promises.',
  sub=f'Last updated {UPDATED}.', main=_plan_main()),
]
