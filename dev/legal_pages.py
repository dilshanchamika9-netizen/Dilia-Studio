"""Terms of use, Contact, How privacy works and Licences pages (Dilia Studio 07, owner go 3 Dec 2026).
make-pages.py turns each entry into a page with the same frame as the privacy page. No personal names on these pages: the contact is the
support address only. EMAIL must be a working inbox before release (owner sets up Cloudflare Email Routing)."""
EMAIL = 'support@getdilia.com'
UPDATED = '3 December 2026'
MARK = 'DILIA-PRIVACY-TEST-938472'

# component, what it does, version, licence, upstream address
LIBS = [
 ('pdf-lib', 'Builds and changes PDF files', '1.17.1', 'MIT', 'https://github.com/Hopding/pdf-lib'),
 ('Scanic ML, with the DocCornerNet model', 'Gives the first guess of where the paper lies in a photo (Dilia Scan)', '0.3.0', 'MIT', 'https://github.com/marquaye/scanic'),
 ('PDF.js', 'Shows PDF pages and reads their text', '6.5.438', 'Apache-2.0', 'https://github.com/mozilla/pdf.js'),
 ('qpdf (WebAssembly build)', 'Repairs, protects and unlocks PDFs', 'qpdf 12.2.0 in qpdf-wasm 0.3.1', 'Apache-2.0 (qpdf), ISC (wrapper)', 'https://github.com/qpdf/qpdf'),
 ('pako', 'Compression used inside PDF and PNG files', '2.1.0', 'MIT and Zlib', 'https://github.com/nodeca/pako'),
 ('Tesseract.js and Tesseract OCR', 'Reads text from scanned pages (OCR)', 'tesseract.js 7.0.0, core 6.1.2', 'Apache-2.0', 'https://github.com/naptha/tesseract.js'),
 ('PP-OCRv6 tiny (PaddleOCR)', 'Finds and reads text in Dilia Scan', 'official ONNX models', 'Apache-2.0', 'https://github.com/PaddlePaddle/PaddleOCR'),
 ('ONNX Runtime Web', 'Runs the text models in the browser', '1.31.1', 'MIT', 'https://github.com/microsoft/onnxruntime'),
 ('Tesseract English language data (tessdata_best)', 'English text recognition model', 'eng.traineddata', 'Apache-2.0', 'https://github.com/tesseract-ocr/tessdata_best'),
 ('jsQR', 'Reads QR codes from pictures and the camera', '1.4.0', 'Apache-2.0', 'https://github.com/cozmo/jsQR'),
 ('qrcode-generator', 'Draws QR codes', '2.0.4', 'MIT', 'https://github.com/kazuhikoarase/qrcode-generator'),
 ('Sortable', 'Drag to reorder lists and pages', '1.15.2', 'MIT', 'https://github.com/SortableJS/Sortable'),
 ('UPNG.js', 'Reads and writes PNG pictures', '2.1.0', 'MIT', 'https://github.com/photopea/UPNG.js'),
 ('UTIF.js', 'Reads TIFF pictures', '3.1.0', 'MIT', 'https://github.com/photopea/UTIF.js'),
 ('gifenc', 'Writes GIF pictures', '1.0.3', 'MIT', 'https://github.com/mattdesl/gifenc'),
 ('gifuct-js', 'Reads GIF pictures', '2.1.2', 'MIT', 'https://github.com/matt-way/gifuct-js'),
 ('jSquash (AVIF and WebP)', 'Writes AVIF and WebP pictures', 'avif 2.1.1, webp 1.5.0', 'Apache-2.0; codecs libavif, libaom (BSD-2), libwebp (BSD-3)', 'https://github.com/jamsinclair/jSquash'),
 ('SVGO', 'Makes SVG files smaller', '4.1.0', 'MIT', 'https://github.com/svg/svgo'),
 ('libheif-js', 'Opens HEIC (iPhone) pictures, in a separate worker', '1.23.7 (libheif 1.23)', 'LGPL-3.0', 'https://github.com/strukturag/libheif'),
 ('Natural Earth land outlines (world-atlas 2.0.2)', 'The globe on the Life page', 'bundled', 'Public domain (data), ISC (package)', 'https://github.com/topojson/world-atlas'),
 ('Archivo (font)', 'Page headings and text', 'bundled', 'SIL Open Font License 1.1', 'https://github.com/Omnibus-Type/Archivo'),
 ('Dancing Script (font)', 'Signature style in Sign PDF', 'bundled', 'SIL Open Font License 1.1', 'https://github.com/impallari/DancingScript'),
]

PAGES = []

