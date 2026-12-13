/* Dilia PDF editor: edit text, add text / images / shapes / drawing, sign, highlight, notes, fill forms.
   Positions are stored in "view points": the page as it is shown (rotation applied), 1 unit = 1 PDF point, origin top-left. */
{
const { $, kb, plural, esc, toast, save, cleanName } = Kit;

const START = document.body.dataset.tool;              // edit | add | forms | sign | annotate
const ws = $('#ws'), pick = $('#pick'), go = $('#go'), note = $('#note'), prog = $('#prog'), outName = $('#outName');
const pagesEl = $('#pages'), propsEl = $('#props'), board = $('#board');

let doc = null;            // {name,size,bytes,lib,js,count}
let pv = [];               // per page: {vp (pdf.js viewport scale 1), w, h, rot, el, layer, canvas, done, text}
let objs = [];             // {id,p,type,x,y,w,h,...}
let fields = [];           // form widgets from pdf.js
let formVals = {};         // name -> value (only changed fields)
const imgs = new Map();    // imgId -> {url, bytes, kind, w, h}
let tool = 'select', sel = null, editing = null, S = 1, zoom = 1, seq = 0, busy = false, lastUrl = null, dirty = false;
let hist = [], fut = [];
let pendUsed = [];          // app: text lines already edited in a reopened session, per page id
let order = [];             // page ids in the order shown and saved (ids index pv; blank pages are appended to pv)
const shown = () => order.map(i => pv[i]);

/* ---------- fonts (metrics come from pdf-lib so the saved file matches the screen) ---------- */
const FAM = {
  helv:  { css: "Helvetica, Arial, 'Liberation Sans', sans-serif", base: .93, std: ['Helvetica', 'HelveticaBold', 'HelveticaOblique', 'HelveticaBoldOblique'] },
  times: { css: "'Times New Roman', Times, 'Liberation Serif', serif", base: .92, std: ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic'] },
  cour:  { css: "'Courier New', Courier, 'Liberation Mono', monospace", base: .86, std: ['Courier', 'CourierBold', 'CourierOblique', 'CourierBoldOblique'] }
};
const metric = {};
PDFLib.PDFDocument.create().then(async d => {
  for (const f in FAM) for (const k of FAM[f].std) metric[k] = await d.embedFont(PDFLib.StandardFonts[k]);
  layoutAll();
});
const fontKey = o => FAM[o.fam].std[(o.bold ? 1 : 0) + (o.ital ? 2 : 0)];
const useO = o => !!(o.useOrig && o.of && ofontOf(o));
const prevO = o => { if (!useO(o)) return false; const f = ofontOf(o); return !!f && !f.sub && !f.t3 && [...o.text].every(ch => ch === '\n' || (ch !== ' ' && f.map.has(ch))); };       // the page's own font is used for the on-screen text only when it can draw every letter by itself; a space never counts (browsers draw the space of a PDF subset font as a box; letters held by a sibling font object do not count, the screen font is a single face); otherwise a matching Sans/Serif with a width fit, saved in the original font
const cssFont = (o, px) => prevO(o) ? `400 normal ${px}px/${LH} '${o.of.l}', ${FAM[o.fam].css}` : `${o.bold ? 700 : 400} ${o.ital ? 'italic' : 'normal'} ${px}px/${LH} ${FAM[o.fam].css}`;
const mcx = document.createElement('canvas').getContext('2d');

/* ---------- original fonts: reuse the font embedded in the PDF when we can ---------- */
const ofCache = new Map();
const PN = PDFLib.PDFName, PDct = PDFLib.PDFDict;
function pageFontDict(lib, i) {
  let node = lib.getPage(i).node;
  for (let g = 0; node && g < 20; g++) {
    const r = node.get(PN.of('Resources')), rd = r && lib.context.lookup(r);
    if (rd instanceof PDct) { const f = rd.get(PN.of('Font')), fd = f && lib.context.lookup(f); if (fd instanceof PDct) return fd; }
    const pr = node.get(PN.of('Parent')); node = pr && lib.context.lookup(pr);
  }
  return null;
}
const SPACES = /^[\p{Zs}\p{Zl}\p{Zp}\p{Cc}\u200b\u2060\ufeff]$/u;   // non-breaking and other special spaces count as a normal space
const plainSpaces = t => t.replace(/[\p{Zs}\p{Zl}\p{Zp}\p{Cc}\u200b\u2060\ufeff]/gu, ' ');
const hexOf = (n, w) => n.toString(16).toUpperCase().padStart(w * 2, '0');
function parseToUnicode(txt) {                       // char -> hex string of the font code
  const map = new Map(), all = new Map(), lig = new Map(); let w = 1;
  const cs = /begincodespacerange\s*<([0-9a-fA-F]+)>/.exec(txt); if (cs) w = Math.max(1, cs[1].length / 2);
  const chr = h => { let r = ''; for (let k = 0; k + 4 <= h.length; k += 4) r += String.fromCharCode(parseInt(h.slice(k, k + 4), 16)); return h.length === 2 ? String.fromCharCode(parseInt(h, 16)) : r; };
  const put = (ch, code) => { if (w >= 2 && code === 0) return;   // CID 0 is the font's .notdef (draws a box); Word lists it as a space beside the real space code
    if (ch && SPACES.test(ch)) ch = ' '; if (ch && [...ch].length === 1) { const h = hexOf(code, w); if (!map.has(ch)) map.set(ch, h); (all.get(ch) || all.set(ch, []).get(ch)).push(h); } else if (ch && [...ch].length > 1 && !lig.has(code)) lig.set(code, ch); };   // one code, several letters (fi, ti ...): kept only to read existing text
  for (const m of txt.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
    for (const q of m[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) put(chr(q[2]), parseInt(q[1], 16));
  for (const m of txt.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))
    for (const q of m[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(\[[^\]]*\]|<[0-9a-fA-F]+>)/g)) {
      const lo = parseInt(q[1], 16), hi = parseInt(q[2], 16); if (hi - lo > 65535) continue;
      if (q[3][0] === '[') { const arr = [...q[3].matchAll(/<([0-9a-fA-F]+)>/g)]; arr.forEach((a, k) => put(chr(a[1]), lo + k)); }
      else { const d = q[3].slice(1, -1), base = chr(d); if (!base) continue; for (let c = lo; c <= hi; c++) put(String.fromCharCode(base.charCodeAt(0) + c - lo), c); }
    }
  return { map, w, all, lig };
}
function fontInfo(lib, k, d) {                         // reuse info for one page font dict: {key, map (char -> hex code), sub, w} or null
  const strip = n => String(n).replace(/^\/?[A-Z]{6}\+/, '');
  const st = d.get(PN.of('Subtype')), nm = (d.get(PN.of('BaseFont')) || PN.of('')).decodeText();
  const tu = d.get(PN.of('ToUnicode')), ts = tu && lib.context.lookup(tu);
  if (!ts) {                                           // no text map: a simple font whose codes follow a known encoding (often not embedded)
    if (!(st && /^(Type1|TrueType|MMType1)$/.test(String(st.decodeText())))) return null;
    const en = d.get(PN.of('Encoding')), eo = en && lib.context.lookup(en), skip = new Set(); let ens = '';
    if (eo instanceof PN) ens = eo.decodeText();
    else if (eo instanceof PDct) {
      const be = eo.get(PN.of('BaseEncoding')); ens = be ? be.decodeText() : '';
      const df = eo.get(PN.of('Differences')), da = df && lib.context.lookup(df);
      if (da && da.size) { let c = 0; for (let q = 0; q < da.size(); q++) { const e = lib.context.lookup(da.get(q)); if (e && e.asNumber) c = e.asNumber(); else { skip.add(c); c++; } } }
    }
    const enc = ens === 'WinAnsiEncoding' ? 'windows-1252' : ens === 'MacRomanEncoding' ? 'macintosh' : (ens === '' || ens === 'StandardEncoding') && !eo ? 'ascii' : '';
    if (!enc) return null;
    const wa = lib.context.lookup(d.get(PN.of('Widths'))), fc = d.get(PN.of('FirstChar')), first = fc && fc.asNumber ? fc.asNumber() : 0, map = new Map(), dec = new TextDecoder(enc === 'ascii' ? 'windows-1252' : enc), top = enc === 'ascii' ? 127 : 255;
    const std14 = /^(Helvetica|Times|Courier|Arial|Symbol|ZapfDingbats)/.test(strip(nm));
    for (let c = 32; c <= top; c++) {
      if (skip.has(c)) continue;
      const wv = wa && wa.get && wa.get(c - first), wn = wv && wv.asNumber ? wv.asNumber() : 0;
      if (!(wn > 0) && !(std14 && !wa)) continue;
      const ch = dec.decode(new Uint8Array([c])); if (ch.length === 1 && !map.has(ch)) map.set(ch, hexOf(c, 1));
    }
    if (map.size < 20) return null;
    const fdsc = d.get(PN.of('FontDescriptor')), fdd = fdsc && lib.context.lookup(fdsc), emb = fdd && fdd.get && (fdd.get(PN.of('FontFile')) || fdd.get(PN.of('FontFile2')) || fdd.get(PN.of('FontFile3')));
    return { key: k, map, sub: !emb, w: 1 };
  }
  const txt = new TextDecoder('latin1').decode(PDFLib.decodePDFRawStream(ts).decode());
  const { map, w, all, lig } = parseToUnicode(txt); if (map.size < 1) return null;
  let flip = false;                                      // Type3 glyphs drawn upside down in plain page space when the font matrix has a negative y scale (Chrome/Skia)
  if (st && String(st.decodeText()) === 'Type3') { try { const fm = lib.context.lookup(d.get(PN.of('FontMatrix'))); flip = fm.size() >= 4 && lib.context.lookup(fm.get(3)).asNumber() < 0; } catch (e) { flip = false; } }
  return { key: k, map, all, lig, w, flip, t3: !!(st && String(st.decodeText()) === 'Type3') };
}
function dropUnusedSpace(lib, i, info, d) {               // several font codes can list the same letter in ToUnicode (LaTeX: a visible-hyphen code beside the real one): use the code the page really shows. A space code the page never shows has no glyph in a subset font (spaces are drawn as gaps), so the space is treated as missing and the fallback font draws a real one
  try {
    const ops = pageOps(lib, i), kn = String(info.key.decodeText()), w = info.w || 1; if (!ops || !info.all) return;
    const bf = d && d.get(PN.of('BaseFont')), sub = !!(bf && /^[A-Z]{6}\+/.test(bf.decodeText()));
    const used = new Set();
    for (const op of ops) { if (op.font !== kn) continue; for (const sg of op.strs) for (let k = 0; k + w <= sg.by.length; k += w) { let code = 0; for (let q = 0; q < w; q++) code = code * 256 + sg.by[k + q]; used.add(code); } }
    for (const [ch, list] of info.all) {
      const cur = info.map.get(ch); if (cur == null) continue;
      if (used.has(parseInt(cur, 16))) continue;
      const better = list.find(h => used.has(parseInt(h, 16)));
      if (better) info.map.set(ch, better); else if (ch === ' ' || sub) info.map.delete(ch);   // in a subset font only the shown codes are sure to have a glyph (LaTeX lists whole code ranges in ToUnicode)
    }
  } catch (e) { /* keep the map as it is */ }
}
function findOrig(lib, i, base, cache, rkey, alts) {         // the PDF's own font object: by resource key `rkey` when known, else by pdf.js font name `base`
  const key = i + ':' + base + ':' + (rkey || '') + ':' + (alts || []).join(',');
  if (cache && ofCache.has(key)) return ofCache.get(key);
  let res = null;
  try {
    const fd = pageFontDict(lib, i), strip = n => String(n).replace(/^\/?[A-Z]{6}\+/, '');
    if (fd) for (const [k, v] of fd.entries()) {
      if (rkey && String(k.decodeText()) !== rkey) continue;
      const d = lib.context.lookup(v); if (!(d instanceof PDct)) continue;
      if (!rkey) { const bf = d.get(PN.of('BaseFont')); if (!bf) continue; const nm = bf.decodeText(); if (nm !== base && strip(nm) !== strip(base)) continue; }
      res = fontInfo(lib, k, d); if (res) { dropUnusedSpace(lib, i, res, d); res.alts = []; res.pick = ch => res.map.has(ch) ? res : (res.alts.find(a => a.map.has(ch)) || null);
        for (const k2 of alts || []) { if (k2 === String(k.decodeText())) continue; const d2 = lib.context.lookup(fd.get(PN.of(k2))); if (!(d2 instanceof PDct)) continue; const a = fontInfo(lib, PN.of(k2), d2); if (a) { dropUnusedSpace(lib, i, a, d2); res.alts.push(a); } }   // Chrome and others split one line across several font objects of the same style: letters this one lacks sit in a sibling used on the same line
        break; }
    }
  } catch (e) { res = null; }
  if (cache) ofCache.set(key, res);
  return res;
}
const opsCache = new WeakMap();
function pageOps(lib, i) {                             // text-show operators of a page (cached): {op, font, strs...}
  let m = opsCache.get(lib); if (!m) opsCache.set(lib, m = new Map());
  if (m.has(i)) return m.get(i);
  let r = null;
  try {
    const c = lib.getPage(i).node.Contents();
    if (c) { const arr = c instanceof PDFLib.PDFArray ? c.asArray().map(x => lib.context.lookup(x)) : [c]; r = scanOps(arr.map(st => b2s(PDFLib.decodePDFRawStream(st).decode())).join('\n')); }
  } catch (e) { r = null; }
  m.set(i, r); return r;
}
function runFontKey(lib, i, str) {                     // the page font that really drew this text: decode every text-show with each font, let the best match vote
  const ops = pageOps(lib, i), fd = pageFontDict(lib, i); if (!ops || !fd) return null;
  const infos = new Map(), ns = x => x.replace(/[\s\u00a0]/g, ''), target = ns(str);       // spaces are often not glyphs at all, only gaps, so match without them
  const get = k => {
    if (!infos.has(k)) { let r = null; try { const v = fd.get(PN.of(k)), d = v && lib.context.lookup(v); if (d instanceof PDct) { r = fontInfo(lib, PN.of(k), d); if (r) { r.inv = new Map(); for (const [ch, hx] of r.map) r.inv.set(parseInt(hx, 16), ch); if (r.lig) for (const [cd, st] of r.lig) if (!r.inv.has(cd)) r.inv.set(cd, st); } } } catch (e) { r = null; } infos.set(k, r); }
    return infos.get(k);
  };
  const votes = new Map(), groups = [];
  for (const op of ops) {                              // consecutive text-shows in the same font form one run (Type3 and some producers show one letter at a time)
    if (!op.font) continue; const f = get(op.font); if (!f) { groups.push({ font: null }); continue; }
    const w = f.w || 1; let t = '', bad = false;
    for (const sg of op.strs) { for (let k = 0; k + w <= sg.by.length; k += w) { let code = 0; for (let q = 0; q < w; q++) code = code * 256 + sg.by[k + q]; const ch = f.inv.get(code); if (ch == null) { bad = true; break; } t += ch; } if (bad) break; }
    const g = groups[groups.length - 1];
    if (bad) { groups.push({ font: null }); continue; }
    if (g && g.font === op.font) g.t += t; else groups.push({ font: op.font, t });
  }
  for (const g of groups) {
    if (!g.font) continue; const tt = ns(g.t);
    if (tt && (tt.includes(target) || (tt.length >= 2 && target.includes(tt)))) votes.set(g.font, (votes.get(g.font) || 0) + Math.min(tt.length, target.length));
  }
  const parts = []; let all = '';                      // the page's text as one string, each piece remembering which font drew it
  for (const op of ops) { if (!op.font) continue; const f = get(op.font); let t = ''; if (f) { const w = f.w || 1; for (const sg of op.strs) for (let k = 0; k + w <= sg.by.length; k += w) { let code = 0; for (let q = 0; q < w; q++) code = code * 256 + sg.by[k + q]; t += ns(f.inv.get(code) ?? '\u0000'); } } parts.push({ font: f ? op.font : null, a: all.length, b: all.length + t.length }); all += t; }
  let best = null, bv = 0, span = null;
  for (let from = 0; target.length >= 2; ) {           // the run itself: every font that drew a letter of it (fonts may change letter by letter)
    const at = all.indexOf(target, from); if (at < 0) break;
    const cnt = new Map(); for (const q of parts) if (q.font && q.a < at + target.length && q.b > at) cnt.set(q.font, (cnt.get(q.font) || 0) + Math.min(q.b, at + target.length) - Math.max(q.a, at));
    for (const [k, v] of cnt) if (v > bv) { best = k; bv = v; } span = [...cnt.keys()]; break;
  }
  if (!best) { for (const [k, v] of votes) if (v > bv) { best = k; bv = v; } }
  if (!best) return null;
  const r = get(best); r.altKeys = span ? span.filter(k => k !== best) : [];
  return r;
}
const ofontOf = o => o.of && findOrig(doc.lib, o.p, o.of.n, true, o.of.k, o.of.alts);
const missing = o => { const f = ofontOf(o); if (!f) return ''; const b = new Set(); for (const ch of o.text.replace(/\n/g, '')) if (!(f.pick ? f.pick(ch) : f.map.has(ch) && f)) b.add(ch); return [...b].join(' '); };
function sampleColors(p, t) {                         // text colour and background colour from the rendered page
  const out = { fg: '#000000', bg: '#ffffff' };
  try {
    const c = pv[p].canvas; if (!c || !c.width) return out;
    const k = c.width / pv[p].w;
    const x0 = Math.max(0, Math.floor(t.x * k) - 2), y0 = Math.max(0, Math.floor((t.base - t.size * .85) * k) - 2);
    const w = Math.max(2, Math.min(c.width - x0, Math.ceil(t.w * k) + 4)), h = Math.max(2, Math.min(c.height - y0, Math.ceil(t.size * 1.05 * k) + 4));
    const d = c.getContext('2d').getImageData(x0, y0, w, h).data;
    const px = (x, y) => { const j = (y * w + x) * 4; return [d[j], d[j + 1], d[j + 2]]; };
    const cs = [px(0, 0), px(w - 1, 0), px(0, h - 1), px(w - 1, h - 1)];
    const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
    const bg = cs[0]; if (cs.every(q => dist(q, bg) < 24)) out.bg = '#' + bg.map(v => v.toString(16).padStart(2, '0')).join('');
    const ref = cs.every(q => dist(q, bg) < 24) ? bg : [255, 255, 255];
    let mx = 0; for (let j = 0; j < d.length; j += 4) mx = Math.max(mx, dist([d[j], d[j + 1], d[j + 2]], ref));
    if (mx > 120) { let r = 0, g = 0, b = 0, n = 0; for (let j = 0; j < d.length; j += 4) { const v = [d[j], d[j + 1], d[j + 2]]; if (dist(v, ref) >= mx * .85) { r += v[0]; g += v[1]; b += v[2]; n++; } } out.fg = '#' + [r, g, b].map(v => Math.round(v / n).toString(16).padStart(2, '0')).join(''); }
  } catch (e) { /* keep defaults */ }
  return out;
}
const LH = 1.2;
function textBox(o) {                  // width/height of a text object in points
  const f = metric[fontKey(o)], lines = o.text.split('\n');
  let w = 0;
  if (prevO(o) && !missing(o)) { mcx.font = `400 ${o.size}px '${o.of.l}'`; for (const l of lines) w = Math.max(w, mcx.measureText(l).width); return { w: Math.max(w, o.size * .6), h: lines.length * o.size * LH }; }
  for (const l of lines) { try { w = Math.max(w, f ? f.widthOfTextAtSize(l, o.size) : l.length * o.size * .55); } catch (e) { w = Math.max(w, l.length * o.size * .6); } }
  return { w: Math.max(w * (o.hs || 1), o.size * .6), h: lines.length * o.size * LH };
}
const warnOrig = o => { const m = useO(o) && missing(o); return m ? `Not in the original font: ${m}. Those letters use a similar ${{ helv: 'Sans', times: 'Serif', cour: 'Mono' }[o.fam]} font; the rest keeps the original.` : ''; };
function badChars(o) {
  const f = metric[fontKey(o)]; if (!f) return '';
  const bad = new Set();
  for (const ch of o.text.replace(/\n/g, '')) { try { f.encodeText(ch); } catch (e) { bad.add(ch); } }
  return [...bad].join(' ');
}

/* ---------- history ---------- */
const snap = () => JSON.stringify({ objs, formVals, order, xr: pv.map(p => p.xr || 0) });
function commit() { hist.push(snap()); if (hist.length > 80) hist.shift(); fut = []; dirty = true; clearDone(); }
function restore(s) {
  const d = JSON.parse(s), pgs = JSON.stringify([order, pv.map(p => p.xr || 0)]) !== JSON.stringify([d.order, d.xr.concat(pv.slice(d.xr.length).map(p => p.xr || 0))]);
  objs = d.objs; formVals = d.formVals; sel = null; editing = null;
  if (pgs) { order = d.order; d.xr.forEach((r, i) => { if (pv[i]) pv[i].xr = r; }); build(); } else { drawObjs(); drawFields(); }
  props(); summary();
}
function undo() { stopPick(); if (!hist.length) return; fut.push(snap()); restore(hist.pop()); }
function redo() { stopPick(); if (!fut.length) return; hist.push(snap()); restore(fut.pop()); }

/* ---------- loading ---------- */
async function load(list) {
  const pdfs = [...list].filter(Kit.isPdf);
  if (!pdfs.length) { toast('That is not a PDF. Choose a file ending in .pdf.', true); return; }
  if (dirty && doc && !confirm('Open a different PDF? Changes you have not downloaded will be lost.')) return;
  ws.classList.add('working');
  const r = await Kit.openPdf(pdfs[0]);
  if (r.err) { ws.classList.remove('working'); toast(r.err, true); return; }
  if (!r.js) { ws.classList.remove('working'); toast(`${r.name} could not be shown. It may be damaged.`, true); return; }
  if (doc && doc.js) doc.js.destroy();
  stopPick(); exts.length = 0;
  doc = r; objs = []; formVals = {}; fields = []; hist = []; fut = []; sel = null; editing = null; dirty = false; pendUsed = [];
  imgs.forEach(i => URL.revokeObjectURL(i.url)); imgs.clear();
  pv = [];
  for (let i = 0; i < doc.count; i++) {
    const page = await doc.js.getPage(i + 1), vp = page.getViewport({ scale: 1 });
    pv.push({ page, vp, w: vp.width, h: vp.height, rot: vp.rotation, xr: 0, done: 0, text: null });
    try {
      for (const a of await page.getAnnotations()) {
        if (a.subtype !== 'Widget' || !a.fieldName || a.readOnly || a.hidden || a.pushButton) continue;
        if (!['Tx', 'Btn', 'Ch'].includes(a.fieldType)) continue;
        const [x1, y1] = vp.convertToViewportPoint(a.rect[0], a.rect[1]), [x2, y2] = vp.convertToViewportPoint(a.rect[2], a.rect[3]);
        fields.push({ p: i, a, x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) });
      }
    } catch (e) { /* no form data */ }
  }
  order = pv.map((_, i) => i);
  ws.classList.remove('working');
  outName.value = doc.name.replace(/\.pdf$/i, '');
  clearDone();
  const ses = Kit.appSession; Kit.appSession = null;
  if (ses) restoreSession(ses); else build();
  setTool(START === 'redact' ? 'redact' : START === 'edit' ? 'edit' : START === 'sign' ? 'select' : START === 'annotate' ? 'highlight' : START === 'add' ? 'text' : 'select');
  if (ses) { if (ses.focus) focusObj(ses.focus); return; }
  if (START === 'forms') toast(fields.length ? `${plural(fields.length, 'field')} found. Click a field to fill it in.` : 'This PDF has no fillable fields. Use Text to type anywhere on the page.', !fields.length);
  if (START === 'sign') openSign();
}


/* ---------- page bar: delete, zoom, rotate, insert a blank page ---------- */
const PI_ = { del: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6', zin: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4M8 11h6M11 8v6', zout: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4M8 11h6',
  plus: 'M12 5v14M5 12h14', up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6', rl: 'M4 4v5h5M5 9a8 8 0 1 1-1 5', rr: 'M20 4v5h-5M19 9a8 8 0 1 0 1 5', ins: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v8M8 12h8', drag: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01' };
const PI = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PI_[k]}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const PB = (k, label) => `<button type="button" class="pgb" data-pa="${k}" title="${label}" aria-label="${label}">${PI(k)}</button>`;
const insBtn = at => `<div class="pgapw"><span class="pgl"></span><span class="pinsw"><button type="button" class="pins" data-pa="insm" data-at="${at}" aria-haspopup="true" aria-label="Add a page here" title="Add a page here">${PI('plus')}</button><span class="pinsm" hidden><button type="button" data-pa="ins" data-at="${at}">Blank page</button><button type="button" data-pa="insf" data-at="${at}">Pages from a PDF</button></span></span><span class="pgl"></span></div>`;
const exts = [];          // PDFs whose pages were inserted: {lib, js}
let insAt = 0;
function blankPage(w, h) {
  const vp = { width: w, height: h, rotation: 0, scale: 1, transform: [1, 0, 0, -1, 0, h], convertToPdfPoint: (x, y) => [x, h - y], convertToViewportPoint: (x, y) => [x, h - y] };
  return { blank: true, page: null, vp, w, h, rot: 0, xr: 0, done: 0, text: [] };
}
pagesEl.addEventListener('click', e => {
  const b = e.target.closest('[data-pa]'); if (!b || !doc || b.dataset.pa === 'drag') return;
  endEdit();
  const a = b.dataset.pa, id = +(b.closest('.pblk') || {}).dataset?.p, pos = order.indexOf(id);
  if (a === 'insm') { const m = b.parentElement.querySelector('.pinsm'), op = m.hidden; pagesEl.querySelectorAll('.pinsm').forEach(x => { x.hidden = true; }); m.hidden = !op; return; }
  pagesEl.querySelectorAll('.pinsm').forEach(x => { x.hidden = true; });
  if (a === 'insf') { insAt = +b.dataset.at; $('#insPick').click(); return; }
  if (a === 'up' || a === 'down') {
    const to = pos + (a === 'up' ? -1 : 1); if (to < 0 || to >= order.length) return;
    commit(); [order[pos], order[to]] = [order[to], order[pos]]; build();
    setTimeout(() => pv[id].el && pv[id].el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 30); return;
  }
  if (a === 'zin') return $('#zin').click();
  if (a === 'zout') return $('#zout').click();
  if (a === 'del') {
    if (order.length === 1) { toast('A PDF needs at least one page.', true); return; }
    commit(); order.splice(pos, 1); if (sel && objOf(sel) && objOf(sel).p === id) sel = null;
    build(); props(); toast(`Page ${pos + 1} deleted. Press Undo to bring it back.`); return;
  }
  if (a === 'rl' || a === 'rr') { commit(); const p = pv[id]; p.xr = ((p.xr || 0) + (a === 'rr' ? 90 : 270)) % 360; layoutAll(); summary(); return; }
  if (a === 'ins') {
    const at = +b.dataset.at, ref = pv[order[Math.min(at, order.length - 1)]];
    commit(); pv.push(blankPage(ref.w, ref.h)); order.splice(at, 0, pv.length - 1); build();
    setTimeout(() => { const el = pv[pv.length - 1].el; el && el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 50);
  }
});
/* drag a page by its handle to a new place: drop line, auto-scroll near the edges, Esc cancels, arrow keys on the handle move it by one, Undo brings the old order back */
let pgDrag = null;
function dropIndex(y) { const bl = [...pagesEl.querySelectorAll('.pblk')]; for (let k = 0; k < bl.length; k++) { const r = bl[k].getBoundingClientRect(); if (y < r.top + r.height / 2) return k; } return bl.length; }
function showDrop(k) { pagesEl.querySelectorAll('.dropb,.dropa').forEach(x => x.classList.remove('dropb', 'dropa')); const bl = [...pagesEl.querySelectorAll('.pblk')]; if (k < 0) return; if (k < bl.length) bl[k].classList.add('dropb'); else if (bl.length) bl[bl.length - 1].classList.add('dropa'); }
function endPgDrag(apply) {
  if (!pgDrag) return; const d = pgDrag; pgDrag = null; cancelAnimationFrame(d.raf); document.body.classList.remove('pgdragging'); d.blk.classList.remove('dragging'); showDrop(-1);
  document.removeEventListener('pointermove', pgMove); document.removeEventListener('pointerup', pgUp); document.removeEventListener('pointercancel', pgCancel); document.removeEventListener('keydown', pgKey, true);
  if (!apply || d.to == null) return; const from = order.indexOf(d.id); let to = d.to; if (to > from) to--; if (to === from) return;
  commit(); order.splice(from, 1); order.splice(to, 0, d.id); build(); toast('Page ' + (from + 1) + ' moved to place ' + (to + 1) + '. Press Undo to put it back.');
  setTimeout(() => pv[d.id].el && pv[d.id].el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 30);
}
function pgMove(e) { if (!pgDrag) return; pgDrag.y = e.clientY; pgDrag.to = dropIndex(e.clientY); showDrop(pgDrag.to); }
function pgUp() { endPgDrag(true); }
function pgCancel() { endPgDrag(false); }
function pgKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endPgDrag(false); } }
function pgScroll() { if (!pgDrag) return; const h = innerHeight, y = pgDrag.y; let dy = 0; if (y < 170) dy = -Math.ceil((170 - y) / 6); else if (y > h - 90) dy = Math.ceil((y - (h - 90)) / 5); if (dy) { scrollBy(0, dy); pgDrag.to = dropIndex(y); showDrop(pgDrag.to); } pgDrag.raf = requestAnimationFrame(pgScroll); }
pagesEl.addEventListener('pointerdown', e => {
  const b = e.target.closest('[data-pa="drag"]'); if (!b || !doc || e.button) return; e.preventDefault(); endEdit();
  const blk = b.closest('.pblk'); pgDrag = { id: +blk.dataset.p, blk, y: e.clientY, to: null, raf: 0 }; blk.classList.add('dragging'); document.body.classList.add('pgdragging');
  document.addEventListener('pointermove', pgMove); document.addEventListener('pointerup', pgUp); document.addEventListener('pointercancel', pgCancel); document.addEventListener('keydown', pgKey, true); pgDrag.raf = requestAnimationFrame(pgScroll);
});
pagesEl.addEventListener('keydown', e => {
  const b = e.target.closest && e.target.closest('[data-pa="drag"]'); if (!b || !doc || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return; e.preventDefault();
  const id = +b.closest('.pblk').dataset.p, pos = order.indexOf(id), to = pos + (e.key === 'ArrowUp' ? -1 : 1); if (to < 0 || to >= order.length) return;
  commit(); [order[pos], order[to]] = [order[to], order[pos]]; build(); setTimeout(() => { const nb = pv[id].el && pv[id].el.closest('.pblk').querySelector('[data-pa="drag"]'); if (nb) { nb.focus(); nb.closest('.pblk').scrollIntoView({ block: 'center' }); } }, 30);
});
$('#insPick').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f || !doc) return;
  if (!Kit.isPdf(f)) { toast('Choose a PDF file to insert pages from.', true); return; }
  ws.classList.add('working');
  const r = await Kit.openPdf(f); ws.classList.remove('working');
  if (r.err || !r.js) { toast(r.err || `${f.name} could not be read.`, true); return; }
  commit(); exts.push(r); const e_ = exts.length - 1, ids = [];
  for (let j = 0; j < r.count; j++) {
    const page = await r.js.getPage(j + 1), vp = page.getViewport({ scale: 1 });
    pv.push({ ext: [e_, j], page, vp, w: vp.width, h: vp.height, rot: vp.rotation, xr: 0, done: 0, text: null }); ids.push(pv.length - 1);
  }
  order.splice(insAt, 0, ...ids); build(); toast(`${plural(r.count, 'page')} inserted from ${f.name}.`);
});
async function arrange(bytes) {                          // delete, insert and turn pages in the saved file (form fields stay linked: pages are moved inside the same document)
  const same = pv.length === doc.count && order.length === doc.count && order.every((v, k) => v === k) && pv.every(p => !p.xr);
  if (same) return bytes;
  const d = await PDFLib.PDFDocument.load(bytes, { updateMetadata: false }), all = d.getPages();
  for (let k = all.length - 1; k >= 0; k--) d.removePage(k);
  for (const id of order) { const pg = all[id]; d.addPage(pg); if (pv[id].xr) pg.setRotation(PDFLib.degrees((pg.getRotation().angle + pv[id].xr) % 360)); }
  d.setProducer('Dilia');
  return d.save();
}


