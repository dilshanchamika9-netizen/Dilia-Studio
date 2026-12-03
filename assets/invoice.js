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
  num: 'INV-001', date: today(), supply: '', due: '', valid: '', po: '', place: '', method: '', paid: '', notes: '', terms: '', logo: null, footer: null, layout: 'classic', logoPos: 'left', logoSize: 'm', accent: '#1f3a5f', font: 'sans', size: 'A4', showDisc: true, showTax: true, showRef: true, showTerms: true, showNotes: true, items: [newItem()]
};
const preset = () => P[st.country];
const TYPES = { invoice: 'Invoice', proforma: 'Proforma invoice', credit: 'Credit note', quote: 'Quote', receipt: 'Receipt', po: 'Purchase order', delivery: 'Delivery note' };
const NUMDEF = { invoice: 'INV-001', proforma: 'PRO-001', credit: 'CN-001', quote: 'QUO-001', receipt: 'REC-001', po: 'PO-001', delivery: 'DN-001' };
const PAPERTITLE = { proforma: 'Proforma Invoice', credit: 'Credit Note', quote: 'Quote', receipt: 'Receipt', po: 'Purchase Order', delivery: 'Delivery Note' };
const docTitle = () => st.type === 'invoice' ? preset().title : PAPERTITLE[st.type];
const flags = () => ({ chk: st.type === 'invoice' || st.type === 'credit', pay: st.type === 'invoice' || st.type === 'proforma', money: st.type !== 'delivery' });
const LAYOUTS = ['classic', 'elegant', 'boxed', 'corporate', 'stripe', 'bold', 'modern', 'minimal', 'sidebar'], POS = ['left', 'center', 'right'], LSIZE = ['s', 'm', 'l'], FONTS = ['sans', 'serif', 'mono', 'system'], SIZES = ['A4', 'Letter'];
const SWATCH = ['#1f3a5f', '#2563eb', '#0f766e', '#c2410c', '#7c3aed', '#0b1220', '#e5007d'];
const TNAME = { classic: 'Classic', elegant: 'Elegant', boxed: 'Boxed', corporate: 'Corporate', stripe: 'Stripe', bold: 'Bold', modern: 'Header band', minimal: 'Minimal', sidebar: 'Side panel' };

/* ---------- rates ---------- */
function rates() {
  const p = preset(); if (!p.custom) return p.rates;
  const out = [], seen = new Set();
  String(st.customRates).split(',').forEach(s => { const n = M.parse(s); if (!isNaN(n) && n >= 0 && n <= 100 && !seen.has(n) && out.length < 8) { seen.add(n); out.push({ v: n, label: n + '%' }); } });
  return out.length ? out : [{ v: 0, label: '0%' }];
}
const rateOf = it => { const l = rates(), n = M.parse(it.rate); return !isNaN(n) && l.some(x => x.v === n) ? n : l[0].v; };

/* ---------- form building ---------- */
const conds = [], labels = [], segs = [], chks = [];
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

