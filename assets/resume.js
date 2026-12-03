/* Dilia Resume builder. Everything is made in this tab. Nothing is sent, stored or uploaded.
   All text from the form is put on the page with textContent only, never innerHTML. Links are made only for http(s) addresses and email. */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const FORM = $('#rsForm'), PAPER = $('#rsPaper'), INFO = $('#rsInfo');

const TPL = ['plain', 'classic', 'compact', 'neon', 'orbit', 'aurora'];
const TNAME = { plain: 'Plain', classic: 'Classic', compact: 'Compact', neon: 'Neon', orbit: 'Orbit', aurora: 'Aurora' };
const TKIND = { plain: 'ATS-safe', classic: 'ATS-safe', compact: 'ATS-safe', neon: 'Creative', orbit: 'Creative', aurora: 'Creative' };
const ATS = t => TKIND[t] === 'ATS-safe';
const FONTS = ['auto', 'sans', 'serif', 'system'], SIZES = ['A4', 'Letter'];
const SWATCH = ['#2563eb', '#0f766e', '#7c3aed', '#e5007d', '#c2410c', '#1f3a5f', '#0b1220'];
const SECS = [['summary', 'Summary'], ['exp', 'Experience'], ['edu', 'Education'], ['proj', 'Projects'], ['skills', 'Skills'], ['lang', 'Languages'], ['cert', 'Certifications'], ['custom', 'Custom sections']];
const MAXLEN = 1500;

const MK = {
  exp: () => ({ role: '', org: '', loc: '', from: '', to: '', bul: '' }),
  edu: () => ({ deg: '', school: '', loc: '', from: '', to: '', note: '' }),
  proj: () => ({ name: '', link: '', desc: '' }),
  custom: () => ({ title: '', lines: '' })
};
const LIM = { exp: 20, edu: 10, proj: 10, custom: 5 };
const REP = {
  exp: { word: 'Job', add: 'Add a job', fields: [['role', 'Job title', 'text', 1], ['org', 'Company', 'text', 1], ['loc', 'Location', 'text', 1], ['from', 'From (for example Jan 2022)', 'text', 1], ['to', 'To (or Present)', 'text', 1], ['bul', 'What you did (one point per line)', 'area', 0]] },
  edu: { word: 'Course', add: 'Add education', fields: [['deg', 'Degree or course', 'text', 1], ['school', 'School', 'text', 1], ['loc', 'Location', 'text', 1], ['from', 'From', 'text', 1], ['to', 'To', 'text', 1], ['note', 'Notes (grade, honours)', 'text', 0]] },
  proj: { word: 'Project', add: 'Add a project', fields: [['name', 'Project name', 'text', 1], ['link', 'Link (optional)', 'text', 1], ['desc', 'What it is (one point per line)', 'area', 0]] },
  custom: { word: 'Section', add: 'Add a custom section', fields: [['title', 'Heading (for example Volunteering)', 'text', 0], ['lines', 'Content (one point per line)', 'area', 0]] }
};

const defaults = () => ({
  name: '', title: '', email: '', phone: '', loc: '', links: '', photo: null, summary: '', skills: '', lang: '', cert: '',
  exp: [MK.exp()], edu: [MK.edu()], proj: [], custom: [],
  tpl: 'plain', accent: '#2563eb', font: 'auto', size: 'A4', showPhoto: true,
  show: { summary: true, exp: true, edu: true, proj: true, skills: true, lang: true, cert: true, custom: true }
});
let st = defaults();

