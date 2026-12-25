"""Dilia Scan at /scan-to-pdf/ (owner, 25 Dec 2026). Called by make-pages.py after the PDF workspace pass, before the menu pass.
The old tool screen stays at /scan-to-pdf/app/ for the Windows app only."""
import json, pathlib, re
ROOT = pathlib.Path(__file__).resolve().parent.parent
def ic(d): return f'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="{d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
I = dict(cam='M4 8h3l2-3h6l2 3h3v11H4zM12 16.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7', pics='M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.500 9h.01', x='M6 6l12 12M18 6 6 18', back='m15 18-6-6 6-6', next='m9 18 6-6-6-6', left='M4 12a8 8 0 1 0 2.300-5.700M4 4v5h5', right='M20 12a8 8 0 1 1-2.300-5.700M20 4v5h-5',
         bin='M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', crop='M7 3v14h14M3 7h14v14', plus='M12 5v14M5 12h14', torch='M13 3 6 13h5l-1 8 7-10h-5z', share='M12 15V4M8 8l4-4 4 4M5 13v6h14v-6', save='M12 4v11M8 11l4 4 4-4M5 19h14', look='M12 4a8 8 0 1 0 0 16zM12 4a8 8 0 0 1 0 16', phone='M8 3h8v18H8zM11 18h2',
         card='M3 5h18v14H3zM7 10.500a2 2 0 1 0 4 0 2 2 0 0 0-4 0M6 16c.5-2 5.500-2 6 0M15 10h3M15 14h3', book='M5 3h14v18H5zM9 9.500a3 3 0 1 0 6 0 3 3 0 0 0-6 0M9 17h6', pen='M4 20l1-4L16 5l3 3L8 19zM13 20h7', erase='M9 19 4 14 14 4l6 6-9 9zM9 9l6 6M9 19h11', text='M5 6V4h14v2M12 4v16M9 20h6', draw='M4 18c3-9 5-11 7-9s-4 8-1 9 4-6 6-6 1 5 4 5', folder='M3 6h6l2 2h10v11H3z', lock='M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', flat='M4 6c4-3 5 3 8 0s4-3 8 0M4 13h16M4 18h16', ink='M14 4l6 6-9 9H5v-6zM4 21h16M9 9l6 6', open='M12 6c-2-2-5-2-8-1v13c3-1 6-1 8 1 2-2 5-2 8-1V5c-3-1-6-1-8 1zM12 6v13', undo='M9 5 4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3', zoom='M4 10.500a6.500 6.500 0 1 0 13 0 6.500 6.500 0 0 0-13 0M15.500 15.500 20 20M10.500 7.500v6M7.500 10.500h6', read='M5 3h9l5 5v13H5zM14 3v5h5M8 12h8M8 16h5', half='M4 5h16v14H4zM12 3v18M15 9h2M15 12h2', print='M7 9V4h10v5M7 16H4V9h16v7h-3M7 13h10v7H7z', edit='M5 19h14M7 15l1-3 8-8 2 2-8 8z')
def ib(id, icon, label, cls=''): return f'<button type="button" class="sci{" " + cls if cls else ""}" id="{id}">{ic(I[icon])}<span>{label}</span></button>'
LOOKS = [('auto', 'Clean colour'), ('bw', 'Black and white'), ('grey', 'Grey'), ('light', 'Soft'), ('photo', 'Original'), ('screen', 'Screen photo')]


