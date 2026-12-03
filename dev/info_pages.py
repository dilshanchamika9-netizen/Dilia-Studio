"""What's new (changelog) and Roadmap pages. Written for visitors: what changed for them, in plain words. No names, no dates for plans.
make-pages.py builds each entry with the same frame as the Terms page. Add new entries at the top of LOG when a visible change ships."""
UPDATED = '3 December 2026'

# (date label, [lines]) newest first. Only changes a visitor can see or use.
LOG = [
 ('4 December 2026', [
  '<b>Dilia PDF pages.</b> New pages for <a href="../dilia-pdf/">Dilia PDF</a>, <a href="../free-pdf-editor/">free PDF editor</a>, <a href="../edit-pdf-without-uploading/">editing a PDF without uploading it</a> and <a href="../offline-pdf-editor/">offline use</a>. The Windows app page moved to <a href="../free-pdf-editor-for-windows/">Dilia PDF for Windows</a>.',
 ]),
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


STORE = 'https://apps.microsoft.com/detail/9P8PSN4PBZ5H'
def _win_main():
    return f"""<main class="lib wrap legal-doc" id="lib">
<p><a class="btn" href="{STORE}" target="_blank" rel="noopener">Get Dilia PDF from the Microsoft Store</a></p>
<h2>What it is</h2>
<p>Dilia PDF is a free PDF reader and toolkit for Windows that works offline. Open a PDF, fix it, convert it or share it, and your files stay on your PC.</p>
<h2>What you can do</h2>
<ul>
<li><b>Read.</b> Tabs for several PDFs, recent files and favourites, page thumbnails, bookmarks, search with match case and whole words, single and two-page views, night reading, read mode and full screen.</li>
<li><b>Edit.</b> Change existing text, add text, photos and shapes, highlight, draw and fill forms.</li>
<li><b>Sign.</b> Sign with a drawn, typed or uploaded signature.</li>
<li><b>Organise.</b> Merge, split, rotate, delete and reorder pages.</li>
<li><b>Convert.</b> PDF to Word, PowerPoint and images, and images to PDF.</li>
<li><b>Protect.</b> Redact, add a password, or remove one you know.</li>
<li><b>Print, measure and listen.</b> Print page ranges, measure distances and areas, and read aloud with the voices on your PC.</li>
</ul>
<h2>Your files stay on your PC</h2>
<p>The app processes files on your computer and does not upload them. Read how this works and how we test it on <a href="../how-privacy-works/">How privacy works</a>.</p>
<h2>Free PDF editor, offline</h2>
<p>See <a href="../offline-pdf-editor/">how offline use works</a> and <a href="../edit-pdf-without-uploading/">how to check that nothing is uploaded</a>. The overview is on <a href="../dilia-pdf/">Dilia PDF</a>.</p>
<h2>No Windows PC?</h2>
<p>The same tools run in your browser, with nothing to install: <a href="../pdf/">Dilia PDF tools on the web</a> and the <a href="../pdf-reader/">PDF reader</a>.</p>
<p>Questions or problems? <a href="../contact/">Contact us</a>. See recent changes in <a href="../changelog/">What's new</a>.</p>
</main>"""

def _wrap(body): return '<main class="lib wrap legal-doc" id="lib">\n' + body.strip() + '\n</main>'

def _dilia_pdf_main():
    return _wrap(f"""
<p><a class="btn" href="../edit-pdf/">Edit a PDF now</a> <a class="btn ghost" href="../free-pdf-editor-for-windows/">Get the Windows app</a></p>
<h2>A free PDF editor that does not take your files</h2>
<p>Dilia PDF edits, signs, merges, converts and protects PDFs. It runs in your browser and as a Windows app. There is no account, no watermark and no limit on how many files you do.</p>
<h2>What you can do</h2>
<ul>
<li><a href="../edit-pdf/">Edit PDF text</a>, add text, images and shapes.</li>
<li><a href="../sign-pdf/">Sign a PDF</a> and <a href="../fill-pdf-form/">fill in a form</a>.</li>
<li><a href="../merge-pdf/">Merge</a>, <a href="../split-pdf/">split</a> and reorder pages.</li>
<li><a href="../compress-pdf/">Compress</a> a big PDF and <a href="../pdf-to-word/">convert it to Word</a>.</li>
<li><a href="../redact-pdf/">Black out private details</a> and <a href="../protect-pdf/">add a password</a>.</li>
<li><a href="../ocr-pdf/">Make a scanned PDF searchable</a>.</li>
</ul>
<p>See every PDF tool on <a href="../pdf/">Dilia PDF tools</a>, or read PDFs with the <a href="../pdf-reader/">PDF reader</a>.</p>
<h2>Your files stay on your device</h2>
<p>The browser tools work on your file inside the page. Nothing is uploaded, not the file and not its name. You can check this yourself: <a href="../edit-pdf-without-uploading/">how to see that nothing is sent</a>.</p>
<h2>Browser or Windows</h2>
<ul>
<li><b>Browser.</b> Nothing to install. Works on Windows, Mac, Linux, iPhone and Android.</li>
<li><b>Windows app.</b> Free from the Microsoft Store and works offline. See <a href="../free-pdf-editor-for-windows/">Dilia PDF for Windows</a> and <a href="../offline-pdf-editor/">offline use</a>.</li>
</ul>
<p>Looking for a free editor with more detail? <a href="../free-pdf-editor/">Free PDF editor</a>. Questions? <a href="../contact/">Contact us</a>.</p>""")

def _free_editor_main():
    return _wrap("""
<p><a class="btn" href="../edit-pdf/">Open the PDF editor</a></p>
<h2>Make a PDF editable</h2>
<p>A PDF is not a Word file, so there are two different jobs. Pick the one you mean.</p>
<ul>
<li><b>Change the words already in the PDF.</b> Open <a href="../edit-pdf/">Edit PDF</a>, click the text and type. You can also add new text, images and shapes, highlight, and cover something with white.</li>
<li><b>Make a form people can fill in.</b> Use <a href="../create-fillable-pdf-form/">Create a fillable PDF form</a> to add text fields, checkboxes and dropdowns. To fill in a form you already have, use <a href="../fill-pdf-form/">Fill PDF form</a>.</li>
<li><b>Get the text out into Word.</b> <a href="../pdf-to-word/">PDF to Word</a> makes a Word file you can edit anywhere.</li>
</ul>
<h2>Scanned PDFs</h2>
<p>A scan is a picture of a page, so there is no text to edit. <a href="../ocr-pdf/">OCR PDF</a> reads the picture and adds searchable text. After that you can copy the words or convert the file.</p>
<h2>What free means here</h2>
<ul>
<li>No account and no trial.</li>
<li>No watermark on the file you download.</li>
<li>No daily task limit.</li>
<li>No ads.</li>
</ul>
<h2>Where the file goes</h2>
<p>Nowhere. The file is worked on inside your browser and never uploaded. Check it yourself on <a href="../edit-pdf-without-uploading/">how to see that nothing is sent</a>.</p>
<h2>Limits to know about</h2>
<ul>
<li>Editing existing text works best on PDFs made from documents. Fonts that are not in the file may be replaced by a similar one.</li>
<li>Very large PDFs use your device's memory, so a phone may be slow on a file with hundreds of pages.</li>
</ul>
<p>Need it on Windows without a browser? <a href="../free-pdf-editor-for-windows/">Dilia PDF for Windows</a>. Back to <a href="../dilia-pdf/">Dilia PDF</a>.</p>""")

def _no_upload_main():
    return _wrap("""
<p><a class="btn" href="../edit-pdf/">Open the PDF editor</a></p>
<h2>What other PDF sites do</h2>
<p>Most free PDF sites send your file to their server, work on it there and send it back. That is why they say they delete files later. This is what two of them say on their own pages:</p>
<table>
<thead><tr><th scope="col">Site</th><th scope="col">What it says about your file</th></tr></thead>
<tbody>
<tr><td>Sejda (web)</td><td>Files are deleted automatically after 2 hours.</td></tr>
<tr><td>iLovePDF (web)</td><td>Files are deleted automatically after 2 hours.</td></tr>
<tr><td>Dilia PDF</td><td>Nothing is uploaded, so there is nothing to delete.</td></tr>
</tbody>
</table>
<p>Taken from their public pages in December 2026. Their terms can change, so check the current wording.</p>
<h2>What Dilia does</h2>
<p>Dilia reads your file inside your browser and works on it in your browser's memory. The result is handed to you as a download. No server gets the file or its name.</p>
<h2>Check it yourself in one minute</h2>
<ol>
<li>Open <a href="../merge-pdf/">Merge PDF</a> or <a href="../edit-pdf/">Edit PDF</a>.</li>
<li>Open your browser's developer tools (F12, or Option+Command+I on a Mac) and choose the <b>Network</b> tab.</li>
<li>Tick <b>Preserve log</b>, then choose your file and run the tool.</li>
<li>Look at the list. You will only see requests for this site's own pages, scripts and fonts. No request carries your file.</li>
</ol>
<p>The full explanation, including what does leave your device when you load a page, is on <a href="../how-privacy-works/">How privacy works</a>.</p>
<h2>The Windows app</h2>
<p>The Dilia PDF app for Windows has no network access at all. See <a href="../free-pdf-editor-for-windows/">Dilia PDF for Windows</a>.</p>
<p>Back to <a href="../dilia-pdf/">Dilia PDF</a>.</p>""")

def _offline_main():
    return _wrap(f"""
<p><a class="btn" href="{STORE}" target="_blank" rel="noopener">Get Dilia PDF from the Microsoft Store</a></p>
<h2>Three ways to work without sending files anywhere</h2>
<table>
<thead><tr><th scope="col">Option</th><th scope="col">Works without internet?</th><th scope="col">Best for</th></tr></thead>
<tbody>
<tr><td><a href="../free-pdf-editor-for-windows/">Windows app</a></td><td>Yes, fully. The app has no network access.</td><td>Editing, signing and printing on a Windows PC, even on a plane.</td></tr>
<tr><td><a href="../pdf-reader/">PDF reader in your browser</a></td><td>Yes, once it has loaded and been saved by your browser.</td><td>Reading and searching PDFs.</td></tr>
<tr><td><a href="../edit-pdf/">PDF editor in your browser</a></td><td>A page that is already open keeps working if the connection drops. A fresh visit needs the internet to load the page.</td><td>Quick edits on any device.</td></tr>
</tbody>
</table>
<h2>Why offline matters</h2>
<ul>
<li>You can work on a plane, on a site with no signal or on a locked-down network.</li>
<li>Contracts, medical papers and anything under an NDA never leave your computer.</li>
</ul>
<h2>What the Windows app can do</h2>
<p>Read, edit text, sign, fill forms, merge, split, convert, redact, password-protect and print. The list is on <a href="../free-pdf-editor-for-windows/">Dilia PDF for Windows</a>.</p>
<p>Not on Windows? Use the <a href="../edit-pdf/">browser editor</a>. See also <a href="../edit-pdf-without-uploading/">how to check that nothing is uploaded</a>, and <a href="../dilia-pdf/">Dilia PDF</a>.</p>""")


PAGES = [
 dict(slug='changelog', title="What's new | Dilia", kicker="What's new", h1="What's new",
  desc='Recent changes to the free Dilia tools: new tools, new features and fixes, newest first.',
  sub=f'Last updated {UPDATED}.', main=_log_main()),
 dict(slug='roadmap', title='Roadmap | Dilia', kicker='Roadmap', h1='Roadmap',
  desc='What Dilia is working on next, and what it will not do. No dates, no promises.',
  sub=f'Last updated {UPDATED}.', main=_plan_main()),
 dict(slug='free-pdf-editor-for-windows', title='Free PDF Editor for Windows - Offline, No Upload | Dilia PDF', kicker='Windows app', h1='Dilia PDF for Windows',
  desc='Dilia PDF is a free offline PDF reader and editor for Windows. Read, edit, sign, merge, convert and print PDFs. Your files stay on your PC.',
  sub='Free from the Microsoft Store. Works offline.', main=_win_main()),
 dict(slug='dilia-pdf', title='Free PDF Editor Online - No Upload, No Account | Dilia PDF', kicker='Dilia PDF', h1='Dilia PDF',
  desc='Edit, merge, sign and compress PDFs free. Files stay on your device. No upload, no account, no watermark. In your browser and on Windows.',
  sub='A free PDF editor for your browser and Windows. Nothing is uploaded.', main=_dilia_pdf_main()),
 dict(slug='free-pdf-editor', title='Free PDF Editor - Make a PDF Editable Online | Dilia PDF', kicker='Free PDF editor', h1='Free PDF editor',
  desc='Make a PDF editable for free: change its text, add images, fill forms or convert to Word. No account, no watermark, no upload.',
  sub='Edit text, add forms and convert PDFs. No account, nothing uploaded.', main=_free_editor_main()),
 dict(slug='edit-pdf-without-uploading', title='Edit a PDF Without Uploading It - Free and Private | Dilia PDF', kicker='Privacy', h1='Edit a PDF without uploading it',
  desc='Dilia edits PDFs inside your browser, so your file is never uploaded. See how to check it yourself in the Network tab.',
  sub='Your file stays on your device. Here is how to prove it.', main=_no_upload_main()),
 dict(slug='offline-pdf-editor', title='Free Offline PDF Editor - Works Without Internet | Dilia PDF', kicker='Offline', h1='Free offline PDF editor',
  desc='Edit PDFs offline for free with the Dilia PDF app for Windows, or read them offline in your browser. No upload, no account.',
  sub='Work on PDFs without internet and without sending them anywhere.', main=_offline_main()),


]