/* ---------- small helpers ---------- */
const lines = s => String(s || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
const bullets = s => lines(s).map(x => x.replace(/^[-•*·–]\s*/, '')).filter(Boolean);
const chips = s => String(s || '').split(/[\n,;]+/).map(x => x.trim()).filter(Boolean).slice(0, 60);
const dates = (a, b) => [a, b].map(x => String(x || '').trim()).filter(Boolean).join(' – ');
const hexOk = h => /^#[0-9a-f]{6}$/i.test(h);
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hex = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const mix = (h, w, base) => { const c = rgb(h), b = base || [255, 255, 255]; return hex(c.map((v, i) => b[i] + (v - b[i]) * w)); };
function hueShift(h, deg) {
  let [r, g, b] = rgb(h).map(v => v / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let H = 0, S = 0, L = (mx + mn) / 2;
  if (d) { S = d / (1 - Math.abs(2 * L - 1)); H = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; H *= 60; }
  H = (H + deg + 360) % 360; const C = (1 - Math.abs(2 * L - 1)) * S, X = C * (1 - Math.abs((H / 60) % 2 - 1)), m = L - C / 2;
  const [r1, g1, b1] = H < 60 ? [C, X, 0] : H < 120 ? [X, C, 0] : H < 180 ? [0, C, X] : H < 240 ? [0, X, C] : H < 300 ? [X, 0, C] : [C, 0, X];
  return hex([(r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255]);
}
const lum = h => { const [r, g, b] = rgb(h); return (r * 0.299 + g * 0.587 + b * 0.114) / 255; };

/* ---------- form ---------- */
const ctl = {}, chks = [], segs = [];
let curSection = FORM;
function section(title) { const s = el('fieldset', 'iv-sec'); s.append(el('legend', '', title)); FORM.append(s); curSection = s; return s; }
function wrap(id, label, node, opts = {}) {
  const w = el('div', 'tf' + (opts.wide ? ' wide' : '') + (opts.half ? ' half' : '')); const l = el('label', 'lbl', label); l.htmlFor = id; node.id = id;
  w.append(l, node); if (opts.hint) w.append(el('span', 'iv-hint', opts.hint)); (opts.parent || curSection).append(w); return node;
}
function text(id, key, label, opts = {}) {
  const i = el('input'); i.type = 'text'; i.value = st[key]; i.autocomplete = 'off'; i.spellcheck = false; i.maxLength = opts.max || 200;
  i.addEventListener('input', () => { st[key] = i.value; update(); }); ctl[key] = i; return wrap(id, label, i, opts);
}
function area(id, key, label, opts = {}) {
  const a = el('textarea'); a.value = st[key]; a.rows = opts.rows || 3; a.maxLength = MAXLEN; a.spellcheck = false;
  a.addEventListener('input', () => { st[key] = a.value; update(); }); ctl[key] = a; return wrap(id, label, a, { wide: true, ...opts });
}
function seg(id, label, opts, key) {
  const w = el('div', 'tf wide'); w.append(el('span', 'lbl', label)); const g = el('div', 'iv-seg'); g.id = id; g.setAttribute('role', 'group'); g.setAttribute('aria-label', label);
  Object.entries(opts).forEach(([v, t]) => { const b = el('button', 'iv-sg', t); b.type = 'button'; b.dataset.v = v; b.addEventListener('click', () => { st[key] = v; sync(); update(); }); g.append(b); });
  w.append(g); curSection.append(w); segs.push([g, key]);
}
function note(msg) { INFO.dataset.flash = msg; update(); }
function imgPick(id, label, key) {
  const w = el('div', 'tf wide'), l = el('label', 'lbl', label); l.htmlFor = id; const i = el('input'); i.type = 'file'; i.id = id; i.accept = 'image/png,image/jpeg,image/webp';
  const rm = el('button', 'btn ghost sm', 'Remove'); rm.type = 'button'; rm.setAttribute('aria-label', 'Remove photo');
  i.addEventListener('change', () => { const f = i.files[0]; if (st[key]) URL.revokeObjectURL(st[key]); st[key] = null; if (f && /^image\/(png|jpeg|webp)$/.test(f.type) && f.size <= 3e6) st[key] = URL.createObjectURL(f); else if (f) { i.value = ''; note('The photo must be a PNG, JPG or WebP file under 3 MB.'); } update(); });
  rm.addEventListener('click', () => { if (st[key]) URL.revokeObjectURL(st[key]); st[key] = null; i.value = ''; update(); });
  const r = el('div', 'iv-pick'); r.append(i, rm); w.append(l, r); curSection.append(w);
}

/* repeating blocks: jobs, education, projects, custom sections */
const REPBOX = {};
function buildRep(key) {
  const box = REPBOX[key], D = REP[key]; box.replaceChildren();
  st[key].forEach((it, n) => {
    const row = el('div', 'rs-row'), hd = el('div', 'rs-rh'); hd.append(el('b', '', D.word + ' ' + (n + 1)));
    const bt = (t, lab, fn, off) => { const b = el('button', 'btn ghost sm', t); b.type = 'button'; b.setAttribute('aria-label', lab + ' ' + D.word.toLowerCase() + ' ' + (n + 1)); b.disabled = !!off; b.addEventListener('click', fn); hd.append(b); };
    bt('Up', 'Move up', () => { [st[key][n - 1], st[key][n]] = [st[key][n], st[key][n - 1]]; buildRep(key); update(); }, n === 0);
    bt('Down', 'Move down', () => { [st[key][n + 1], st[key][n]] = [st[key][n], st[key][n + 1]]; buildRep(key); update(); }, n === st[key].length - 1);
    bt('Remove', 'Remove', () => { st[key].splice(n, 1); buildRep(key); update(); });
    row.append(hd);
    D.fields.forEach(([k, label, type, half]) => {
      const id = 'rs_' + key + n + '_' + k, w = el('div', 'tf' + (half ? ' half' : ' wide')), l = el('label', 'lbl', label); l.htmlFor = id;
      const inp = type === 'area' ? el('textarea') : el('input'); inp.id = id; inp.value = it[k]; inp.maxLength = type === 'area' ? MAXLEN : 200; inp.spellcheck = false; if (type !== 'area') { inp.type = 'text'; inp.autocomplete = 'off'; } else inp.rows = 3;
      inp.addEventListener('input', () => { it[k] = inp.value; update(); }); w.append(l, inp); row.append(w);
    });
    box.append(row);
  });
}
function repSection(key, title) {
  section(title); const box = el('div', 'rs-rep'); REPBOX[key] = box; curSection.append(box); buildRep(key);
  const add = el('button', 'btn ghost sm', REP[key].add); add.type = 'button'; add.id = 'rsAdd_' + key;
  add.addEventListener('click', () => { if (st[key].length < LIM[key]) { st[key].push(MK[key]()); buildRep(key); update(); const f = box.querySelector('.rs-row:last-child input'); f && f.focus(); } }); curSection.append(add);
}

/* template picker with small drawings */
const SVGNS = 'http://www.w3.org/2000/svg';
function thumb(id) {
  const v = document.createElementNS(SVGNS, 'svg'); v.setAttribute('viewBox', '0 0 60 78'); v.setAttribute('aria-hidden', 'true'); v.setAttribute('class', 'iv-th');
  const r = (x, y, w, h, c, rx) => { const e = document.createElementNS(SVGNS, 'rect'); e.setAttribute('x', x); e.setAttribute('y', y); e.setAttribute('width', w); e.setAttribute('height', h); e.setAttribute('class', c); if (rx) e.setAttribute('rx', rx); v.append(e); };
  const ln = (x, y, w, n) => { for (let i = 0; i < n; i++) r(x, y + i * 4.5, i % 3 === 2 ? w * 0.7 : w, 1.6, 'th-ln'); };
  r(0.5, 0.5, 59, 77, 'th-pg', 3);
  if (id === 'plain') { r(6, 7, 26, 4, 'th-ink'); r(6, 13, 16, 2, 'th-ac'); r(6, 19, 48, 0.8, 'th-ln'); r(6, 23, 14, 2, 'th-ac'); ln(6, 28, 48, 3); r(6, 44, 14, 2, 'th-ac'); ln(6, 49, 48, 4); r(6, 68, 40, 1.6, 'th-ln'); }
  else if (id === 'classic') { r(16, 7, 28, 4, 'th-ink'); r(22, 13, 16, 2, 'th-ln'); r(6, 19, 48, 0.8, 'th-ink'); r(6, 23, 14, 2, 'th-ink'); ln(6, 28, 48, 3); r(6, 44, 14, 2, 'th-ink'); ln(6, 49, 48, 4); r(6, 68, 40, 1.6, 'th-ln'); }
  else if (id === 'compact') { r(6, 6, 22, 4, 'th-ink'); r(36, 6, 18, 1.6, 'th-ln'); r(36, 9.5, 18, 1.6, 'th-ln'); r(6, 15, 48, 0.8, 'th-ln'); r(6, 19, 12, 1.8, 'th-ac'); ln(6, 23, 48, 3); r(6, 38, 12, 1.8, 'th-ac'); ln(6, 42, 48, 4); r(6, 60, 12, 1.8, 'th-ac'); ln(6, 64, 48, 3); }
  else if (id === 'neon') { r(0.5, 0.5, 59, 20, 'th-ink'); r(6, 6, 22, 4, 'th-wh'); r(6, 12, 14, 2, 'th-ac'); r(45, 5, 9, 9, 'th-ac', 4.5); r(0.5, 20, 59, 1.5, 'th-ac'); r(6, 27, 14, 2, 'th-ac'); r(6, 32, 1.5, 24, 'th-tn'); r(10, 32, 42, 1.6, 'th-ln'); r(10, 37, 42, 1.6, 'th-ln'); r(10, 42, 30, 1.6, 'th-ln'); r(6, 62, 8, 4, 'th-ol', 2); r(16, 62, 8, 4, 'th-ol', 2); r(26, 62, 8, 4, 'th-ol', 2); }
  else if (id === 'orbit') { r(0.5, 0.5, 19, 77, 'th-ac'); r(5, 7, 10, 10, 'th-wh', 5); r(4, 24, 12, 1.6, 'th-wh'); r(4, 29, 12, 1.6, 'th-wh'); r(4, 34, 9, 1.6, 'th-wh'); r(26, 7, 26, 4, 'th-ink'); r(26, 13, 16, 2, 'th-ac'); r(26, 22, 12, 2, 'th-ac'); ln(26, 27, 28, 3); r(26, 44, 12, 2, 'th-ac'); ln(26, 49, 28, 5); }
  else { r(0.5, 0.5, 59, 24, 'th-ac', 3); r(6, 7, 24, 4, 'th-wh'); r(6, 13, 14, 2, 'th-wh'); r(44, 6, 10, 10, 'th-wh', 5); r(5, 29, 50, 14, 'th-bx', 3); r(5, 46, 50, 14, 'th-bx', 3); r(9, 33, 14, 2, 'th-ac'); r(9, 37, 36, 1.6, 'th-ln'); r(9, 50, 14, 2, 'th-ac'); r(9, 54, 36, 1.6, 'th-ln'); r(5, 63, 50, 10, 'th-bx', 3); }
  return v;
}
function tplPick() {
  const w = el('div', 'tf wide'); w.append(el('span', 'lbl', 'Template')); const g = el('div', 'iv-tpls'); g.id = 'rsTpl'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Template');
  TPL.forEach(v => { const b = el('button', 'iv-sg iv-tpl'); b.type = 'button'; b.dataset.v = v; b.append(thumb(v), el('span', '', TNAME[v]), el('small', 'rs-kind', TKIND[v])); b.addEventListener('click', () => { st.tpl = v; sync(); update(); }); g.append(b); });
  w.append(g); curSection.append(w); segs.push([g, 'tpl']);
}

function buildForm() {
  const act = el('div', 'iv-act');
  const pb = el('button', 'btn', 'Print or save as PDF'); pb.type = 'button'; pb.id = 'rsPrint'; pb.addEventListener('click', printDoc);
  const sv = el('button', 'btn ghost sm', 'Save draft'); sv.type = 'button'; sv.id = 'rsSave'; sv.addEventListener('click', saveDraft);
  const ld = el('label', 'btn ghost sm', 'Load draft'); ld.htmlFor = 'rsLoad'; const lf = el('input'); lf.type = 'file'; lf.accept = 'application/json,.json'; lf.id = 'rsLoad'; lf.hidden = true; lf.addEventListener('change', () => { loadDraft(lf.files[0]); lf.value = ''; }); ld.append(lf);
  const ex = el('button', 'btn ghost sm', 'Fill with an example'); ex.type = 'button'; ex.id = 'rsExample'; ex.addEventListener('click', () => { if (!anyContent() || confirm('Replace what you have typed with an example?')) apply(example()); });
  const cl = el('button', 'btn ghost sm', 'Start over'); cl.type = 'button'; cl.id = 'rsClear'; cl.addEventListener('click', () => { if (confirm('Clear everything on this page?')) apply(defaults()); });
  act.append(pb, sv, ld, ex, cl); FORM.append(act);
  section('Template and look'); tplPick();
  const aw = el('div', 'tf wide'); const al = el('label', 'lbl', 'Accent colour'); al.htmlFor = 'accent'; const ar = el('div', 'iv-sw'); const ac = el('input'); ac.type = 'color'; ac.id = 'accent'; ac.value = st.accent; ac.addEventListener('input', () => { st.accent = ac.value; update(); }); ctl.accent = ac; ar.append(ac);
  SWATCH.forEach(c => { const b = el('button', 'iv-dot'); b.type = 'button'; b.setAttribute('aria-label', 'Colour ' + c); b.style.background = c; b.addEventListener('click', () => { st.accent = c; ac.value = c; update(); }); ar.append(b); }); aw.append(al, ar); curSection.append(aw);
  const fs = el('select', 'dd'); [['auto', 'Template default'], ['sans', 'Sans-serif (Archivo)'], ['serif', 'Serif'], ['system', 'System font']].forEach(([v, t]) => { const o = el('option', '', t); o.value = v; fs.append(o); }); fs.value = st.font; fs.addEventListener('change', () => { st.font = fs.value; update(); }); wrap('font', 'Font', fs, { half: true }); ctl.font = fs;
  seg('rsSize', 'Page size', { A4: 'A4', Letter: 'Letter' }, 'size');

  section('About you');
  text('name', 'name', 'Full name', { wide: true, max: 80 }); text('title', 'title', 'Headline (for example Finance Manager)', { wide: true, max: 120 });
  text('email', 'email', 'Email', { half: true, max: 120 }); text('phone', 'phone', 'Phone', { half: true, max: 40 });
  text('loc', 'loc', 'Location (city, country)', { wide: true, max: 120 }); area('links', 'links', 'Links (one per line: website, LinkedIn, portfolio)', { rows: 2 });
  imgPick('photo', 'Photo (optional; PNG, JPG or WebP, under 3 MB)', 'photo');
  const pw = el('div', 'tf iv-chk wide'), pl = el('label', 'iv-cl'), pi = el('input'); pi.type = 'checkbox'; pi.id = 'showPhoto'; pi.checked = st.showPhoto; pi.addEventListener('change', () => { st.showPhoto = pi.checked; update(); }); pl.append(pi, document.createTextNode(' Show the photo (creative templates only)')); pw.append(pl); curSection.append(pw); chks.push([pi, 'showPhoto']);

  section('Summary'); area('summary', 'summary', 'A few lines about you', { rows: 4 });
  repSection('exp', 'Experience'); repSection('edu', 'Education');
  repSection('proj', 'Projects');
  section('Skills, languages, certifications');
  area('skills', 'skills', 'Skills (separate with commas or new lines)', { rows: 3 }); area('lang', 'lang', 'Languages (one per line, for example English: fluent)', { rows: 2 }); area('cert', 'cert', 'Certifications (one per line)', { rows: 2 });
  repSection('custom', 'Custom sections');
  section('Show or hide sections');
  SECS.forEach(([k, t]) => { const w = el('div', 'tf iv-chk half'), l = el('label', 'iv-cl'), i = el('input'); i.type = 'checkbox'; i.id = 'show_' + k; i.checked = st.show[k]; i.addEventListener('change', () => { st.show[k] = i.checked; update(); }); l.append(i, document.createTextNode(' ' + t)); w.append(l); curSection.append(w); chks.push([i, k, 1]); });
  sync();
}
function sync() { segs.forEach(([g, key]) => g.querySelectorAll('.iv-sg').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === String(st[key]))))); FORM.style.setProperty('--thc', hexOk(st.accent) ? st.accent : '#2563eb'); }
const anyContent = () => !!(st.name.trim() || st.summary.trim() || st.skills.trim() || st.exp.some(x => x.role || x.org || x.bul) || st.edu.some(x => x.deg || x.school));