PAGES.append(dict(slug='terms', title='Terms of use | Dilia', kicker='Terms of use', h1='Terms of use',
  desc='Plain-language terms for using the free Dilia website tools and the Dilia PDF app for Windows.',
  sub=f'Last updated {UPDATED}. These terms cover the Dilia website and the Dilia PDF app for Windows.',
  main=f"""<main class="lib wrap legal-doc" id="lib">
<h2>The short version</h2>
<ul>
<li>Dilia is free to use. There are no accounts.</li>
<li>Your files stay yours. Dilia does not receive them.</li>
<li>Results are given as they are. Check anything important before you rely on it.</li>
</ul>
<h2>What Dilia is</h2>
<p>Dilia is a set of free tools for PDFs, pictures, text, QR codes, calculators, planners and games. They run in your browser. The Dilia PDF app for Windows runs on your computer. Dilia is an independent project.</p>
<h2>Using Dilia</h2>
<ul>
<li>Use Dilia only for lawful purposes and only with files you have the right to use.</li>
<li>Do not try to break, overload or misuse the site, for example with automated requests that slow it down for others.</li>
<li>Dilia may change, pause or remove a tool at any time.</li>
</ul>
<h2>Your files and results</h2>
<p>The files you open stay on your device, and what the tools make from them belongs to you. Dilia claims no rights over your files or results. Tools make new files and do not change your original unless you choose to save over it, so keep a copy of anything important. See <a href="../how-privacy-works/">how privacy works</a> and the <a href="../privacy/">privacy policy</a>.</p>
<h2>Accuracy</h2>
<p>Calculators, converters, text recognition, date and holiday information and similar results are given as a guide. Holiday dates and rules can change when a government announces it, and text recognition can make mistakes. For legal, tax, medical, financial or travel decisions, check the result with the official source or a qualified person.</p>
<h2>No warranty</h2>
<p>Dilia is provided "as is" and "as available", without promises that it will always work, be error-free or suit a particular purpose.</p>
<h2>Limits on responsibility</h2>
<p>As far as the law allows, Dilia is not responsible for losses that come from using it, including lost or damaged files, lost time or wrong results. Nothing in these terms removes any right you have under the law where you live, or limits responsibility that the law does not allow to be limited.</p>
<h2>Other people's software</h2>
<p>Dilia uses open-source software. Each component and its licence are listed on the <a href="../licences/">licences page</a>.</p>
<h2>Changes</h2>
<p>If these terms change, the date at the top changes. Using Dilia after a change means you accept the new terms.</p>
<h2>Contact</h2>
<p>Questions about these terms: <a href="../contact/">contact page</a>.</p>
</main>"""))

PAGES.append(dict(slug='your-data', title='Your data on this device | Dilia', kicker='Your data', h1='What Dilia keeps in your browser',
  desc='Everything Dilia stores in your browser, how long it stays, and a button that erases all of it.',
  sub='Dilia has no accounts and no server copy of your files. These are the only things kept, on this device only.',
  main=f"""<main class="lib wrap legal-doc" id="lib">
<h2>Erase everything now</h2>
<p>Anyone who uses this browser can see what the tools below saved. On a shared or public computer, erase it before you leave.</p>
<ul id="yd-list"></ul>
<p><button type="button" id="yd-erase" class="btn">Erase all Dilia data in this browser</button></p>
<p id="yd-status" role="status"></p>
<h2>What is kept, and for how long</h2>
<table>
<thead><tr><th>Where</th><th>What</th><th>How long</th></tr></thead>
<tbody>
<tr><td>All pages</td><td>Light or dark theme, country, recent tools, clock cities, festival switch</td><td>Until you erase it</td></tr>
<tr><td>PDF workspace</td><td>The PDFs you have open, so a refresh does not lose them. Edits you have not applied are not kept.</td><td>Removed when you close the PDF, at your next visit, or after one hour</td></tr>
<tr><td>PDF workspace</td><td>Pinned tools, last tool results, print settings, a session number</td><td>Until you erase it</td></tr>
<tr><td>Document wallet and expiry tracker</td><td>The document names and dates you type. Never the file itself.</td><td>Until you erase it. Do not use it on a shared computer.</td></tr>
<tr><td>Life and planning tools</td><td>Trips, packing lists, team leave, timers and names you enter</td><td>Until you erase it</td></tr>
<tr><td>Games</td><td>Saved games, best scores and streaks</td><td>Until you erase it</td></tr>
<tr><td>Offline PDF app</td><td>A copy of the site files so the PDF tools open without internet. Never your files.</td><td>Until you erase it or Dilia updates it</td></tr>
</tbody></table>
<p>Signatures, passwords and file contents are not stored. Clearing your browser history for "all time" also removes all of the above. Cloudflare Web Analytics, used on a few reading pages, does not use cookies or local storage; <a href="../privacy/">the privacy policy</a> says what it counts.</p>
<script src="../assets/yourdata.js"></script>
</main>"""))