/* ---------- shape library (Shapes menu): every shape is a path built for its box, so the line stays even when stretched ---------- */
function shapePath(k, x, y, w, h) {
  const P = (u, v) => `${(x + u * w).toFixed(2)} ${(y + v * h).toFixed(2)}`;
  const poly = pts => 'M' + pts.map(q => P(q[0], q[1])).join(' L') + ' Z';
  const fit = pts => { const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys); return pts.map(q => [(q[0] - a) / (b - a), (q[1] - c) / (d - c)]); };
  const star = (n, r) => fit([...Array(n * 2)].map((_, i) => { const a = -Math.PI / 2 + i * Math.PI / n, R_ = i % 2 ? r : 1; return [Math.cos(a) * R_, Math.sin(a) * R_]; }));
  const reg = n => fit([...Array(n)].map((_, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [Math.cos(a), Math.sin(a)]; }));
  const arc = (cx, cy, rx, ry, a0, a1) => {           // ellipse arc as cubic curves, angles in degrees, screen direction
    let d = ''; const n = Math.ceil(Math.abs(a1 - a0) / 90), st = (a1 - a0) / n;
    for (let i = 0; i < n; i++) {
      const t0 = (a0 + i * st) * Math.PI / 180, t1 = (a0 + (i + 1) * st) * Math.PI / 180, kk = 4 / 3 * Math.tan((t1 - t0) / 4);
      const p0 = [Math.cos(t0), Math.sin(t0)], p1 = [Math.cos(t1), Math.sin(t1)];
      const c1 = [p0[0] - kk * p0[1], p0[1] + kk * p0[0]], c2 = [p1[0] + kk * p1[1], p1[1] - kk * p1[0]];
      d += ` C${P(cx + rx * c1[0], cy + ry * c1[1])} ${P(cx + rx * c2[0], cy + ry * c2[1])} ${P(cx + rx * p1[0], cy + ry * p1[1])}`;
    }
    return d;
  };
  const at = (cx, cy, rx, ry, a) => P(cx + rx * Math.cos(a * Math.PI / 180), cy + ry * Math.sin(a * Math.PI / 180));
  const rr = (bh, tail) => {                            // rounded rectangle of height bh (unit), optional speech tail
    const r = Math.min(.18, .18 * Math.min(w, h) / Math.max(w, 1e-6)), rv = r * w / Math.max(h, 1e-6);
    let d = `M${P(r, 0)} L${P(1 - r, 0)} Q${P(1, 0)} ${P(1, rv)} L${P(1, bh - rv)} Q${P(1, bh)} ${P(1 - r, bh)}`;
    d += tail ? ` L${P(.4, bh)} L${P(.16, 1)} L${P(.24, bh)}` : '';
    return d + ` L${P(r, bh)} Q${P(0, bh)} ${P(0, bh - rv)} L${P(0, rv)} Q${P(0, 0)} ${P(r, 0)} Z`;
  };
  switch (k) {
    case 'roundrect': return rr(1, false);
    case 'para': return poly([[.25, 0], [1, 0], [.75, 1], [0, 1]]);
    case 'tri': return poly([[.5, 0], [1, 1], [0, 1]]);
    case 'rtri': return poly([[0, 0], [1, 1], [0, 1]]);
    case 'diamond': return poly([[.5, 0], [1, .5], [.5, 1], [0, .5]]);
    case 'pent': return poly(reg(5));
    case 'hex': return poly([[.25, 0], [.75, 0], [1, .5], [.75, 1], [.25, 1], [0, .5]]);
    case 'arr-r': return poly([[0, .3], [.58, .3], [.58, 0], [1, .5], [.58, 1], [.58, .7], [0, .7]]);
    case 'arr-l': return poly([[1, .3], [.42, .3], [.42, 0], [0, .5], [.42, 1], [.42, .7], [1, .7]]);
    case 'arr-u': return poly([[.3, 1], [.3, .42], [0, .42], [.5, 0], [1, .42], [.7, .42], [.7, 1]]);
    case 'arr-d': return poly([[.3, 0], [.3, .58], [0, .58], [.5, 1], [1, .58], [.7, .58], [.7, 0]]);
    case 'star4': return poly(star(4, .38));
    case 'star5': return poly(star(5, .42));
    case 'star6': return poly(star(6, .55));
    case 'callrect': return rr(.78, true);
    case 'callov': return `M${at(.5, .4, .5, .4, 125)}${arc(.5, .4, .5, .4, 125, 460)} L${P(.14, 1)} Z`;
    case 'cloud': {
      let d = ''; const n = 9, pts = [...Array(n + 1)].map((_, i) => -90 + i * 360 / n);
      pts.forEach((a, i) => { if (!i) { d = `M${at(.5, .4, .42, .3, a)}`; return; } const m = (a + pts[i - 1]) / 2; d += ` Q${at(.5, .4, .62, .5, m)} ${at(.5, .4, .42, .3, a)}`; });
      return d + ` Z M${at(.2, .86, .06, .05, 0)}${arc(.2, .86, .06, .05, 0, 360)} Z M${at(.09, .97, .035, .03, 0)}${arc(.09, .97, .035, .03, 0, 360)} Z`;
    }
    case 'heart': return `M${P(.5, .28)} C${P(.5, .02)} ${P(0, .02)} ${P(0, .3)} C${P(0, .58)} ${P(.32, .74)} ${P(.5, 1)} C${P(.68, .74)} ${P(1, .58)} ${P(1, .3)} C${P(1, .02)} ${P(.5, .02)} ${P(.5, .28)} Z`;
    case 'bolt': return poly([[.42, 0], [.82, 0], [.58, .38], [.9, .38], [.24, 1], [.4, .55], [.1, .55]]);
    case 'ellipse': return `M${at(.5, .5, .5, .5, 0)}${arc(.5, .5, .5, .5, 0, 360)} Z`;
    default: return poly([[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
}
document.querySelectorAll('.etool[data-t^="sh-"] svg').forEach(v => { v.innerHTML = `<path d="${shapePath(v.closest('[data-t]').dataset.t.slice(3), 3, 4, 18, 16)}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>`; });

/* ---------- page frames ---------- */
function fitScale() {
  const avail = Math.max(240, pagesEl.clientWidth - 8), maxW = Math.max(...shown().map(p => Math.max(p.w, (p.xr || 0) % 180 ? p.h : 0)));
  return Math.min(1.6, avail / maxW);
}
function build() {
  ws.dataset.state = doc ? 'full' : 'empty';
  pagesEl.innerHTML = '';
  if (!doc) { props(); summary(); return; }
  seen.disconnect();
  order.forEach((i, k) => {
    const p = pv[i], blk = document.createElement('div');
    blk.className = 'pblk'; blk.dataset.p = i;
    const nm = 'page ' + (k + 1);
    blk.innerHTML = insBtn(k) + `<div class="pframe"><div class="epage" data-p="${i}"><canvas></canvas><div class="layer" data-p="${i}"></div></div>`
      + `<span class="ptag">${k + 1} / ${order.length}</span><div class="ptools" role="toolbar" aria-label="Tools for ${nm}">${PB('rl', 'Turn ' + nm + ' left')}${PB('rr', 'Turn ' + nm + ' right')}<i></i>${PB('drag', 'Drag ' + nm + ' to a new place (or use the arrow keys)')}${PB('up', 'Move ' + nm + ' up')}${PB('down', 'Move ' + nm + ' down')}<i></i>${PB('zout', 'Zoom out')}${PB('zin', 'Zoom in')}<i></i>${PB('del', 'Delete ' + nm)}</div></div>`;
    pagesEl.append(blk);
    const el = blk.querySelector('.epage');
    p.el = el; p.frame = blk.querySelector('.pframe'); p.canvas = el.querySelector('canvas'); p.layer = el.querySelector('.layer'); p.done = 0;
    seen.observe(el);
  });
  pagesEl.insertAdjacentHTML('beforeend', `<div class="pend">${insBtn(order.length)}</div>`);
  layoutAll(); summary();
}
function layoutAll() {
  if (!doc || !order.length || !pv[order[0]].el) return;
  S = fitScale() * zoom;
  $('#zv').textContent = Math.round(zoom * 100) + '%';
  shown().forEach(p => {
    const sw = (p.xr || 0) % 180 ? p.h : p.w, sh = (p.xr || 0) % 180 ? p.w : p.h;
    p.frame.style.width = sw * S + 'px'; p.frame.style.height = sh * S + 'px';
    Object.assign(p.el.style, { width: p.w * S + 'px', height: p.h * S + 'px', left: (sw - p.w) * S / 2 + 'px', top: (sh - p.h) * S / 2 + 'px', transform: p.xr ? `rotate(${p.xr}deg)` : '' });
    if (p.vis) paintPage(p);
  });
  drawObjs(); drawFields(); drawTextHits();
}
const seen = new IntersectionObserver(es => es.forEach(e => {
  const p = pv[+e.target.dataset.p]; if (!p) return;
  p.vis = e.isIntersecting;
  if (p.vis) { paintPage(p); if (tool === 'edit') loadText(p); }
}), { rootMargin: '600px 0px' });
async function paintPage(p) {
  const want = S * Math.min(2, devicePixelRatio || 1);
  if (p.done === want || p.busy) return;
  if (p.blank) { p.canvas.width = Math.ceil(p.w * want); p.canvas.height = Math.ceil(p.h * want); const x = p.canvas.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, p.canvas.width, p.canvas.height); p.done = want; return; }
  p.busy = true;
  try {
    const vp = p.page.getViewport({ scale: want }), c = document.createElement('canvas');
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    await p.page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    p.canvas.width = c.width; p.canvas.height = c.height; p.canvas.getContext('2d').drawImage(c, 0, 0);
    p.done = want;
  } catch (e) { /* keep blank */ }
  p.busy = false;
  if (p.done !== S * Math.min(2, devicePixelRatio || 1)) paintPage(p);
}

/* ---------- objects on screen ---------- */
const STYLE_SHAPE = { highlight: 'hl', whiteout: 'wo', box: 'bx', redact: 'rd', ellipse: 'el', underline: 'ul', strike: 'st' };
function bbox(o) { const xs = o.pts.map(q => q[0]), ys = o.pts.map(q => q[1]); o.x = Math.min(...xs); o.y = Math.min(...ys); o.w = Math.max(...xs) - o.x; o.h = Math.max(...ys) - o.y; }
function arrowPath(o, ox, oy, k) {                      // line, plus a head for arrows; ox/oy shift, k scale (screen) or 1 (PDF)
  const [a, b] = o.pts, P = q => ((q[0] - ox) * k).toFixed(2) + ' ' + ((q[1] - oy) * k).toFixed(2);
  let d = `M${P(a)} L${P(b)}`;
  if (o.type === 'arrow') {
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), L = Math.max(8, o.lw * 4.5), s1 = [b[0] - L * Math.cos(ang - .45), b[1] - L * Math.sin(ang - .45)], s2 = [b[0] - L * Math.cos(ang + .45), b[1] - L * Math.sin(ang + .45)];
    d += ` M${P(s1)} L${P(b)} L${P(s2)}`;
  }
  return d;
}
function objHTML(o) {
  const st = `left:${o.x * S}px;top:${o.y * S}px;width:${o.w * S}px;height:${o.h * S}px`;
  const sel_ = o.id === sel ? ' sel' : '', handle = o.id === sel && o.type !== 'text' && o.type !== 'note' && !(o.pts && o.type !== 'draw') ? '<i class="rh" data-h="1"></i>' : '';
  if (o.type === 'text') {
    const bad = badChars(o);
    return `<div class="obj otext${sel_}${bad ? ' bad' : ''}" data-id="${o.id}" style="${st};font:${cssFont(o, o.size * S)};color:${o.color}"><div class="tx" spellcheck="false"${o.hs && !prevO(o) ? ` style="transform:scaleX(${o.hs});transform-origin:0 0;width:${100 / o.hs}%"` : ''}>${esc(o.text)}</div></div>`;
  }
  if (o.type === 'image' || o.type === 'sign') return `<div class="obj oimg${sel_}" data-id="${o.id}" style="${st}"><img src="${imgs.get(o.img).url}" alt="" draggable="false">${handle}</div>`;
  if (o.type === 'draw') {
    const d = o.pts.map((q, k) => (k ? 'L' : 'M') + ((q[0] - o.x) * S).toFixed(1) + ' ' + ((q[1] - o.y) * S).toFixed(1)).join('');
    return `<div class="obj odraw${sel_}" data-id="${o.id}" style="${st}"><svg width="${o.w * S}" height="${o.h * S}" style="overflow:visible"><path d="${d}" fill="none" stroke="${o.color}" stroke-width="${o.lw * S}" stroke-linecap="round" stroke-linejoin="round"/></svg></div>`;
  }
  if (o.type === 'line' || o.type === 'arrow') {
    const pad = 8 / S;
    const ends = o.id === sel ? o.pts.map((q, k) => `<i class="eh" data-h="e${k}" style="left:${(q[0] - o.x + pad) * S}px;top:${(q[1] - o.y + pad) * S}px"></i>`).join('') : '';
    return `<div class="obj odraw oline${sel_}" data-id="${o.id}" style="left:${(o.x - pad) * S}px;top:${(o.y - pad) * S}px;width:${(o.w + 2 * pad) * S}px;height:${(o.h + 2 * pad) * S}px"><svg width="100%" height="100%" style="overflow:visible"><path d="${arrowPath(o, o.x - pad, o.y - pad, S)}" fill="none" stroke="${o.color}" stroke-width="${o.lw * S}" stroke-linecap="round" stroke-linejoin="round"/></svg>${ends}</div>`;
  }
  if (o.type === 'shape') {
    const lw = Math.max(1, o.lw * S), sp = shapePath(o.kind, lw / 2, lw / 2, Math.max(1, o.w * S - lw), Math.max(1, o.h * S - lw));
    return `<div class="obj oshp${sel_}" data-id="${o.id}" style="${st}"><svg width="100%" height="100%" style="overflow:visible"><path d="${sp}" fill="${o.fillc || 'none'}" stroke="${o.color}" stroke-width="${lw}" stroke-linejoin="round"/></svg>${handle}</div>`;
  }
  if (o.type === 'link') return `<div class="obj olink${sel_}${o.url || o.to ? '' : ' bad'}" data-id="${o.id}" style="${st}" title="${esc(o.url || (o.to ? 'Go to page ' + o.to : 'Link: add a web address'))}">${handle}</div>`;
  if (o.type === 'field') return `<div class="obj ofld${sel_}" data-id="${o.id}" style="${st}"><span>${o.kind === 'check' ? '' : esc(o.kind === 'drop' ? (o.opts.split(',')[0] || '').trim() + ' \u25be' : o.name)}</span>${handle}</div>`;
  if (o.type === 'note') return `<div class="obj onote${sel_}" data-id="${o.id}" style="left:${o.x * S}px;top:${o.y * S}px" title="${esc(o.text)}"><svg viewBox="0 0 24 24"><path d="M4 4h16v12H9l-5 4z" fill="#ffc400" stroke="#0b1220" stroke-width="1.5" stroke-linejoin="round"/></svg></div>`;
  const fillC = o.fillc ? `;background:${o.fillc}` : '';
  const c = o.type === 'box' || o.type === 'ellipse' ? `border:${Math.max(1, o.lw * S)}px solid ${o.color}${fillC}` : o.type === 'underline' ? `border-bottom:${Math.max(1, o.lw * S)}px solid ${o.color}`
    : o.type === 'strike' ? `background:linear-gradient(${o.color},${o.color}) center/100% ${Math.max(1, o.lw * S)}px no-repeat` : o.type === 'highlight' || o.type === 'whiteout' ? `background:${o.color || '#ffffff'}` : o.type === 'redact' ? 'background:#000' : '';
  return `<div class="obj oshape ${STYLE_SHAPE[o.type]}${sel_}" data-id="${o.id}" style="${st};${c}">${handle}</div>`;
}
function drawObjs() {
  if (!doc) return;
  order.forEach(i => {
    const p = pv[i]; if (!p.layer) return;
    p.layer.querySelectorAll('.obj').forEach(e => e.remove());
    p.layer.insertAdjacentHTML('beforeend', objs.filter(o => o.p === i).map(objHTML).join(''));
  });
  if (editing) startEdit(editing, true);
}
function redrawOne(o) {
  const el = pv[o.p].layer.querySelector(`.obj[data-id="${o.id}"]`);
  if (!el) return drawObjs();
  el.outerHTML = objHTML(o);
}
const objOf = id => objs.find(o => o.id === id);

/* ---------- form fields on screen ---------- */
function fieldVal(f) {
  const n = f.a.fieldName;
  if (n in formVals) return formVals[n];
  if (f.a.checkBox) return !!f.a.fieldValue && f.a.fieldValue !== 'Off' && (!f.a.exportValue || f.a.fieldValue === f.a.exportValue);
  if (f.a.radioButton) return f.a.fieldValue;
  if (f.a.fieldType === 'Ch') return Array.isArray(f.a.fieldValue) ? f.a.fieldValue[0] || '' : f.a.fieldValue || '';
  return f.a.fieldValue || '';
}
function drawFields() {
  if (!doc) return;
  pv.forEach(p => p.layer && p.layer.querySelectorAll('.fld').forEach(e => e.remove()));
  fields.forEach((f, k) => {
    const a = f.a, st = `left:${f.x * S}px;top:${f.y * S}px;width:${f.w * S}px;height:${f.h * S}px;font-size:${Math.max(8, Math.min(f.h * S * .62, 16 * S))}px`;
    const v = fieldVal(f); let h;
    if (a.checkBox) h = `<input class="fld" type="checkbox" data-k="${k}" style="${st}"${v ? ' checked' : ''} aria-label="${esc(a.alternativeText || a.fieldName)}">`;
    else if (a.radioButton) h = `<input class="fld" type="radio" name="r_${esc(a.fieldName)}" data-k="${k}" style="${st}"${v === a.buttonValue ? ' checked' : ''} aria-label="${esc(a.alternativeText || a.fieldName)}">`;
    else if (a.fieldType === 'Ch') h = `<select class="fld" data-k="${k}" style="${st}" aria-label="${esc(a.alternativeText || a.fieldName)}"><option value=""></option>${(a.options || []).map(o => `<option value="${esc(o.exportValue)}"${o.exportValue === v || o.displayValue === v ? ' selected' : ''}>${esc(o.displayValue)}</option>`).join('')}</select>`;
    else if (a.multiLine) h = `<textarea class="fld" data-k="${k}" style="${st}" aria-label="${esc(a.alternativeText || a.fieldName)}"${a.maxLen ? ` maxlength="${a.maxLen}"` : ''}>${esc(v)}</textarea>`;
    else h = `<input class="fld" type="text" data-k="${k}" style="${st}" value="${esc(v)}" aria-label="${esc(a.alternativeText || a.fieldName)}"${a.maxLen ? ` maxlength="${a.maxLen}"` : ''}>`;
    pv[f.p].layer.insertAdjacentHTML('afterbegin', h);
  });
}
pagesEl.addEventListener('focusin', e => { if (e.target.classList.contains('fld') && !e.target._c) { e.target._c = 1; commit(); } });
pagesEl.addEventListener('focusout', e => { if (e.target.classList.contains('fld')) e.target._c = 0; });
pagesEl.addEventListener('input', e => {
  const t = e.target; if (!t.classList.contains('fld')) return;
  const f = fields[+t.dataset.k], a = f.a;
  if (a.checkBox) formVals[a.fieldName] = t.checked;
  else if (a.radioButton) formVals[a.fieldName] = a.buttonValue;
  else formVals[a.fieldName] = t.value;
  dirty = true; clearDone(); summary();
});
pagesEl.addEventListener('change', e => { if (e.target.classList.contains('fld')) e.target.dispatchEvent(new Event('input', { bubbles: true })); });

/* ---------- My details: fill empty, clearly matching text fields (kept on this device only) ---------- */
const myDlg = $('#myDlg');
if (myDlg) {
  const KEY = 'dilia-details', ins = [...myDlg.querySelectorAll('.myin')];
  const load_ = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } };
  const read = () => Object.fromEntries(ins.map(i => [i.dataset.my, i.value.trim()]).filter(x => x[1]));
  // Conservative on purpose: a missed field is better than a wrong value in someone's form.
  const RULES = [['email', /e-?mail/], ['phone', /phone|telephone|\btel\b|mobile|\bcell\b/], ['company', /company|organi[sz]ation|employer|business name/],
    ['first', /first\s*name|given\s*name|forename/], ['last', /last\s*name|surname|family\s*name/], ['zip', /\bzip|postal|post\s*code|postcode/], ['city', /\bcity\b|\btown\b/],
    ['state', /\bstate\b|province|region|emirate/], ['country', /\bcountry\b/], ['address', /address|\bstreet\b/], ['full', /^(full\s*)?name$|^your\s*name$|^applicant('s)?\s*name$|^name\s*of\s*applicant$/]];
  const BAD = /bank|account|father|mother|spouse|beneficiar|payee|holder|reference|file|user\s*name|username|password|signature|witness|guardian|parent|employer\s*address|web|url/;
  const kindOf = f => {
    const a = f.a, label = ((a.alternativeText || '') + ' ' + (a.fieldName || '')).toLowerCase().replace(/[_.\-\[\]\d]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (BAD.test(label) && !/e-?mail|phone/.test(label)) return null;
    const hit = RULES.find(r => r[1].test(label)); if (!hit) return null;
    if (hit[0] === 'address' && /e-?mail|web/.test(label)) return null;
    return hit[0];
  };
  const valueFor = (k, d) => k === 'full' ? [d.first, d.last].filter(Boolean).join(' ') : d[k] || '';
  $('#myBtn').addEventListener('click', () => { const d = load_(); ins.forEach(i => { i.value = d[i.dataset.my] || ''; }); myDlg.showModal(); });
  $('#myCancel').addEventListener('click', () => myDlg.close());
  $('#myForget').addEventListener('click', () => { try { localStorage.removeItem(KEY); } catch (e) { /* blocked */ } ins.forEach(i => { i.value = ''; }); toast('Your saved details were removed from this device.'); });
  $('#myFill').addEventListener('click', () => {
    const d = read(); myDlg.close();
    if ($('#myKeep').checked) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* blocked */ } }
    if (!doc || !fields.length) { toast('This PDF has no fillable fields.', true); return; }
    let n = 0; commit();
    document.querySelectorAll('.fld[type=text],textarea.fld').forEach(inp => {
      const f = fields[+inp.dataset.k]; if (!f || inp.value) return;
      const k = kindOf(f); if (!k || (inp.tagName === 'TEXTAREA' && k !== 'address')) return;
      const v = valueFor(k, d); if (!v || (f.a.maxLen && v.length > f.a.maxLen)) return;
      inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); n++;
    });
    toast(n ? `Filled ${plural(n, 'field')}. Check each one before you save.` : 'No empty field clearly matched your details.', !n);
  });
}

