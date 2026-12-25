/* Dilia Scan: the text that was read from a page -> Word, Excel, plain text, and the invisible text layer of a PDF. Needs office.js (paragraphs, tables, the Word writer) and kit.js (zip).
   A page here is { w, h: dots, paper, lines: [{ t, x0, x1, y0, y1: parts of the page, sure, words: [{ t, x0, x1 }] }] } */
window.ScanOffice = (() => {
'use strict';
const median = a => { const s = [...a].sort((p, q) => p - q); return s.length ? s[s.length >> 1] : 0; }, enc = s => new TextEncoder().encode(s), x = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let pen = null; const em = t => { pen = pen || document.createElement('canvas').getContext('2d'); pen.font = '100px Arial, Helvetica, "Liberation Sans", sans-serif'; return pen.measureText(t).width / 100; };
/* the lines as pieces of text with a size in points. The size comes from the width that Arial needs, so a line fits in Word as it did on paper */
function page(p) {
  const [W, H] = ScanPDF.size(p, 'auto').page, L = p.lines.map(l => { const a = l.words[0], z = l.words[l.words.length - 1], w = (z.x1 - a.x0) * W, h = (l.y1 - l.y0) * H; return { l, x: a.x0 * W, w, h, cy: (l.y0 + l.y1) / 2 * H, r: l.t.length > 7 ? w / Math.max(.2, em(l.t)) / h : 0 }; }), k = median(L.map(q => q.r).filter(Boolean)) || .74, body = median(L.flatMap(q => Array(Math.max(1, Math.round(q.l.t.length / 8))).fill(q.h * k)));
  const items = L.map(q => { let s = q.h * k; const near = q.l.t.length < 5 ? 1.45 : 1.22; if (s > body / near && s < body * near) s = body; s = Math.max(5, Math.min(72, Math.round(s * 2) / 2)); return { s: q.l.t, x: q.x, y: q.cy + s * .34, w: q.w, size: s, rtl: false, face: 'Arial', b: false, i: false }; });
  const xs = [...items].sort((a, b) => a.x - b.x); for (let i = 0; i < xs.length;) { let j = i; const x0 = xs[i].x; while (j < xs.length && xs[j].x - x0 < 4) j++; const m = median(xs.slice(i, j).map(q => q.x)); for (; i < j; i++) xs[i].x = m; }      // lines that begin at the same place really do
  return { w: W, h: H, items, turned: [], vlines: [], wide: .75, least: 4 };
}
const blocks = p => DiliaOffice.layout(page(p));
const text = p => blocks(p).map(b => b.type === 'p' ? (b.before > 5 ? '\n' : '') + b.text.replace(/\t/g, '   ') : '\n' + b.rows.map(r => r.join('\t').replace(/\s+$/, '')).join('\n') + '\n').join('\n').replace(/\n{3,}/g, '\n\n').trim();
const word = (pages, tell) => DiliaOffice.toWord(null, pages.map((_, i) => i), Kit.zip, tell || (() => {}), { read: async i => page(pages[i]) }).then(r => r.blob);

/* ---------- Excel: one sheet for each page. Amounts become numbers; codes, dates and anything unsure stay as text ---------- */
const col = n => { let s = ''; for (n++; n; n = (n - 1) / 26 | 0) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
function number(v) {                                    // '1,250.00' -> { v: 1250, s: style }. '0042', '12.03.2026' and long codes are no amounts
  const m = /^(-|\()?(\d{1,3}(?:,\d{3})+|\d{1,11})(?:\.(\d{1,4}))?(\))?$/.exec(v.trim()); if (!m || (m[1] === '(') !== !!m[4]) return null; const w = m[2].replace(/,/g, ''); if (/^0\d/.test(w)) return null; const n = +(w + (m[3] ? '.' + m[3] : '')) * (m[1] ? -1 : 1), d = (m[3] || '').length, c = m[2].includes(','); return { v: n, s: d ? c || d === 2 ? 2 : 1 : c ? 3 : 0 };
}
function excel(pages) {
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/relationships', M = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const sheets = pages.map(p => { const rows = []; for (const b of blocks(p)) { if (rows.length && b.before > 9 || (b.type === 'table' && rows.length)) rows.push([]); if (b.type === 'p') rows.push(b.text.split('\t').map(s => s.trim())); else { rows.push(...b.rows); rows.push(null); } }
    const list = rows.filter((r, i) => r && !(!r.length && (!i || !rows[i - 1] || !rows[i - 1].length)) || (r === null && rows[i + 1] && rows[i + 1].length)).map(r => r || []), wide = []; list.forEach(r => { if (r.length > 1) r.forEach((v, i) => { wide[i] = Math.min(60, Math.max(wide[i] || 9, v.length + 2)); }); });
    const body = list.map((r, y) => `<row r="${y + 1}">${r.map((v, i) => { if (!v) return ''; const n = number(v), a = col(i) + (y + 1); return n ? `<c r="${a}"${n.s ? ` s="${n.s}"` : ''}><v>${n.v}</v></c>` : `<c r="${a}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`; }).join('')}</row>`).join('');
    return HEAD + `<worksheet xmlns="${NS}"><sheetFormatPr defaultRowHeight="15"/>${wide.length ? `<cols>${[...wide].map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w || 9}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${body}</sheetData></worksheet>`; });
  const one = '<fonts count="1"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>', xf = n => `<xf numFmtId="${n}" fontId="0" fillId="0" borderId="0" xfId="0"${n ? ' applyNumberFormat="1"' : ''}/>`;
  return new Blob([Kit.zip([
    { name: '[Content_Types].xml', data: enc(HEAD + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${M}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${M}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${M}.worksheet+xml"/>`).join('')}</Types>`) },
    { name: '_rels/.rels', data: enc(HEAD + `<Relationships xmlns="${P}"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { name: 'xl/workbook.xml', data: enc(HEAD + `<workbook xmlns="${NS}" xmlns:r="${R}"><sheets>${sheets.map((_, i) => `<sheet name="Page ${i + 1}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`) },
    { name: 'xl/_rels/workbook.xml.rels', data: enc(HEAD + `<Relationships xmlns="${P}">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`) },
    { name: 'xl/styles.xml', data: enc(HEAD + `<styleSheet xmlns="${NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.0###"/></numFmts>${one}<cellXfs count="4">${[0, 164, 4, 3].map(xf).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`) },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: enc(s) }))
  ])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/* ---------- the invisible text of a searchable PDF. The font has one empty letter (pdf.ttf of Tesseract, Apache 2.0); a table in the file says which letter each code means ---------- */