/* ---------- the paper ---------- */
function linkNode(raw) {
  const t = raw.trim(); let href = null;
  if (/^https?:\/\/\S+$/i.test(t)) href = t; else if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(t)) href = 'https://' + t;
  const label = t.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  if (!href) return el('span', '', t);
  const a = el('a', '', label); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a;
}
function contactNodes() {
  const out = [];
  if (st.email.trim()) { const e = st.email.trim(); if (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(e)) { const a = el('a', '', e); a.href = 'mailto:' + e; out.push(a); } else out.push(el('span', '', e)); }
  if (st.phone.trim()) out.push(el('span', '', st.phone.trim())); if (st.loc.trim()) out.push(el('span', '', st.loc.trim()));
  lines(st.links).slice(0, 6).forEach(l => out.push(linkNode(l)));
  return out;
}
const sec = (title, ...kids) => { const d = el('section', 'rs-sec'); d.append(el('div', 'rs-st', title)); const b = el('div', 'rs-sb'); b.append(...kids); d.append(b); return d; };
const ul = arr => { const u = el('ul', 'rs-ul'); arr.forEach(x => u.append(el('li', '', x))); return u; };
function entry(h1, h2, dt, body) {
  const e = el('div', 'rs-ent'), h = el('div', 'rs-eh'), l = el('div', 'rs-el'); if (h1) l.append(el('b', 'rs-b', h1)); if (h1 && h2) l.append(document.createTextNode(' ')); if (h2) l.append(el('span', 'rs-sub', h2));
  h.append(l); if (dt) h.append(el('span', 'rs-ed', dt)); e.append(h); (body || []).forEach(b => e.append(b)); return e;
}
function skillsNode(asChips) {
  const c = chips(st.skills); if (!c.length) return null;
  if (!asChips) return el('div', 'rs-skills', c.join(', '));
  const d = el('div', 'rs-chips'); c.forEach(x => d.append(el('span', 'rs-chip', x))); return d;
}
const join = (...a) => a.map(x => String(x || '').trim()).filter(Boolean).join(', ');
function sections(chipSkills, only) {
  const S = {}, on = k => st.show[k] && (!only || only.includes(k));
  if (on('summary') && st.summary.trim()) S.summary = sec('Summary', el('div', 'rs-sum', st.summary.trim()));
  if (on('exp')) { const es = st.exp.filter(x => x.role.trim() || x.org.trim() || x.bul.trim()).map(x => entry(x.role.trim(), join(x.org, x.loc), dates(x.from, x.to), bullets(x.bul).length ? [ul(bullets(x.bul))] : [])); if (es.length) S.exp = sec('Experience', ...es); }
  if (on('edu')) { const es = st.edu.filter(x => x.deg.trim() || x.school.trim()).map(x => entry(x.deg.trim(), join(x.school, x.loc), dates(x.from, x.to), x.note.trim() ? [el('div', 'rs-note', x.note.trim())] : [])); if (es.length) S.edu = sec('Education', ...es); }
  if (on('proj')) { const es = st.proj.filter(x => x.name.trim() || x.desc.trim()).map(x => { const ln = x.link.trim() ? linkNode(x.link) : null; const e = entry(x.name.trim(), '', '', bullets(x.desc).length ? [ul(bullets(x.desc))] : []); if (ln) { ln.classList.add('rs-plink'); e.querySelector('.rs-eh').append(ln); } return e; }); if (es.length) S.proj = sec('Projects', ...es); }
  if (on('skills')) { const n = skillsNode(chipSkills); if (n) S.skills = sec('Skills', n); }
  if (on('lang') && lines(st.lang).length) S.lang = sec('Languages', ul(lines(st.lang)));
  if (on('cert') && lines(st.cert).length) S.cert = sec('Certifications', ul(lines(st.cert)));
  if (on('custom')) { S.custom = st.custom.filter(x => x.title.trim() && bullets(x.lines).length).map(x => sec(x.title.trim(), ul(bullets(x.lines)))); }
  return S;
}
const ORDER = ['summary', 'exp', 'edu', 'proj', 'skills', 'lang', 'cert', 'custom'];
const flat = S => ORDER.flatMap(k => Array.isArray(S[k]) ? S[k] : S[k] ? [S[k]] : []);
function photoNode() { if (!st.photo || !st.showPhoto) return null; const im = el('img', 'rs-photo'); im.src = st.photo; im.alt = 'Profile photo'; return im; }
const ctBox = () => { const d = el('div', 'rs-ct'); contactNodes().forEach(n => d.append(n)); return d; };
function nameBlock() { const d = el('div', 'rs-nm'); d.append(el('div', 'rs-name', st.name.trim() || 'Your name')); if (st.title.trim()) d.append(el('div', 'rs-title', st.title.trim())); return d; }