/* Font names lie (Chrome writes bold variable fonts as "Regular"), so also compare how heavy the printed text looks with a regular and a bold drawing of the same words */
function visualBold(p, t) {
  try {
    const c = p.canvas; if (!c || !c.width || !p.w) return false; const k = c.width / p.w, W = Math.round(t.w * k), H = Math.round(t.size * k * 1.05);
    if (W < 12 || H < 6 || W > 3000) return false;
    const x0 = Math.round(t.x * k), y0 = Math.round((t.base - t.size * .82) * k);
    const ink = (cv, real) => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, L = []; for (let i = 0; i < d.length; i += 4) L.push((d[i] + d[i + 1] + d[i + 2]) / 3);
      const bg = real ? [...L].sort((x, y) => x - y)[Math.floor(L.length * .9)] : 255; if (bg < 150) return 0; const cut = bg * .6; let n = 0; for (const v of L) if (v < cut) n++; return n; };    // dark text on a light or gradient background; light-on-dark text is left alone
    const src = document.createElement('canvas'); src.width = W; src.height = H; const sx = src.getContext('2d', { willReadFrequently: true }); sx.drawImage(c, x0, y0, W, H, 0, 0, W, H);
    const stack = t.fam === 'times' ? '"Times New Roman", Times, "Liberation Serif", serif' : t.fam === 'cour' ? '"Courier New", Courier, "Liberation Mono", monospace' : 'Arial, Helvetica, "Liberation Sans", sans-serif';
    const ref = wt => { const r = document.createElement('canvas'); r.width = W; r.height = H; const rx = r.getContext('2d', { willReadFrequently: true }); rx.fillStyle = '#fff'; rx.fillRect(0, 0, W, H); rx.fillStyle = '#000'; rx.textBaseline = 'alphabetic';
      rx.font = `${wt} ${Math.round(t.size * k)}px ${stack}`; const m = rx.measureText(t.str).width || 1; rx.setTransform(W / m, 0, 0, 1, 0, 0); rx.fillText(t.str, 0, Math.round(t.size * k * .82)); return ink(r); };
    const a = ink(src, true), n = ref(400), b = ref(700); if (!n || b / n < 1.12 || !a) return false;
    return Math.abs(a - b) < Math.abs(a - n);
  } catch (e) { return false; }
}
/* ---------- existing text, for Edit text ---------- */
async function loadText(p) {
  if (p.text) return;
  if (p.blank) { p.text = []; return; }
  p.text = [];
  for (let w = 0; w < 60 && !p.done; w++) await new Promise(r => setTimeout(r, 50));      // the page picture is needed to judge how heavy the text looks
  try {
    const tc = await p.page.getTextContent();
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const t = pdfjsLib.Util.transform(p.vp.transform, it.transform);
      const sk0 = Math.abs(t[3]) > 0 ? t[2] / Math.abs(t[3]) : 0;                     // slant of fake-italic text (Chrome slants fonts that have no italic)
      if (Math.abs(t[1]) > .01 || Math.abs(sk0) > .5 || t[0] <= 0) continue;            // only straight text (slanted a little is fine)
      const fh = Math.abs(t[3]) || Math.hypot(t[2], t[3]), sk = Math.abs(sk0) > .06 ? Math.round(sk0 * 1000) / 1000 : 0;
      const style = tc.styles[it.fontName] || {};
      let bold = false, ital = false, fn = '', ln = '';
      try { const fo = p.page.commonObjs.has(it.fontName) && p.page.commonObjs.get(it.fontName); if (fo) { fn = fo.name || ''; ln = fo.loadedName || ''; bold = /bold|black|heavy|semibold|demi/i.test(fn) || !!fo.bold; ital = /italic|oblique/i.test(fn) || !!fo.italic; } } catch (e) { /* unknown */ }
      const fam = /mono|courier|consolas/i.test(fn + style.fontFamily) ? 'cour' : (/times|serif|georgia|garamond|palatino|cambria|book/i.test(fn) || /serif/i.test(style.fontFamily)) && !/sans/i.test(fn + style.fontFamily) ? 'times' : 'helv';
      const tt = { str: plainSpaces(it.str), x: t[4], base: t[5], w: it.width * p.vp.scale, size: fh, fam, bold, ital: ital || sk > .1, fn, ln, sk };
      if (!tt.bold && p.canvas && p.canvas.width && visualBold(p, tt)) tt.bold = true;
      p.text.push(tt);
    }
  } catch (e) { /* no text */ }
  markUsed(p);
  drawTextHits();
}
function markUsed(p) { const pu = pendUsed[pv.indexOf(p)]; if (pu && p.text) pu.forEach(k => { if (p.text[k]) p.text[k].used = true; }); }
function drawTextHits() {
  pv.forEach((p, i) => {
    if (!p.layer) return;
    p.layer.querySelectorAll('.thit').forEach(e => e.remove());
    if (tool !== 'edit' || !p.text) return;
    p.layer.insertAdjacentHTML('afterbegin', p.text.map((t, k) => t.used ? '' :
      `<div class="thit" data-t="${k}" style="left:${t.x * S}px;top:${(t.base - t.size * .9) * S}px;width:${t.w * S}px;height:${t.size * 1.15 * S}px" title="Click to edit"></div>`).join(''));
  });
}
function editExisting(p, k) {
  const t = pv[p].text[k]; if (!t || t.used) return;
  commit();
  t.used = true;
  const pad = t.size * .08;
  const cl = sampleColors(p, t);
  const woId = 'o' + (++seq);
  objs.push({ id: woId, p, type: 'whiteout', x: t.x - pad, y: t.base - t.size * .92, w: t.w + pad * 2, h: t.size * 1.2, color: cl.bg });
  const o = { id: 'o' + (++seq), p, type: 'text', text: t.str, size: Math.round(t.size * 10) / 10, fam: t.fam, bold: t.bold, ital: t.ital, sk: t.sk || 0, color: cl.fg, x: t.x, y: t.base - t.size * FAM[t.fam].base };
  { const rf = runFontKey(doc.lib, p, t.str);
    if (rf) { o.of = { n: t.fn, l: t.ln, k: String(rf.key.decodeText()), alts: rf.altKeys }; o.useOrig = true; }
    else if (t.fn && t.ln && findOrig(doc.lib, p, t.fn, true)) { o.of = { n: t.fn, l: t.ln }; o.useOrig = true; } }
  if (/fontinfo/.test(location.search)) toast(`font ${t.fn} | loaded ${t.ln} | fam ${t.fam} bold ${t.bold} ital ${t.ital} slant ${t.sk} | of ${JSON.stringify(o.of || null)} | chars ${[...t.str].filter(c => !/[A-Za-z0-9]/.test(c)).map(c => 'U+' + c.codePointAt(0).toString(16).toUpperCase()).join(' ')}`, true);
  { const occOf = kk => { let c = 0; pv[p].text.forEach((u, j) => { if (j < kk && u.str.trim() === t.str.trim() && u.fn === t.fn) c++; }); return c; };
    const dups = []; pv[p].text.forEach((u, j) => { if (j !== k && !u.used && u.str === t.str && u.fn === t.fn && Math.abs(u.x - t.x) < 1.5 && Math.abs(u.base - t.base) < 1.5) { u.used = true; dups.push(occOf(j)); } });   // fake-bold PDFs (wkhtmltopdf) draw every line twice at the same spot: the copy goes with the line
    o.src = { str: t.str, fn: t.fn, occ: occOf(k), dups, total: pv[p].text.filter(u => u.str.trim() === t.str.trim() && u.fn === t.fn).length }; o.woId = woId; }
  { const f = metric[fontKey(o)]; try { const w0 = f.widthOfTextAtSize(t.str, o.size); const r = t.w / w0; if (w0 > 0 && r > .6 && r < 1.5 && Math.abs(1 - r) > .02) o.hs = Math.round(r * 1000) / 1000; } catch (e) { /* no fit */ } }
  Object.assign(o, textBox(o)); o.orig = { x: o.x, y: o.y, size: o.size, color: o.color, fam: o.fam, bold: o.bold, ital: o.ital }; objs.push(o);
  sel = o.id; drawObjs(); drawTextHits(); startEdit(o.id); props(); summary();
}