const TTF = 'AAEAAAAKAIAAAwAgT1MvMlbeyJQAAAEoAAAAYGNtYXAACgA0AAABkAAAAB5nbHlmFSJBJAAAAbgAAAAYaGVhZAt48WUAAACsAAAANmhoZWEMAgQCAAAA5AAAACRobXR4BAAAAAAAAYgAAAAIbG9jYQAMAAAAAAGwAAAABm1heHAABAAFAAABCAAAACBuYW1l8usW2gAAAdAAAABLcG9zdAABAAEAAAIcAAAAIAABAAAAAQAAsJRxEF8PPPUEBwgAAAAAAM+a/G4AAAAA1MOn8gAAAAAEAAgAAAAAEAACAAAAAAAAAAEAAAgA//8AAAQAAAAAAAQAAAEAAAAAAAAAAAAAAAAAAAACAAEAAAACAAQAAQAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAwAAAZAABQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAUAAQABAAAAAAAAAAAAAAAAAAAAAAAAAAAAR09PRwBAAAAAAAAB//8AAAABAAGAAAAAAAAAAAAAAAAAAAABAAAAAAAABAAAAAAAAAIAAQAAAAAAFAADAAAAAAAUAAYACgAAAAAAAAAAAAAAAAAMAAAAAQAAAAAEAAgAAAMAADEhESEEAPwACAAAAAADACoAAAADAAAABQAWAAAAAQAAAAAABQALABYAAwABBAkABQAWAAAAVgBlAHIAcwBpAG8AbgAgADEALgAwVmVyc2lvbiAxLjAAAAEAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAA=';
const MAP = 'eNrtwgEJAAAAAqD6fzpoh2gaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgBsA/wAQ';                       // every code -> the empty letter, compressed
const hex = t => [...t].map(c => { const n = c.codePointAt(0); return n > 0xffff ? '' : n.toString(16).padStart(4, '0').toUpperCase(); }).join('');
function layer(p, at) {                                 // at: [x, y, width, height] of the picture on the page, in points
  let o = 'BT 3 Tr '; for (const l of p.lines) { const h = (l.y1 - l.y0) * at[3] * .72, base = at[1] + at[3] * (1 - (l.y0 + l.y1) / 2) - h * .34; l.words.forEach((w, i) => { const next = l.words[i + 1], t = hex(w.t); if (!t) return; const wd = (w.x1 - w.x0) * at[2], n = t.length / 4, z = Math.max(1, wd / (n * h * .5) * 100); o += `/T ${h.toFixed(2)} Tf ${z.toFixed(1)} Tz 1 0 0 1 ${(at[0] + w.x0 * at[2]).toFixed(2)} ${base.toFixed(2)} Tm <${t}${next || i === l.words.length - 1 ? '0020' : ''}> Tj\n`; }); }
  return o + 'ET';
}
return { page, text, word, excel, number, layer, TTF, MAP };
})();