/* template picker with small drawings */
const SVGNS = 'http://www.w3.org/2000/svg';
function thumb(id) {
  const v = document.createElementNS(SVGNS, 'svg'); v.setAttribute('viewBox', '0 0 60 78'); v.setAttribute('aria-hidden', 'true'); v.setAttribute('class', 'iv-th');
  const r = (x, y, w, h, c, rx) => { const e = document.createElementNS(SVGNS, 'rect'); e.setAttribute('x', x); e.setAttribute('y', y); e.setAttribute('width', w); e.setAttribute('height', h); e.setAttribute('class', c); if (rx) e.setAttribute('rx', rx); v.append(e); };
  r(0.5, 0.5, 59, 77, 'th-pg', 3);
  const rows = (x, y, w) => { r(x, y, w, 2.5, 'th-ac'); for (let i = 0; i < 3; i++) r(x, y + 6 + i * 6, w, 1.6, 'th-ln'); };
  if (id === 'classic') { r(6, 7, 14, 5, 'th-ac'); r(36, 7, 18, 3, 'th-ink'); r(36, 12, 18, 1.6, 'th-ln'); r(6, 24, 20, 1.6, 'th-ln'); rows(6, 34, 48); r(34, 62, 20, 4, 'th-ac'); }
  else if (id === 'elegant') { r(6, 6, 22, 5, 'th-ac'); r(44, 6, 10, 5, 'th-ln'); r(6, 15, 48, 0.8, 'th-ln'); for (let i = 0; i < 3; i++) r(6 + i * 17, 20, 14, 8, 'th-ln'); rows(6, 36, 48); r(36, 62, 18, 4, 'th-ac'); }
  else if (id === 'boxed') { r(6, 6, 16, 4, 'th-ac'); r(6, 14, 21, 12, 'th-bx', 2); r(33, 14, 21, 12, 'th-bx', 2); r(6, 32, 48, 5, 'th-tn', 2.5); for (let i = 0; i < 3; i++) r(6, 41 + i * 6, 48, 1.6, 'th-ln'); r(30, 62, 24, 9, 'th-ac', 2); }
  else if (id === 'corporate') { r(0.5, 0.5, 59, 4, 'th-ac'); r(6, 9, 16, 4, 'th-ink'); r(6, 18, 21, 10, 'th-ol', 2); r(33, 18, 21, 10, 'th-ol', 2); r(6, 33, 48, 5, 'th-ac'); for (let i = 0; i < 3; i++) r(6, 42 + i * 6, 48, 1.6, 'th-ln'); r(32, 64, 22, 6, 'th-ac', 1); }
  else if (id === 'stripe') { r(0.5, 0.5, 6, 77, 'th-ac'); r(13, 8, 16, 4, 'th-ink'); r(36, 8, 18, 3, 'th-ln'); r(13, 24, 20, 1.6, 'th-ln'); rows(13, 34, 41); r(34, 62, 20, 4, 'th-ac'); }
  else if (id === 'bold') { r(6, 7, 34, 7, 'th-ac'); r(6, 17, 48, 2, 'th-ac'); r(6, 24, 20, 1.6, 'th-ln'); r(6, 34, 48, 5, 'th-ink'); for (let i = 0; i < 3; i++) r(6, 43 + i * 6, 48, 1.6, 'th-ln'); r(30, 64, 24, 7, 'th-tn'); }
  else if (id === 'modern') { r(0.5, 0.5, 59, 17, 'th-ac'); r(6, 6, 14, 5, 'th-wh'); r(36, 7, 18, 3, 'th-wh'); r(6, 24, 20, 1.6, 'th-ln'); rows(6, 34, 48); r(34, 62, 20, 4, 'th-ac'); }
  else if (id === 'minimal') { r(20, 7, 20, 3, 'th-ink'); r(14, 12, 32, 1.6, 'th-ln'); r(6, 18, 48, 1, 'th-ac'); r(6, 26, 20, 1.6, 'th-ln'); rows(6, 36, 48); r(34, 62, 20, 4, 'th-ink'); }
  else { r(0.5, 0.5, 19, 77, 'th-ac'); r(4, 8, 11, 3, 'th-wh'); r(4, 16, 11, 1.6, 'th-wh'); r(26, 8, 28, 4, 'th-ink'); rows(26, 30, 28); r(36, 62, 18, 4, 'th-ac'); }
  return v;
}
function tplPick() {
  const w = el('div', 'tf wide'); w.append(el('span', 'lbl', 'Template')); const g = el('div', 'iv-tpls'); g.id = 'ivLayout'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Template');
  LAYOUTS.forEach(v => { const b = el('button', 'iv-sg iv-tpl'); b.type = 'button'; b.dataset.v = v; b.append(thumb(v), el('span', '', TNAME[v])); b.addEventListener('click', () => { st.layout = v; sync(); update(); }); g.append(b); });
  w.append(g); curSection.append(w); segs.push([g, 'layout']);
}
function seg(id, label, opts, key, after, show) {
  const w = el('div', 'tf wide'); if (show) conds.push([w, show]); w.append(el('span', 'lbl', label)); const g = el('div', 'iv-seg'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', label);
  Object.entries(opts).forEach(([v, t]) => { const b = el('button', 'iv-sg', t); b.type = 'button'; b.dataset.v = v; b.addEventListener('click', () => { st[key] = v; after && after(v); sync(); update(); }); g.append(b); });
  w.append(g); curSection.append(w); segs.push([g, key]); return g;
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

function imgPick(id, label, key) {
  const w = el('div', 'tf wide'), l = el('label', 'lbl', label); l.htmlFor = id; const i = el('input'); i.type = 'file'; i.id = id; i.accept = 'image/png,image/jpeg,image/webp';
  const rm = el('button', 'btn ghost sm', 'Remove'); rm.type = 'button'; rm.setAttribute('aria-label', 'Remove ' + key);
  i.addEventListener('change', () => { const f = i.files[0]; if (st[key]) URL.revokeObjectURL(st[key]); st[key] = null; if (f && /^image\/(png|jpeg|webp)$/.test(f.type) && f.size <= 3e6) st[key] = URL.createObjectURL(f); else if (f) { i.value = ''; note('The picture must be a PNG, JPG or WebP file under 3 MB.'); } update(); });
  rm.addEventListener('click', () => { if (st[key]) URL.revokeObjectURL(st[key]); st[key] = null; i.value = ''; update(); });
  const r = el('div', 'iv-pick'); r.append(i, rm); w.append(l, r); curSection.append(w);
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
  text('taxName', 'taxName', 'Tax name', { half: true, max: 20, show: () => preset().custom && flags().money, hint: 'For example VAT, GST, Sales tax.' });
  text('customRates', 'customRates', 'Tax rates in %', { half: true, max: 40, show: () => preset().custom && flags().money, hint: 'Separate with commas, for example 15, 5, 0.', after: buildItems });
  const inc = el('input'); inc.type = 'checkbox'; inc.checked = st.inclusive; inc.addEventListener('change', () => { st.inclusive = inc.checked; update(); });
  const iw = el('div', 'tf wide iv-chk'); conds.push([iw, () => flags().money]); const il = el('label', 'iv-cl'); inc.id = 'inclusive'; il.append(inc, document.createTextNode(' Prices already include tax')); iw.append(il); curSection.append(iw);
  const gs = el('div', 'tf wide'); conds.push([gs, () => preset().gst]); const gl = el('span', 'lbl', 'Where is the sale?'); gs.append(gl);
  const gg = el('div', 'iv-seg'); gg.setAttribute('role', 'group'); gg.setAttribute('aria-label', 'Where is the sale?');
  [['intra', 'Same state (CGST + SGST)'], ['inter', 'Other state (IGST)']].forEach(([v, t]) => { const b = el('button', 'iv-sg', t); b.type = 'button'; b.dataset.v = v; b.addEventListener('click', () => { st.supplyType = v; sync(); update(); }); gg.append(b); }); gs.append(gg); curSection.append(gs); segs.push([gg, 'supplyType']);

  section('Your business');
  text('sName', 'sName', 'Business name', { wide: true });
  area('sAddr', 'sAddr', 'Address', { rows: 3 });
  text('sTax', 'sTax', () => preset().sTax, { half: true });
  text('sExtra', 'sExtra', () => preset().sExtra || '', { half: true, show: () => !!preset().sExtra });
  text('sEmail', 'sEmail', 'Email', { half: true, type: 'text' }); text('sPhone', 'sPhone', 'Phone', { half: true });
  section('Design');
  tplPick();
  seg('ivLogoPos', 'Logo position', { left: 'Left', center: 'Centre', right: 'Right' }, 'logoPos', null, () => st.layout !== 'sidebar');
  seg('ivLogoSize', 'Logo size', { s: 'Small', m: 'Medium', l: 'Large' }, 'logoSize');
  const aw = el('div', 'tf wide'); const al = el('label', 'lbl', 'Accent colour'); al.htmlFor = 'accent'; const ar = el('div', 'iv-sw'); const ac = el('input'); ac.type = 'color'; ac.id = 'accent'; ac.value = st.accent; ac.addEventListener('input', () => { st.accent = ac.value; update(); }); ctl.accent = ac; ar.append(ac);
  SWATCH.forEach(c => { const b = el('button', 'iv-dot'); b.type = 'button'; b.setAttribute('aria-label', 'Colour ' + c); b.style.background = c; b.addEventListener('click', () => { st.accent = c; ac.value = c; update(); }); ar.append(b); }); aw.append(al, ar); curSection.append(aw);
  const fs = el('select', 'dd'); [['sans', 'Sans-serif (Archivo)'], ['serif', 'Serif'], ['mono', 'Typewriter'], ['system', 'System font']].forEach(([v, t]) => { const o = el('option', '', t); o.value = v; fs.append(o); }); fs.value = st.font; fs.addEventListener('change', () => { st.font = fs.value; update(); }); wrap('font', 'Font', fs, { half: true }); ctl.font = fs;
  seg('ivSize', 'Page size', { A4: 'A4', Letter: 'Letter' }, 'size');
  imgPick('logo', 'Logo (PNG, JPG or WebP, under 3 MB)', 'logo'); imgPick('footerimg', 'Footer image: banner, stamp or signature (under 3 MB)', 'footer');
  [['showRef', 'Show reference line'], ['showDisc', 'Show discount column'], ['showTax', 'Show tax rate column'], ['showTerms', 'Show payment details'], ['showNotes', 'Show notes']].forEach(([k, t]) => {
    const w = el('div', 'tf iv-chk half'), l = el('label', 'iv-cl'), i = el('input'); i.type = 'checkbox'; i.id = k; i.checked = st[k]; i.addEventListener('change', () => { st[k] = i.checked; update(); }); l.append(i, document.createTextNode(' ' + t)); w.append(l); curSection.append(w); chks.push([i, k]); });

  section('Customer');
  text('bName', 'bName', 'Name', { wide: true }); area('bAddr', 'bAddr', 'Address', { rows: 3 });
  text('bTax', 'bTax', () => preset().bTax, { half: true }); text('bExtra', 'bExtra', () => preset().bExtra || '', { half: true, show: () => !!preset().bExtra });

  section('Details');
  text('num', 'num', () => TYPES[st.type] + ' number', { half: true, max: 40 });
  text('date', 'date', () => st.type === 'receipt' ? 'Date paid' : TYPES[st.type] + ' date', { half: true, type: 'date' });
  text('supply', 'supply', () => preset().words || st.type === 'delivery' ? 'Date of delivery' : 'Date of supply (if different)', { half: true, type: 'date', show: () => st.type !== 'quote' });
  text('due', 'due', () => st.type === 'po' ? 'Deliver by' : 'Due date', { half: true, type: 'date', show: () => flags().pay || st.type === 'po' });
  text('valid', 'valid', 'Valid until', { half: true, type: 'date', show: () => st.type === 'quote' });
  text('place', 'place', () => preset().place || '', { half: true, show: () => !!preset().place });
  text('po', 'po', () => st.type === 'credit' ? 'Original invoice number' : st.type === 'po' ? 'Reference' : 'Purchase order or reference', { half: true, max: 60 });
  text('method', 'method', 'Payment method', { half: true, max: 60, show: () => st.type === 'receipt' || !!preset().pay });

  section('Lines');
  ITEMS = el('div', 'iv-items'); curSection.append(ITEMS); buildItems();
  const add = el('button', 'btn ghost sm', 'Add a line'); add.type = 'button'; add.id = 'ivAdd'; add.addEventListener('click', () => { if (st.items.length < MAXROWS) { st.items.push(newItem()); buildItems(); update(); const last = ITEMS.querySelector('.iv-row:last-child input'); last && last.focus(); } }); curSection.append(add);

  section('Payment and notes');
  text('paid', 'paid', 'Amount already paid', { half: true, inputMode: 'decimal', show: () => flags().pay });
  area('terms', 'terms', () => st.type === 'po' || st.type === 'delivery' ? 'Terms' : 'Payment details (bank, terms)', { rows: 3 });
  area('notes', 'notes', 'Notes', { rows: 3 });
  const safe = el('p', 'safe'); safe.textContent = 'Made in this tab. Nothing is uploaded or stored. Use Save draft to keep your work as a file on your device.'; FORM.append(safe);
}

/* ---------- sync form with state ---------- */
function sync() {
  segs.forEach(([g, key]) => g.querySelectorAll('.iv-sg').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === String(st[key])))));
  ITEMS && ITEMS.classList.toggle('nomoney', !flags().money);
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
  const p = flags().pay ? M.parse(st.paid) : 0; if (flags().pay && st.paid.trim() !== '' && isNaN(p)) errs.push('Amount already paid is not a number.');
  const split = preset().gst ? st.supplyType : '';
  if (st.type === 'delivery') { return { r: M.compute(items.map(i => ({ ...i, price: 0 })), false, D, ''), items, errs: errs.filter(e => !/price|discount/.test(e)), paid: 0 }; }
  return { r: M.compute(items, st.inclusive, D, split), items, errs, paid: isNaN(p) ? 0 : p };
}