/* ---------- tools ---------- */
const STAY = ['highlight', 'box', 'whiteout', 'draw', 'edit'];
function setTool(t) {
  if (t === 'image') { $('#imgPick').click(); return; }
  if (t === 'sign') { openSign(); return; }
  stopPick();
  tool = t;
  document.querySelectorAll('.etool[data-t]').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === t));
  document.querySelectorAll('.emenu').forEach(m => { m.querySelector('.etool[data-m]').setAttribute('aria-pressed', !!m.querySelector(`.etool[data-t="${t}"]`)); m.classList.remove('open'); });
  ws.dataset.tool = t;
  if (t === 'edit') pv.forEach(p => { if (p.vis) loadText(p); });
  drawTextHits();
  if (!sel) props();
}
const TIPS = {
    select: 'Click something to select it. Drag to move. Double-click text to change it.',
    edit: 'Click any line of text in the PDF to change it.', text: 'Click on the page where the text should go.',
    highlight: 'Drag across what you want to highlight.', box: 'Drag to draw a box.', whiteout: 'Drag over anything you want to cover with white.',
    draw: 'Draw with your mouse, pen or finger.', note: 'Click where the note should go.',
    ellipse: 'Drag to draw an ellipse.', line: 'Drag from where the line starts to where it ends.', arrow: 'Drag from the tail to where the arrow points.',
    link: 'Drag over the area that should open a web page or jump to a page.', 'f-text': 'Drag to place a one-line text field.', 'f-area': 'Drag to place a text box for several lines.',
    'f-check': 'Click where the checkbox goes.', 'f-drop': 'Drag to place a dropdown list.',
    shape: 'Drag to draw the shape. Pick line and fill colours once it is selected.', underline: 'Drag across the words to underline.', strike: 'Drag across the words to strike out.',
    redact: 'Drag over what must disappear for good. Or search for a word above to mark every match.'
};
document.querySelectorAll('.etool[data-t]').forEach(b => b.addEventListener('click', () => { endEdit(); setTool(b.dataset.t); }));
document.querySelectorAll('.etool[data-m]').forEach(b => b.addEventListener('click', e => {
  e.stopPropagation(); const m = b.closest('.emenu'), open = !m.classList.contains('open'), r = b.getBoundingClientRect(), l = m.querySelector('.emlist');
  l.style.left = Math.max(8, Math.min(innerWidth - 180, r.left)) + 'px'; l.style.top = r.bottom + 4 + 'px';
  document.querySelectorAll('.emenu').forEach(x => x.classList.remove('open')); m.classList.toggle('open', open); b.setAttribute('aria-expanded', open);
  if (open) { const g = l.getBoundingClientRect(); l.style.left = parseFloat(l.style.left) + (Math.max(8, Math.min(innerWidth - 180, r.left)) - g.left) + 'px'; l.style.top = parseFloat(l.style.top) + (r.bottom + 4 - g.top) + 'px'; }   // the sticky bar's blur makes it the containing block of the fixed list: correct by the measured offset
}));
document.addEventListener('click', e => { if (!e.target.closest('.emenu')) document.querySelectorAll('.emenu.open').forEach(m => { m.classList.remove('open'); m.querySelector('[data-m]').setAttribute('aria-expanded', 'false'); }); });

function pagePoint(e, layer) {                         // pointer -> page point; the page element may be turned by its own rotation (xr)
  const p = pv[+layer.dataset.p], r = layer.getBoundingClientRect(), a = -(p.xr || 0) * Math.PI / 180;
  const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  return [(dx * Math.cos(a) - dy * Math.sin(a)) / S + p.w / 2, (dx * Math.sin(a) + dy * Math.cos(a)) / S + p.h / 2];
}
let drag = null;
const DEF = { highlight: { color: '#ffe500', w: 140, h: 16 }, box: { color: '#e5007d', w: 140, h: 80, lw: 2 }, ellipse: { color: '#e5007d', w: 140, h: 80, lw: 2 },
  underline: { color: '#009fe3', w: 140, h: 14, lw: 1.5 }, link: { color: '#1f7fc8', w: 160, h: 22 },
  'f-text': { w: 180, h: 24 }, 'f-area': { w: 220, h: 80 }, 'f-check': { w: 16, h: 16 }, 'f-drop': { w: 160, h: 24 }, shape: { color: '#e5007d', w: 120, h: 100, lw: 2 }, strike: { color: '#e5007d', w: 140, h: 14, lw: 1.5 }, whiteout: { color: '#ffffff', w: 140, h: 24 }, redact: { color: '#000000', w: 140, h: 20 } };