PAGES.append(dict(slug='accessibility', title='Accessibility | Dilia', kicker='Accessibility', h1='Accessibility on Dilia',
  desc='What Dilia does for keyboard, screen-reader and low-vision users, what is not finished, and how to report a problem.',
  sub='We aim for WCAG 2.2 level AA. We have not been audited by an outside body.',
  main=f"""<main class="lib wrap legal-doc" id="lib">
<h2>What we do</h2>
<ul>
<li>Every page works with the keyboard. The first Tab offers "Skip to content".</li>
<li>Text and buttons are checked for contrast in light and dark mode.</li>
<li>Every release runs an automated accessibility scan (axe) on 128 pages. It must show no serious or critical problems before the release goes live.</li>
<li>Search opens with Ctrl+K (Cmd+K on Mac).</li>
</ul>
<h2>What is not finished</h2>
<ul>
<li>We have not yet tested every tool with a screen reader such as NVDA or VoiceOver. Automated scans cannot find everything.</li>
<li>Drag-and-drop tools (reordering pages) also have buttons, but not every one has been tested without a mouse.</li>
<li>Games that need fast reactions or sight (such as chess puzzles on a board) are hard or impossible to play without sight or a mouse.</li>
</ul>
<h2>Tell us about a problem</h2>
<p>Email <a href="mailto:{EMAIL}">{EMAIL}</a> with the page address, what you use (for example "NVDA with Firefox") and what went wrong. We read every message.</p>
</main>"""))

PAGES.append(dict(slug='contact', title='Contact | Dilia', kicker='Contact', h1='Contact Dilia',
  desc='How to reach Dilia: bug reports, privacy questions, security reports and suggestions.',
  sub='One address for everything. There is no phone line and no sign-up form.',
  main=f"""<main class="lib wrap legal-doc" id="lib">
<h2>Email</h2>
<p><a href="mailto:{EMAIL}">{EMAIL}</a></p>
<h2>Reporting a problem</h2>
<p>Please include:</p>
<ul>
<li>The page address, or the name of the tool.</li>
<li>What you did and what you expected.</li>
<li>What happened instead, and any message you saw.</li>
<li>Your browser and device, for example "Safari on iPhone".</li>
</ul>
<p>Please do not attach private or confidential files. If a particular file causes the problem, describe it (size, number of pages, where it came from) and we will tell you if we need a sample.</p>
<h2>Security problems</h2>
<p>Send the details by email with the word <b>Security</b> in the subject, and do not post them in public.</p>
<ul>
<li><b>Scope:</b> the website getdilia.com and the Dilia PDF app for Windows. Not in scope: other people's websites, social engineering, spam, and tests that need heavy traffic.</li>
<li><b>Response:</b> we aim to acknowledge a report within 5 working days, and tell you when it is fixed.</li>
<li><b>Safe harbour:</b> if you test in good faith, use only your own files, do not access anyone else's data and do not disrupt the service, we will not take action against you.</li>
<li>Please do not send real private files as proof. A description or a made-up sample is enough.</li>
</ul>
<h2>Privacy questions</h2>
<p>Read <a href="../how-privacy-works/">how privacy works</a> and the <a href="../privacy/">privacy policy</a> first. If your question is not answered there, email us with the word <b>Privacy</b> in the subject.</p>
<h2>Suggestions</h2>
<p>Tell us which task you could not finish. We read every message, but we cannot promise a reply or a new tool.</p>
</main>"""))

