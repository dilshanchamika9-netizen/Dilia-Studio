/* Dilia Invoice generator. Everything is made in this tab. Nothing is sent, stored or uploaded.
   All text from the form is put on the page with textContent only, never innerHTML. */
(() => {
'use strict';
const M = window.InvoiceMath, P = M.PRESETS;
const $ = s => document.querySelector(s);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const FORM = $('#ivForm'), PAPER = $('#ivPaper'), INFO = $('#ivInfo');
const UNITS = { LKR: ['rupees', 'cents'] };
const MAXROWS = 200;

const today = () => { const t = new Date(); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
const REGION = (() => { try { const r = (navigator.language || '').split('-')[1]; return r && P[r.toUpperCase()] ? r.toUpperCase() : 'AE'; } catch (e) { return 'AE'; } })();
const newItem = () => ({ desc: '', qty: '1', price: '', disc: '', rate: null, code: '' });

const st = {
  type: 'invoice', country: REGION, cur: P[REGION].cur, curTouched: false, inclusive: false, supplyType: 'intra', taxName: 'Tax', customRates: '10, 0',
  sName: '', sAddr: '', sTax: '', sExtra: '', sEmail: '', sPhone: '', bName: '', bAddr: '', bTax: '', bExtra: '',
  num: 'INV-001', date: today(), supply: '', due: '', valid: '', po: '', place: '', method: '', paid: '', notes: '', terms: '', logo: null, items: [newItem()]
};
const preset = () => P[st.country];
const TYPES = { invoice: 'Invoice', quote: 'Quote', receipt: 'Receipt' };
const NUMDEF = { invoice: 'INV-001', quote: 'QUO-001', receipt: 'REC-001' };

/* ---------- rates ---------- */
function rates() {
  const p = preset(); if (!p.custom) return p.rates;
  const out = [], seen = new Set();
  String(st.customRates).split(',').forEach(s => { const n = M.parse(s); if (!isNaN(n) && n >= 0 && n <= 100 && !seen.has(n) && out.length < 8) { seen.add(n); out.push({ v: n, label: n + '%' }); } });
  return out.length ? out : [{ v: 0, label: '0%' }];
}
const rateOf = it => { const l = rates(), n = M.parse(it.rate); return !isNaN(n) && l.some(x => x.v === n) ? n : l[0].v; };

/* ---------- form building ---------- */
const conds = [], labels = [];
let curSection = FORM;
function section(title) { const s = el('fieldset', 'iv-sec'); s.append(el('legend', '', title)); FORM.append(s); curSection = s; return s; }
function wrap(id, label, node, opts = {}) {
  const w = el('div', 'tf' + (opts.wide ? ' wide' : '') + (opts.half ? ' half' : '')); const l = el('label', 'lbl'); l.htmlFor = id; node.id = id;
  const setText = () => { l.textContent = typeof label === 'function' ? label() : label; }; setText(); labels.push(setText);
  w.append(l, node); if (opts.hint) w.append(el('span', 'iv-hint', opts.hint)); (opts.parent || curSection).append(w);
  if (opts.show) conds.push([w, opts.show]); return node;
}
function text(id, key, label, opts = {}) {
  const i = el('input'); i.type = opts.type || 'text'; i.value = st[key]; i.autocomplete = 'off'; i.spellcheck = false; i.maxLength = opts.max || 300;
  if (opts.type === 'date') { i.min = '1900-01-01'; i.max = '2999-12-31'; } if (opts.inputMode) i.inputMode = opts.inputMode;
  i.addEventListener('input', () => { st[key] = i.value; if (opts.after) opts.after(); update(); }); ctl[key] = i; return wrap(id, label, i, opts);
}
function area(id, key, label, opts = {}) {
  const a = el('textarea'); a.value = st[key]; a.rows = opts.rows || 3; a.maxLength = opts.max || 1500; a.spellcheck = false;
  a.addEventListener('input', () => { st[key] = a.value; update(); }); ctl[key] = a; return wrap(id, label, a, { wide: true, ...opts });
}
const ctl = {};
function seg(id, label, opts, key, after) {
  const w = el('div', 'tf wide'); w.append(el('span', 'lbl', label)); const g = el('div', 'iv-seg'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', label);
  Object.entries(opts).forEach(([v, t]) => { const b = el('button', 'iv-sg', t); b.type = 'button'; b.dataset.v = v; b.addEventListener('click', () => { st[key] = v; after && after(v); sync(); update(); }); g.append(b); });
  w.append(g); curSection.append(w); ctl[key + 'Seg'] = g; return g;
}

/* ---------- items ---------- */
let ITEMS;
function buildItems() {
  ITEMS.replaceChildren(); const p = preset();
  st.items.forEach((it, idx) => {
    const row = el('div', 'iv-row'); row.dataset.i = idx;
    const f = (cls, label, node) => { const w = el('div', 'tf ' + cls); const l = el('label', 'lbl', label); const id = 'it' + idx + cls.replace(/\s/g, ''); l.htmlFor = id; node.id = id; w.append(l, node); row.append(w); return node; };
    const inp = (key, ph, mode, max) => { const i = el('input'); i.type = 'text'; i.value = it[key]; i.placeholder = ph || ''; i.autocomplete = 'off'; i.spellcheck = false; i.maxLength = max || 60; if (mode) i.inputMode = mode; i.addEventListener('input', () => { it[key] = i.value; update(); }); return i; };
    f('d', 'Description', inp('desc', 'What you sold', '', 200));
    f('q', 'Qty', inp('qty', '1', 'decimal'));
    f('p', 'Unit price', inp('price', '0.00', 'decimal'));
    f('dc', 'Discount %', inp('disc', '0', 'decimal'));
    const sel = el('select', 'dd'); rates().forEach(r => { const o = el('option', '', r.label); o.value = String(r.v); sel.append(o); }); sel.value = String(rateOf(it)); it.rate = sel.value;
    sel.addEventListener('change', () => { it.rate = sel.value; update(); }); f('r', preset().tax + ' rate', sel);
    if (p.hsn) f('c', 'HSN / SAC code', inp('code', '', '', 12));
    const rm = el('button', 'btn ghost sm iv-rm', 'Remove'); rm.type = 'button'; rm.setAttribute('aria-label', 'Remove line ' + (idx + 1));
    rm.addEventListener('click', () => { if (st.items.length > 1) st.items.splice(idx, 1); else st.items[0] = newItem(); buildItems(); update(); }); row.append(rm);
    ITEMS.append(row);
  });
}

function buildForm() {
  const act = el('div', 'iv-act');
  const pb = el('button', 'btn', 'Print or save as PDF'); pb.type = 'button'; pb.id = 'ivPrint'; pb.addEventListener('click', printDoc);
  const sv = el('button', 'btn ghost sm', 'Save draft'); sv.type = 'button'; sv.id = 'ivSave'; sv.addEventListener('click', saveDraft);
  const ld = el('label', 'btn ghost sm', 'Load draft'); ld.htmlFor = 'ivLoad'; const lf = el('input'); lf.type = 'file'; lf.accept = 'application/json,.json'; lf.id = 'ivLoad'; lf.hidden = true; lf.addEventListener('change', () => { loadDraft(lf.files[0]); lf.value = ''; });
  const cl = el('button', 'btn ghost sm', 'Start over'); cl.type = 'button'; cl.id = 'ivClear'; cl.addEventListener('click', () => { if (confirm('Clear everything on this page?')) reset(); });
  act.append(pb, sv, ld, lf, cl); FORM.append(act);

  section('Document');
  seg('ivType', 'What are you making?', TYPES, 'type', v => { if (Object.values(NUMDEF).includes(st.num)) { st.num = NUMDEF[v]; ctl.num.value = st.num; } });
  const c = el('select', 'dd'); Object.entries(P).sort((a, b) => (a[0] === 'XX') - (b[0] === 'XX') || a[1].name.localeCompare(b[1].name)).forEach(([k, v]) => { const o = el('option', '', v.name); o.value = k; c.append(o); }); c.value = st.country;
  c.addEventListener('change', () => { st.country = c.value; if (!st.curTouched) { st.cur = preset().cur; ctl.cur.value = st.cur; } st.items.forEach(i => { i.rate = null; }); buildItems(); sync(); update(); });
  wrap('country', 'Country', c, { half: true }); ctl.country = c;
  text('cur', 'cur', 'Currency code', { half: true, max: 3, hint: 'Any code, for example USD, EUR, LKR.', after: () => { st.curTouched = true; } });
  text('taxName', 'taxName', 'Tax name', { half: true, max: 20, show: () => preset().custom, hint: 'For example VAT, GST, Sales tax.' });
  text('customRates', 'customRates', 'Tax rates in %', { half: true, max: 40, show: () => preset().custom, hint: 'Separate with commas, for example 15, 5, 0.', after: buildItems });
  const inc = el('input'); inc.type = 'checkbox'; inc.checked = st.inclusive; inc.addEventListener('change', () => { st.inclusive = inc.checked; update(); });
  const iw = el('div', 'tf wide iv-chk'); const il = el('label', 'iv-cl'); inc.id = 'inclusive'; il.append(inc, document.createTextNode(' Prices already include tax')); iw.append(il); curSection.append(iw);
  const gs = el('div', 'tf wide'); conds.push([gs, () => preset().gst]); const gl = el('span', 'lbl', 'Where is the sale?'); gs.append(gl);
  const gg = el('div', 'iv-seg'); gg.setAttribute('role', 'group'); gg.setAttribute('aria-label', 'Where is the sale?');
  [['intra', 'Same state (CGST + SGST)'], ['inter', 'Other state (IGST)']].forEach(([v, t]) => { const b = el('button', 'iv-sg', t); b.type = 'button'; b.dataset.v = v; b.addEventListener('click', () => { st.supplyType = v; sync(); update(); }); gg.append(b); }); gs.append(gg); curSection.append(gs); ctl.gstSeg = gg;

  section('Your business');
  text('sName', 'sName', 'Business name', { wide: true });
  area('sAddr', 'sAddr', 'Address', { rows: 3 });
  text('sTax', 'sTax', () => preset().sTax, { half: true });
  text('sExtra', 'sExtra', () => preset().sExtra || '', { half: true, show: () => !!preset().sExtra });
  text('sEmail', 'sEmail', 'Email', { half: true, type: 'text' }); text('sPhone', 'sPhone', 'Phone', { half: true });
  const lw = el('div', 'tf wide'); const ll = el('label', 'lbl', 'Logo (optional)'); ll.htmlFor = 'logo'; const lg = el('input'); lg.type = 'file'; lg.id = 'logo'; lg.accept = 'image/png,image/jpeg,image/webp';
  lg.addEventListener('change', () => { const f = lg.files[0]; if (st.logo) URL.revokeObjectURL(st.logo); st.logo = null; if (f && /^image\/(png|jpeg|webp)$/.test(f.type) && f.size <= 3e6) st.logo = URL.createObjectURL(f); else if (f) { lg.value = ''; note('The logo must be a PNG, JPG or WebP picture under 3 MB.'); } update(); });
  lw.append(ll, lg); curSection.append(lw);

  section('Customer');
  text('bName', 'bName', 'Name', { wide: true }); area('bAddr', 'bAddr', 'Address', { rows: 3 });
  text('bTax', 'bTax', () => preset().bTax, { half: true }); text('bExtra', 'bExtra', () => preset().bExtra || '', { half: true, show: () => !!preset().bExtra });

  section('Details');
  text('num', 'num', () => TYPES[st.type] + ' number', { half: true, max: 40 });
  text('date', 'date', () => st.type === 'receipt' ? 'Date paid' : TYPES[st.type] + ' date', { half: true, type: 'date' });
  text('supply', 'supply', () => preset().words ? 'Date of delivery' : 'Date of supply (if different)', { half: true, type: 'date', show: () => st.type !== 'quote' });
  text('due', 'due', 'Due date', { half: true, type: 'date', show: () => st.type === 'invoice' });
  text('valid', 'valid', 'Valid until', { half: true, type: 'date', show: () => st.type === 'quote' });
  text('place', 'place', () => preset().place || '', { half: true, show: () => !!preset().place });
  text('po', 'po', 'Purchase order or reference', { half: true, max: 60 });
  text('method', 'method', 'Payment method', { half: true, max: 60, show: () => st.type === 'receipt' || !!preset().pay });

  section('Lines');
  ITEMS = el('div', 'iv-items'); curSection.append(ITEMS); buildItems();
  const add = el('button', 'btn ghost sm', 'Add a line'); add.type = 'button'; add.id = 'ivAdd'; add.addEventListener('click', () => { if (st.items.length < MAXROWS) { st.items.push(newItem()); buildItems(); update(); const last = ITEMS.querySelector('.iv-row:last-child input'); last && last.focus(); } }); curSection.append(add);

  section('Payment and notes');
  text('paid', 'paid', 'Amount already paid', { half: true, inputMode: 'decimal', show: () => st.type === 'invoice' });
  area('terms', 'terms', 'Payment details (bank, terms)', { rows: 3 });
  area('notes', 'notes', 'Notes', { rows: 3 });
  const safe = el('p', 'safe'); safe.textContent = 'Made in this tab. Nothing is uploaded or stored. Use Save draft to keep your work as a file on your device.'; FORM.append(safe);
}

/* ---------- sync form with state ---------- */
function sync() {
  document.querySelectorAll('.iv-seg').forEach(g => g.querySelectorAll('.iv-sg').forEach(b => { const key = g === ctl.typeSeg ? st.type : g === ctl.gstSeg ? st.supplyType : null; b.setAttribute('aria-pressed', String(b.dataset.v === key)); }));
  conds.forEach(([w, fn]) => { w.hidden = !fn(); }); labels.forEach(f => f());
}
function note(msg) { INFO.dataset.flash = msg; update(); }

/* ---------- money ---------- */
let D = 2;
function fmt(n) {
  const o = { minimumFractionDigits: D, maximumFractionDigits: D };
  try { return new Intl.NumberFormat(undefined, { ...o, style: 'currency', currency: st.cur, currencyDisplay: 'code' }).format(n); } catch (e) { return new Intl.NumberFormat(undefined, o).format(n) + (st.cur ? ' ' + st.cur : ''); }
}
const plainNum = n => new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(n);
const dstr = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); if (!m) return ''; const d = new Date(+m[1], +m[2] - 1, +m[3]); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };

/* ---------- paper ---------- */
function lines(parent, s, cls) { String(s || '').split(/\r?\n/).forEach(l => { if (l.trim()) parent.append(el('div', cls || '', l)); }); }
function kv(parent, k, v) { if (!v) return; const d = el('div', 'iv-kv'); d.append(el('span', '', k), el('b', '', v)); parent.append(d); }

function compute() {
  const items = st.items.map(i => ({ qty: M.parse(i.qty), price: M.parse(i.price), disc: i.disc.trim() === '' ? 0 : M.parse(i.disc), rate: rateOf(i) }));
  const errs = [];
  st.items.forEach((i, n) => {
    const bad = (k, what) => { if (i[k].trim() !== '' && isNaN(M.parse(i[k]))) errs.push('Line ' + (n + 1) + ': ' + what + ' is not a number.'); };
    bad('qty', 'quantity'); bad('price', 'price'); bad('disc', 'discount');
    if (!isNaN(items[n].qty) && items[n].qty < 0) errs.push('Line ' + (n + 1) + ': quantity is below 0.');
    if (!isNaN(items[n].disc) && (items[n].disc < 0 || items[n].disc > 100)) errs.push('Line ' + (n + 1) + ': discount must be between 0 and 100.');
  });
  const p = M.parse(st.paid); if (st.paid.trim() !== '' && isNaN(p)) errs.push('Amount already paid is not a number.');
  const split = preset().gst ? st.supplyType : '';
  return { r: M.compute(items, st.inclusive, D, split), items, errs, paid: isNaN(p) ? 0 : p };
}

function renderPaper(c) {
  const p = preset(), isInv = st.type === 'invoice', title = st.type === 'invoice' ? p.title : TYPES[st.type];
  const head = el('div', 'iv-head'), from = el('div', 'iv-from');
  if (st.logo) { const im = el('img', 'iv-logo'); im.src = st.logo; im.alt = 'Logo'; from.append(im); }
  if (st.sName.trim()) from.append(el('div', 'iv-name', st.sName)); lines(from, st.sAddr);
  if (st.sTax.trim()) from.append(el('div', '', p.sTax.replace(/ \(if.*\)$/, '') + ': ' + st.sTax));
  if (p.sExtra && st.sExtra.trim()) from.append(el('div', '', p.sExtra + ': ' + st.sExtra));
  if (st.sEmail.trim()) from.append(el('div', '', st.sEmail)); if (st.sPhone.trim()) from.append(el('div', '', st.sPhone));
  const meta = el('div', 'iv-meta'); meta.append(el('h2', 'iv-title', title));
  kv(meta, 'No.', st.num.trim()); kv(meta, st.type === 'receipt' ? 'Date paid' : 'Date', dstr(st.date));
  if (st.type !== 'quote') kv(meta, p.words ? 'Delivery date' : 'Date of supply', dstr(st.supply));
  if (isInv) kv(meta, 'Due', dstr(st.due)); if (st.type === 'quote') kv(meta, 'Valid until', dstr(st.valid));
  kv(meta, 'Reference', st.po.trim()); if (p.place) kv(meta, p.place, st.place.trim()); if (st.type === 'receipt' || p.pay) kv(meta, 'Payment method', st.method.trim());
  head.append(from, meta);

  const bill = el('div', 'iv-bill'); bill.append(el('div', 'iv-cap', st.type === 'quote' ? 'Prepared for' : st.type === 'receipt' ? 'Received from' : 'Bill to'));
  if (st.bName.trim()) bill.append(el('div', 'iv-name', st.bName)); lines(bill, st.bAddr);
  if (st.bTax.trim()) bill.append(el('div', '', p.bTax.replace(/ \(if.*\)$/, '') + ': ' + st.bTax));
  if (p.bExtra && st.bExtra.trim()) bill.append(el('div', '', p.bExtra + ': ' + st.bExtra));

  const tb = el('table', 'iv-tbl'), cap = el('caption', 'sr-only', 'Lines'); tb.append(cap);
  const th = el('tr'); [['Description', ''], ['Qty', 'n'], ['Price', 'n'], ['Disc.', 'n'], [p.tax + ' %', 'n'], [st.inclusive ? 'Amount (tax incl.)' : 'Amount', 'n']].forEach(([t, k]) => { const h = el('th', k, t); h.scope = 'col'; th.append(h); });
  const thead = el('thead'); thead.append(th); tb.append(thead); const tbody = el('tbody'); let shown = 0;
  st.items.forEach((it, n) => {
    if (!it.desc.trim() && !it.price.trim()) return; shown++;
    const tr = el('tr'), d = el('td'); d.append(el('div', '', it.desc)); if (p.hsn && it.code.trim()) d.append(el('div', 'iv-sub', 'HSN/SAC ' + it.code)); tr.append(d);
    const q = c.items[n]; const num = (x, f) => el('td', 'n', isNaN(x) ? '' : f(x));
    tr.append(num(q.qty, plainNum), num(q.price, v => fmt(v)), el('td', 'n', q.disc ? plainNum(q.disc) + '%' : ''), el('td', 'n', plainNum(q.rate) + '%'), el('td', 'n', fmt(c.r.lines[n]))); tbody.append(tr);
  });
  if (!shown) { const tr = el('tr'), td = el('td', 'iv-empty', 'Add a line to see it here.'); td.colSpan = 6; tr.append(td); tbody.append(tr); }
  tb.append(tbody);

  const tot = el('div', 'iv-tot'); const row = (k, v, cls) => { const d = el('div', 'iv-tr' + (cls ? ' ' + cls : '')); d.append(el('span', '', k), el('b', '', v)); tot.append(d); };
  const r = c.r, multi = r.groups.length > 1;
  row(st.inclusive ? 'Subtotal (before ' + p.tax + ')' : 'Subtotal', fmt(r.net));
  r.groups.forEach(g => {
    if (p.gst && st.supplyType === 'intra') { row('CGST ' + plainNum(g.rate / 2) + '%', fmt(g.cgst)); row('SGST ' + plainNum(g.rate / 2) + '%', fmt(g.sgst)); }
    else row((p.gst ? 'IGST ' : p.tax + ' ') + plainNum(g.rate) + '%' + (multi ? ' on ' + fmt(g.net) : ''), fmt(g.tax));
  });
  row(isInv ? 'Total' : st.type === 'receipt' ? 'Total paid' : 'Total', fmt(r.total), 'big');
  if (isInv && c.paid) { row('Paid', fmt(c.paid)); row('Balance due', fmt(Math.round((r.total - c.paid) * Math.pow(10, D)) / Math.pow(10, D)), 'big'); }

  PAPER.replaceChildren(head, bill, tb, tot);
  if (p.words && UNITS[st.cur]) PAPER.append(el('p', 'iv-words', 'Total in words: ' + M.totalWords(r.total, UNITS[st.cur][0], UNITS[st.cur][1], D)));
  if (st.terms.trim()) { const b = el('div', 'iv-blk'); b.append(el('div', 'iv-cap', 'Payment details')); lines(b, st.terms); PAPER.append(b); }
  if (st.notes.trim()) { const b = el('div', 'iv-blk'); b.append(el('div', 'iv-cap', 'Notes')); lines(b, st.notes); PAPER.append(b); }
}

/* ---------- side panel ---------- */
function renderInfo(c) {
  const p = preset(), box = [];
  const s = { ...st }, miss = M.missing(s, st.country);
  const a = el('div', 'iv-card');
  if (c.errs.length) { const e = el('div', 'iv-bad'); e.setAttribute('role', 'alert'); c.errs.slice(0, 4).forEach(x => e.append(el('div', '', x))); a.append(e); }
  if (INFO.dataset.flash) { const e = el('div', 'iv-bad'); e.setAttribute('role', 'alert'); e.textContent = INFO.dataset.flash; a.append(e); delete INFO.dataset.flash; }
  if (st.type === 'invoice') {
    a.append(el('h3', '', p.name + ': ' + (miss.length ? 'still needed for a tax invoice' : 'required fields are filled')));
    if (miss.length) { const u = el('ul', 'iv-miss'); miss.forEach(m => u.append(el('li', '', m))); a.append(u); } else a.append(el('p', 'iv-ok', 'Every field this tool can check is filled in.'));
  } else a.append(el('h3', '', TYPES[st.type] + ': ' + p.name), el('p', 'iv-ok', st.type === 'quote' ? 'A quote is an offer, not a tax invoice. Make the invoice when the work is done.' : 'Tax rules for receipts differ by country. Check yours before you rely on this one.'));
  if (st.type === 'invoice' && p.notes.length) { const u = el('ul', 'iv-notes'); p.notes.forEach(n => u.append(el('li', '', n))); a.append(el('h4', '', 'Also required, not checked by this tool'), u); }
  if (p.warn) { const w = el('div', 'iv-warn'); w.append(el('b', '', 'Printed invoices may not be enough. '), document.createTextNode(p.warn)); a.append(w); }
  if (p.src.length) {
    const s2 = el('div', 'iv-src'); s2.append(el('h4', '', 'Checked against official sources on ' + dstr(M.CHECKED)));
    const u = el('ul'); p.src.forEach(([t, h]) => { const li = el('li'), l = el('a', '', t); l.href = h; l.target = '_blank'; l.rel = 'noopener noreferrer'; li.append(l); u.append(li); }); s2.append(u); a.append(s2);
  }
  a.append(el('p', 'iv-disc', 'This is a layout tool, not tax or legal advice. Rates and rules change. Check with your tax authority or adviser.'));
  INFO.replaceChildren(a);
}

/* ---------- run ---------- */
let timer = 0;
function update() {
  D = M.decimals(st.cur || 'USD'); if (!/^[A-Za-z]{3}$/.test(st.cur)) D = 2;
  sync(); const c = compute(); renderPaper(c); renderInfo(c);
  document.querySelectorAll('.iv-row').forEach(row => { const i = st.items[+row.dataset.i]; row.querySelectorAll('input').forEach(inp => { if (/(q|p|dc)$/.test(inp.id)) { const k = /q$/.test(inp.id) ? 'qty' : /p$/.test(inp.id) ? 'price' : 'disc'; inp.setAttribute('aria-invalid', String(i[k].trim() !== '' && isNaN(M.parse(i[k])))); } }); });
  const paidBad = st.paid.trim() !== '' && isNaN(M.parse(st.paid)); ctl.paid && ctl.paid.setAttribute('aria-invalid', String(paidBad));
  window.__iv = { st, c };   // read by the tests only
}

/* ---------- print, draft ---------- */
function printDoc() {
  const old = document.title; document.title = (st.type === 'invoice' ? preset().title : TYPES[st.type]).replace(/[\\/:*?"<>|]/g, '') + ' ' + st.num.replace(/[\\/:*?"<>|]/g, '');
  const back = () => { document.title = old; window.removeEventListener('afterprint', back); }; window.addEventListener('afterprint', back); window.print(); setTimeout(back, 4000);
}
const KEYS = ['type', 'country', 'cur', 'inclusive', 'supplyType', 'taxName', 'customRates', 'sName', 'sAddr', 'sTax', 'sExtra', 'sEmail', 'sPhone', 'bName', 'bAddr', 'bTax', 'bExtra', 'num', 'date', 'supply', 'due', 'valid', 'po', 'place', 'method', 'paid', 'notes', 'terms'];
function saveDraft() {
  const o = { dilia: 'invoice-draft', v: 1 }; KEYS.forEach(k => { o[k] = st[k]; }); o.items = st.items.map(i => ({ desc: i.desc, qty: i.qty, price: i.price, disc: i.disc, rate: i.rate, code: i.code }));
  const a = el('a'); const u = URL.createObjectURL(new Blob([JSON.stringify(o)], { type: 'application/json' })); a.href = u; a.download = 'Dilia-' + (st.num.replace(/[^\w.-]+/g, '-') || 'invoice') + '-draft.json'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000);
}
async function loadDraft(f) {
  if (!f) return; if (f.size > 2e6) return note('That file is too large to be a draft.');
  let o; try { o = JSON.parse(await f.text()); } catch (e) { return note('That file is not a Dilia draft.'); }
  if (!o || o.dilia !== 'invoice-draft' || !P[o.country] || !TYPES[o.type] || !Array.isArray(o.items)) return note('That file is not a Dilia draft.');
  const fresh = defaults(); KEYS.forEach(k => { const v = o[k]; if (typeof v === typeof fresh[k]) fresh[k] = typeof v === 'string' ? v.slice(0, 1500) : v; });
  fresh.items = o.items.slice(0, MAXROWS).map(i => ({ desc: String(i.desc || '').slice(0, 200), qty: String(i.qty == null ? '' : i.qty).slice(0, 60), price: String(i.price == null ? '' : i.price).slice(0, 60), disc: String(i.disc == null ? '' : i.disc).slice(0, 60), rate: i.rate == null ? null : String(i.rate).slice(0, 10), code: String(i.code || '').slice(0, 12) }));
  if (!fresh.items.length) fresh.items = [newItem()]; fresh.curTouched = true; apply(fresh);
}
function defaults() { return { type: 'invoice', country: REGION, cur: P[REGION].cur, curTouched: false, inclusive: false, supplyType: 'intra', taxName: 'Tax', customRates: '10, 0', sName: '', sAddr: '', sTax: '', sExtra: '', sEmail: '', sPhone: '', bName: '', bAddr: '', bTax: '', bExtra: '', num: 'INV-001', date: today(), supply: '', due: '', valid: '', po: '', place: '', method: '', paid: '', notes: '', terms: '', logo: null, items: [newItem()] }; }
function apply(o) {
  if (st.logo && o.logo !== st.logo) { URL.revokeObjectURL(st.logo); } Object.assign(st, o);
  Object.keys(ctl).forEach(k => { if (k in st && ctl[k] && 'value' in ctl[k] && typeof st[k] === 'string') ctl[k].value = st[k]; }); ctl.country.value = st.country; ctl.cur.value = st.cur;
  $('#inclusive').checked = st.inclusive; const lg = $('#logo'); if (lg && !st.logo) lg.value = ''; buildItems(); update();
}
function reset() { apply(defaults()); }

buildForm(); update();
})();