pagesEl.addEventListener('pointerdown', e => {
  if (!doc || e.button > 0) return;
  const layer = e.target.closest('.layer'); if (!layer) return;
  const p = +layer.dataset.p, [x, y] = pagePoint(e, layer);
  if (e.target.classList.contains('fld')) return;
  const hit = e.target.closest('.thit');
  if (hit && tool === 'edit') { e.preventDefault(); editExisting(p, +hit.dataset.t); setTool('select'); return; }
  const oel = e.target.closest('.obj');
  if (oel && (tool === 'select' || tool === 'edit' || tool === 'text')) {
    const o = objOf(oel.dataset.id);
    if (editing === o.id) return;                                      // typing inside text
    endEdit();
    const wasSel = sel === o.id;
    if (!wasSel) { sel = o.id; drawObjs(); props(); }
    const hh = e.target.dataset.h || '';
    drag = { kind: hh[0] === 'e' ? 'end' : hh ? 'resize' : 'move', end: +hh.slice(1), wasSel, o, x0: x, y0: y, ox: o.x, oy: o.y, ow: o.w, oh: o.h, moved: false, layer };
    layer.setPointerCapture(e.pointerId);
    e.preventDefault(); return;
  }
  endEdit();
  if (tool === 'select' || tool === 'edit') { if (sel) { sel = null; drawObjs(); props(); } return; }
  e.preventDefault();
  if (tool === 'text') {
    commit();
    const o = { id: 'o' + (++seq), p, type: 'text', text: '', size: 14, fam: 'helv', bold: false, color: lastCol.text || '#0b1220', x, y: y - 14 * .6 };
    Object.assign(o, textBox(o)); objs.push(o); sel = o.id; drawObjs(); startEdit(o.id); setTool('select'); props(); summary(); return;
  }
  if (tool === 'note') {
    commit();
    const o = { id: 'o' + (++seq), p, type: 'note', text: '', x: x - 10, y: y - 10, w: 20, h: 20 };
    objs.push(o); sel = o.id; drawObjs(); setTool('select'); props(); summary();
    setTimeout(() => $('#pNote') && $('#pNote').focus(), 30); return;
  }
  commit();
  if (tool === 'draw') {
    const o = { id: 'o' + (++seq), p, type: 'draw', pts: [[x, y]], color: lastDraw.color, lw: lastDraw.lw, x, y, w: 0, h: 0 };
    objs.push(o); drag = { kind: 'draw', o, layer }; layer.setPointerCapture(e.pointerId); drawObjs(); return;
  }
  if (tool === 'line' || tool === 'arrow') {
    const o = { id: 'o' + (++seq), p, type: tool, pts: [[x, y], [x, y]], color: lastLine.color, lw: lastLine.lw, x, y, w: 0, h: 0 };
    objs.push(o); drag = { kind: 'line', o, layer }; layer.setPointerCapture(e.pointerId); drawObjs(); return;
  }
  const ty = tool.startsWith('sh-') ? 'shape' : tool.startsWith('f-') ? 'field' : tool, d = DEF[tool.startsWith('f-') ? tool : ty], o = { id: 'o' + (++seq), p, type: ty, x, y, w: 0, h: 0, color: BOXY(ty) ? lastBox : lastCol[ty] || d.color, lw: d.lw || 0 };
  if (ty === 'shape') o.kind = tool.slice(3);
  if (ty === 'field') { o.kind = tool.slice(2); o.name = newFieldName(o.kind); if (o.kind === 'drop') o.opts = 'Option 1, Option 2'; }
  if (ty === 'link') { o.url = ''; o.to = 0; }
  if (ty === 'box' || ty === 'ellipse' || ty === 'shape') o.fillc = lastFill;
  objs.push(o); drag = { kind: 'rect', o, x0: x, y0: y, layer }; layer.setPointerCapture(e.pointerId); drawObjs();
});
pagesEl.addEventListener('pointermove', e => {
  if (!drag) return;
  const [x, y] = pagePoint(e, drag.layer), o = drag.o, P = pv[o.p];
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  if (drag.kind === 'move') {
    if (!drag.moved && Math.hypot(x - drag.x0, y - drag.y0) * S < 3) return;
    if (!drag.moved) { commit(); drag.moved = true; }
    const dx = x - drag.x0, dy = y - drag.y0;
    if (o.pts) { const nx = cl(drag.ox + dx, -o.w / 2, P.w - o.w / 2), ny = cl(drag.oy + dy, -o.h / 2, P.h - o.h / 2); o.pts = o.pts.map(q => [q[0] + nx - o.x, q[1] + ny - o.y]); o.x = nx; o.y = ny; }
    else { o.x = cl(drag.ox + dx, -o.w / 2, P.w - o.w / 2); o.y = cl(drag.oy + dy, -o.h / 2, P.h - o.h / 2); }
    const el = P.layer.querySelector(`.obj[data-id="${o.id}"]`); if (el) { el.style.left = o.x * S + 'px'; el.style.top = o.y * S + 'px'; }
  } else if (drag.kind === 'resize') {
    if (!drag.moved) { commit(); drag.moved = true; }
    let w = Math.max(8, drag.ow + x - drag.x0), h = Math.max(6, drag.oh + y - drag.y0);
    if (o.type === 'image' || o.type === 'sign') h = w * drag.oh / drag.ow;
    if (o.pts) { const k = w / drag.ow; o.pts = o.pts.map(q => [o.x + (q[0] - o.x) * k / (o.w / drag.ow), o.y + (q[1] - o.y) * k / (o.w / drag.ow)]); h = drag.oh * k; }
    o.w = w; o.h = h; redrawOne(o);
  } else if (drag.kind === 'rect') {
    o.x = Math.min(x, drag.x0); o.y = Math.min(y, drag.y0); o.w = Math.abs(x - drag.x0); o.h = Math.abs(y - drag.y0); redrawOne(o);
  } else if (drag.kind === 'end') {
    if (!drag.moved) { commit(); drag.moved = true; }
    o.pts[drag.end] = [cl(x, 0, P.w), cl(y, 0, P.h)]; bbox(o); redrawOne(o);
  } else if (drag.kind === 'line') {
    o.pts[1] = [x, y]; bbox(o); redrawOne(o);
  } else if (drag.kind === 'draw') {
    const last = o.pts[o.pts.length - 1];
    if (Math.hypot(x - last[0], y - last[1]) * S < 1.5) return;
    o.pts.push([x, y]);
    const xs = o.pts.map(q => q[0]), ys = o.pts.map(q => q[1]);
    o.x = Math.min(...xs); o.y = Math.min(...ys); o.w = Math.max(...xs) - o.x; o.h = Math.max(...ys) - o.y; redrawOne(o);
  }
});
function endDrag() {
  if (!drag) return;
  const o = drag.o;
  const DRAGONLY = ['shape', 'box', 'ellipse', 'whiteout', 'redact', 'highlight', 'underline', 'strike', 'link'];
  if (drag.kind === 'rect' && DRAGONLY.includes(o.type)) {
    if (o.w * S < 6 || o.h * S < 6) {                                  // a plain click draws nothing; only a drag makes the shape
      objs = objs.filter(x => x !== o); sel = null; drag = null; drawObjs(); props(); summary(); return;
    }
    sel = o.id; drag = null; setTool('select'); drawObjs(); props(); summary(); return;   // one shape per drag, then back to Select
  }
  if (drag.kind === 'rect' && (o.w * S < 6 && o.h * S < 6 || o.kind === 'check')) { const d = DEF[o.type === 'field' ? 'f-' + o.kind : o.type]; if (o.kind !== 'check' || o.w * S < 6) { o.w = d.w; o.h = d.h; o.y -= d.h / 2; } if (o.kind === 'check') o.h = o.w = Math.max(10, Math.min(40, Math.max(o.w, o.h))); }
  if (drag.kind === 'draw' && o.pts.length < 2) { o.pts.push([o.pts[0][0] + .5, o.pts[0][1] + .5]); o.w = o.h = .5; }
  if (drag.kind === 'line' && Math.hypot(o.pts[1][0] - o.pts[0][0], o.pts[1][1] - o.pts[0][1]) * S < 6) { o.pts[1] = [o.pts[0][0] + 120, o.pts[0][1]]; bbox(o); }
  if (drag.kind === 'rect' || drag.kind === 'draw' || drag.kind === 'line') { sel = o.id; }
  if (drag.kind === 'move' && !drag.moved && o.type === 'text' && drag.wasSel) startEdit(o.id);
  drag = null; drawObjs(); props(); summary();
}
pagesEl.addEventListener('pointerup', endDrag);
pagesEl.addEventListener('pointercancel', endDrag);
pagesEl.addEventListener('dblclick', e => { const el = e.target.closest('.obj.otext'); if (el) startEdit(el.dataset.id); });

/* ---------- typing text ---------- */
function startEdit(id, again) {
  const o = objOf(id); if (!o || o.type !== 'text') return;
  const el = pv[o.p].layer.querySelector(`.obj[data-id="${id}"] .tx`); if (!el) return;
  if (!again) commit();
  editing = id; el.contentEditable = 'plaintext-only';
  if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
  el.closest('.obj').classList.add('editing');
  el.focus();
  const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
}
function endEdit() {
  if (!editing) return;
  const o = objOf(editing); editing = null;
  if (o && !o.text.trim()) { objs = objs.filter(x => x !== o); if (sel === o.id) sel = null; }
  drawObjs(); props(); summary();
}
pagesEl.addEventListener('input', e => {
  const tx = e.target.closest('.tx'); if (!tx) return;
  const o = objOf(tx.closest('.obj').dataset.id);
  o.text = tx.innerText.replace(/\r/g, '').replace(/\n$/, '');
  Object.assign(o, textBox(o));
  const el = tx.closest('.obj'); el.style.width = o.w * S + 'px'; el.style.height = o.h * S + 'px';
  el.classList.toggle('bad', !!badChars(o)); props(true); summary();
});
pagesEl.addEventListener('keydown', e => { if (e.target.closest('.tx') && e.key === 'Escape') { e.preventDefault(); endEdit(); } });

/* ---------- keyboard ---------- */
addEventListener('keydown', e => {
  if (!doc) return;
  const typing = e.target.closest && (e.target.closest('.tx') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName));
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); return; }
  if (typing || !sel) return;
  const o = objOf(sel); if (!o) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
  const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (mv) { e.preventDefault(); commit(); const k = e.shiftKey ? 10 : 1; o.x += mv[0] * k; o.y += mv[1] * k; if (o.pts) o.pts = o.pts.map(q => [q[0] + mv[0] * k, q[1] + mv[1] * k]); redrawOne(o); }
  if (e.key === 'Escape') { sel = null; drawObjs(); props(); }
});
function remove() { const o = objOf(sel); if (!o) return; commit(); objs = objs.filter(x => x !== o); sel = null; drawObjs(); props(); summary(); }
function duplicate() {
  const o = objOf(sel); if (!o) return; commit();
  const c = JSON.parse(JSON.stringify(o)); c.id = 'o' + (++seq); c.x += 12; c.y += 12; if (c.pts) c.pts = c.pts.map(q => [q[0] + 12, q[1] + 12]);
  objs.push(c); sel = c.id; drawObjs(); props(); summary();
}

