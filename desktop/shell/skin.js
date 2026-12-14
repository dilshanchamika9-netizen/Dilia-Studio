// Dilia app look for website pages (app only; injected by main.js). Adds html.dapp, and in the PDF workspace:
// the file name with its page count, size and saved state; Undo; the page strip; settings-only tools in a right-hand panel.
(() => {
  if (window.__dapp) return; window.__dapp = true;
  document.documentElement.classList.add('dapp');
  const app = document.getElementById('rd'); if (!app) return;
  const R = () => window.__reader, $ = s => app.querySelector(s);
  const svg = d => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';
  const FILE = 'M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M9 13h6M9 17h6';
  // settings-only tools (no page picker or preview): they open beside the page. Every tool that shows or picks pages keeps the big centre area.
  const INSP = new Set(['compress', 'protect', 'unlock', 'ocr', 'linearize', 'repair', 'meta']);
  const BY_SLUG = {}; (window.DILIA_TOOLS || []).forEach(([, l]) => l.forEach(t => { BY_SLUG[t.slug] = t; }));
  const kb = b => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';

  const doc = document.createElement('div'); doc.className = 'udoc';
  doc.innerHTML = '<span class="ufi">' + svg(FILE) + '</span><span class="ufn"><b></b><span></span></span>';
  const undo = document.createElement('button'); undo.type = 'button'; undo.className = 'uundo'; undo.title = 'Undo (Ctrl+Z)'; undo.setAttribute('aria-label', 'Undo');
  undo.innerHTML = svg('M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3');
  undo.addEventListener('click', () => { if (undo.getAttribute('aria-disabled') === 'true') return; const v = document.getElementById('rview'); (v || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })); });
  const save = document.createElement('button'); save.type = 'button'; save.className = 'usave'; save.textContent = 'Save'; save.title = 'Save (Ctrl+S)';
  save.addEventListener('click', () => { const r = R(); if (r && r.T) r.saveDoc(r.T, false); });

  function mount() {
    const bar = $('.rfbar'); if (!bar) return;
    if (doc.parentNode !== bar) bar.prepend(doc, undo);
    const go = bar.querySelector('#rGo'); if (go && save.nextSibling !== go) go.before(save);
  }
  function meta() {
    const r = R(), t = r && r.T; const b = doc.querySelector('b'), s = doc.querySelector('.ufn span');
    if (!t) { b.textContent = ''; s.textContent = ''; return; }
    b.textContent = t.name || 'Untitled.pdf'; doc.title = t.name || '';
    const state = t.dirty ? 'Not saved' : 'Saved';
    s.textContent = [t.n ? t.n + (t.n === 1 ? ' page' : ' pages') : '', t.file && t.file.size ? kb(t.file.size) : '', state].filter(Boolean).join(' · ');
    s.classList.toggle('dirty', !!t.dirty);
    undo.setAttribute('aria-disabled', t.undo && t.undo.length ? 'false' : 'true');
    app.classList.toggle('u1tab', (r.tabs || []).length <= 1);
  }
  function panel() { const on = app.querySelector('.rsn[aria-selected=true]'); app.dataset.upanel = on ? on.dataset.p : 'pages'; }
  function toolId() { const r = R(); const src = r && r.toolSrc; if (!src) return null; const m = /\/([a-z0-9-]+)\/app\//.exec(src); const t = m && BY_SLUG[m[1]]; return t ? t.id : null; }
  let lastInsp = false;
  function insp() {
    const id = app.classList.contains('tooling') ? toolId() : null, on = !!(id && INSP.has(id) && R() && R().T);
    app.classList.toggle('uinsp', on); if (id) app.dataset.utool = id; else delete app.dataset.utool;
    if (on) { const ws = app.querySelector('#rToolBody .ws.wrap'); if (ws && !ws.querySelector('.utitle')) { const t = (window.DILIA_TOOLS || []).flatMap(([, l]) => l).find(x => x.id === id);
      const h = document.createElement('div'); h.className = 'utitle'; h.innerHTML = '<span class="ui-mono">Tool</span><b></b><p></p>'; h.querySelector('b').textContent = t ? t.name : ''; h.querySelector('p').textContent = t ? t.desc : ''; ws.prepend(h); } }
    if (on) card(id);
    if (on !== lastInsp) { lastInsp = on; setTimeout(() => dispatchEvent(new Event('resize')), 30); }
  }
  // before/after size as one card (Size in struck through, Size out large, a bar and how much was saved)
  const val = el => (el && el.textContent || '').trim(), bytes = t => { const m = /([\d.,]+)\s*(KB|MB|GB|B)\b/i.exec(t); if (!m) return 0; const n = parseFloat(m[1].replace(/,/g, '')); return n * ({ b: 1, kb: 1024, mb: 1048576, gb: 1073741824 })[m[2].toLowerCase()]; };
  function card(id) {
    const B = app.querySelector('#rToolBody'); if (!B) return; const sum = B.querySelector('.side .sum'); if (!sum) return;
    const dts = [...sum.querySelectorAll('dt')].map(val), i = dts.indexOf('Size in'), o = dts.indexOf('Size out');
    if (i < 0 || o < 0) return;
    const dds = sum.querySelectorAll('dd'), a = val(dds[i]), b = val(dds[o]), has = !!bytes(b);
    let c = sum.querySelector('.ucard'); if (!c) { c = document.createElement('div'); c.className = 'ucard'; c.innerHTML = '<div class="ur"><span class="ua"></span><span class="ub"></span></div><div class="ubar"><i></i></div><div class="ul"><span></span><em></em></div>'; sum.prepend(c); sum.classList.add('uhas'); }
    c.classList.toggle('out', has);
    const set = (s, t) => { const e = c.querySelector(s); if (e.textContent !== t) e.textContent = t; };
    set('.ua', has ? a : ''); set('.ub', has ? b : a);
    const r = has && bytes(a) ? Math.max(0, Math.min(1, bytes(b) / bytes(a))) : 1, w = Math.round(r * 100) + '%';
    if (c.querySelector('.ubar i').style.width !== w) c.querySelector('.ubar i').style.width = w;
    set('.ul span', has ? 'New size' : 'Size now'); set('.ul em', has ? (r < 1 ? '-' + Math.round((1 - r) * 100) + '%' : 'Not smaller') : '');
    if (id === 'compress') {
      const radios = B.querySelector('.radios'), tg = radios && radios.querySelector('.radio[data-for]');
      if (tg && !tg.closest('.utarget')) { const w2 = document.createElement('div'); w2.className = 'utarget'; radios.after(w2); w2.append(tg); }
      let rows = B.querySelector('.urows'); if (!rows) { rows = document.createElement('ul'); rows.className = 'urows'; sum.after(rows); }
      const st = val(B.querySelector('#fstate')), ph = /no photos/i.test(st) ? 'None' : ((/(\d+)\s+photos?/i.exec(st) || [])[1] || '-'), t = R() && R().T;
      const html = [['Photos found', ph], ['Pages', t ? String(t.n) : '-'], ['Text kept as text', 'Yes']].map(([k, v]) => `<li>${k}<b>${v}</b></li>`).join('');
      if (rows.innerHTML !== html) rows.innerHTML = html;
    }
  }
  // the app opens PDFs to fit the whole page (once; a choice made later in the zoom list is kept)
  let fitFirst = false;
  try { if (!localStorage.getItem('dilia-app-fitpage')) { const p = JSON.parse(localStorage.getItem('dilia-reader') || '{}'); p.zoom = 'page'; localStorage.setItem('dilia-reader', JSON.stringify(p)); fitFirst = true; } } catch (e) { /* storage blocked */ }
  function fit() { const r = R(); if (!fitFirst || !r || !r.T) return; fitFirst = false; try { localStorage.setItem('dilia-app-fitpage', '1'); } catch (e) { /* blocked */ } const z = document.getElementById('rZoom'); if (r.T.zoom === 'width' && z) { z.value = 'page'; z.dispatchEvent(new Event('change')); } }
  const all = () => { mount(); meta(); panel(); insp(); fit(); };
  let q = 0; const soon = () => { if (q) return; q = requestAnimationFrame(() => { q = 0; all(); }); };
  new MutationObserver(soon).observe(app, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-selected', 'data-state'], characterData: true });
  setInterval(meta, 1000);   // saved state and page count also change without any visible change in the page
  all();
})();