function renderPaper() {
  const ac = hexOk(st.accent) ? st.accent : '#2563eb', t = st.tpl;
  PAPER.className = ['paper', 'rs', 't-' + t, 'f-' + st.font, 'sz-' + st.size.toLowerCase()].join(' ');
  const P = PAPER.style; P.setProperty('--ac', ac); P.setProperty('--acf', lum(ac) > 0.62 ? '#0b1220' : '#ffffff'); P.setProperty('--act', mix(ac, 0.07)); P.setProperty('--act2', mix(ac, 0.16));
  P.setProperty('--acl', mix(ac, 0.55, [255, 255, 255])); P.setProperty('--ac2', hueShift(ac, 38)); P.setProperty('--cbg', lum(ac) > 0.62 ? 'rgba(11,18,32,.12)' : 'rgba(255,255,255,.2)');
  let kids;
  if (t === 'orbit') {
    const S = sections(true), aside = el('aside', 'rs-aside'), main = el('div', 'rs-main'), ph = photoNode(); if (ph) aside.append(ph);
    const cts = contactNodes(); if (cts.length) { const c = el('section', 'rs-sec'); c.append(el('div', 'rs-st', 'Contact')); const d = el('div', 'rs-ct'); cts.forEach(n => d.append(n)); c.append(d); aside.append(c); }
    ['skills', 'lang', 'cert'].forEach(k => S[k] && aside.append(S[k]));
    main.append(nameBlock()); ['summary', 'exp', 'edu', 'proj'].forEach(k => S[k] && main.append(S[k])); (S.custom || []).forEach(x => main.append(x));
    const g = el('div', 'rs-grid'); g.append(aside, main); kids = [g];
  } else if (t === 'neon' || t === 'aurora') {
    const band = el('div', 'rs-band'), tx = el('div', 'rs-bt'); tx.append(nameBlock(), ctBox()); band.append(tx); const ph = photoNode(); if (ph) band.append(ph);
    const body = el('div', 'rs-body'); flat(sections(true)).forEach(x => body.append(x)); kids = [band, body];
  } else if (t === 'compact') {
    const hd = el('div', 'rs-hd'); hd.append(nameBlock(), ctBox()); kids = [hd, ...flat(sections(false))];
  } else {
    const hd = el('div', 'rs-hd'); hd.append(nameBlock(), ctBox()); kids = [hd, ...flat(sections(false))];
  }
  PAPER.replaceChildren(...kids);
}