/* ---------- properties of the selected item ---------- */
const COLS = ['#0b1220', '#ffffff', '#e5007d', '#009fe3', '#00a88f', '#ff5a36', '#7a5cff'];
const HCOLS = ['#ffe500', '#8ef0a8', '#7fd6ff', '#ffb3d9'];
let lastFill = null, lastBox = '#e5007d', lastDraw = { color: '#0b1220', lw: 2 }, lastLine = { color: '#e5007d', lw: 2 };
const lastCol = {};                      // last colour chosen for text, highlight, underline, strikeout and white-out
const WCOLS = ['#ffffff', '#0b1220'];
const BOXY = t => t === 'box' || t === 'ellipse' || t === 'shape';
const PICK_D = 'M14 5l5 5M16.5 2.8a2.4 2.4 0 0 1 4.7 1.2c0 .7-.3 1.3-.8 1.8L18 8.2 15.8 6zM13 7l-8.5 8.5L3 21l5.5-1.5L17 11';
const dropper = (key, label) => `<button type="button" class="pdrop" data-pick="${key}" aria-pressed="${picking === key}" title="${label}" aria-label="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PICK_D}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
function pending() {                     // nothing selected but a drawing tool is on: its colours can be chosen before drawing
  const t = tool.startsWith('sh-') ? 'shape' : tool;
  if (BOXY(t)) return { pending: true, type: t, color: lastBox, fillc: lastFill };
  if (t === 'line' || t === 'arrow') return { pending: true, type: t, color: lastLine.color };
  if (t === 'draw') return { pending: true, type: t, color: lastDraw.color };
  if (['highlight', 'underline', 'strike', 'whiteout', 'text'].includes(t)) return { pending: true, type: t, color: lastCol[t] || (t === 'text' ? '#0b1220' : DEF[t].color) };
  return null;
}
function colorsFor(o) {
  const line = sw(COLS, o.color) + dropper('color', BOXY(o.type) ? 'Pick line colour from the page' : 'Pick colour from the page');
  if (BOXY(o.type)) return '<span class="pcl">Line</span>' + line + (o.pending ? '' : '|LW|') + swf(o.fillc);
  if (o.type === 'highlight') return sw(HCOLS, o.color) + dropper('color', 'Pick colour from the page');
  if (o.type === 'whiteout') return sw(WCOLS, o.color) + dropper('color', 'Pick colour from the page');
  return line;
}
function setColor(o, key, v) {           // key: 'color' or 'fill'; applies to the selected item and becomes the default for the next one
  if (!o.pending) commit();
  if (key === 'fill') { o.fillc = v || null; lastFill = o.fillc; }
  else {
    o.color = v;
    if (BOXY(o.type)) lastBox = v; else if (o.type === 'draw') lastDraw.color = v; else if (o.type === 'line' || o.type === 'arrow') lastLine.color = v; else lastCol[o.type] = v;
  }
  if (!o.pending) { redrawOne(o); summary(); }
  props();
}
function sw(list, cur) { return `<span class="pc">${list.map(c => `<button type="button" class="pcol${c.toLowerCase() === (cur || '').toLowerCase() ? ' on' : ''}" data-col="${c}" style="--k:${c}" aria-label="Colour ${c}"></button>`).join('')}<input type="color" data-col="custom" value="${cur && cur.length === 7 ? cur : '#000000'}" aria-label="Other colour"></span>`; }
const FCOLS = ['#ffffff', '#ffe500', '#8ef0a8', '#7fd6ff', '#ffb3d9', '#0b1220', '#e5007d', '#009fe3'];
function swf(cur) { return `<span class="pc pfc"><span class="pcl">Fill</span><button type="button" class="pfill pnone${cur ? '' : ' on'}" data-fill="" aria-label="No fill" title="No fill"></button>${FCOLS.map(c => `<button type="button" class="pfill${c === cur ? ' on' : ''}" data-fill="${c}" style="--k:${c}" aria-label="Fill ${c}"></button>`).join('')}<input type="color" data-fillc="1" value="${cur || '#ffffff'}" aria-label="Other fill colour">${dropper('fill', 'Pick fill colour from the page')}</span>`; }
function props(soft) {
  const o = sel && objOf(sel);
  propsEl.classList.toggle('on', !!o);
  if (!o) { const n = pending(); propsEl.innerHTML = `<span class="ptip">${esc(TIPS[tool] || '')}</span>` + (n ? colorsFor(n) : ''); return; }
  if (soft && o.type === 'text') { const b = badChars(o), wo = warnOrig(o); const w = $('#pWarn'); if (w) { w.hidden = !(b || wo); w.textContent = b ? `Not supported: ${b}` : wo; } return; }
  const label = { text: 'Text', image: 'Image', sign: 'Signature', highlight: 'Highlight', box: 'Rectangle', ellipse: 'Ellipse', shape: 'Shape', link: 'Link', field: 'Form field', line: 'Line', arrow: 'Arrow', underline: 'Underline', strike: 'Strikeout', whiteout: 'White-out', redact: 'Redaction', draw: 'Drawing', note: 'Note' }[o.type];
  let h = `<b class="pt">${label}</b>`;
  if (o.type === 'text') {
    const b = badChars(o);
    const uo = useO(o), sl = (v) => !uo && o.fam === v ? ' selected' : '';
    h += `<select class="dd sm" id="pFam" aria-label="Font">${o.of ? `<option value="orig"${uo ? ' selected' : ''}>Original font</option>` : ''}<option value="helv"${sl('helv')}>Sans</option><option value="times"${sl('times')}>Serif</option><option value="cour"${sl('cour')}>Mono</option></select>
      <span class="name sz"><input id="pSize" type="number" min="4" max="200" step="1" value="${Math.round(o.size)}" aria-label="Size"><em>pt</em></span>
      ${uo ? '' : `<button type="button" class="pbtn${o.bold ? ' on' : ''}" id="pBold" aria-pressed="${!!o.bold}"><b>B</b></button><button type="button" class="pbtn${o.ital ? ' on' : ''}" id="pItal" aria-pressed="${!!o.ital}"><i>I</i></button>`}${colorsFor(o)}
      <span class="pwarn" id="pWarn"${b || warnOrig(o) ? '' : ' hidden'}>${esc(b ? 'Not supported: ' + b : warnOrig(o))}</span>`;
  } else if (BOXY(o.type)) h += colorsFor(o).replace('|LW|', `<select class="dd sm" id="pLw" aria-label="Line"><option value="1"${o.lw == 1 ? ' selected' : ''}>Thin</option><option value="2"${o.lw == 2 ? ' selected' : ''}>Medium</option><option value="4"${o.lw == 4 ? ' selected' : ''}>Thick</option></select>`);
  else if (o.type === 'line' || o.type === 'arrow' || o.type === 'draw') h += colorsFor(o) + `<select class="dd sm" id="pLw" aria-label="Line"><option value="1"${o.lw == 1 ? ' selected' : ''}>Thin</option><option value="2"${o.lw == 2 ? ' selected' : ''}>Medium</option><option value="4"${o.lw == 4 ? ' selected' : ''}>Thick</option></select>`;
  else if (o.type === 'highlight' || o.type === 'underline' || o.type === 'strike' || o.type === 'whiteout') h += colorsFor(o);
  else if (o.type === 'link') h += `<select class="dd sm" id="pLto" aria-label="Link goes to"><option value="0"${o.to ? '' : ' selected'}>Web address</option>${order.map((_, k) => `<option value="${k + 1}"${o.to === k + 1 ? ' selected' : ''}>Page ${k + 1}</option>`).join('')}</select>`
      + (o.to ? '' : `<span class="name grow"><input id="pUrl" type="url" maxlength="500" placeholder="https://example.com" value="${esc(o.url)}" spellcheck="false"></span>`);
  else if (o.type === 'field') h += `<span class="pcl">${{ text: 'Text field', area: 'Text box', check: 'Checkbox', drop: 'Dropdown' }[o.kind]}</span><span class="name"><input id="pFname" type="text" maxlength="60" value="${esc(o.name)}" aria-label="Field name" spellcheck="false"></span>`
      + (o.kind === 'drop' ? `<span class="name grow"><input id="pOpts" type="text" maxlength="500" value="${esc(o.opts)}" aria-label="Choices, separated by commas"></span>` : '');
  else if (o.type === 'note') h += `<span class="name grow"><input id="pNote" type="text" maxlength="500" placeholder="Type your note" value="${esc(o.text)}"></span>`;
  h += `<span class="pgap"></span>${o.type !== 'note' ? '<button type="button" class="pbtn" id="pDup">Duplicate</button>' : ''}<button type="button" class="pbtn del" id="pDel">Delete</button>`;
  propsEl.innerHTML = h;
}
propsEl.addEventListener('click', e => {
  const o = objOf(sel) || pending(); if (!o) return;
  const d = e.target.closest('.pdrop');
  if (d) { if (picking === d.dataset.pick) stopPick(); else startPick(d.dataset.pick); return; }
  const c = e.target.closest('.pcol'); if (c) { stopPick(); setColor(o, 'color', c.dataset.col); return; }
  const fb = e.target.closest('.pfill'); if (fb) { stopPick(); setColor(o, 'fill', fb.dataset.fill); return; }
  if (o.pending) return;
  if (e.target.closest('#pItal')) { commit(); o.ital = !o.ital; Object.assign(o, textBox(o)); redrawOne(o); props(); summary(); }
  if (e.target.closest('#pBold')) { commit(); o.bold = !o.bold; Object.assign(o, textBox(o)); redrawOne(o); props(); summary(); }
  if (e.target.closest('#pDel')) remove();
  if (e.target.closest('#pDup')) duplicate();
});
propsEl.addEventListener('change', e => {
  const o = objOf(sel) || pending(); if (!o) return;
  const t = e.target;
  if (t.type === 'color') { setColor(o, t.dataset.fillc ? 'fill' : 'color', t.value); return; }
  if (o.pending) return;
  if (t.id === 'pFam') { commit(); if (t.value === 'orig') o.useOrig = true; else { o.useOrig = false; o.fam = t.value; o.hs = 1; } Object.assign(o, textBox(o)); }
  if (t.id === 'pSize') { const v = Math.max(4, Math.min(200, +t.value || o.size)); commit(); o.size = v; Object.assign(o, textBox(o)); }
  if (t.id === 'pLw') { commit(); o.lw = +t.value; if (o.type === 'draw') lastDraw.lw = o.lw; if (o.type === 'line' || o.type === 'arrow') { lastLine.lw = o.lw; bbox(o); } }
  redrawOne(o); props(); summary();
});
propsEl.addEventListener('input', e => {
  const o = objOf(sel), id = e.target.id; if (!o || !['pNote', 'pUrl', 'pFname', 'pOpts'].includes(id)) return;
  if (!e.target._c) { commit(); e.target._c = 1; }
  if (id === 'pNote') o.text = e.target.value;
  if (id === 'pUrl') o.url = e.target.value.trim();
  if (id === 'pFname') o.name = e.target.value.replace(/\./g, '_').slice(0, 60);
  if (id === 'pOpts') o.opts = e.target.value;
  if (id !== 'pNote') redrawOne(o);
  summary();
});
propsEl.addEventListener('change', e => { const o = objOf(sel); if (o && e.target.id === 'pLto') { commit(); o.to = +e.target.value; redrawOne(o); props(); summary(); } });
function newFieldName(k) {
  const base = { text: 'Text', area: 'TextBox', check: 'Check', drop: 'Dropdown' }[k], used = new Set([...fields.map(f => f.a.fieldName), ...objs.filter(o => o.type === 'field').map(o => o.name)]);
  let n = 1; while (used.has(base + n)) n++; return base + n;
}
const okUrl = u => /^(https?:\/\/[^\s]+\.[^\s]+|mailto:[^\s@]+@[^\s@]+)$/i.test(u);

/* ---------- eyedropper: take the exact colour of any spot on a page (own code: iPhone Safari has no built-in picker) ---------- */
let picking = null, loupe = null, pickAt = null, pickTimer = 0;
function startPick(key) {
  endEdit(); picking = key; ws.classList.add('picking');
  propsEl.querySelectorAll('.pdrop').forEach(b => b.setAttribute('aria-pressed', b.dataset.pick === key));
  toast('Touch the page and slide to the colour you want, then let go.');
}
function stopPick() {
  if (!picking) return;
  picking = null; pickAt = null; clearInterval(pickTimer); ws.classList.remove('picking');
  if (loupe) { loupe.remove(); loupe = null; }
  propsEl.querySelectorAll('.pdrop').forEach(b => b.setAttribute('aria-pressed', 'false'));
}
function pixelAt(cx, cy) {                // the page pixel under a screen position, or null outside the pages
  const el = document.elementFromPoint(cx, cy), page = el && el.closest('.epage'); if (!page || !pagesEl.contains(page)) return null;
  const layer = page.querySelector('.layer'), p = pv[+layer.dataset.p], c = p.canvas; if (!c.width || !p.done) return null;
  const [x, y] = pagePoint({ clientX: cx, clientY: cy }, layer), k = c.width / p.w;
  const px = Math.max(0, Math.min(c.width - 1, Math.floor(x * k))), py = Math.max(0, Math.min(c.height - 1, Math.floor(y * k)));
  const d = c.getContext('2d').getImageData(px, py, 1, 1).data;
  return { c, px, py, hex: '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('') };
}
function showLoupe(cx, cy) {
  const q = pixelAt(cx, cy);
  if (!q) { if (loupe) loupe.hidden = true; return null; }
  if (!loupe) { loupe = document.createElement('div'); loupe.className = 'loupe'; loupe.innerHTML = '<canvas width="110" height="110"></canvas><b></b>'; document.body.append(loupe); }
  loupe.hidden = false;
  const x = loupe.firstChild.getContext('2d'); x.imageSmoothingEnabled = false; x.fillStyle = '#fff'; x.fillRect(0, 0, 110, 110);
  x.drawImage(q.c, q.px - 5, q.py - 5, 11, 11, 0, 0, 110, 110);
  x.lineWidth = 2; x.strokeStyle = '#fff'; x.strokeRect(49, 49, 12, 12); x.lineWidth = 1; x.strokeStyle = '#000'; x.strokeRect(50, 50, 10, 10);
  loupe.style.borderColor = q.hex; loupe.lastChild.textContent = q.hex.toUpperCase();
  const top = cy - 170; loupe.style.left = Math.max(4, Math.min(innerWidth - 126, cx - 61)) + 'px'; loupe.style.top = (top < 4 ? cy + 50 : top) + 'px';
  return q;
}
pagesEl.addEventListener('pointerdown', e => {
  if (!picking || e.button > 0 || !e.target.closest('.layer')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  pickAt = { x: e.clientX, y: e.clientY, id: e.pointerId };
  showLoupe(pickAt.x, pickAt.y);
  clearInterval(pickTimer);
  const y0 = e.clientY;
  pickTimer = setInterval(() => {          // a finger held near the top or bottom edge scrolls, so any spot can be reached
    if (!pickAt || Math.abs(pickAt.y - y0) < 12) return;
    const v = pickAt.y < 90 ? -12 : pickAt.y > innerHeight - 70 ? 12 : 0;
    if (v) { window.scrollBy({ top: v, behavior: 'instant' }); showLoupe(pickAt.x, pickAt.y); }
  }, 30);
}, true);
document.addEventListener('pointermove', e => {
  if (!picking || (pickAt ? e.pointerId !== pickAt.id : e.pointerType !== 'mouse')) return;
  if (pickAt) { pickAt.x = e.clientX; pickAt.y = e.clientY; }
  showLoupe(e.clientX, e.clientY);
});
document.addEventListener('pointerup', e => {
  if (!picking || !pickAt || e.pointerId !== pickAt.id) return;
  const q = pixelAt(e.clientX, e.clientY), key = picking;
  stopPick();
  const o = objOf(sel) || pending();
  if (q && o) { setColor(o, key, q.hex); toast(`Colour ${q.hex.toUpperCase()} applied.`); }
});
document.addEventListener('pointercancel', () => { if (picking) { pickAt = null; clearInterval(pickTimer); if (loupe) loupe.hidden = true; } });
document.addEventListener('keydown', e => { if (picking && e.key === 'Escape') { e.stopImmediatePropagation(); stopPick(); } }, true);

/* ---------- images ---------- */
function curPage() {
  const mid = innerHeight / 2; let best = 0, bd = 1e9;
  order.forEach(i => { const p = pv[i], r = p.el.getBoundingClientRect(), d = r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid)); if (d < bd) { bd = d; best = i; } });
  return best;
}
async function toImg(blobOrFile, keepAlpha) {
  const bmp = await createImageBitmap(blobOrFile);
  const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const x = c.getContext('2d'); if (!keepAlpha) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
  x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close && bmp.close();
  const blob = await new Promise(r => c.toBlob(r, keepAlpha ? 'image/png' : 'image/jpeg', .92));
  const id = 'i' + (++seq), w = c.width, h = c.height; c.width = c.height = 0;
  imgs.set(id, { url: URL.createObjectURL(blob), bytes: new Uint8Array(await blob.arrayBuffer()), kind: keepAlpha ? 'png' : 'jpg', w, h });
  return id;
}
function place(type, id, width) {
  const p = curPage(), P = pv[p], im = imgs.get(id);
  const w = Math.min(width, P.w * .8), h = w * im.h / im.w;
  const r = P.el.getBoundingClientRect(), cy = Math.max(h / 2 + 10, Math.min(P.h - h / 2 - 10, (innerHeight / 2 - r.top) / S));
  commit();
  const o = { id: 'o' + (++seq), p, type, img: id, x: (P.w - w) / 2, y: cy - h / 2, w, h };
  objs.push(o); sel = o.id; setTool('select'); drawObjs(); props(); summary();
}
async function addImageFile(f, pasted) {
  if (!f || !doc) return;
  if (!/^image\//.test(f.type) || /hei[cf]/i.test(f.type)) { toast('Choose a JPG, PNG, WebP or GIF image.', true); return; }
  try { const id = await toImg(f, /png|webp|gif|avif/i.test(f.type)); const im = imgs.get(id); place('image', id, pasted ? Math.min(im.w * .75, pv[curPage()].w * .6) : Math.min(im.w * .75, 260)); }
  catch (e) { toast(`${f.name || 'The picture'} could not be read.`, true); }
}
$('#imgPick').addEventListener('change', async () => { const f = $('#imgPick').files[0]; $('#imgPick').value = ''; await addImageFile(f, false); });
/* Ctrl+V (or Cmd+V) with a screenshot or copied picture: it lands on the page you are looking at, selected, ready to move and resize.
   Typing fields keep their normal paste. */
document.addEventListener('paste', e => {
  if (!doc || e.defaultPrevented) return;
  const t = e.target; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
  if (document.querySelector('dialog[open]')) return;
  const it = [...((e.clipboardData && e.clipboardData.items) || [])].find(i => i.kind === 'file' && /^image\//.test(i.type)); if (!it) return;
  const f = it.getAsFile(); if (!f) return;
  e.preventDefault(); addImageFile(f, true);
});

/* ---------- signature ---------- */
const dlg = $('#signDlg'), pad = $('#signPad'), padX = pad.getContext('2d');
let sigMode = 'draw', sigInk = '#0b1220', sigLast = null, sigUp = null, padDirty = false;
function openSign() {
  if (!doc) return;
  if (sigLast) { $('#sigReuse').hidden = false; $('#sigPrev').src = imgs.get(sigLast).url; } else $('#sigReuse').hidden = true;
  dlg.showModal(); sigTab(sigMode); clearPad();
}
function sigTab(m) {
  sigMode = m;
  dlg.querySelectorAll('[data-sm]').forEach(b => b.setAttribute('aria-selected', b.dataset.sm === m));
  dlg.querySelectorAll('[data-pane]').forEach(p => p.hidden = p.dataset.pane !== m);
  if (m === 'type') setTimeout(() => $('#sigName').focus(), 20);
  if (m === 'draw') sizePad();
  sigOk();
}
function sizePad() { const r = pad.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); if (!r.width) return; pad.width = r.width * d; pad.height = r.height * d; padX.setTransform(d, 0, 0, d, 0, 0); clearPad(); }
function clearPad() { padX.clearRect(0, 0, pad.width, pad.height); padDirty = false; sigOk(); }
function sigOk() { $('#sigAdd').disabled = sigMode === 'draw' ? !padDirty : sigMode === 'type' ? !$('#sigName').value.trim() : !sigUp; }
dlg.querySelectorAll('[data-sm]').forEach(b => b.addEventListener('click', () => sigTab(b.dataset.sm)));
dlg.querySelectorAll('[data-ink]').forEach(b => b.addEventListener('click', () => { sigInk = b.dataset.ink; dlg.querySelectorAll('[data-ink]').forEach(x => x.classList.toggle('on', x === b)); $('#sigName').style.color = sigInk; }));
let pen = null;
pad.addEventListener('pointerdown', e => { pad.setPointerCapture(e.pointerId); const r = pad.getBoundingClientRect(); pen = [e.clientX - r.left, e.clientY - r.top]; padX.fillStyle = sigInk; padX.beginPath(); padX.arc(pen[0], pen[1], 1.3, 0, 7); padX.fill(); padDirty = true; sigOk(); });
pad.addEventListener('pointermove', e => {
  if (!pen) return; const r = pad.getBoundingClientRect(), q = [e.clientX - r.left, e.clientY - r.top];
  padX.strokeStyle = sigInk; padX.lineWidth = 2.6; padX.lineCap = 'round'; padX.lineJoin = 'round';
  padX.beginPath(); padX.moveTo(pen[0], pen[1]); padX.lineTo(q[0], q[1]); padX.stroke(); pen = q;
});
pad.addEventListener('pointerup', () => { pen = null; });
$('#sigClear').addEventListener('click', clearPad);
$('#sigName').addEventListener('input', sigOk);
$('#sigFile').addEventListener('change', () => { sigUp = $('#sigFile').files[0] || null; $('#sigFileName').textContent = sigUp ? sigUp.name : 'No image chosen'; sigOk(); });
$('#sigCancel').addEventListener('click', () => dlg.close());
$('#sigUseLast').addEventListener('click', () => { dlg.close(); place('sign', sigLast, 180); });
function trimmed(c) {                          // crop transparent edges
  const x = c.getContext('2d'), { width: w, height: h } = c, d = x.getImageData(0, 0, w, h).data;
  let t = h, l = w, b = 0, r = 0;
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) if (d[(y * w + i) * 4 + 3] > 8) { if (y < t) t = y; if (y > b) b = y; if (i < l) l = i; if (i > r) r = i; }
  if (b < t) return null;
  const o = document.createElement('canvas'), m = 4; o.width = r - l + 1 + m * 2; o.height = b - t + 1 + m * 2;
  o.getContext('2d').drawImage(c, l, t, r - l + 1, b - t + 1, m, m, r - l + 1, b - t + 1); return o;
}
$('#sigAdd').addEventListener('click', async () => {
  let c;
  if (sigMode === 'draw') c = trimmed(pad);
  else if (sigMode === 'type') {
    await document.fonts.load('600 80px "Dancing Script"');
    const t = $('#sigName').value.trim(), cv = document.createElement('canvas'), x = cv.getContext('2d');
    x.font = '600 96px "Dancing Script", cursive'; cv.width = Math.ceil(x.measureText(t).width) + 40; cv.height = 150;
    x.font = '600 96px "Dancing Script", cursive'; x.fillStyle = sigInk; x.textBaseline = 'middle'; x.fillText(t, 20, 78);
    c = trimmed(cv);
  } else {
    try { const id = await toImg(sigUp, true); sigLast = id; dlg.close(); place('sign', id, 180); } catch (e) { toast('That image could not be read.', true); }
    return;
  }
  if (!c) return;
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  const id = 'i' + (++seq);
  imgs.set(id, { url: URL.createObjectURL(blob), bytes: new Uint8Array(await blob.arrayBuffer()), kind: 'png', w: c.width, h: c.height });
  sigLast = id; dlg.close(); place('sign', id, 180);
});

/* ---------- find text and mark it for redaction ---------- */
const rq = $('#redq');
if (rq) {
  const cx = document.createElement('canvas').getContext('2d');
  const run_ = async () => {
    const q = rq.value.trim(), out = $('#rres'); if (!doc || !q) { out.textContent = doc ? 'Type a word, number or phrase first.' : ''; return; }
    out.textContent = 'Searching...';
    const found = []; let anyText = false;
    for (let i = 0; i < pv.length; i++) {
      pv[i].text = null; await loadText(pv[i]);
      for (const t of pv[i].text || []) {
        anyText = true;
        const hay = t.str.toLowerCase(), nd = q.toLowerCase(); let k = hay.indexOf(nd);
        while (k !== -1) {
          cx.font = `${t.size}px ${t.ln ? "'" + t.ln + "', " : ''}${FAM[t.fam].css}`;
          const all = cx.measureText(t.str).width || 1, a = cx.measureText(t.str.slice(0, k)).width, b = cx.measureText(t.str.slice(0, k + nd.length)).width;
          const pad = t.size * .14;
          let x0 = t.x + t.w * a / all - pad, x1 = t.x + t.w * b / all + pad;
          if (k === 0) x0 = Math.min(x0, t.x - pad * .5); if (k + nd.length >= t.str.length) x1 = Math.max(x1, t.x + t.w + pad * .5);
          found.push({ p: i, x: x0, y: t.base - t.size * .95, w: x1 - x0, h: t.size * 1.25 });
          k = hay.indexOf(nd, k + nd.length);
        }
      }
    }
    if (!found.length) { out.textContent = anyText ? 'No matches. The word may be split across lines, or in a scanned image: draw boxes by hand.' : 'This PDF has no text to search. It looks like a scan: draw boxes by hand.'; return; }
    commit();
    for (const f of found) objs.push({ id: 'o' + (++seq), type: 'redact', ...f });
    drawObjs(); summary();
    out.textContent = `Marked ${plural(found.length, 'match')} on ${plural(new Set(found.map(f => f.p + 1)).size, 'page')}. Check each black box.`;
  };
  $('#rgo').addEventListener('click', run_);
  rq.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); run_(); } });
}

/* ---------- toolbar extras ---------- */
$('#undo').addEventListener('click', undo);
$('#redo').addEventListener('click', redo);
$('#zin').addEventListener('click', () => { zoom = Math.min(3, +(zoom + .25).toFixed(2)); layoutAll(); });
$('#zout').addEventListener('click', () => { zoom = Math.max(.5, +(zoom - .25).toFixed(2)); layoutAll(); });
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(layoutAll, 150); });

/* ---------- summary ---------- */
function summary() {
  const live = new Set(order), n = objs.filter(o => live.has(o.p)).length, fc = Object.keys(formVals).length, bad = objs.some(o => live.has(o.p) && o.type === 'text' && badChars(o));
  const fnames = objs.filter(o => o.type === 'field' && live.has(o.p)).map(o => o.name), taken = new Set(fields.map(f => f.a.fieldName));
  const badLink = objs.some(o => o.type === 'link' && live.has(o.p) && (o.to ? o.to > order.length : !okUrl(o.url)));
  const badField = fnames.some((nm, k) => !nm || taken.has(nm) || fnames.indexOf(nm) !== k) || objs.some(o => o.type === 'field' && o.kind === 'drop' && !o.opts.split(',').some(x => x.trim()));
  const pc = doc ? (doc.count - order.filter(i => i < doc.count).length) + order.filter(i => i >= doc.count).length + order.filter(i => pv[i].xr).length + (order.some((v, k) => k && v < doc.count && order[k - 1] < doc.count && v < order[k - 1]) ? 1 : 0) : 0;
  $('#s1').textContent = doc ? order.length : 0;
  $('#s2').textContent = n + pc;
  $('#s3').textContent = fc;
  $('#undo').disabled = !hist.length; $('#redo').disabled = !fut.length;
  go.disabled = busy || !doc || (!n && !fc && !pc) || bad || badLink || badField;
  note.textContent = !doc ? 'Add a PDF to start.' : badLink ? 'A link needs a web address starting with https:// (or mailto:), or a page to jump to.' : badField ? 'Each new form field needs its own name, different from the fields already in the PDF. Dropdowns need at least one choice.' : bad ? 'Some text uses letters these fonts cannot save. Change or remove the marked text.'
    : objs.some(o => o.type === 'redact') ? `${plural(objs.filter(o => o.type === 'redact').length, 'redaction')} on ${plural(new Set(objs.filter(o => o.type === 'redact').map(o => o.p)).size, 'page')}. Those pages are saved as pictures, so the hidden content cannot be recovered. Check every black box first.`
    : !n && !fc && !pc ? (Kit.APP ? 'Make a change, then press Apply to see the final version.' : 'Make a change, then download.') : `${plural(n + pc, 'change')}${fc ? ` and ${plural(fc, 'filled field')}` : ''} will be saved into the PDF.`;
}

/* ---------- saving ---------- */
const rgb = h => PDFLib.rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
/* Redaction: each page with a redaction is replaced by a picture with the black boxes burned in. The other pages stay as they
   are, so their form fields keep working. Form fields that sit on a redacted page are deleted, then everything no longer
   reachable from the document (the old page content, text, fonts, annotations) is dropped from the saved file. */
function sweep(doc) {
  const ctx = doc.context, seen = new Set(), root = ctx.trailerInfo.Root, todo = [ctx.lookup(root)];
  const visit = v => {
    if (v instanceof PDFLib.PDFRef) { if (!seen.has(v.tag)) { seen.add(v.tag); todo.push(ctx.lookup(v)); } }
    else if (v instanceof PDFLib.PDFStream) todo.push(v.dict);
    else if (v instanceof PDFLib.PDFDict) { for (const [, x] of v.entries()) visit(x); }
    else if (v instanceof PDFLib.PDFArray) { for (let i = 0; i < v.size(); i++) visit(v.get(i)); }
  };
  seen.add(root.tag);
  while (todo.length) visit(todo.pop());
  for (const [ref] of ctx.enumerateIndirectObjects()) if (!seen.has(ref.tag)) ctx.delete(ref);
}
/* After burning: reopen the saved bytes and confirm every redacted page has no text layer at all (each is now one picture). */
async function burnClean(bytes, reds) {
  const js = await pdfjsLib.getDocument({ isEvalSupported: false, data: bytes.slice() }).promise;
  try {
    for (const i of new Set(reds.map(o => o.p))) {
      const tc = await (await js.getPage(i + 1)).getTextContent();
      if (tc.items.some(t => t.str && t.str.trim())) return false;
    }
    return true;
  } finally { js.destroy(); }
}
async function burn(bytes, reds) {
  const js2 = await pdfjsLib.getDocument({ isEvalSupported: false, data: bytes.slice() }).promise;
  const doc2 = await PDFLib.PDFDocument.load(bytes, { updateMetadata: false });
  const hit = [...new Set(reds.map(o => o.p))].sort((a, b) => a - b);
  try {
    for (const i of hit) {
      const page = await js2.getPage(i + 1), v1 = page.getViewport({ scale: 1 });
      const sc = Math.min(200 / 72, Math.sqrt(36e6 / (v1.width * v1.height))), vp = page.getViewport({ scale: sc });
      const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: x, viewport: vp }).promise;
      x.fillStyle = '#000';
      for (const o of reds) if (o.p === i) x.fillRect(Math.floor(o.x * sc), Math.floor(o.y * sc), Math.ceil(o.w * sc) + 1, Math.ceil(o.h * sc) + 1);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .9)); c.width = c.height = 0;
      const img = await doc2.embedJpg(new Uint8Array(await blob.arrayBuffer()));
      const old = doc2.getPage(i), an = old.node.Annots(), ar = new Set();
      if (an) for (let k = 0; k < an.size(); k++) { const r = an.get(k); if (r instanceof PDFLib.PDFRef) ar.add(r.tag); }
      let form = null; try { form = doc2.getForm(); } catch (e) { form = null; }
      if (form) for (const f of form.getFields()) {
        if (f.acroField.getWidgets().some(w => ar.has(doc2.context.getObjectRef(w.dict)?.tag))) form.removeField(f);
      }
      const np = doc2.insertPage(i, [v1.width, v1.height]); np.drawImage(img, { x: 0, y: 0, width: v1.width, height: v1.height });
      doc2.removePage(i + 1);
    }
  } finally { js2.destroy(); }
  const cat = doc2.catalog;
  cat.delete(PDFLib.PDFName.of('Metadata')); cat.delete(PDFLib.PDFName.of('OpenAction')); cat.delete(PDFLib.PDFName.of('Outlines'));   // bookmarks can repeat the hidden words
  const nm = cat.lookupMaybe(PDFLib.PDFName.of('Names'), PDFLib.PDFDict); if (nm) { nm.delete(PDFLib.PDFName.of('EmbeddedFiles')); nm.delete(PDFLib.PDFName.of('JavaScript')); }
  doc2.context.trailerInfo.Info = doc2.context.register(doc2.context.obj({}));
  doc2.setProducer('Dilia');
  sweep(doc2);
  return await doc2.save();
}

/* ---------- true in-place edit: rewrite the text-show operator in the page content ---------- */
const b2s = u8 => { let r = ''; for (let i = 0; i < u8.length; i += 8192) r += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return r; };
function scanOps(s) {                                   // text-show operators with the font in force and their byte range
  const ops = []; let i = 0, font = null, stack = [], lastShow = null;   // lastShow: the text-show waiting to see whether the text position is set again before the next show (rp)
  const ws = c => c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f' || c === '\0';
  const dl = c => '()<>[]{}/%'.includes(c) || ws(c);
  const litStr = () => { const st = i; i++; let d = 1; const by = []; while (i < s.length && d) { const c = s[i]; if (c === '\\') { const n = s[i + 1]; if (/[0-7]/.test(n)) { let o = '', k = 0; while (k < 3 && /[0-7]/.test(s[i + 1 + k])) { o += s[i + 1 + k]; k++; } by.push(parseInt(o, 8) & 255); i += 1 + k; continue; } const m = { n: 10, r: 13, t: 9, b: 8, f: 12 }[n]; if (m != null) by.push(m); else if (n === '\r') { if (s[i + 2] === '\n') i++; } else if (n !== '\n') by.push(n.charCodeAt(0)); i += 2; continue; } if (c === '(') d++; else if (c === ')') { d--; if (!d) { i++; break; } } by.push(c.charCodeAt(0)); i++; } return { t: 'str', a: st, b: i, by }; };
  const hexStr = () => { const st = i; i++; let h = ''; while (i < s.length && s[i] !== '>') { if (!ws(s[i])) h += s[i]; i++; } i++; if (h.length % 2) h += '0'; const by = []; for (let k = 0; k < h.length; k += 2) by.push(parseInt(h.substr(k, 2), 16)); return { t: 'str', a: st, b: i, by }; };
  while (i < s.length) {
    const c = s[i];
    if (ws(c)) { i++; continue; }
    if (c === '%') { while (i < s.length && s[i] !== '\n' && s[i] !== '\r') i++; continue; }
    if (c === '(') { stack.push(litStr()); continue; }
    if (c === '<') { if (s[i + 1] === '<') { let d = 0, st = i; while (i < s.length) { if (s.startsWith('<<', i)) { d++; i += 2; } else if (s.startsWith('>>', i)) { d--; i += 2; if (!d) break; } else if (s[i] === '(') litStr(); else i++; } stack.push({ t: 'dict', a: st, b: i }); } else stack.push(hexStr()); continue; }
    if (c === '[') { const st = i; i++; const strs = []; while (i < s.length && s[i] !== ']') { if (s[i] === '(') strs.push(litStr()); else if (s[i] === '<') strs.push(hexStr()); else i++; } i++; stack.push({ t: 'arr', a: st, b: i, strs }); continue; }
    if (c === '/') { const st = i; i++; while (i < s.length && !dl(s[i])) i++; stack.push({ t: 'name', a: st, b: i, v: s.slice(st + 1, i) }); continue; }
    if (c === ')' || c === ']' || c === '>' || c === '{' || c === '}') { i++; continue; }
    const st = i; while (i < s.length && !dl(s[i])) i++; const w = s.slice(st, i);
    if (/^[-+.\d]/.test(w) && !isNaN(parseFloat(w))) { stack.push({ t: 'num', a: st, b: i }); continue; }
    if (w === 'BI') { const m = /\sEI(?=\s|$)/.exec(s.slice(i)); i = m ? i + m.index + m[0].length : s.length; stack = []; continue; }
    if (w === 'Tf') { const n = stack[stack.length - 2]; font = n && n.t === 'name' ? n.v : null; }
    else if (w === 'Tj' || w === 'TJ' || w === "'" || w === '"') {
      const o = stack[stack.length - 1];
      if (o && (o.t === 'str' || o.t === 'arr')) { const n = { op: w, font, a: o.a, b: i, strs: o.t === 'str' ? [o] : o.strs, ok: w === 'Tj' || w === 'TJ', rp: false }; ops.push(n); lastShow = n; }
    }
    else if (lastShow && /^(Tm|Td|TD|T\*|BT|ET)$/.test(w)) { lastShow.rp = true; lastShow = null; }
    stack = [];
  }
  return ops;
}
const sameFontKeys = (lib, i, base) => { let n = 0; try { const fd = pageFontDict(lib, i), st = x => String(x).replace(/^\/?[A-Z]{6}\+/, ''); if (fd) for (const [, v] of fd.entries()) { const d = lib.context.lookup(v); if (!(d instanceof PDct)) continue; const bf = d.get(PN.of('BaseFont')); if (bf && st(bf.decodeText()) === st(base)) n++; } } catch (e) { n = 9; } return n; };
async function inPlace(out, i, edits) {                 // returns the ids of the edits written straight into the page text
  const done = new Set(); if (!edits.length) return done;
  try {
    const pg = out.getPages()[i], c = pg.node.Contents(); if (!c) return done;
    const arr = c instanceof PDFLib.PDFArray ? c.asArray().map(r => out.context.lookup(r)) : [c];
    const s = arr.map(st => b2s(PDFLib.decodePDFRawStream(st).decode())).join('\n');
    const ops = scanOps(s), reps = [];
    for (const o of edits) {
      const fk = findOrig(out, i, o.of.n, false, o.of.k); if (!fk || (!o.of.k && sameFontKeys(out, i, o.of.n) !== 1)) continue;
      const kn = String(fk.key.decodeText()), w = fk.w || 1, inv = new Map(); for (const [ch, hx] of fk.map) inv.set(parseInt(hx, 16), ch);
      const dec = op => { let r = ''; for (const sg of op.strs) { for (let k = 0; k + w <= sg.by.length; k += w) { let code = 0; for (let q = 0; q < w; q++) code = code * 256 + sg.by[k + q]; const ch = inv.get(code); if (ch == null) return null; r += ch; } } return r; };
      const same = ops.filter(op => op.font === kn).map(op => ({ op, t: dec(op) })).filter(x => x.t != null && x.t.trim() === o.src.str.trim());
      if (same.length !== o.src.total || !same[o.src.occ] || !same[o.src.occ].op.ok) continue;
      if ([...o.text].some(ch => !fk.map.has(ch))) continue;
      const tgt = same[o.src.occ].op; if (reps.some(r => r.a === tgt.a)) continue;
      const to = '<' + [...o.text].map(ch => fk.map.get(ch)).join('') + '> Tj';
      reps.push({ a: tgt.a, b: tgt.b, to, id: o.id });
      for (const d of o.src.dups || []) { const dp = same[d] && same[d].op; if (dp && dp.ok && !reps.some(r => r.a === dp.a)) reps.push({ a: dp.a, b: dp.b, to, id: o.id }); }
    }
    if (!reps.length) return done;
    reps.sort((x, y) => y.a - x.a); let t = s; for (const r of reps) t = t.slice(0, r.a) + r.to + t.slice(r.b);
    const u8 = new Uint8Array(t.length); for (let k = 0; k < t.length; k++) u8[k] = t.charCodeAt(k) & 255;
    pg.node.set(PN.of('Contents'), out.context.register(out.context.flateStream(u8)));
    reps.forEach(r => done.add(r.id));
  } catch (e) { /* fall back to cover-and-redraw */ }
  return done;
}
async function removeOld(out, i, edits) {              // delete the page's own text-shows of every edited line (so the old words are not left under the cover box: copy and search find only the new text); returns the ids handled
  const done = new Set(); if (!edits.length) return done;
  try {
    const pg = out.getPages()[i], c = pg.node.Contents(); if (!c) return done;
    const arr = c instanceof PDFLib.PDFArray ? c.asArray().map(r => out.context.lookup(r)) : [c];
    const s = arr.map(st => b2s(PDFLib.decodePDFRawStream(st).decode())).join('\n');
    const ops = scanOps(s), fd = pageFontDict(out, i); if (!fd) return done;
    const ns = x => x.replace(/[\s\u00a0]/g, ''), infos = new Map();
    const get = k => { if (!infos.has(k)) { let r = null; try { const v = fd.get(PN.of(k)), d = v && out.context.lookup(v); if (d instanceof PDct) { r = fontInfo(out, PN.of(k), d); if (r) { r.inv = new Map(); for (const [ch, hx] of r.map) r.inv.set(parseInt(hx, 16), ch); if (r.lig) for (const [cd, st] of r.lig) if (!r.inv.has(cd)) r.inv.set(cd, st); } } } catch (e) { r = null; } infos.set(k, r); } return infos.get(k); };
    let all = ''; const parts = [];
    for (const op of ops) {
      const f = op.font ? get(op.font) : null; let t = '';
      if (f) { const w = f.w || 1; for (const sg of op.strs) for (let k = 0; k + w <= sg.by.length; k += w) { let code = 0; for (let q = 0; q < w; q++) code = code * 256 + sg.by[k + q]; t += ns(f.inv.get(code) ?? '\u0000'); } } else for (const sg of op.strs) t += '\u0000'.repeat(sg.by.length);
      parts.push({ op, a: all.length, b: all.length + t.length }); all += t;
    }
    const reps = [];
    for (const o of edits) {
      const target = ns(o.src.str); if (target.length < 2) continue;
      const hits = []; for (let from = 0; ;) { const at = all.indexOf(target, from); if (at < 0) break; hits.push(at); from = at + target.length; }
      let use = hits;                                      // the same words can sit elsewhere in another font: count only those drawn in this line's own font(s)
      if (o.of && o.of.k) { const ok = new Set([o.of.k, ...(o.of.alts || [])]), mine = hits.filter(at => parts.filter(q => q.b > q.a && q.a < at + target.length && q.b > at).every(q => ok.has(q.op.font))); if (mine.length === o.src.total) use = mine; }
      if (use.length !== o.src.total || use[o.src.occ] == null) continue;
      const at = use[o.src.occ], end = at + target.length, inside = parts.filter(q => q.b > q.a && q.a < end && q.b > at);
      if (!inside.length || inside.some(q => q.a < at || q.b > end || !q.op.ok) || !inside[inside.length - 1].op.rp) continue;   // a show that holds more than this line, or a following show that would slide into the gap, stays as it is
      if (inside.some(q => reps.some(r => r.a === q.op.a))) continue;
      inside.forEach(q => reps.push({ a: q.op.a, b: q.op.b })); done.add(o.id);
      for (const d of o.src.dups || []) { if (use[d] == null) continue; const e2 = use[d] + target.length; parts.filter(q => q.b > q.a && q.a < e2 && q.b > use[d]).forEach(q => { if (q.a >= use[d] && q.b <= e2 && q.op.ok && !reps.some(r => r.a === q.op.a)) reps.push({ a: q.op.a, b: q.op.b }); }); }
    }
    if (!reps.length) return done;
    reps.sort((x, y) => y.a - x.a); let t = s; for (const r of reps) t = t.slice(0, r.a) + t.slice(r.b);
    const u8 = new Uint8Array(t.length); for (let k = 0; k < t.length; k++) u8[k] = t.charCodeAt(k) & 255;
    pg.node.set(PN.of('Contents'), out.context.register(out.context.flateStream(u8)));
  } catch (e) { /* the cover box still hides the old line */ }
  return done;
}
async function build_() {
  const out = await PDFLib.PDFDocument.load(doc.bytes, { updateMetadata: false });
  const fonts = {}, font = async k => fonts[k] || (fonts[k] = await out.embedFont(PDFLib.StandardFonts[k]));
  const embedded = {}, embed = async id => { if (!embedded[id]) { const im = imgs.get(id); embedded[id] = im.kind === 'png' ? await out.embedPng(im.bytes) : await out.embedJpg(im.bytes); } return embedded[id]; };
  // form fields
  const names = Object.keys(formVals), problems = [];
  if (names.length) {
    const form = out.getForm();
    for (const nm of names) {
      try {
        const f = form.getField(nm), v = formVals[nm];
        if (f instanceof PDFLib.PDFTextField) f.setText(v || undefined);
        else if (f instanceof PDFLib.PDFCheckBox) v ? f.check() : f.uncheck();
        else if (f instanceof PDFLib.PDFRadioGroup) { const opts = f.getOptions(); f.select(opts.includes(v) ? v : opts.find(o => o.toLowerCase() === String(v).toLowerCase()) || v); }
        else if (f instanceof PDFLib.PDFDropdown || f instanceof PDFLib.PDFOptionList) { if (v) { const opts = f.getOptions(); const fl = fields.find(x => x.a.fieldName === nm); const disp = fl && (fl.a.options || []).find(o => o.exportValue === v); f.select(opts.includes(v) ? v : disp && opts.includes(disp.displayValue) ? disp.displayValue : v); } else f.clear(); }
      } catch (e) { problems.push(nm); }
    }
  }
  const pages = out.getPages();
  for (let i = doc.count; i < pv.length; i++) {                // added pages get ids after the original pages: blank ones, or copies of pages from another PDF
    if (pv[i].ext) { const [cp] = await out.copyPages(exts[pv[i].ext[0]].lib, [pv[i].ext[1]]); pages.push(out.addPage(cp)); }
    else pages.push(out.addPage([pv[i].w, pv[i].h]));
  }
  for (let i = 0; i < pv.length; i++) {
    let list = objs.filter(o => o.p === i); if (!list.length) continue;
    const same = o => o.orig && o.x === o.orig.x && o.y === o.orig.y && o.size === o.orig.size && o.color === o.orig.color && o.fam === o.orig.fam && o.bold === o.orig.bold && o.ital === o.orig.ital;
    pageOps(out, i);                                   // read the page's text operators before any edit adds streams to it (the used-code check needs the original)
    const ip = await inPlace(out, i, list.filter(o => o.type === 'text' && o.src && o.of && useO(o) && !missing(o) && !o.text.includes('\n') && same(o)));
    if (ip.size) { const gone = new Set(); list.forEach(o => { if (ip.has(o.id)) { gone.add(o.id); gone.add(o.woId); } }); list = list.filter(o => !gone.has(o.id)); if (!list.length) continue; }
    await removeOld(out, i, list.filter(o => o.type === 'text' && o.src && !ip.has(o.id)));
    const pg = pages[i], vp = pv[i].vp, rot = PDFLib.degrees(pv[i].rot), U = (x, y) => vp.convertToPdfPoint(x, y);
    for (const o of list) {
      if (o.type === 'redact') continue;
      if (o.type === 'text') {
        const c = rgb(o.color), of = useO(o) ? findOrig(out, i, o.of.n, false, o.of.k, o.of.alts) : null;
        if (of && [...o.text].some(ch => ch !== '\n' && of.pick(ch))) {     // the PDF's own font for every letter it has; only letters it lacks use a standard font
          pg.node.normalize();
          const a = pv[i].rot * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
          const fb = [...o.text].some(ch => ch !== '\n' && !of.pick(ch)) ? await font(fontKey(o)) : null;
          o.text.split('\n').forEach((line, k) => {
            if (!line) return;
            const [x, y] = U(o.x, o.y + o.size * FAM[o.fam].base + k * o.size * LH);
            const segs = []; for (const ch of line) { const fi = of.pick(ch), l = segs[segs.length - 1]; if (l && l.f === fi) l.s += ch; else segs.push({ f: fi, s: ch }); }
            const ops = [PDFLib.pushGraphicsState(), PDFLib.beginText(), PDFLib.setFillingRgbColor(c.red, c.green, c.blue), PDFLib.setTextMatrix(ca, sa, -sa + (o.sk || 0) * ca, ca, x, y)];     // keeps the slant of fake-italic text
            for (const sg of segs) {
              if (sg.f) ops.push(PDFLib.setFontAndSize(sg.f.key, o.size), PDFLib.showText(PDFLib.PDFHexString.of([...sg.s].map(ch => sg.f.map.get(ch)).join(''))));
              else { pg.setFont(fb); ops.push(PDFLib.setFontAndSize(pg.fontKey, o.size), PDFLib.setCharacterSqueeze((o.hs || 1) * 100), PDFLib.showText(fb.encodeText(sg.s)), PDFLib.setCharacterSqueeze(100)); }   // fallback letters and spaces are stretched to the width the original had
            }
            ops.push(PDFLib.endText(), PDFLib.popGraphicsState()); pg.pushOperators(...ops);
          });
          continue;
        }
        const f = await font(fontKey(o));
        if (o.hs && o.hs !== 1) {
          pg.setFont(f); const fk = pg.fontKey, a = pv[i].rot * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
          o.text.split('\n').forEach((line, k) => {
            if (!line) return;
            const [x, y] = U(o.x, o.y + o.size * FAM[o.fam].base + k * o.size * LH);
            pg.pushOperators(PDFLib.pushGraphicsState(), PDFLib.beginText(), PDFLib.setFillingRgbColor(c.red, c.green, c.blue), PDFLib.setFontAndSize(fk, o.size), PDFLib.setCharacterSqueeze(o.hs * 100),
              PDFLib.setTextMatrix(ca, sa, -sa, ca, x, y), PDFLib.showText(f.encodeText(line)), PDFLib.endText(), PDFLib.popGraphicsState());
          });
          continue;
        }
        o.text.split('\n').forEach((line, k) => {
          if (!line) return;
          const [x, y] = U(o.x, o.y + o.size * FAM[o.fam].base + k * o.size * LH);
          pg.drawText(line, { x, y, size: o.size, font: f, color: c, rotate: rot });
        });
      } else if (o.type === 'image' || o.type === 'sign') {
        const [x, y] = U(o.x, o.y + o.h);
        pg.drawImage(await embed(o.img), { x, y, width: o.w, height: o.h, rotate: rot });
      } else if (o.type === 'draw') {
        const [x, y] = U(0, 0);
        const d = o.pts.map((q, k) => (k ? 'L' : 'M') + q[0].toFixed(2) + ' ' + q[1].toFixed(2)).join(' ');
        pg.drawSvgPath(d, { x, y, rotate: rot, borderColor: rgb(o.color), borderWidth: o.lw, borderLineCap: PDFLib.LineCapStyle.Round });
      } else if (o.type === 'line' || o.type === 'arrow' || o.type === 'underline' || o.type === 'strike') {
        const [x, y] = U(0, 0);
        const d = o.pts ? arrowPath(o, 0, 0, 1) : o.type === 'underline' ? `M${o.x.toFixed(2)} ${(o.y + o.h).toFixed(2)} L${(o.x + o.w).toFixed(2)} ${(o.y + o.h).toFixed(2)}` : `M${o.x.toFixed(2)} ${(o.y + o.h / 2).toFixed(2)} L${(o.x + o.w).toFixed(2)} ${(o.y + o.h / 2).toFixed(2)}`;
        pg.drawSvgPath(d, { x, y, rotate: rot, borderColor: rgb(o.color), borderWidth: o.lw, borderLineCap: PDFLib.LineCapStyle.Round });
      } else if (o.type === 'ellipse') {
        const [x, y] = U(o.x + o.w / 2, o.y + o.h / 2);
        pg.drawEllipse({ x, y, xScale: o.w / 2, yScale: o.h / 2, rotate: rot, borderColor: rgb(o.color), borderWidth: o.lw, ...(o.fillc ? { color: rgb(o.fillc) } : {}) });
      } else if (o.type === 'shape') {
        const [x, y] = U(0, 0);
        pg.drawSvgPath(shapePath(o.kind, o.x + o.lw / 2, o.y + o.lw / 2, Math.max(1, o.w - o.lw), Math.max(1, o.h - o.lw)), { x, y, rotate: rot, borderColor: rgb(o.color), borderWidth: o.lw, borderLineJoin: PDFLib.LineJoinStyle.Round, ...(o.fillc ? { color: rgb(o.fillc) } : {}) });
      } else if (o.type === 'link') {
        const pts = [U(o.x, o.y), U(o.x + o.w, o.y + o.h)], xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
        const A = o.to ? null : out.context.obj({ Type: 'Action', S: 'URI', URI: PDFLib.PDFString.of(o.url) });
        const tgt = o.to ? pages[order[o.to - 1]] : null;
        const a = out.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], Border: [0, 0, 0], F: 4, ...(A ? { A } : { Dest: [tgt.ref, PN.of('Fit')] }) });
        pg.node.addAnnot(out.context.register(a));
      } else if (o.type === 'field') {
        const form = out.getForm(), [x, y] = U(o.x, o.y + o.h), opt = { x, y, width: o.w, height: o.h, rotate: rot, borderColor: rgb('#6b7690'), borderWidth: 1, backgroundColor: rgb('#ffffff') };
        if (o.kind === 'check') form.createCheckBox(o.name).addToPage(pg, opt);
        else if (o.kind === 'drop') { const dd = form.createDropdown(o.name); dd.setOptions(o.opts.split(',').map(t => t.trim()).filter(Boolean)); dd.addToPage(pg, opt); }
        else { const tf = form.createTextField(o.name); if (o.kind === 'area') tf.enableMultiline(); tf.addToPage(pg, opt); }
      } else if (o.type === 'note') {
        if (!o.text.trim()) continue;
        const pts = [U(o.x, o.y), U(o.x + 20, o.y + 20)], xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
        const a = out.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], Contents: PDFLib.PDFHexString.fromText(o.text), Name: 'Comment', C: [1, .77, 0], F: 4, Open: false });
        pg.node.addAnnot(out.context.register(a));
      } else {
        const [x, y] = U(o.x, o.y + o.h), opt = { x, y, width: o.w, height: o.h, rotate: rot };
        if (o.type === 'whiteout') pg.drawRectangle({ ...opt, color: rgb(o.color || '#ffffff') });
        else if (o.type === 'highlight') pg.drawRectangle({ ...opt, color: rgb(o.color), opacity: .45, blendMode: PDFLib.BlendMode.Multiply });
        else pg.drawRectangle({ ...opt, borderColor: rgb(o.color), borderWidth: o.lw, ...(o.fillc ? { color: rgb(o.fillc) } : {}) });
      }
    }
  }
  out.setProducer('Dilia');
  let bytes = await out.save();
  const reds = objs.filter(o => o.type === 'redact');
  if (reds.length) {
    bytes = await burn(bytes, reds);
    if (!(await burnClean(bytes, reds))) throw new Error('Redaction check failed: a marked page still has readable text, so the file was not saved. Please tell us which file did this.');
    toast('Checked: the redacted pages hold only pictures, with no readable text left.');
  }
  bytes = await arrange(bytes);
  return { bytes, problems };
}
/* ---------- Dilia PDF app: after Apply the app keeps the original file and these edits (in memory only, never in the PDF),
   so Back to editing reopens them as live, editable items ---------- */
const LAB = { image: 'Added an image', sign: 'Added your signature', highlight: 'Highlighted text', underline: 'Underlined text', strike: 'Struck out text', draw: 'Drew on the page',
  note: 'Added a note', link: 'Added a link', field: 'Added a form field', redact: 'Marked an area to black out', whiteout: 'Covered an area with White-out' };
function changeList() {
  const live = new Set(order), out = [], cut = s => { s = s.replace(/\s+/g, ' ').trim(); return '"' + (s.length > 36 ? s.slice(0, 34) + '…' : s) + '"'; };
  objs.forEach(o => {
    if (!live.has(o.p) || (o.type === 'whiteout' && objs.some(x => x.woId === o.id))) return;
    const label = o.type === 'text' ? (o.src ? (o.text.trim() === o.src.str.trim() ? 'Moved or restyled ' + cut(o.src.str) : 'Changed ' + cut(o.src.str) + ' to ' + cut(o.text)) : 'Added text ' + cut(o.text))
      : LAB[o.type] || 'Added a shape';
    out.push({ id: o.id, page: order.indexOf(o.p) + 1, label });
  });
  const fc = Object.keys(formVals).length; if (fc) out.push({ id: null, page: 0, label: 'Filled in ' + plural(fc, 'form field') });
  if (doc && (order.length !== doc.count || order.some((v, k) => v !== k) || pv.some(p => p.xr))) out.push({ id: null, page: 0, label: 'Changed, added or turned pages' });
  return out;
}
function appSession() {
  if (!doc) return null;
  const extra = pv.slice(doc.count);
  if (extra.some(p => !p.blank)) return { changes: changeList(), stuck: true };      // pages from another PDF cannot be rebuilt later
  const ids = new Set(objs.filter(o => o.img).map(o => o.img));
  return { base: doc.bytes.slice().buffer, state: snap(), blanks: extra.map(p => [p.w, p.h]), seq,
    used: pv.map(p => p.text ? p.text.map((t, k) => t.used ? k : -1).filter(k => k >= 0) : (pendUsed[pv.indexOf(p)] || [])),
    imgs: [...ids].filter(id => imgs.has(id)).map(id => { const im = imgs.get(id); return { id, bytes: im.bytes.slice().buffer, kind: im.kind, w: im.w, h: im.h }; }),
    changes: changeList() };
}
function restoreSession(s) {
  try {
    (s.blanks || []).forEach(([w, h]) => pv.push(blankPage(w, h)));
    (s.imgs || []).forEach(im => imgs.set(im.id, { url: URL.createObjectURL(new Blob([im.bytes], { type: im.kind === 'png' ? 'image/png' : 'image/jpeg' })), bytes: new Uint8Array(im.bytes), kind: im.kind, w: im.w, h: im.h }));
    const d = JSON.parse(s.state);
    if (!Array.isArray(d.objs) || !Array.isArray(d.order) || d.order.some(i => !pv[i])) throw new Error('bad session');
    objs = d.objs; formVals = d.formVals || {}; order = d.order; (d.xr || []).forEach((r, i) => { if (pv[i]) pv[i].xr = r; });
    seq = Math.max(seq, +s.seq || 0); pendUsed = Array.isArray(s.used) ? s.used : [];
    pv.forEach(markUsed);
  } catch (e) { objs = []; formVals = {}; order = pv.slice(0, doc.count).map((_, i) => i); pv.length = doc.count; toast('Your earlier changes could not be reopened.', true); }
  build(); props(); summary();
}
function focusObj(id) {
  const o = objOf(id); if (!o) return;
  sel = o.id; drawObjs(); props();
  setTimeout(() => { const e = pagesEl.querySelector(`.obj[data-id="${o.id}"]`) || (pv[o.p] && pv[o.p].el); e && e.scrollIntoView({ block: 'center' }); }, 120);
}
/* fade the right edge of the tool row while more tools are hidden to the right */
{ const et = document.querySelector('.etools'); if (et) { const f = () => et.parentElement.classList.toggle('more', et.scrollLeft + et.clientWidth < et.scrollWidth - 4); et.addEventListener('scroll', f, { passive: true }); addEventListener('resize', f); setTimeout(f, 300); } }
go.addEventListener('click', async () => {
  if (busy || go.disabled) return;
  endEdit();
  busy = true; go.disabled = true; ws.classList.add('working'); prog.style.width = '10%';
  try {
    await new Promise(r => setTimeout(r, 0));
    const r = await build_();
    prog.style.width = '100%';
    const blob = new Blob([r.bytes], { type: 'application/pdf' }), name = cleanName(outName.value, 'edited', 'pdf');
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = URL.createObjectURL(blob); save(lastUrl, name, Kit.APP ? appSession() : null);
    $('#doneName').textContent = name; $('#doneInfo').textContent = `${plural(order.length, 'page')}, ${kb(blob.size)}`;
    $('#again').href = lastUrl; $('#again').download = name; $('#done').hidden = false; dirty = false;
    if (r.problems.length) toast(`${plural(r.problems.length, 'form field')} could not be filled: ${r.problems.slice(0, 3).join(', ')}.`, true);
  } catch (e) { toast('The PDF could not be saved: ' + (e.message || 'unknown error') + '.', true); }
  busy = false; ws.classList.remove('working'); setTimeout(() => { prog.style.width = '0'; }, 600); summary();
});
function clearDone() { $('#done').hidden = true; }
$('#reset').addEventListener('click', () => {
  if (doc && doc.js) doc.js.destroy();
  doc = null; objs = []; pv = []; fields = []; formVals = {}; hist = []; fut = []; sel = null; editing = null; dirty = false;
  clearDone(); build(); scrollTo({ top: 0, behavior: 'smooth' });
});
addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

pick.addEventListener('change', () => { if (pick.files.length) load(pick.files); pick.value = ''; });
Kit.dropAnywhere(fl => { const f = [...fl]; if (doc && f.length && /^image\//.test(f[0].type)) { $('#imgPick').files = fl; $('#imgPick').dispatchEvent(new Event('change')); } else load(fl); });
build(); setTool('select');
window.__dilia = { get objs() { return objs; }, get pv() { return pv; }, get fields() { return fields; }, get formVals() { return formVals; }, get S() { return S; }, get order() { return order; }, get lib() { return doc.lib; }, runFontKey, pageOps, parseToUnicode, findOrig };
}
