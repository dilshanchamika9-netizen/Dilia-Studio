/* Adobe Illustrator (.ai) to PDF. Since Illustrator 9, a file saved with "Create PDF Compatible File" carries a full
   PDF inside. This tool keeps that PDF (vectors stay vectors, each artboard stays a page) and removes Illustrator's
   private editing data. A file saved without that option, or in the old PostScript format, is refused with the reason:
   it is never turned into a blank or placeholder PDF. */
{
const { $, kb, plural, esc, toast, save, cleanName, zip } = Kit;
const items = [];                     // {id, name, size, bytes, count, url}
let seq = 0, busy = false, lastUrl = null, nameTouched = false;
const ws = $('#ws'), grid = $('#grid'), pick = $('#pick'), go = $('#go'), note = $('#note'), prog = $('#prog'), outName = $('#outName');
const BIN = '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const base = n => n.replace(/\.(ai|pdf)$/i, '');
const tick = () => new Promise(r => setTimeout(r, 0));
const ascii = (u8, from, to) => { let s = ''; for (let i = from; i < Math.min(to, u8.length); i++) s += String.fromCharCode(u8[i]); return s; };

/* what kind of file is it, from its first bytes */
function sniff(u8) {
  const head = ascii(u8, 0, 1024);
  if (head.includes('%PDF-')) return 'pdf';
  if (head.includes('%!PS') || (u8[0] === 0xC5 && u8[1] === 0xD0 && u8[2] === 0xD3 && u8[3] === 0xC6)) return 'ps';
  return '';
}
async function pageText(js, n) { const tc = await (await js.getPage(n)).getTextContent(); return tc.items.map(i => i.str || '').join(' '); }

async function readOne(f) {
  if (f.size > 500 * 1048576) return { err: `${f.name} is over 500 MB. It is too large for a browser.` };
  const bytes = new Uint8Array(await f.arrayBuffer()), kind = sniff(bytes);
  if (kind === 'ps') return { err: `${f.name} is an old PostScript-style Illustrator or EPS file. It holds no PDF, so it cannot be converted here. Open it in Illustrator and save it again with "Create PDF Compatible File" ticked.` };
  if (!kind) return { err: `${f.name} is not an Illustrator file this tool can read.` };
  let lib, js;
  try { lib = await PDFLib.PDFDocument.load(bytes, { updateMetadata: false }); }
  catch (e) { return { err: /encrypt/i.test(e.message) ? `${f.name} is password protected. It cannot be converted.` : `${f.name} could not be read. It may be damaged.` }; }
  try { js = await pdfjsLib.getDocument({ isEvalSupported: false, data: bytes.slice() }).promise; }
  catch (e) { return { err: `${f.name} could not be read. It may be damaged.` }; }
  // the notice Illustrator writes in place of the artwork when "Create PDF Compatible File" is off
  const first = (await pageText(js, 1)).replace(/\s+/g, ' ');
  if (/saved without PDF Content/i.test(first)) { js.destroy(); return { err: `${f.name} was saved without PDF content, so the artwork is not available outside Illustrator. Open it in Illustrator, choose Save As, tick "Create PDF Compatible File", then try again.` }; }
  let url = '';
  try { url = URL.createObjectURL(await Kit.renderThumb(js, 0)); } catch (e) { /* no preview */ }
  const count = lib.getPageCount(); js.destroy();
  return { id: 'a' + (++seq), name: f.name, size: f.size, bytes, count, url };
}

async function add(list) {
  const files = [...list].filter(f => /\.(ai|pdf|eps|ps)$/i.test(f.name) || /illustrator|postscript/i.test(f.type));
  const other = list.length - files.length;
  if (other) toast(`${plural(other, 'file')} skipped: choose Illustrator files ending in .ai.`, true);
  if (!files.length) return;
  ws.classList.add('working');
  const errs = [];
  for (const f of files) {
    try { const r = await readOne(f); if (r.err) errs.push(r.err); else items.push(r); }
    catch (e) { errs.push(`${f.name} could not be read. It may be damaged.`); }
  }
  ws.classList.remove('working');
  $('#err').textContent = errs.join(' '); $('#err').hidden = !errs.length;
  if (errs.length) toast(errs[0], true);
  clearDone(); render();
}

function render() {
  ws.dataset.state = items.length ? 'full' : 'empty';
  grid.innerHTML = items.map((it, n) => `<article class="card page" data-id="${it.id}" aria-label="File ${n + 1}">
    <div class="pv ok">${it.url ? `<img src="${it.url}" alt="">` : ''}</div>
    <div class="pmeta"><i></i><span>${plural(it.count, 'page')}</span><em title="${esc(it.name)}">${esc(it.name)}</em></div>
    <div class="tools-row"><button type="button" data-rm="1" aria-label="Remove file">${BIN}</button></div></article>`).join('');
  grid.querySelectorAll('.page').forEach(c => c.style.setProperty('--c', '#e5007d'));
  summary();
}
function summary() {
  if (!nameTouched) outName.value = items.length ? base(items[0].name) : '';
  const many = items.length > 1;
  $('#ext').textContent = many ? '.zip' : '.pdf';
  $('#s1').textContent = items.length;
  $('#s2').textContent = items.reduce((a, i) => a + i.count, 0);
  $('#s3').textContent = items.length ? kb(items.reduce((a, i) => a + i.size, 0)) : 0;
  go.disabled = busy || !items.length;
  note.textContent = !items.length ? 'Add an Illustrator file to start.' : many ? `${plural(items.length, 'PDF')}, saved together in one ZIP.` : 'One PDF. Each artboard is one page.';
}
outName.addEventListener('input', () => { nameTouched = true; });

/* ---------- converting ---------- */
async function convert(it) {
  const L = PDFLib, N = L.PDFName.of;
  const doc = await L.PDFDocument.load(it.bytes, { updateMetadata: false }), ctx = doc.context;
  const strip = d => { for (const k of ['PieceInfo', 'LastModified', 'Thumb']) d.delete(N(k)); };
  strip(doc.catalog); doc.catalog.delete(N('LastModified'));
  for (const pg of doc.getPages()) strip(pg.node);
  for (const [, o] of ctx.enumerateIndirectObjects()) { const d = o instanceof L.PDFRawStream ? o.dict : o instanceof L.PDFDict ? o : null; if (d && d.has(N('PieceInfo'))) d.delete(N('PieceInfo')); }
  // drop everything nothing points to any more (that is where the editing data lived)
  const live = new Set(), stack = [ctx.trailerInfo.Root, ctx.trailerInfo.Info];
  while (stack.length) {
    const o = stack.pop(); if (!o) continue;
    if (o instanceof L.PDFRef) { if (live.has(o.tag)) continue; live.add(o.tag); stack.push(ctx.lookup(o)); }
    else if (o instanceof L.PDFDict) { for (const [, v] of o.entries()) stack.push(v); }
    else if (o instanceof L.PDFArray) { for (const v of o.asArray()) stack.push(v); }
    else if (o.dict instanceof L.PDFDict) stack.push(o.dict);
  }
  for (const [ref] of ctx.enumerateIndirectObjects()) if (!live.has(ref.tag)) ctx.delete(ref);
  return await doc.save();
}
go.addEventListener('click', async () => {
  if (busy || !items.length) return;
  busy = true; go.disabled = true; ws.classList.add('working'); prog.style.width = '4%';
  try {
    const files = [], used = new Set();
    for (let n = 0; n < items.length; n++) {
      let nm = base(items[n].name), k = 2;
      while (used.has((nm + '.pdf').toLowerCase())) nm = base(items[n].name) + '-' + k++;
      used.add((nm + '.pdf').toLowerCase());
      files.push({ name: nm + '.pdf', data: await convert(items[n]) });
      prog.style.width = Math.round(6 + 90 * (n + 1) / items.length) + '%'; await tick();
    }
    const one = files.length === 1;
    const blob = one ? new Blob([files[0].data], { type: 'application/pdf' }) : zip(files);
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = URL.createObjectURL(blob);
    const name = cleanName(outName.value, base(items[0].name) || 'artwork', one ? 'pdf' : 'zip');
    save(lastUrl, name);
    prog.style.width = '100%';
    $('#doneName').textContent = name;
    $('#doneInfo').textContent = `${one ? plural(items[0].count, 'page') : plural(files.length, 'PDF')}, ${kb(blob.size)}`;
    $('#again').href = lastUrl; $('#again').download = name;
    $('#done').hidden = false;
  } catch (e) {
    toast('The PDF did not finish: ' + (e.message || 'unknown error') + '.', true);
  }
  busy = false; ws.classList.remove('working');
  setTimeout(() => { prog.style.width = '0'; }, 600);
  summary();
});
function clearDone() { $('#done').hidden = true; }
grid.addEventListener('click', e => {
  const card = e.target.closest('.page'); if (!card || !e.target.closest('[data-rm]')) return;
  const k = items.findIndex(x => x.id === card.dataset.id); if (items[k].url) URL.revokeObjectURL(items[k].url);
  items.splice(k, 1); clearDone(); render();
});
$('#sortAz').addEventListener('click', () => { items.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })); clearDone(); render(); });
$('#reset').addEventListener('click', () => {
  items.forEach(i => i.url && URL.revokeObjectURL(i.url)); items.length = 0; nameTouched = false; $('#err').hidden = true; clearDone(); render(); scrollTo({ top: 0, behavior: 'smooth' });
});
pick.addEventListener('change', () => { const l = [...pick.files]; pick.value = ''; if (l.length) add(l); });
Kit.dropAnywhere(add);
render();
}