/* ---------- side panel ---------- */
function renderInfo() {
  const a = el('div', 'iv-card');
  if (INFO.dataset.flash) { const e = el('div', 'iv-bad'); e.setAttribute('role', 'alert'); e.textContent = INFO.dataset.flash; a.append(e); delete INFO.dataset.flash; }
  const miss = []; if (!st.name.trim()) miss.push('Your name'); if (!st.email.trim() && !st.phone.trim()) miss.push('An email or a phone number'); if (!st.exp.some(x => x.role.trim() || x.org.trim()) && !st.edu.some(x => x.deg.trim() || x.school.trim())) miss.push('At least one job or one course');
  a.append(el('h3', '', miss.length ? 'Still needed' : 'The basics are filled in'));
  if (miss.length) { const u = el('ul', 'iv-miss'); miss.forEach(m => u.append(el('li', '', m))); a.append(u); } else a.append(el('p', 'iv-ok', 'Name, contact and background are there.'));
  a.append(el('h4', '', TNAME[st.tpl] + ' (' + TKIND[st.tpl] + ')'));
  a.append(el('p', 'iv-ok', ATS(st.tpl) ? 'One column, plain headings and real text, which job-site systems (applicant tracking systems) usually read well. The photo is left out.' : 'Colour and columns make it stand out to a person. Some job-site systems can read columns in the wrong order, so use Plain, Classic or Compact for online applications.'));
  if (st.photo && ATS(st.tpl)) a.append(el('p', 'iv-ok', 'This template leaves the photo out. Pick Neon, Orbit or Aurora to show it.'));
  a.append(el('h4', '', 'Photo'), el('p', 'iv-ok', 'Many employers in the US and UK prefer no photo. In other countries one is common. Check what is normal where you apply.'));
  a.append(el('p', 'iv-disc', 'Made in this tab. Your details are not sent or stored. Use Save draft to keep them in a file. In the print window choose Save as PDF; the text stays selectable in most browsers.'));
  INFO.replaceChildren(a);
}