function renderPaper(c) {
  const p = preset(), F = flags(), title = docTitle(), isSide = st.layout === 'sidebar';
  PAPER.className = ['paper', 'lay-' + st.layout, 'pos-' + st.logoPos, 'ls-' + st.logoSize, 'font-' + st.font, 'sz-' + st.size.toLowerCase()].join(' ');
  const hex = /^#[0-9a-f]{6}$/i.test(st.accent) ? st.accent : '#1f3a5f', lum = (parseInt(hex.slice(1, 3), 16) * 0.299 + parseInt(hex.slice(3, 5), 16) * 0.587 + parseInt(hex.slice(5, 7), 16) * 0.114) / 255;
  PAPER.style.setProperty('--ac', hex); const mix = (a) => '#' + [1, 3, 5].map(i => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * a).toString(16).padStart(2, '0')).join(''); PAPER.style.setProperty('--act', mix(0.07)); PAPER.style.setProperty('--act2', mix(0.16)); FORM.style.setProperty('--thc', hex); PAPER.style.setProperty('--acf', lum > 0.62 ? '#0b1220' : '#ffffff');
  const logo = () => { if (!st.logo) return null; const im = el('img', 'iv-logo'); im.src = st.logo; im.alt = 'Logo'; return im; };
  const fromB = (withLogo) => {
    const d = el('div', 'iv-from'); const lg = withLogo && logo(); if (lg) d.append(lg);
    if (st.sName.trim()) d.append(el('div', 'iv-name', st.sName)); lines(d, st.sAddr);
    if (st.sTax.trim()) d.append(el('div', '', p.sTax.replace(/ \(if.*\)$/, '') + ': ' + st.sTax));
    if (p.sExtra && st.sExtra.trim()) d.append(el('div', '', p.sExtra + ': ' + st.sExtra));
    if (st.sEmail.trim()) d.append(el('div', '', st.sEmail)); if (st.sPhone.trim()) d.append(el('div', '', st.sPhone)); return d;
  };
  const metaB = (withTitle, withLogo) => {
    const m = el('div', 'iv-meta'); const lg = withLogo && logo(); if (lg) m.append(lg); if (withTitle) m.append(el('h2', 'iv-title', title));
    kv(m, 'No.', st.num.trim()); kv(m, st.type === 'receipt' ? 'Date paid' : 'Date', dstr(st.date));
    if (st.type !== 'quote') kv(m, p.words || st.type === 'delivery' ? 'Delivery date' : 'Date of supply', dstr(st.supply));
    if (F.pay) kv(m, 'Due', dstr(st.due)); if (st.type === 'po') kv(m, 'Deliver by', dstr(st.due)); if (st.type === 'quote') kv(m, 'Valid until', dstr(st.valid));
    if (st.showRef) kv(m, st.type === 'credit' ? 'Original invoice' : 'Reference', st.po.trim());
    if (p.place) kv(m, p.place, st.place.trim()); if (st.type === 'receipt' || p.pay) kv(m, 'Payment method', st.method.trim()); return m;
  };
  const billB = () => {
    const d = el('div', 'iv-bill'); d.append(el('div', 'iv-cap', { quote: 'Prepared for', receipt: 'Received from', po: 'Supplier', delivery: 'Deliver to', credit: 'Credit to' }[st.type] || 'Bill to'));
    if (st.bName.trim()) d.append(el('div', 'iv-name', st.bName)); lines(d, st.bAddr);
    if (st.bTax.trim()) d.append(el('div', '', p.bTax.replace(/ \(if.*\)$/, '') + ': ' + st.bTax));
    if (p.bExtra && st.bExtra.trim()) d.append(el('div', '', p.bExtra + ': ' + st.bExtra)); return d;
  };
  /* table */
  const showDisc = F.money && st.showDisc && c.items.some(i => i.disc > 0), showTax = F.money && st.showTax;
  const tb = el('table', 'iv-tbl'); tb.append(el('caption', 'sr-only', 'Lines'));
  const cols = [['Description', '']]; cols.push(['Qty', 'n']); if (F.money) cols.push(['Price', 'n']); if (showDisc) cols.push(['Disc.', 'n']); if (showTax) cols.push([p.tax + ' %', 'n']); if (F.money) cols.push([st.inclusive ? 'Amount (tax incl.)' : 'Amount', 'n']);
  const th = el('tr'); cols.forEach(([t, k]) => { const h = el('th', k, t); h.scope = 'col'; th.append(h); }); const thead = el('thead'); thead.append(th); tb.append(thead);
  const tbody = el('tbody'); let shown = 0;
  st.items.forEach((it, n) => {
    if (!it.desc.trim() && !it.price.trim() && !(st.type === 'delivery' && it.qty.trim() && it.desc.trim())) return; shown++;
    const tr = el('tr'), d = el('td'); d.append(el('div', '', it.desc)); if (p.hsn && it.code.trim()) d.append(el('div', 'iv-sub', 'HSN/SAC ' + it.code)); tr.append(d);
    const q = c.items[n]; tr.append(el('td', 'n', isNaN(q.qty) ? '' : plainNum(q.qty)));
    if (F.money) tr.append(el('td', 'n', isNaN(q.price) ? '' : fmt(q.price)));
    if (showDisc) tr.append(el('td', 'n', q.disc ? plainNum(q.disc) + '%' : '')); if (showTax) tr.append(el('td', 'n', plainNum(q.rate) + '%'));
    if (F.money) tr.append(el('td', 'n', fmt(c.r.lines[n]))); tbody.append(tr);
  });
  if (!shown) { const tr = el('tr'), td = el('td', 'iv-empty', 'Add a line to see it here.'); td.colSpan = cols.length; tr.append(td); tbody.append(tr); }
  tb.append(tbody);
  /* totals */
  const tot = el('div', 'iv-tot'); const row = (k, v, cls) => { const d = el('div', 'iv-tr' + (cls ? ' ' + cls : '')); d.append(el('span', '', k), el('b', '', v)); tot.append(d); };
  const r = c.r, multi = r.groups.length > 1;
  if (F.money) {
    row(st.inclusive ? 'Subtotal (before ' + p.tax + ')' : 'Subtotal', fmt(r.net));
    r.groups.forEach(g => {
      if (p.gst && st.supplyType === 'intra') { row('CGST ' + plainNum(g.rate / 2) + '%', fmt(g.cgst)); row('SGST ' + plainNum(g.rate / 2) + '%', fmt(g.sgst)); }
      else row((p.gst ? 'IGST ' : p.tax + ' ') + plainNum(g.rate) + '%' + (multi ? ' on ' + fmt(g.net) : ''), fmt(g.tax));
    });
    row(st.type === 'receipt' ? 'Total paid' : st.type === 'credit' ? 'Total credit' : 'Total', fmt(r.total), 'big');
    if (F.pay && c.paid) { row('Paid', fmt(c.paid)); row('Balance due', fmt(Math.round((r.total - c.paid) * Math.pow(10, D)) / Math.pow(10, D)), 'big'); }
  }
  const extras = el('div', 'iv-extra');
  if (F.money && p.words && UNITS[st.cur]) extras.append(el('p', 'iv-words', 'Total in words: ' + M.totalWords(r.total, UNITS[st.cur][0], UNITS[st.cur][1], D)));
  const blk = (cap, txt) => { const b = el('div', 'iv-blk'); b.append(el('div', 'iv-cap', cap)); lines(b, txt); extras.append(b); };
  if (st.showTerms && st.terms.trim()) blk(st.type === 'po' || st.type === 'delivery' ? 'Terms' : 'Payment details', st.terms);
  if (st.showNotes && st.notes.trim()) blk('Notes', st.notes);
  const foot = st.footer ? (() => { const f = el('div', 'iv-foot'), im = el('img'); im.src = st.footer; im.alt = 'Footer'; f.append(im); return f; })() : null;

  /* layouts */
  let body;
  if (isSide) {
    const aside = el('aside', 'iv-aside'), main = el('div', 'iv-main'), lg = logo(); if (lg) aside.append(lg); aside.append(fromB(false), billB());
    main.append(metaB(true, false), tb, tot, extras); body = [el('div', 'iv-sbwrap')]; body[0].append(aside, main);
  } else if (st.layout === 'elegant' || st.layout === 'boxed' || st.layout === 'corporate') {
    body = []; if (st.logo) { const lr = el('div', 'iv-logorow'); lr.append(logo()); body.push(lr); }
    const fr = fromB(false); fr.prepend(el('div', 'iv-cap', 'From'));
    if (st.layout === 'elegant') {
      const head = el('div', 'iv-head iv-eleg'); head.append(el('h2', 'iv-title', title)); const grid = el('div', 'iv-grid3'); grid.append(fr, billB(), metaB(false, false)); body.push(head, grid, tb, tot, extras);
    } else {
      const head = el('div', 'iv-head'); head.append(fr, el('h2', 'iv-title', title)); const two = el('div', 'iv-two'); two.append(billB(), metaB(false, false)); body.push(head, two, tb, tot, extras);
    }
  } else if (st.layout === 'modern') {
    const band = el('div', 'iv-band'), left = el('div', 'iv-bandl'), lg = logo(); if (lg) left.append(lg); const nm = fromB(false); left.append(nm); band.append(left, el('h2', 'iv-title', title));
    const two = el('div', 'iv-two'); two.append(billB(), metaB(false, false)); body = [band, two, tb, tot, extras];
  } else if (st.layout === 'minimal') {
    const top = el('div', 'iv-mintop'), lg = logo(); if (lg) top.append(lg); top.append(fromB(false), el('h2', 'iv-title', title));
    const two = el('div', 'iv-two'); two.append(billB(), metaB(false, false)); body = [top, two, tb, tot, extras];
  } else {
    const head = el('div', 'iv-head'); const pos = st.logoPos;
    if (pos === 'center' && st.logo) { const c0 = el('div', 'iv-logoc'); c0.append(logo()); head.classList.add('has-c'); body = [c0]; } else body = [];
    head.append(fromB(pos === 'left'), metaB(true, pos === 'right')); body.push(head, billB(), tb, tot, extras);
  }
  if (foot) body.push(foot);
  PAPER.replaceChildren(...body);
}