PAGES.append(dict(slug='how-privacy-works', title='How Dilia keeps your files on your device | Dilia', kicker='How privacy works', h1='How Dilia keeps your files on your device',
  desc='What happens to a file you open in a Dilia tool, what does leave your device, how to check it yourself, and the automated test that runs before every release.',
  sub=f'Last updated {UPDATED}. This page explains the promise and how it is tested.',
  main=f"""<main class="lib wrap legal-doc" id="lib">
<h2>The promise</h2>
<p><b>Dilia processes the files you choose inside your browser. Dilia does not upload the contents or the names of those files.</b></p>
<p>Your browser still contacts our host to load the page itself, and a few pages count visits. Those requests tell the host ordinary things such as your IP address and which page you opened. They never carry your files. Both are explained below.</p>
<h2>What happens when you pick a file</h2>
<ol>
<li>You choose a file. Your browser gives the page access to that one file, on your device.</li>
<li>The tool reads it into your browser's memory and works on it there. Heavy work (reading a PDF, for example) runs in a background worker, also inside your browser.</li>
<li>The result is made in memory and handed to you as a download. Nothing is sent to a server at any step.</li>
<li>Some tools also save small things in your browser so a refresh does not lose them: settings, saved games, and PDFs you have open (removed when you close them, or after one hour). That stays on this device. See <a href="../your-data/">what is kept, and erase it</a>.</li>
</ol>
<h2>What does leave your device</h2>
<ul>
<li><b>Loading the site.</b> To show you a page, your browser asks Cloudflare (our host) for the page, its scripts, styles and fonts. Cloudflare may keep ordinary server logs, such as your IP address, the page address and the time.</li>
<li><b>Visit counting on some pages.</b> Guides, Pulse, public holiday pages, many games, some Life pages, the section lists and the privacy page use Cloudflare Web Analytics. It is never on the Home page, the file tools, the text tools or the Dilia PDF app.</li>
<li><b>Nothing else.</b> No ads, no accounts, no third-party fonts, no tracking scripts from other companies on the tool pages.</li>
</ul>
<p>The Dilia PDF app for Windows has no network access at all.</p>
<h2>Check it yourself</h2>
<ol>
<li>Open a tool, for example <a href="../merge-pdf/">Merge PDF</a>.</li>
<li>Open your browser's developer tools (press F12, or on a Mac Option+Command+I) and choose the <b>Network</b> tab.</li>
<li>Tick <b>Preserve log</b> so nothing is cleared, then choose your file and run the tool.</li>
<li>Look at the list. You will see only requests for this site's own files, and they are plain downloads (GET). There is no upload, and no request carries your file.</li>
<li>For the strongest check, load the page, then turn off your internet connection and run the tool again. It still works.</li>
</ol>
<h2>The automated test</h2>
<p>Before every release, a test runs against the real site files. It does this:</p>
<ul>
<li>It creates files whose contents <b>and</b> name contain a unique marker text, <code>{MARK}</code>.</li>
<li>It attaches them to every page that has a file picker (all of the file tools, 134 at the time of writing), and presses the main button where there is one.</li>
<li>It runs nine complete jobs to a finished download, including a 12 MB PDF.</li>
<li>It records every network request made by the page, its workers and its service worker. The release is stopped if any request is an upload (anything other than a plain download), goes to another website, has a body, or contains the marker in its address, headers or body, in plain text, URL-encoded, hex or base64.</li>
<li>It checks that the test would really catch a leak, by feeding it made-up leaking requests that must all be flagged.</li>
<li>A second test opens files with hostile names, metadata and SVG content to check that nothing in a file can become part of the page or run as script.</li>
</ul>
<h2>What this does not prove</h2>
<ul>
<li>The tests run in Chrome. Other browsers use the same code, but they are not part of the automated test.</li>
<li>A browser extension or a managed device can see your files regardless of any website.</li>
<li>No test can prove that a bug will never exist. If you find a case where a file leaves your device, please <a href="../contact/">tell us</a>.</li>
</ul>
<h2>More</h2>
<p><a href="../privacy/">Privacy policy</a> · <a href="../licences/">Open-source licences</a> · <a href="../terms/">Terms of use</a></p>
</main>"""))

def _lic_main():
    items = ''.join(f'<li><b>{n}</b> {v}: {what}. Licence: {lic}. <a href="{url}" rel="noopener noreferrer">Source</a></li>\n' for n, what, v, lic, url in LIBS)
    return f"""<main class="lib wrap legal-doc" id="lib">
<h2>Open-source software in Dilia</h2>
<p>Dilia is built with the open-source components below. Each one keeps its own licence, and its licence text is shipped with the site in <code>assets/vendor</code> and <code>assets/fonts</code>. Versions are the ones in use on {UPDATED}.</p>
<ul>
{items}</ul>
<h2>Notes</h2>
<ul>
<li>The HEIC reader (libheif-js 1.23.7) contains <b>libheif</b> 1.23, which is licensed under the GNU LGPL 3.0. Its source code is available from the libheif project at <a href="https://github.com/strukturag/libheif" rel="noopener noreferrer">github.com/strukturag/libheif</a>.</li>
<li>Public holiday data is generated with the open-source Python package <b>holidays</b> (MIT licence), and moon-based dates are marked as estimates. Country facts and city data on the Life pages show their sources on the page that uses them.</li>
<li>Third-party names and trademarks belong to their owners. Dilia is not affiliated with any of them.</li>
</ul>
<h2>Questions</h2>
<p>Licence questions: <a href="../contact/">contact page</a>.</p>
</main>"""

PAGES.append(dict(slug='licences', title='Open-source licences | Dilia', kicker='Licences', h1='Open-source licences',
  desc='The open-source libraries, fonts and data files used by Dilia, with their versions and licences.',
  sub=f'Last updated {UPDATED}.', main=_lic_main()))
