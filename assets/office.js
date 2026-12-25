/* PDF to Word and PDF to PowerPoint. Both files are written here, on the device.
   Word: the text is rebuilt as editable paragraphs and simple tables from where it sits on each page. Pictures,
   text colours and exact page design are not carried over.
   PowerPoint: each page becomes one slide holding a picture of the page, so it looks the same but is not editable. */
window.DiliaOffice = (() => {
  const enc = t => new TextEncoder().encode(t);
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const CLEAN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
  const x = t => String(t).replace(CLEAN, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tick = () => new Promise(r => setTimeout(r, 0));
  const median = a => { if (!a.length) return 0; const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };
  const RTL = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/g;
  const MARKER = /^(?:[•◦▪‣●○■□➢➤✓✔·*\-–—]|\(?\d{1,3}[.)]|\(?[A-Za-z][.)]|\(?[ivxIVX]{1,5}[.)])$/;
  const STARTS_ITEM = /^(?:[•◦▪‣●○■□➢➤✓✔·]\s*|(?:[*\-–]|\(?\d{1,3}[.)]|\(?[a-z][.)])\s+)/;

  /* ---------- reading one page ---------- */
  function fontOf(page, id, styles, cache) {
    if (cache.has(id)) return cache.get(id);
    let name = '';
    try { const f = page.commonObjs.has(id) && page.commonObjs.get(id); name = (f && f.name) || ''; } catch (e) { /* not loaded */ }
    const n = name.replace(/^[A-Z]{6}\+/, ''), fam = (styles[id] && styles[id].fontFamily) || '';
    const face = /courier|consol|mono/i.test(n) || fam === 'monospace' ? 'Courier New'
      : /calibri|carlito/i.test(n) ? 'Calibri' : /cambria|caladea/i.test(n) ? 'Cambria' : /georgia/i.test(n) ? 'Georgia' : /verdana/i.test(n) ? 'Verdana'
      : /arial|helvet|heros|qhv|nimbus ?sans|liberation ?sans|sans|inter|roboto|archivo/i.test(n) ? 'Arial' : /termes|qtm|nimbus ?rom/i.test(n) ? 'Times New Roman' : /cursor|qcr/i.test(n) ? 'Courier New' : /times|serif|roman|garamond|book/i.test(n) ? 'Times New Roman'
      : fam === 'serif' ? 'Times New Roman' : 'Arial';
    const out = { face, b: /bold|black|heavy|semibold|demi/i.test(n), i: /italic|oblique/i.test(n) };
    cache.set(id, out); return out;
  }

  async function readPage(js, idx) {
    const page = await js.getPage(idx + 1), vp = page.getViewport({ scale: 1 });
    const ops = await page.getOperatorList();                       // also loads the fonts, so their real names are known
    const tc = await page.getTextContent(), fonts = new Map(), items = [], turned = [];
    const vlines = ruled(ops, vp.transform);
    for (const it of tc.items) {
      if (it.str === undefined || !it.str.trim()) continue;
      const m = pdfjsLib.Util.transform(vp.transform, it.transform);
      const size = Math.hypot(m[2], m[3]) || 10, angle = Math.atan2(m[1], m[0]);
      const o = { s: shapes(it.str), x: m[4], y: m[5], w: Math.abs(it.width) || 0, size, rtl: it.dir === 'rtl', ...fontOf(page, it.fontName, tc.styles, fonts) };
      (Math.abs(angle) > .09 ? turned : items).push(o);
    }
    page.cleanup();
    return { w: vp.width, h: vp.height, items, turned, vlines };
  }

  /* Arabic and similar text often comes out of a PDF as presentation forms (one code per letter shape): turn them back
     into normal letters so the Word text can be searched and edited. Ligatures such as "fi" are split the same way. */
  const shapes = t => t.replace(/[\ufb00-\ufb06\ufb50-\ufdff\ufe70-\ufeff]/g, c => c.normalize('NFKC'));

  /* vertical lines drawn on the page (table borders), in page points from the top: [{ x, y0, y1 }] */
  function ruled(ops, vt) {
    const O = pdfjsLib.OPS, out = [], stack = []; let m = [1, 0, 0, 1, 0, 0], n = 0;
    const T = pdfjsLib.Util.transform, pt = (x, y) => { const a = T(vt, m); return [a[0] * x + a[2] * y + a[4], a[1] * x + a[3] * y + a[5]]; };
    const seg = (p, q) => { if (Math.abs(p[0] - q[0]) < 1.5 && Math.abs(p[1] - q[1]) > 6) out.push({ x: (p[0] + q[0]) / 2, y0: Math.min(p[1], q[1]), y1: Math.max(p[1], q[1]) }); };
    for (let i = 0; i < ops.fnArray.length && out.length < 20000; i++) {
      const f = ops.fnArray[i], a = ops.argsArray[i];
      if (f === O.save) stack.push(m); else if (f === O.restore) m = stack.pop() || m;
      else if (f === O.transform) m = T(m, a);
      else if (f === O.constructPath && a && a[1] && a[1][0] && ++n < 50000) {
        const d = a[1][0]; let cur = null, start = null, box = [];
        for (let k = 0; k < d.length;) {
          const op = d[k++];
          if (op === 0) { cur = start = pt(d[k], d[k + 1]); k += 2; box = [cur]; }
          else if (op === 1) { const q = pt(d[k], d[k + 1]); k += 2; if (cur) seg(cur, q); cur = q; box.push(q); }
          else if (op === 2) { cur = pt(d[k + 4], d[k + 5]); k += 6; box = []; }
          else if (op === 3) { cur = pt(d[k + 2], d[k + 3]); k += 4; box = []; }
          else if (op === 4) { if (cur && start) seg(cur, start); cur = start; }
          else break;
          // a thin filled box is a line too
          if (box.length === 4 && op === 1) { const xs = box.map(b => b[0]), ys = box.map(b => b[1]), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys); if (w < 3 && h > 6) out.push({ x: (Math.max(...xs) + Math.min(...xs)) / 2, y0: Math.min(...ys), y1: Math.max(...ys) }); }
        }
      }
    }
    // borders drawn cell by cell: join pieces on the same x into one line
    out.sort((a, b) => a.x - b.x || a.y0 - b.y0);
    const joined = [];
    for (const v of out) { const j = joined.find(q => Math.abs(q.x - v.x) < 1.2 && v.y0 <= q.y1 + 2.5 && v.y1 >= q.y0 - 2.5); if (j) { j.y0 = Math.min(j.y0, v.y0); j.y1 = Math.max(j.y1, v.y1); } else joined.push({ ...v }); }
    return joined;
  }

  /* items -> lines; each line is cut into segments where there is a wide gap (columns, table cells) */
  function toLines(items, wide = 1.4, least = 11) {                // wide, least: how large a gap starts a new column (a scan read by Dilia Scan has one item per column)
    const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x), rows = [];
    for (const it of sorted) {
      let r = null;
      for (let k = rows.length - 1; k >= 0 && k >= rows.length - 4; k--) if (Math.abs(rows[k].y - it.y) <= Math.max(2, Math.min(it.size, rows[k].size) * .45)) { r = rows[k]; break; }
      if (!r) rows.push(r = { y: it.y, size: it.size, items: [] });
      r.items.push(it); r.size = Math.max(r.size, it.size);
    }
    for (const r of rows) {
      const text = r.items.map(i => i.s).join(''), rtlN = (text.match(RTL) || []).length;
      r.rtl = rtlN > text.replace(/[\s\d.,:;()\-]/g, '').length / 2;
      r.items.sort((a, b) => a.x - b.x);
      r.segs = [];
      for (const it of r.items) {
        const g = r.segs[r.segs.length - 1];
        const gap = g ? it.x - g.x1 : 0;
        if (g && gap < Math.max(it.size * wide, least)) { g.items.push(it); g.x1 = Math.max(g.x1, it.x + it.w); }
        else r.segs.push({ x0: it.x, x1: it.x + it.w, items: [it] });
      }
      // a list marker followed by a wide gap is still one piece of text, not two cells
      if (r.segs.length > 1) {
        const k = r.rtl ? r.segs.length - 1 : 0, mk = r.segs[k], other = r.segs[r.rtl ? k - 1 : 1];
        if (MARKER.test(mk.items.map(i => i.s).join('').trim())) {
          const a = r.rtl ? other : mk, b = r.rtl ? mk : other;
          a.items = a.items.concat(b.items); a.x1 = Math.max(a.x1, b.x1); a.marker = true;
          r.segs.splice(r.segs.indexOf(b), 1);
        }
      }
    }
    return rows;
  }

  /* the pieces of one segment -> styled runs, with spaces put back where the gap shows one */
  function runsOf(items, rtl) {
    const its = [...items].sort((a, b) => rtl ? b.x - a.x : a.x - b.x), runs = [];
    let prev = null;
    for (const it of its) {
      let t = it.s;
      if (prev) {
        const gap = rtl ? prev.x - (it.x + it.w) : it.x - (prev.x + prev.w);
        if (gap > it.size * .16 && !/\s$/.test(runs[runs.length - 1].t) && !/^\s/.test(t)) t = ' ' + t;
      }
      const size = Math.round(it.size * 2) / 2, last = runs[runs.length - 1];
      if (last && last.face === it.face && last.b === it.b && last.i === it.i && Math.abs(last.size - size) < .6) last.t += t;
      else runs.push({ t, face: it.face, b: it.b, i: it.i, size });
      prev = it;
    }
    return runs;
  }
  const textOf = runs => runs.map(r => r.t).join('');

  /* two text columns: a clear gutter near the middle with long text on both sides */
  function splitColumns(rows, W) {
    let best = null;
    for (let gx = W * .36; gx <= W * .64; gx += 4) {
      let cross = 0; const left = [], right = [];
      for (const r of rows) {
        let c = false;
        for (const s of r.segs) { const len = textOf(runsOf(s.items, r.rtl)).trim().length; if (s.x1 <= gx) left.push(len); else if (s.x0 >= gx) right.push(len); else c = true; }
        if (c) cross++;
      }
      if (left.length >= 8 && right.length >= 8 && cross <= rows.length * .2 && median(left) >= 24 && median(right) >= 24 && (!best || cross < best.cross)) best = { gx, cross };
    }
    if (!best) return [rows];
    const out = []; let L = [], R = [];
    const flush = () => { if (L.length) out.push(L); if (R.length) out.push(R); L = []; R = []; };
    for (const r of rows) {
      if (r.segs.some(s => s.x0 < best.gx && s.x1 > best.gx)) { flush(); if (out.length && out[out.length - 1].full) out[out.length - 1].push(r); else { const f = [r]; f.full = true; out.push(f); } continue; }
      const l = r.segs.filter(s => s.x1 <= best.gx), rr = r.segs.filter(s => s.x0 >= best.gx);
      if (l.length) L.push({ ...r, segs: l });
      if (rr.length) R.push({ ...r, segs: rr });
    }
    flush(); return out;
  }

  /* one column of lines -> paragraphs and tables */
  function blocksOf(rows, pageW, vlines) {
    const blocks = [];
    const segs = rows.flatMap(r => r.segs);
    const left = Math.min(...segs.map(s => s.x0)), right = Math.max(...segs.map(s => s.x1));
    const gaps = []; for (let k = 1; k < rows.length; k++) { const g = rows[k].y - rows[k - 1].y; if (g > 0 && Math.abs(rows[k].size - rows[k - 1].size) < 1 && g < rows[k].size * 2.6) gaps.push(g / rows[k].size); }
    gaps.sort((a, b) => a - b);
    const lead = gaps.length ? gaps[Math.floor(gaps.length * .3)] : 1.2;
    let para = null, lastY = null, lastSize = 0;
    const space = r => lastY === null ? 0 : Math.max(0, Math.min(36, r.y - lastY - r.size * Math.max(1.15, lead)));
    for (let k = 0; k < rows.length; k++) {
      const r = rows[k];
      if (r.segs.length > 1) {                                  // two or more rows with columns make a table
        let n = k; while (n < rows.length && rows[n].segs.length > 1 && (n === k || rows[n].y - rows[n - 1].y < rows[n].size * 3.5)) n++;
        if (n - k >= 2) {
          const part = rows.slice(k, n), spans = part.flatMap(p => p.segs.map(s => [s.x0, s.x1])).sort((a, b) => a[0] - b[0]), cols = [];
          for (const s of spans) { const c = cols[cols.length - 1]; if (c && s[0] <= c[1] + 1) c[1] = Math.max(c[1], s[1]); else cols.push([s[0], s[1]]); }
          // columns: from the drawn borders when the table has them, otherwise from where the text sits
          const top = part[0].y - part[0].size, bot = part[part.length - 1].y + 2;
          const xs = []; const segX = part.flatMap(p => p.segs);
          for (const v of vlines) if (v.y0 <= top + 3 && v.y1 >= bot - 3 && v.y1 - v.y0 > (bot - top) * .6 && !segX.some(g => v.x > g.x0 + 2 && v.x < g.x1 - 2)) { if (!xs.some(q => Math.abs(q - v.x) < 2.5)) xs.push(v.x); }
          xs.sort((a, b) => a - b);
          const lo = Math.min(...part.flatMap(p => p.segs.map(s => s.x0))), hi = Math.max(...part.flatMap(p => p.segs.map(s => s.x1)));
          if (xs.length >= 3 && xs[0] <= lo + 3 && xs[xs.length - 1] >= hi - 3) cols.splice(0, cols.length, ...xs.slice(0, -1).map((v, j) => [v + 1, xs[j + 1] - 1]).filter(c => part.some(p => p.segs.some(g => g.items.some(it => it.x + it.w / 2 >= c[0] - 1 && it.x + it.w / 2 <= c[1] + 1)))));
          else {
            const most = Math.max(...part.map(p => p.segs.length)), used = c => part.map(p => p.segs.some(s => { const mid = (s.x0 + s.x1) / 2; return mid >= c[0] - 1 && mid <= c[1] + 1; }));
            while (cols.length > most) {
              let best = -1, gap = 1e9;
              for (let j = 0; j + 1 < cols.length; j++) { const a = used(cols[j]), b = used(cols[j + 1]); if (a.some((v, r) => v && b[r])) continue; const g = cols[j + 1][0] - cols[j][1]; if (g < gap) { gap = g; best = j; } }
              if (best < 0) break;
              cols.splice(best, 2, [cols[best][0], cols[best + 1][1]]);
            }
          }
          if (cols.length > 1) {
            const byLines = xs.length >= 3 && xs.some(v => cols[0][0] === v + 1);
            const grid = part.map(p => {
              const cells = cols.map(() => []);
              const place = (mid, its) => { let c = cols.findIndex(q => mid >= q[0] - 1 && mid <= q[1] + 1); if (c < 0) { c = 0; for (let j = 0; j < cols.length; j++) if (cols[j][0] <= mid) c = j; } cells[c].push(...its); };
              for (const s of p.segs) { if (byLines) for (const it of s.items) place(it.x + it.w / 2, [it]); else place((s.x0 + s.x1) / 2, s.items); }
              return cells.map((c, j) => ({ runs: runsOf(c, p.rtl), right: c.length > 0 && (() => { const r = cols[j][1] - Math.max(...c.map(i => i.x + i.w)), l = Math.min(...c.map(i => i.x)) - cols[j][0]; return r < 9 && l > r + 6; })() }));
            });
            const edges = byLines ? cols.map(c => c[0] - 1).concat(cols[cols.length - 1][1] + 1) : cols.map((c, j) => j ? (cols[j - 1][1] + c[0]) / 2 : c[0] - 3).concat(cols[cols.length - 1][1] + 6);
            blocks.push({ type: 'table', grid, widths: cols.map((c, j) => Math.max(18, edges[j + 1] - edges[j])), indent: Math.max(0, cols[0][0] - left - 3), rtl: part[0].rtl, before: space(r) });
            lastY = part[part.length - 1].y; lastSize = part[part.length - 1].size; para = null; k = n - 1; continue;
          }
        }
      }
      const runs = [];
      r.segs.forEach((s, j) => { const rs = runsOf(s.items, r.rtl); if (j && rs.length) rs[0].t = '\t' + rs[0].t; if (r.rtl) runs.unshift(...rs); else runs.push(...rs); });
      const x0 = r.segs[0].x0, x1 = r.segs[r.segs.length - 1].x1, txt = textOf(runs).trim();
      if (!txt) continue;
      const centred = Math.abs((x0 + x1) / 2 - pageW / 2) < 5 && x0 - left > r.size * 1.5;
      const flushR = !centred && !r.rtl && right - x1 < 3 && x0 - left > (right - left) * .4;
      const align = centred ? 'center' : flushR ? 'right' : '';
      let fresh = !para || r.segs.length > 1 || para.tabbed || r.rtl !== para.rtl;
      if (!fresh) {
        const gap = r.y - lastY, short = r.rtl ? para.lastX0 - left > Math.max((right - left) * .12, r.size * 2) : right - para.lastX1 > Math.max((right - left) * .12, r.size * 2);
        fresh = gap > r.size * lead + r.size * .35 || gap <= 0 || Math.abs(r.size - lastSize) > .9 || STARTS_ITEM.test(txt) || !!r.segs[0].marker
          || align !== para.align || (align === '' && short) || (align === '' && !r.rtl && x0 - para.lineX0 > r.size * 1.2 && !para.item);
      }
      if (fresh) {
        para = { type: 'p', runs, align, rtl: r.rtl, before: space(r), indent: align || r.rtl ? 0 : Math.max(0, x0 - left), size: r.size, lines: 1, tabbed: r.segs.length > 1, item: !!r.segs[0].marker || STARTS_ITEM.test(txt), first: x0, lineX0: x0, lastX0: x0, lastX1: x1 };
        blocks.push(para);
      } else {
        const tail = para.runs[para.runs.length - 1];
        if (!/[\s\-‐]$/.test(tail.t) && !/^\s/.test(runs[0].t)) tail.t += ' ';
        for (const q of runs) { const l = para.runs[para.runs.length - 1]; if (l.face === q.face && l.b === q.b && l.i === q.i && Math.abs(l.size - q.size) < .6) l.t += q.t; else para.runs.push(q); }
        if (para.lines === 1 && !para.align && !para.rtl) { if (x0 < para.first - 4) { para.hang = para.item ? para.first - x0 : 0; para.firstLine = para.item ? 0 : para.first - x0; para.indent = Math.max(0, x0 - left); } }
        para.lines++; para.lineX0 = x0; para.lastX0 = x0; para.lastX1 = x1;
      }
      lastY = r.y; lastSize = r.size;
    }
    return { blocks, left, right };
  }

  /* ---------- writing the .docx ---------- */
  const tw = pt => Math.round(pt * 20);
  function runXml(q, rtl) {
    const sz = Math.max(2, Math.round(q.size * 2));
    const pr = `<w:rPr><w:rFonts w:ascii="${q.face}" w:hAnsi="${q.face}" w:cs="${q.face}"/>${q.b ? '<w:b/><w:bCs/>' : ''}${q.i ? '<w:i/><w:iCs/>' : ''}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>${rtl ? '<w:rtl/>' : ''}</w:rPr>`;
    return q.t.split('\t').map((part, k) => `<w:r>${pr}${k ? '<w:tab/>' : ''}${part ? `<w:t xml:space="preserve">${x(part)}</w:t>` : ''}</w:r>`).join('');
  }
  function paraXml(p, extra = '') {
    const style = p.head ? `<w:pStyle w:val="Heading${p.head}"/>` : '';
    const bidi = p.rtl ? '<w:bidi/>' : '';
    const ind = p.indent > 3 || p.hang || p.firstLine ? `<w:ind w:left="${tw((p.indent || 0))}"${p.hang ? ` w:hanging="${tw(Math.min(p.hang, p.indent || p.hang))}"` : p.firstLine ? ` w:firstLine="${tw(p.firstLine)}"` : ''}/>` : '';
    const jc = p.align ? `<w:jc w:val="${p.align}"/>` : '';
    return `<w:p><w:pPr>${style}${extra.includes('pageBreak') ? '<w:pageBreakBefore/>' : ''}${bidi}<w:spacing w:before="${tw(p.before || 0)}" w:after="0" w:line="240" w:lineRule="auto"/>${ind}${jc}${extra.replace('pageBreak', '')}</w:pPr>${p.runs.map(q => runXml(q, p.rtl)).join('')}</w:p>`;
  }
  function tableXml(t, maxW) {
    const total = t.widths.reduce((a, b) => a + b, 0), k = total > maxW ? maxW / total : 1, w = t.widths.map(v => tw(v * k));
    const border = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`).join('');
    return `<w:tbl><w:tblPr>${t.rtl ? '<w:bidiVisual/>' : ''}<w:tblW w:w="${w.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblInd w:w="${tw(t.indent * k)}" w:type="dxa"/><w:tblBorders>${border}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${w.map(v => `<w:gridCol w:w="${v}"/>`).join('')}</w:tblGrid>` +
      t.grid.map(row => '<w:tr>' + row.map((c, j) => `<w:tc><w:tcPr><w:tcW w:w="${w[j]}" w:type="dxa"/></w:tcPr>${paraXml({ runs: c.runs, rtl: t.rtl, align: c.right && !t.rtl ? 'right' : '' })}</w:tc>`).join('') + '</w:tr>').join('') + '</w:tbl>';
  }

  /* opt.read(k): the page as { w, h, items, turned, vlines, wide, least } when it does not come from a PDF */
  async function toWord(js, sel, zip, onProgress, opt) {
    const pages = [], sizes = []; let chars = 0, empty = 0;
    for (let k = 0; k < sel.length; k++) {
      const pg = opt ? await opt.read(sel[k]) : await readPage(js, sel[k]);
      const rows = toLines(pg.items, pg.wide, pg.least), blocks = [];
      let L = pg.w, R = 0;
      if (rows.length) for (const flow of splitColumns(rows, pg.w)) {
        const b = blocksOf(flow, pg.w, pg.vlines); blocks.push(...b.blocks); L = Math.min(L, b.left); R = Math.max(R, b.right);
      }
      for (const t of toLines(pg.turned.map(i => ({ ...i })))) blocks.push({ type: 'p', runs: runsOf(t.items, t.rtl), rtl: t.rtl, align: '', before: 6, size: t.size, lines: 1 });
      if (opt) for (const b of blocks) { if (b.type === 'p') { if (b.indent < 9) b.indent = 0; if (b.firstLine < 9) b.firstLine = 0; } else for (const r of b.grid) r.forEach((c, j) => { if (j && /^[-(]?\d[\d.,]*[)%]?$/.test(textOf(c.runs).trim())) c.right = true; }); }
      for (const b of blocks) { const runs = b.type === 'p' ? b.runs : b.grid.flat().flatMap(c => c.runs); for (const q of runs) { chars += q.t.trim().length; for (let i = 0; i < q.t.trim().length; i += 20) sizes.push(q.size); } }
      if (!blocks.length) empty++;
      const tops = rows.map(r => r.y - r.size), bots = rows.map(r => r.y + r.size * .3);
      pages.push({ w: pg.w, h: pg.h, blocks, left: R ? L : 54, right: R ? pg.w - R : 54, top: rows.length ? Math.min(...tops) : 54, bottom: rows.length ? pg.h - Math.max(...bots) : 54 });
      onProgress((k + 1) / sel.length); await tick();
    }
    if (!chars) throw new Error('no text found on the pages (text inside form fields and comments is not converted). If this is a scanned PDF, run "Recognise text (OCR)" on it first');
    const body = median(sizes) || 11;
    for (const p of pages) { const own = opt ? median(p.blocks.flatMap(b => b.type === 'p' ? b.runs : b.grid.flat().flatMap(c => c.runs)).map(q => q.size)) || body : body; for (const b of p.blocks) if (b.type === 'p' && b.lines <= 3 && textOf(b.runs).trim().length < 160) { if (b.size >= own * 1.6) b.head = 1; else if (b.size >= own * 1.22) b.head = 2; } }      // scans: receipts and letters differ in scale, so each page is compared with itself

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const sect = p => {
      const l = clamp(p.left - 1, 14, p.w * .2), r = clamp(p.right - 8, 14, p.w * .2), t = clamp(p.top, 14, 90), b = clamp(p.bottom - 14, 14, 54);
      return { l, r, key: [Math.round(p.w), Math.round(p.h)].join('x'), xml: `<w:sectPr><w:pgSz w:w="${tw(p.w)}" w:h="${tw(p.h)}"${p.w > p.h ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${tw(t)}" w:right="${tw(r)}" w:bottom="${tw(b)}" w:left="${tw(l)}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>` };
    };
    // pages of one size share a section; a change of size starts a new one
    const groups = [];
    for (const p of pages) { const s = sect(p), g = groups[groups.length - 1]; if (g && g.key === s.key) g.pages.push(p); else groups.push({ key: s.key, pages: [p] }); }
    for (const g of groups) {
      const full = g.pages.filter(p => p.blocks.length), use = full.length ? full : g.pages;
      g.sect = sect({ w: g.pages[0].w, h: g.pages[0].h, left: Math.min(...use.map(p => p.left)), right: Math.min(...use.map(p => p.right)), top: Math.min(...use.map(p => p.top)), bottom: Math.min(...use.map(p => p.bottom)) });
    }
    let doc = '';
    groups.forEach((g, gi) => {
      const maxW = g.pages[0].w - g.sect.l - g.sect.r;
      g.pages.forEach((p, pi) => {
        let blocks = p.blocks.length ? p.blocks : [{ type: 'p', runs: [], before: 0 }];
        if (pi && blocks[0].type === 'table') blocks = [{ type: 'p', runs: [], before: 0 }, ...blocks];
        blocks.forEach((b, bi) => {
          const brk = pi > 0 && bi === 0 ? 'pageBreak' : '';
          if (b.type === 'table') { if (bi && blocks[bi - 1].type === 'table') doc += '<w:p/>'; doc += tableXml(b, maxW); if (bi === blocks.length - 1) doc += '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>'; }
          else doc += paraXml(bi === 0 ? { ...b, before: 0 } : b, brk);
        });
      });
      if (gi < groups.length - 1) doc += `<w:p><w:pPr>${g.sect.xml}</w:pPr></w:p>`;
    });
    doc += groups[groups.length - 1].sect.xml;
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const head = n => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:bCs/></w:rPr></w:style>`;
    const files = [
      { name: '[Content_Types].xml', data: enc(HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>') },
      { name: '_rels/.rels', data: enc(HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>') },
      { name: 'word/_rels/document.xml.rels', data: enc(HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>') },
      { name: 'word/styles.xml', data: enc(HEAD + `<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="${Math.round(body * 2)}"/><w:szCs w:val="${Math.round(body * 2)}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${head(1)}${head(2)}</w:styles>`) },
      { name: 'word/document.xml', data: enc(HEAD + `<w:document ${W}><w:body>${doc}</w:body></w:document>`) }
    ];
    const blob = new Blob([zip(files)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    return { blob, empty, chars };
  }

  /* ---------- writing the .pptx ---------- */
  const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const rels = list => enc(HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + list.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${REL}${type}" Target="${target}"/>`).join('') + '</Relationships>');
  const TREE = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>';
  function theme() {
    const clr = [['dk1', '000000'], ['lt1', 'FFFFFF'], ['dk2', '1F2937'], ['lt2', 'F3F4F6'], ['accent1', '2563EB'], ['accent2', 'DB2777'], ['accent3', '0891B2'], ['accent4', '7C3AED'], ['accent5', '16A34A'], ['accent6', 'EA580C'], ['hlink', '1D4ED8'], ['folHlink', '6D28D9']];
    const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>', three = s => s + s + s;
    const font = '<a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/>';
    return HEAD + `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Plain"><a:themeElements><a:clrScheme name="Plain">${clr.map(([n, v]) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`).join('')}</a:clrScheme><a:fontScheme name="Plain"><a:majorFont>${font}</a:majorFont><a:minorFont>${font}</a:minorFont></a:fontScheme><a:fmtScheme name="Plain"><a:fillStyleLst>${three(fill)}</a:fillStyleLst><a:lnStyleLst>${three('<a:ln w="9525">' + fill + '</a:ln>')}</a:lnStyleLst><a:effectStyleLst>${three('<a:effectStyle><a:effectLst/></a:effectStyle>')}</a:effectStyleLst><a:bgFillStyleLst>${three(fill)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
  }
  /* slides: [{ bytes, ext: 'png'|'jpeg', w, h (points), text }] */
  function pptx(slides, zip) {
    const EMU = 12700, LO = 914400, HI = 51206400;
    let cx = slides[0].w * EMU, cy = slides[0].h * EMU;
    const k = Math.min(1, HI / cx, HI / cy) * Math.max(1, LO / Math.min(cx, cy));
    cx = Math.min(HI, Math.round(cx * k)); cy = Math.min(HI, Math.round(cy * k));
    const ct = 'application/vnd.openxmlformats-officedocument.';
    const files = [
      { name: '[Content_Types].xml', data: enc(HEAD + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/ppt/presentation.xml" ContentType="${ct}presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${ct}presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${ct}presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="${ct}theme+xml"/>${slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="${ct}presentationml.slide+xml"/>`).join('')}</Types>`) },
      { name: '_rels/.rels', data: rels([['officeDocument', 'ppt/presentation.xml']]) },
      { name: 'ppt/presentation.xml', data: enc(HEAD + `<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`) },
      { name: 'ppt/_rels/presentation.xml.rels', data: rels([['slideMaster', 'slideMasters/slideMaster1.xml'], ['theme', 'theme/theme1.xml'], ...slides.map((_, i) => ['slide', `slides/slide${i + 1}.xml`])]) },
      { name: 'ppt/slideMasters/slideMaster1.xml', data: enc(HEAD + `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${TREE}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`) },
      { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: rels([['slideLayout', '../slideLayouts/slideLayout1.xml'], ['theme', '../theme/theme1.xml']]) },
      { name: 'ppt/slideLayouts/slideLayout1.xml', data: enc(HEAD + `<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${TREE}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`) },
      { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: rels([['slideMaster', '../slideMasters/slideMaster1.xml']]) },
      { name: 'ppt/theme/theme1.xml', data: enc(theme()) }
    ];
    slides.forEach((s, i) => {
      const f = Math.min(cx / (s.w * EMU), cy / (s.h * EMU)), w = Math.round(s.w * EMU * f), h = Math.round(s.h * EMU * f);
      files.push({ name: `ppt/slides/slide${i + 1}.xml`, data: enc(HEAD + `<p:sld ${NS}><p:cSld><p:spTree>${TREE}<p:pic><p:nvPicPr><p:cNvPr id="2" name="Page ${i + 1}" descr="${x((s.text || 'Picture of page ' + (i + 1)).slice(0, 1500))}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${Math.round((cx - w) / 2)}" y="${Math.round((cy - h) / 2)}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`) });
      files.push({ name: `ppt/slides/_rels/slide${i + 1}.xml.rels`, data: rels([['slideLayout', '../slideLayouts/slideLayout1.xml'], ['image', `../media/image${i + 1}.${s.ext}`]]) });
      files.push({ name: `ppt/media/image${i + 1}.${s.ext}`, data: s.bytes });
    });
    return new Blob([zip(files)], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
  }
  /* paragraphs and tables of one page, for plain text and spreadsheets: [{ type: 'p', text } | { type: 'table', rows }] */
  function layout(pg) {
    const rows = toLines(pg.items, pg.wide, pg.least), out = []; if (!rows.length) return out;
    for (const flow of splitColumns(rows, pg.w)) for (const b of blocksOf(flow, pg.w, pg.vlines).blocks) out.push(b.type === 'p' ? { type: 'p', text: textOf(b.runs).trim(), before: b.before } : { type: 'table', rows: b.grid.map(r => r.map(c => textOf(c.runs).trim())), before: b.before });
    return out;
  }
  return { toWord, pptx, layout };
})();