/* ---------- side panel ---------- */
function renderInfo(c) {
  const p = preset(), box = [];
  const s = { ...st }, miss = M.missing(s, st.country);
  const a = el('div', 'iv-card');
  if (c.errs.length) { const e = el('div', 'iv-bad'); e.setAttribute('role', 'alert'); c.errs.slice(0, 4).forEach(x => e.append(el('div', '', x))); a.append(e); }
  if (INFO.dataset.flash) { const e = el('div', 'iv-bad'); e.setAttribute('role', 'alert'); e.textContent = INFO.dataset.flash; a.append(e); delete INFO.dataset.flash; }
  const F = flags();
  if (F.chk) {
    a.append(el('h3', '', p.name + ': ' + (miss.length ? 'still needed for a ' + (st.type === 'credit' ? 'credit note' : 'tax invoice') : 'required fields are filled')));
    if (miss.length) { const u = el('ul', 'iv-miss'); miss.forEach(m => u.append(el('li', '', m))); a.append(u); } else a.append(el('p', 'iv-ok', 'Every field this tool can check is filled in.'));
  } else a.append(el('h3', '', TYPES[st.type] + ': ' + p.name), el('p', 'iv-ok', { quote: 'A quote is an offer, not a tax invoice. Make the invoice when the work is done.', proforma: 'A proforma invoice is a request for payment before the sale. It is not a tax invoice. Issue the tax invoice when the sale is made.', po: 'A purchase order is an order to a supplier. It is not a tax document.', delivery: 'A delivery note lists the goods handed over. It shows no prices.' }[st.type] || 'Tax rules for receipts differ by country. Check yours before you rely on this one.'));
  if (F.chk && p.notes.length) { const u = el('ul', 'iv-notes'); p.notes.forEach(n => u.append(el('li', '', n))); a.append(el('h4', '', 'Also required, not checked by this tool'), u); }
  if (p.warn && F.chk) { const w = el('div', 'iv-warn'); w.append(el('b', '', 'Printed invoices may not be enough. '), document.createTextNode(p.warn)); a.append(w); }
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
  const old = document.title; document.title = docTitle().replace(/[\\/:*?"<>|]/g, '') + ' ' + st.num.replace(/[\\/:*?"<>|]/g, '');
  const back = () => { document.title = old; window.removeEventListener('afterprint', back); }; window.addEventListener('afterprint', back); window.print(); setTimeout(back, 4000);
}
const KEYS = ['type', 'country', 'cur', 'inclusive', 'supplyType', 'taxName', 'customRates', 'sName', 'sAddr', 'sTax', 'sExtra', 'sEmail', 'sPhone', 'bName', 'bAddr', 'bTax', 'bExtra', 'num', 'date', 'supply', 'due', 'valid', 'po', 'place', 'method', 'paid', 'notes', 'terms', 'layout', 'logoPos', 'logoSize', 'accent', 'font', 'size', 'showDisc', 'showTax', 'showRef', 'showTerms', 'showNotes'];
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
  if (!fresh.items.length) fresh.items = [newItem()]; if (!LAYOUTS.includes(fresh.layout)) fresh.layout = 'classic'; if (!POS.includes(fresh.logoPos)) fresh.logoPos = 'left'; if (!LSIZE.includes(fresh.logoSize)) fresh.logoSize = 'm'; if (!FONTS.includes(fresh.font)) fresh.font = 'sans'; if (!SIZES.includes(fresh.size)) fresh.size = 'A4'; if (!/^#[0-9a-f]{6}$/i.test(fresh.accent)) fresh.accent = '#1f3a5f'; fresh.curTouched = true; apply(fresh);
}
function defaults() { return { layout: 'classic', logoPos: 'left', logoSize: 'm', accent: '#1f3a5f', font: 'sans', size: 'A4', showDisc: true, showTax: true, showRef: true, showTerms: true, showNotes: true, footer: null, type: 'invoice', country: REGION, cur: P[REGION].cur, curTouched: false, inclusive: false, supplyType: 'intra', taxName: 'Tax', customRates: '10, 0', sName: '', sAddr: '', sTax: '', sExtra: '', sEmail: '', sPhone: '', bName: '', bAddr: '', bTax: '', bExtra: '', num: 'INV-001', date: today(), supply: '', due: '', valid: '', po: '', place: '', method: '', paid: '', notes: '', terms: '', logo: null, items: [newItem()] }; }
function apply(o) {
  [['logo'], ['footer']].forEach(([k]) => { if (st[k] && o[k] !== st[k]) URL.revokeObjectURL(st[k]); }); Object.assign(st, o);
  Object.keys(ctl).forEach(k => { if (k in st && ctl[k] && 'value' in ctl[k] && typeof st[k] === 'string') ctl[k].value = st[k]; }); ctl.country.value = st.country; ctl.cur.value = st.cur;
  $('#inclusive').checked = st.inclusive; chks.forEach(([i, k]) => { i.checked = st[k]; }); ['logo', 'footerimg'].forEach(id => { const f = $('#' + id); if (f) f.value = ''; }); buildItems(); update();
}
function reset() { apply(defaults()); }

buildForm(); update();
})();