/* ---------- run ---------- */
function update() { renderPaper(); renderInfo(); }

/* ---------- print, draft ---------- */
function printDoc() {
  const old = document.title; document.title = ((st.name.trim() || 'Resume') + ' resume').replace(/[\\/:*?"<>|]/g, '');
  const back = () => { document.title = old; window.removeEventListener('afterprint', back); }; window.addEventListener('afterprint', back); window.print(); setTimeout(back, 4000);
}
const SKEYS = ['name', 'title', 'email', 'phone', 'loc', 'links', 'summary', 'skills', 'lang', 'cert', 'tpl', 'accent', 'font', 'size', 'showPhoto'];
function saveDraft() {
  const o = { dilia: 'resume-draft', v: 1 }; SKEYS.forEach(k => { o[k] = st[k]; }); o.show = { ...st.show }; ['exp', 'edu', 'proj', 'custom'].forEach(k => { o[k] = st[k].map(x => ({ ...x })); });
  const a = el('a'); const u = URL.createObjectURL(new Blob([JSON.stringify(o)], { type: 'application/json' })); a.href = u; a.download = 'Dilia-' + (st.name.trim().replace(/[^\w.-]+/g, '-') || 'resume') + '-draft.json'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000);
}
async function loadDraft(f) {
  if (!f) return; if (f.size > 2e6) return note('That file is too large to be a draft.');
  let o; try { o = JSON.parse(await f.text()); } catch (e) { return note('That file is not a Dilia resume draft.'); }
  if (!o || o.dilia !== 'resume-draft') return note('That file is not a Dilia resume draft.');
  const fresh = defaults(); SKEYS.forEach(k => { const v = o[k]; if (typeof v === typeof fresh[k]) fresh[k] = typeof v === 'string' ? v.slice(0, MAXLEN) : v; });
  if (o.show && typeof o.show === 'object') SECS.forEach(([k]) => { if (typeof o.show[k] === 'boolean') fresh.show[k] = o.show[k]; });
  ['exp', 'edu', 'proj', 'custom'].forEach(k => { if (Array.isArray(o[k])) fresh[k] = o[k].slice(0, LIM[k]).map(x => { const r = MK[k](); Object.keys(r).forEach(f => { r[f] = String((x && x[f]) == null ? '' : x[f]).slice(0, MAXLEN); }); return r; }); });
  if (!TPL.includes(fresh.tpl)) fresh.tpl = 'plain'; if (!FONTS.includes(fresh.font)) fresh.font = 'auto'; if (!SIZES.includes(fresh.size)) fresh.size = 'A4'; if (!hexOk(fresh.accent)) fresh.accent = '#2563eb';
  apply(fresh);
}
function apply(o) {
  if (st.photo && o.photo !== st.photo) URL.revokeObjectURL(st.photo); st = o;
  Object.keys(ctl).forEach(k => { if (k in st && ctl[k] && 'value' in ctl[k] && typeof st[k] === 'string') ctl[k].value = st[k]; });
  chks.forEach(([i, k, isShow]) => { i.checked = isShow ? st.show[k] : st[k]; }); const pf = $('#photo'); if (pf) pf.value = '';
  ['exp', 'edu', 'proj', 'custom'].forEach(buildRep); sync(); update();
}
function example() {
  const d = defaults();
  Object.assign(d, { name: 'Alex Morgan', title: 'Operations Manager', email: 'alex.morgan@example.com', phone: '+971 50 000 0000', loc: 'Dubai, UAE', links: 'linkedin.com/in/alexmorgan-example',
    summary: 'Operations manager with 8 years in logistics and supply chain. Cut delivery times by 18% and led teams of up to 25 people.',
    skills: 'Supply chain planning, Budgeting, Team leadership, SAP, Excel, Negotiation', lang: 'English: fluent\nArabic: conversational', cert: 'Project Management Professional (PMP)' });
  d.exp = [{ role: 'Operations Manager', org: 'Northwind Logistics', loc: 'Dubai', from: 'Mar 2021', to: 'Present', bul: 'Led a team of 25 across two warehouses\nReduced delivery times by 18% with new route planning\nCut yearly costs by AED 400,000 by renegotiating supplier terms' },
    { role: 'Logistics Coordinator', org: 'Contoso Freight', loc: 'Sharjah', from: 'Jun 2017', to: 'Feb 2021', bul: 'Scheduled 120+ shipments a week\nBuilt the weekly stock report used by management' }];
  d.edu = [{ deg: 'BSc Supply Chain Management', school: 'Example University', loc: '', from: '2013', to: '2017', note: 'First class honours' }];
  d.proj = [{ name: 'Warehouse dashboard', link: '', desc: 'Built a live stock and orders dashboard in Excel and Power Query' }];
  d.tpl = st.tpl; d.accent = st.accent; d.font = st.font; d.size = st.size; d.photo = st.photo; return d;
}

buildForm(); update();
window.__rs = { get st() { return st; } };
})();