BODY = '''<link rel="stylesheet" href="../assets/hub.css"><link rel="stylesheet" href="../assets/scan.css"><div class="hb sc" id="scan" data-state="start">
<section class="schero" id="scStart"><div class="wrap"><div class="scsay"><p class="sckick">Dilia Scan</p><h1>Scan to PDF</h1><p class="hblead">Photograph your papers. The sides adjust by themselves, shadows disappear, and all pages become one PDF to share.</p>
<div class="scgo"><button type="button" class="hbgo" id="scCam">''' + ic(I['cam']) + '''Scan with camera</button><button type="button" class="sc2" id="scPick">''' + ic(I['pics']) + '''Choose photos</button></div>
<div class="sckinds"><button type="button" class="sc2" id="scId">''' + ic(I['card']) + '''ID card</button><button type="button" class="sc2" id="scPass">''' + ic(I['book']) + '''Passport</button><button type="button" class="sc2" id="scBook">''' + ic(I['open']) + '''Book</button></div>
<p class="scfree">Free. No watermark, no account, nothing uploaded.</p></div><div class="fx-stage" id="fx-stage">
    <div class="fx-shade" aria-hidden="true"></div>
    <div class="fx-paper" id="fx-paper"><img src="../assets/home/scan-before.webp" width="760" height="1075" alt="A photographed delivery note with a hand's shadow across it" fetchpriority="high"><img class="fx-clean" id="fx-clean" src="../assets/home/scan-after.webp" width="760" height="1075" alt="The same page after the scan: white paper, clear text, stamp and signature in colour"><i class="fx-beam" id="fx-beam" aria-hidden="true"></i></div>
    <svg class="fx-net" id="fx-net" aria-hidden="true"><path/><circle r="9"/><circle r="9"/><circle r="9"/><circle r="9"/></svg>
    <div class="fx-ctl"><span id="fx-st">Photo</span><input type="range" id="fx-r" min="0" max="100" value="0" aria-label="Move from the photo to the finished scan"><span>Scan</span></div>
  </div></div></section>

<section class="scdoc wrap" id="scDoc" hidden aria-labelledby="scH">
<div class="schead"><button type="button" class="sc2" id="scHome">''' + ic(I['back']) + '''All scans</button><h2 class="vh" id="scH" role="heading" aria-level="1">Pages of this scan</h2><label class="vh" for="scName">Name of this scan</label><input id="scName" type="text" maxlength="80" autocomplete="off" spellcheck="false"><button type="button" class="sc2 scfo" id="scFo">''' + ic(I['folder']) + '''<span>No folder</span></button><p id="scSum" role="status"></p></div>
<ol class="scgrid" id="scGrid"></ol>
<div class="scbar" role="toolbar" aria-label="Scan actions">''' + ib('scMore', 'cam', 'Add page') + ib('scMoreP', 'pics', 'Add photos') + ib('scLook', 'look', 'Look') + '''<button type="button" class="hbgo" id="scOut">''' + ic(I['share']) + '''Share PDF</button></div>
</section>

<section class="wrap sclib" id="scLib" hidden><div class="hbhead"><h2>Your scans</h2><p>Kept on this device only, until you delete them.</p></div>
<div id="scShut" hidden><p>Your scans are locked with a password.</p><button type="button" class="hbgo" id="vUn">''' + ic(I['lock']) + '''Unlock</button></div>
<div class="scfind" id="scFind" hidden><label class="vh" for="scQ">Search your scans</label><input id="scQ" type="search" placeholder="Search names and words" autocomplete="off" spellcheck="false"><button type="button" class="sc2" id="scRead" hidden></button></div>
<div class="dgrp scfolds" id="scFolds" role="group" aria-label="Folders" hidden></div><p id="scHits" role="status"></p><ul id="scList"></ul><p id="scNone" hidden>No scans yet. Moving from another phone? Open your backup here.</p>
<div class="scsafe" id="scSafe"><button type="button" class="sc2" id="vMk" hidden>''' + ic(I['save']) + '''Save a backup</button><button type="button" class="sc2" id="vGet">''' + ic(I['folder']) + '''Open a backup</button><button type="button" class="sc2" id="vPw" hidden>''' + ic(I['lock']) + '''<span>Set a password</span></button><button type="button" class="sc2" id="vNow" hidden>''' + ic(I['lock']) + '''Lock now</button></div></section>

<section class="wrap sctext" id="scText"><h2>How it works</h2><ol><li>Press Scan with camera and hold the phone above the paper, so all four corners are in the picture.</li><li>Take the photo. The sides adjust by themselves and the paper turns white. Go on with the next page.</li><li>Press Done, check the pages, then share or save the PDF.</li></ol>
<h2>For a sharp scan</h2><ul><li>Use a table that is darker than the paper. White paper on a white table is the hardest case.</li><li>Daylight from the side is best. A lamp behind you puts your own shadow on the page.</li><li>Fill most of the picture with the paper, and hold still for a second.</li></ul>
<h2>Questions</h2><h3>The sides are not right. What do I do?</h3><p>Open the page and press Sides. Drag a corner or a whole side to the edge of the paper. A small circle shows the spot enlarged.</p>
<h3>How do I copy an ID card or a passport?</h3><p>Press ID card, photograph the front, then the back. Both sides come on one A4 page in the real size of the card. For a passport press Passport and photograph the page with your photo.</p>
<h3>Can I scan a book?</h3><p>Yes. Press Book and photograph both open pages at once. They become two pages, and the bent lines near the fold are made straight. For a single wavy page open it and press Flatten.</p>
<h3>Can I collect invoices in one Excel list?</h3><p>Yes. Scan them into one scan, press Share PDF and choose Excel list of invoices. Each page becomes a row with supplier, number, date, tax number, net amount, tax and total, and a check whether the amounts add up. Compare every row with the paper before you book it.</p>
<h3>Can I sign a page?</h3><p>Yes. Open the page and press Sign. Draw your signature, or photograph one on white paper, then drag it to its place. It is a picture of your signature, not a certified digital signature.</p>
<h3>Can I remove a mark or a finger from the scan?</h3><p>Yes. Open the page, press Erase and rub over it. The paper around it fills the place. It works best on plain paper, and it cannot bring back words that were hidden.</p>
<h3>How do I hide a number or a name?</h3><p>Press Draw, choose Cover and drag a box over it. In the PDF you share, the covered part is gone, not only hidden. Your own scan on this device keeps the original photo.</p>
<h3>How do I find an old scan?</h3><p>Search by name, by folder, or by a word on the page. Pages must be read once before their words can be found; the button next to the search does that for all of them.</p>
<h3>Can I lock my scans?</h3><p>Yes. Press Set a password under Your scans. They are encrypted on this device and lock again when you close the page or stay away for ten minutes. There is no way back in without the password.</p>
<h3>How do I move to a new phone?</h3><p>Press Save a backup, keep the file, and press Open a backup on the new phone. Browsers can clear their storage, so a backup now and then is wise in any case.</p>
<h3>Can I open it like an app?</h3><p>Yes. On an iPhone press Share in Safari, then Add to Home Screen. On Android open the browser menu and choose Install or Add to Home screen. After that it also opens without internet.</p>
<h3>Are my documents uploaded?</h3><p>No. The photo is worked out on your own device, and the scans and saved signatures stay in this browser until you delete them. We have no copy, so save important scans as a PDF.</p>
<h3>Which look should I choose?</h3><p>Clean colour suits most papers and keeps stamps and signatures in colour. Black and white makes the smallest file. Original changes nothing except the shape.</p>
<h3>Does it work on a computer?</h3><p>Yes. Choose photos you already have, or drop them on this page.</p>
<h3>Can I get the text, a Word file or an Excel file?</h3><p>Yes. Press Share PDF and choose Word, Excel or Text only as the file type. For a PDF you can search, tick “Text can be searched and copied”. Read text inside a page shows its text for copying. The first time, a reader of about 10 MB is loaded; your pages are still not uploaded.</p>
<h3>Which languages does it read?</h3><p>English and most languages in Latin letters, such as French, Spanish, German, Turkish or Indonesian, and Chinese. It does not read Arabic, Hindi or handwriting well. A blurred photo gives wrong letters, so check names and numbers.</p></section>
</div>

<input id="scFile" class="vh" type="file" accept="image/*" multiple tabindex="-1" aria-label="Choose photos"><input id="vPick" class="vh" type="file" accept=".diliascan,application/octet-stream" tabindex="-1" aria-label="Open a backup"><input id="gFile" class="vh" type="file" accept="image/*" tabindex="-1" aria-label="Photo of a signature"><input id="scSnap" class="vh" type="file" accept="image/*" capture="environment" tabindex="-1" aria-label="Take a photo with the camera app">

<dialog class="scd sccam" id="dCam" aria-label="Camera"><video id="cV" playsinline muted></video><div class="cframe" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="cflash" id="cFl" aria-hidden="true"></div>
<div class="ctop"><button type="button" class="cbtn" id="cX">''' + ic(I['x']) + '''<span>Close</span></button><button type="button" class="cbtn" id="cT" aria-pressed="false" hidden>''' + ic(I['torch']) + '''<span>Light</span></button></div>
<p class="cmsg" id="cM" role="status"></p>
<div class="ckind" id="cK" role="radiogroup" aria-label="What do you scan?"><button type="button" role="radio" data-kind="doc" aria-checked="true">Document</button><button type="button" role="radio" data-kind="id" aria-checked="false">ID card</button><button type="button" role="radio" data-kind="pass" aria-checked="false">Passport</button><button type="button" role="radio" data-kind="book" aria-checked="false">Book</button></div>
<div class="cbot"><button type="button" class="cbtn" id="cApp">''' + ic(I['phone']) + '''<span>Camera app</span></button><button type="button" class="cshut" id="cS" aria-label="Take the photo"><i></i></button><button type="button" class="cdone" id="cD" disabled><img id="cThumb" alt="" hidden><b id="cN">0</b><span>Done</span></button></div></dialog>

<dialog class="scd sced" id="dEd" aria-label="Edit page"><div class="etop"><button type="button" class="sci" id="eX">''' + ic(I['back']) + '''<span>Back</span></button><div class="epg">''' + ib('ePrev', 'back', 'Previous page', 'only') + '''<p id="eT" role="status"></p>''' + ib('eNext', 'next', 'Next page', 'only') + '''</div><button type="button" class="hbgo" id="eSh">''' + ic(I['share']) + '''Share</button></div>
<div class="eview"><img id="eI" alt="Scanned page"><p class="ewarn" id="eW" hidden></p><div class="spin" id="eB" hidden></div>
<div class="ecp" id="eCp" hidden><canvas id="cpC" aria-hidden="true"></canvas><i id="cpL"></i><span>Photo</span><span>Scan</span><input id="cpR" type="range" min="0" max="100" value="50" aria-label="Compare the photo with the scan"></div>
<button type="button" class="ecb" id="eCb" aria-pressed="false">''' + ic(I['half']) + '''Compare</button></div>
<div class="efaces" id="eF" role="group" aria-label="Side of the card" hidden><button type="button" aria-pressed="true">Front</button><button type="button" aria-pressed="false">Back</button></div>
<div class="elooks" role="radiogroup" aria-label="Look">''' + ''.join(f'<button type="button" role="radio" aria-checked="false" data-look="{k}"><canvas width="90" height="110" aria-hidden="true"></canvas><span>{n}</span></button>' for k, n in LOOKS) + '''</div>
<div class="ebar roll" role="toolbar" aria-label="Page actions">''' + ib('eCrop', 'crop', 'Sides') + ib('eL', 'left', 'Turn left') + ib('eR', 'right', 'Turn right') + ib('eEr', 'erase', 'Erase') + ib('eTx', 'text', 'Text') + ib('eDw', 'draw', 'Draw') + ib('eSg', 'pen', 'Sign') + ib('eRd', 'read', 'Read text') + ib('eFl', 'flat', 'Flatten') + ib('eIk', 'ink', 'Pen marks') + ib('eRe', 'cam', 'Retake') + ib('eDel', 'bin', 'Delete') + '''</div></dialog>

<dialog class="scd scsd" id="dSd" aria-label="Adjust the sides"><div class="etop"><button type="button" class="sci" id="sX">''' + ic(I['x']) + '''<span>Cancel</span></button><p>Adjust the sides</p><button type="button" class="hbgo" id="sOk">Apply</button></div>
<div class="sview" id="sV"><canvas id="sC"></canvas><div id="sH"></div><canvas id="sZ" width="132" height="132" hidden aria-hidden="true"></canvas></div>
<div class="ebar"><button type="button" class="sci" id="sAuto">''' + ic(I['crop']) + '''<span>Find sides</span></button><button type="button" class="sci" id="sAll">''' + ic(I['pics']) + '''<span>Whole photo</span></button></div></dialog>

<dialog class="scd scsm" id="dFo" aria-labelledby="fH"><h2 id="fH">Folder</h2><div class="llist" id="fL"></div><label for="fN">New folder</label><input id="fN" type="text" maxlength="40" autocomplete="off"><div class="scgo"><button type="button" class="hbgo" id="fOk">Make this folder</button><button type="button" class="sc2" data-close>Cancel</button></div></dialog>

<dialog class="scd scsm" id="dVa" aria-labelledby="vH"><form id="vF"><h2 id="vH">Password</h2><p id="vP"></p><label for="vA" id="vAl">Password</label><input id="vA" type="password" maxlength="100"><div id="vBw" hidden><label for="vB">The same password again</label><input id="vB" type="password" maxlength="100"></div><p id="vS" role="status"></p>
<div class="scgo"><button type="submit" class="hbgo" id="vGo">Unlock</button><button type="button" class="sc2" id="vNo">Cancel</button><button type="button" class="sc2" id="vWipe" hidden>I forgot it</button></div></form></dialog>

<dialog class="scd scsm" id="dIk" aria-labelledby="iH"><h2 id="iH">Remove pen marks</h2><p>By the colour of the ink. Black print stays. Coloured stamps go too.</p><div class="llist"><button type="button" data-pen="blue">Blue ink</button><button type="button" data-pen="red">Red ink</button><button type="button" data-pen="both">Blue and red ink</button><button type="button" data-pen="">Keep all marks</button></div><button type="button" class="sc2" data-close>Cancel</button></dialog>

<dialog class="scd scsm" id="dKd" aria-labelledby="kH"><h2 id="kH">ID card</h2><p id="kP"></p><div class="scgo"><button type="button" class="hbgo" id="kC">''' + ic(I['cam']) + '''Scan with camera</button><button type="button" class="sc2" id="kF">''' + ic(I['pics']) + '''Choose photos</button><button type="button" class="sc2" data-close>Cancel</button></div></dialog>

<dialog class="scd scsm" id="dSg" aria-labelledby="gH"><h2 id="gH">Your signature</h2><ul class="gl" id="gL" hidden></ul>
<div class="gpad"><canvas id="gC" role="img" aria-label="Draw your signature here"></canvas><span id="gHint" aria-hidden="true">Sign here</span></div>
<div class="gink"><button type="button" data-ink="black" aria-pressed="true"><i></i>Black</button><button type="button" data-ink="blue" aria-pressed="false"><i></i>Blue</button><button type="button" id="gClr" disabled>Clear</button></div>
<label class="gkeep"><input type="checkbox" id="gKeep">Remember it on this device</label><p id="gS" role="status"></p>
<div class="scgo"><button type="button" class="hbgo" id="gUse" disabled>Use this signature</button><button type="button" class="sc2" id="gPh">''' + ic(I['cam']) + '''Photo of a signature</button><button type="button" class="sc2" data-close>Cancel</button></div></dialog>

<dialog class="scd sced" id="dPl" aria-label="Place text and signatures"><div class="etop"><button type="button" class="sci" id="pX">''' + ic(I['x']) + '''<span>Cancel</span></button><p>Place it</p><button type="button" class="hbgo" id="pOk">Apply</button></div>
<div class="eview" id="pV"><div class="pstage" id="pS"><img id="pI" alt="The page"></div></div>
<p class="phint">Drag to move it. The round handle turns it and changes the size.</p>
<div class="ebar">''' + ib('pTx', 'text', 'Add text') + ib('pAdd', 'pen', 'Add signature') + ib('pEd', 'edit', 'Edit text') + ib('pDel', 'bin', 'Remove') + '''</div></dialog>

<dialog class="scd scsm" id="dTx" aria-labelledby="xH"><h2 id="xH">Text</h2><label class="vh" for="xT">Text for the page</label><textarea id="xT" rows="3" maxlength="600" dir="auto" placeholder="Type here"></textarea>
<div class="gink"><button type="button" data-tc="black" aria-pressed="true"><i></i>Black</button><button type="button" data-tc="blue" aria-pressed="false"><i></i>Blue</button><button type="button" data-tc="red" aria-pressed="false"><i></i>Red</button><button type="button" id="xDay">Today's date</button></div>
<label class="gkeep"><input type="checkbox" id="xWm">Large and pale, across the page</label>
<div class="scgo"><button type="button" class="hbgo" id="xUse" disabled>Add text</button><button type="button" class="sc2" data-close>Cancel</button></div></dialog>

<dialog class="scd sced" id="dDw" aria-labelledby="dH"><div class="etop"><button type="button" class="sci" id="dX">''' + ic(I['x']) + '''<span>Cancel</span></button><p id="dH">Erase</p><button type="button" class="hbgo" id="dOk">Apply</button></div>
<div class="dview" id="dV"><canvas id="dC" role="img"></canvas></div><p class="phint" id="dHint"></p>
<div class="dopt"><div class="dgrp" id="dTl" role="group" aria-label="Tool"><button type="button" data-t="pen">Pen</button><button type="button" data-t="hi">Highlight</button><button type="button" data-t="box">Cover</button></div><div class="dgrp dcol" id="dCo" role="group" aria-label="Colour"></div><div class="dgrp dwid" id="dWd" role="group" aria-label="Width"><button type="button" aria-label="Thin"><i></i></button><button type="button" aria-label="Medium"><i></i></button><button type="button" aria-label="Thick"><i></i></button></div></div>
<div class="ebar">''' + ib('dUn', 'undo', 'Undo') + ib('dZo', 'zoom', 'Zoom') + '''</div></dialog>

<dialog class="scd scsm" id="dRd" aria-labelledby="rH"><h2 id="rH">Text of this page</h2><label class="vh" for="rT">The text that was read</label><textarea id="rT" rows="12" spellcheck="false" dir="auto" hidden></textarea><p id="rS" role="status"></p>
<div class="scgo"><button type="button" class="hbgo" id="rCopy" disabled>Copy text</button><button type="button" class="sc2" id="rFile" disabled>Word or Excel file</button><button type="button" class="sc2" data-close>Close</button></div></dialog>

<dialog class="scd scsm" id="dLk" aria-labelledby="lH"><h2 id="lH">Look for all pages</h2><div class="llist">''' + ''.join(f'<button type="button" data-all="{k}">{n}</button>' for k, n in LOOKS) + '''</div><button type="button" class="sc2" data-close>Cancel</button></dialog>

<dialog class="scd scsm" id="dOut" aria-labelledby="oH"><h2 id="oH">Share or save</h2><label for="oN">File name</label><input id="oN" type="text" maxlength="80" autocomplete="off" spellcheck="false">
<div id="oWw" hidden><label for="oW">Pages</label><select id="oW"><option value="all">All pages</option><option value="one">Only this page</option></select></div>
<div class="orow"><div><label for="oF">File type</label><select id="oF"><option value="pdf">PDF</option><option value="jpg">JPG pictures</option><option value="docx">Word</option><option value="xlsx">Excel</option><option value="list">Excel list of invoices</option><option value="txt">Text only</option></select></div><div id="oPw"><label for="oP">Page size</label><select id="oP"><option value="auto">As scanned</option><option value="a4">A4</option><option value="letter">Letter</option></select></div><div id="oQw"><label for="oQ">Quality</label><select id="oQ"><option value="small">Small file</option><option value="normal" selected>Normal</option><option value="best">Best for printing</option></select></div></div>
<label class="gkeep" id="oTw"><input type="checkbox" id="oT">Text can be searched and copied</label>
<div id="oKw"><label for="oK">Password (optional)</label><input id="oK" type="text" maxlength="60" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-describedby="oKh"><p id="oKh">Without it nobody can open the PDF. We cannot recover it.</p></div>
<p id="oS" role="status"></p><div class="scgo"><button type="button" class="hbgo" id="oShare" disabled>''' + ic(I['share']) + '''Share</button><button type="button" class="sc2" id="oSave" disabled>''' + ic(I['save']) + '''Save</button><button type="button" class="sc2" id="oPrint">''' + ic(I['print']) + '''Print</button><button type="button" class="sc2" data-close>Close</button></div></dialog>

<dialog class="scd scsm" id="dAsk" aria-labelledby="aH"><h2 id="aH"></h2><p id="aP"></p><div class="scgo"><button type="button" class="hbgo" id="aY"></button><button type="button" class="sc2" id="aN">Keep</button></div></dialog>
<div id="scPrint" aria-hidden="true"></div>
<div class="toasts" id="toasts" aria-live="polite"></div><div class="dropveil" id="veil" aria-hidden="true"><div><svg><use href="#mark"/></svg><p>Drop your photos</p></div></div>'''
JS = ''.join(f'<script src="../assets/{f}"></script>' for f in ('vendor/Sortable.min.js', 'kit.js', 'scan-pdf.js', 'scan-edit.js', 'scan-vault.js', 'scan.js', 'scan-show.js'))
TITLE = 'Scan to PDF - Free Document Scanner Online | Dilia Scan'
DESC = 'Scan papers with your phone camera and share one PDF. Sides adjust by themselves, shadows disappear. Free, no watermark, no sign-up, nothing uploaded.'
def write(ns):
    """ns = the names of make-play.py (its page shell)"""
    h = ns['shell'](TITLE, DESC, BODY, JS, mode='check').replace('area-check', 'area-tools').replace(' data-mode="check"', '')
    h = h.replace('<span class="l">Check</span>', '<span class="l">Scan</span>').replace('Dilia Check home', 'Dilia home').replace('<meta name="theme-color" content="#0b1220">', '<meta name="theme-color" content="#ffffff">')
    h = h.replace('</head>', '<link rel="manifest" href="manifest.webmanifest"><meta name="apple-mobile-web-app-title" content="Dilia Scan">\n</head>', 1)
    (ROOT / 'scan-to-pdf' / 'manifest.webmanifest').write_text(json.dumps(dict(name='Dilia Scan', short_name='Dilia Scan', description='Scan papers with the phone camera. Scans stay on your device.', id='./', start_url='./', scope='./', display='standalone', background_color='#ffffff', theme_color='#ffffff', icons=[dict(src='../assets/app/icon-192.png', sizes='192x192', type='image/png'), dict(src='../assets/app/icon-512.png', sizes='512x512', type='image/png'), dict(src='../assets/app/maskable-512.png', sizes='512x512', type='image/png', purpose='maskable')]), indent=1) + '\n')
    assert 'id="dCam"' in h and '<span class="l">Scan</span>' in h
    (ROOT / 'scan-to-pdf' / 'index.html').write_text(h)
