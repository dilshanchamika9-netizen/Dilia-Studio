// Dilia app look for website pages (app only; injected by main.js). Adds html.dapp, and in the PDF workspace:
// the file name with its page count, size and saved state; Undo; the page strip; settings-only tools in a right-hand panel.
(() => {
  if (window.__dapp) return; window.__dapp = true;
  document.documentElement.classList.add('dapp');
  /* ---------- Convert: the same toolkit screen as Image, QR, Calc and Text (owner, 25 Dec 2026); the website keeps its own page ---------- */
  (() => {
    if (!document.body || document.body.dataset.line !== 'convert' || typeof DILIA_LINES === 'undefined' || typeof DILIA_TOOLS === 'undefined') return;
    const L = DILIA_LINES.find(x => x.id === 'convert'), T = new Map(DILIA_TOOLS.flatMap(([, l]) => l).map(t => [t.id, t])); if (!L) return;
    const cats = L.cats.map(([n, a, b]) => [n, [...a, ...(b || [])].map(id => T.get(id)).filter(t => t && t.ready)]).filter(c => c[1].length), total = cats.reduce((n, c) => n + c[1].length, 0);
    const el = (n, c, x) => { const e = document.createElement(n); if (c) e.className = c; if (x) e.textContent = x; return e; }, hue = e => { e.style.setProperty('--hue', '#7a5cff'); e.style.setProperty('--tint', '#efebff'); return e; };
    const ic = (t, c) => { const s = el('span', c); s.innerHTML = diliaIcon(t.icon); return s; };
    const css = el('link'); css.rel = 'stylesheet'; css.href = '/assets/tws.css'; const dark = [...document.querySelectorAll('link[rel=stylesheet]')].find(l => /dark\.css/.test(l.href)); if (dark) dark.before(css); else document.head.append(css);
    document.documentElement.classList.add('twfx', 'uconv');
    const wrap = el('div', 'tws'), body = el('div', 'twbody'), main = el('div', 'twmain'), home = hue(el('section', 'twhome')); wrap.id = 'tws'; home.setAttribute('aria-label', 'Toolkit');
    const hd = el('div', 'twhd'), h1 = el('h1', 't1'); h1.append(el('span', 'twgrad', 'Convert'), ' toolkit'); hd.append(h1, el('p', '', total + ' tools. Press a number or type to jump. Nothing is uploaded.'));
    const fil = el('div', 'twfil'), gal = el('div', 'twgal'); fil.setAttribute('role', 'group'); fil.setAttribute('aria-label', 'Show'); let n = 0; const secs = [];
    cats.forEach(([name, list]) => { const cl = el('div', 'twcl', name), items = list.map(t => { const a = el('a', 'twt'); a.href = diliaUrl(t); a.dataset.tool = t.id; const w = el('span'); w.append(el('b', '', t.name), el('small', '', t.desc || '')); a.append(ic(t, 'ic'), w); if (++n < 10) { a.dataset.n = n; a.append(el('kbd', '', String(n))); } return a; }); gal.append(cl, ...items); secs.push([name, [cl, ...items]]); });
    const show = k => { secs.forEach(([name, els]) => els.forEach(e => { e.hidden = k && k !== name; })); fil.querySelectorAll('button').forEach(b => { const on = (b.dataset.k || '') === (k || ''); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }); scrollTo(0, 0); };
    [['', 'All ' + total], ...cats.map(c => [c[0], c[0]])].forEach(([k, l]) => { const b = el('button', '', l); b.type = 'button'; b.dataset.k = k; b.addEventListener('click', () => show(k)); fil.append(b); });
    hd.append(fil); home.append(hd, gal); main.append(home); body.append(main); wrap.append(body);
    const rail = hue(el('nav', 'twfrail')); rail.setAttribute('aria-label', 'Tools');
    ['pdf2word', 'table', 'pdf2ppt', 'pdf2img', 'img2pdf', 'ai2pdf', 'pxheic', 'pxconvert'].map(id => T.get(id)).filter(Boolean).forEach(t => { const a = el('a', 'twft'); a.href = diliaUrl(t); a.dataset.tool = t.id; a.title = t.name + ': ' + (t.desc || ''); a.append(ic(t, 'twfi'), el('span', 'twfl', t.name)); rail.append(a); });
    const all = el('button', 'twft twfall on'), ai = el('span', 'twfi'); all.type = 'button'; all.title = 'Every tool (Ctrl K to search)'; ai.innerHTML = diliaIcon('M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'); all.append(ai, el('span', 'twfl', 'All tools')); all.addEventListener('click', () => show('')); rail.append(el('span', 'twfsep'), all);
    const head = document.querySelector('header.nav'); if (head) head.after(wrap); else document.body.prepend(wrap); document.body.append(rail); show('');
    addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '') || document.querySelector('.pal:not([hidden])')) return; if (/^[1-9]$/.test(e.key)) { const a = home.querySelector('.twt[data-n="' + e.key + '"]'); if (a && !a.hidden) { e.preventDefault(); a.click(); } } });
  })();
  /* ---------- Image tools (photos as cards): big preview with the tool's own before/after after saving, strip, gauge, format chips, totals ---------- */
  (() => {
    const root = document.documentElement; if (!document.body || !document.body.hasAttribute('data-tws')) return;
    const SV = 'http://www.w3.org/2000/svg';
    const PN = () => document.querySelector('.twpane:not([hidden])') || document;      // the tool that is on screen (several tools stay open at once)
    const sizes = t => [...String(t || '').matchAll(/([\d.,]+)\s*(KB|MB|GB|B)\b/gi)].map(m => parseFloat(m[1].replace(/,/g, '')) * ({ b: 1, kb: 1024, mb: 1048576, gb: 1073741824 })[m[2].toLowerCase()]);
    const fmt = b => b >= 1048576 ? (b / 1048576).toFixed(2) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
    let sel = null, shown = '', busy = false;
    const stage = document.createElement('div'); stage.className = 'ustage'; stage.setAttribute('aria-live', 'polite');
    const add = document.createElement('button'); add.type = 'button'; add.className = 'uadd'; add.setAttribute('aria-label', 'Add images'); add.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
    add.addEventListener('click', () => { const p = PN().querySelector('#pick'); if (p) p.click(); });
    function info(card) { const st = card.querySelector('.pstat'), t = st ? st.innerHTML.replace(/<br\s*\/?>/gi, ' | ').replace(/<[^>]+>/g, ' ') : '', z = sizes(t), after = /→/.test(t) && z.length > 1; return { before: z[0] || 0, after: after ? z[z.length - 1] : 0, img: card.querySelector('.pv img'), cmp: card.querySelector('[data-cmp]') }; }
    function draw() {
      const grid = PN().querySelector('#grid'), cards = grid ? [...grid.querySelectorAll('.card.pix')] : [];
      const on = cards.length > 0; root.classList.toggle('uimg', on); if (!on) { stage.remove(); return; }
      if (stage.nextSibling !== grid) grid.before(stage);
      if (add.parentNode !== grid || add.nextSibling) grid.append(add);
      if (!cards.some(c => c.dataset.id === sel)) sel = cards[0].dataset.id;
      cards.forEach(c => { const z = info(c); let u = c.querySelector('.upct'); const t = z.after ? (z.after < z.before ? '-' + Math.round((1 - z.after / z.before) * 100) + '%' : 'Same size') : '';
        if (t && !u) { u = document.createElement('span'); u.className = 'upct'; c.append(u); } if (u) { if (!t) u.remove(); else if (u.textContent !== t) u.textContent = t; }
        c.classList.toggle('usel', c.dataset.id === sel); if (!c.dataset.uk) { c.dataset.uk = '1'; c.tabIndex = 0; c.setAttribute('role', 'button');
        c.addEventListener('click', e => { if (e.target.closest('button')) return; sel = c.dataset.id; shown = ''; draw(); });
        c.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === c) { e.preventDefault(); sel = c.dataset.id; shown = ''; draw(); } }); } });
      const head = PN().querySelector('.ws-head > div'); if (head) { let e = head.querySelector('.ueye'); if (!e) { e = document.createElement('p'); e.className = 'ueye'; head.prepend(e); } const t = 'Image · ' + cards.length + (cards.length === 1 ? ' photo' : ' photos'); if (e.textContent !== t) e.textContent = t; }
      const c = cards.find(x => x.dataset.id === sel), I = info(c), key = (PN().dataset ? PN().dataset.tool : '') + '|' + sel + '|' + I.before + '|' + I.after + '|' + (I.img && I.img.src);
      if (key !== shown && !busy) {
        shown = key; stage.textContent = '';
        const chip = (cl, t) => { const s2 = document.createElement('span'); s2.className = 'uchip ' + cl; s2.textContent = t; stage.append(s2); };
        const hint = t => { const h = document.createElement('span'); h.className = 'uhint'; h.textContent = t; stage.append(h); };
        if (I.after && I.cmp) {                 // saved: the tool's own before/after view, inside the preview
          busy = true; I.cmp.click();
          const m = [...document.querySelectorAll('body > .pxmodal')].pop(), w = m && m.querySelector('.pxcmp');
          if (w) { stage.append(w); const x = m.querySelector('[data-x]'); if (x) x.click(); else m.remove(); }
          busy = false; chip('l', 'Before · ' + fmt(I.before)); chip('r', 'After · ' + fmt(I.after)); hint('Drag the line to compare. Originals are not changed.');
        } else {
          if (I.img) { const im = document.createElement('img'); im.src = I.img.src; im.alt = 'Selected photo'; stage.append(im); }
          if (I.before) chip('l', 'Before · ' + fmt(I.before)); hint('Save to compare before and after.');
        }
      }
      side(cards); steps();
    }
    function side(cards) {
      const tg = PN().querySelector('#tgt');
      if (tg) { const f = tg.closest('.optfield'); let g = f && f.querySelector('.ugauge');
        if (f && !g) { f.classList.add('ugot'); g = document.createElement('div'); g.className = 'ugauge';
          g.innerHTML = '<svg viewBox="0 0 200 118" aria-hidden="true"><defs><linearGradient id="ugg" x1="0" x2="1"><stop offset="0" stop-color="#e5007d"/><stop offset=".55" stop-color="#7a5cff"/><stop offset="1" stop-color="#009fe3"/></linearGradient></defs><path class="gt" d="M20 108 A80 80 0 1 1 180 108" pathLength="100"/><path class="gf" d="M20 108 A80 80 0 1 1 180 108" pathLength="100"/><circle class="gk" r="7"/></svg><div class="gv"><span></span><small>KB</small></div>';
          const ch = document.createElement('div'); ch.className = 'uchips'; ch.setAttribute('role', 'group'); ch.setAttribute('aria-label', 'Size presets');
          [[100, '100 KB'], [200, '200 KB'], [500, '500 KB'], [1024, '1 MB']].forEach(([v, l]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = l; b.dataset.v = v;
            b.addEventListener('click', () => { tg.value = v; tg.dispatchEvent(new Event('input', { bubbles: true })); tg.dispatchEvent(new Event('change', { bubbles: true })); side(cards); }); ch.append(b); });
          const lb = f.querySelector('.lbl'); (lb || f.firstChild).after(g, ch); }
        if (g) { const v = Math.max(1, +tg.value || 0), t = Math.max(0, Math.min(1, Math.log(v / 20) / Math.log(2048 / 20)));   // 20 KB .. 2 MB on a log scale
          g.querySelector('.gf').setAttribute('stroke-dasharray', (t * 100).toFixed(1) + ' 100');
          const ang = Math.PI * (1 - t), k = g.querySelector('.gk'); k.setAttribute('cx', (100 + 80 * Math.cos(ang)).toFixed(1)); k.setAttribute('cy', (108 - 80 * Math.sin(ang)).toFixed(1));   // half circle, left to right
          const tv = v >= 1024 ? (v / 1024).toFixed(v % 1024 ? 1 : 0) : String(v), u = v >= 1024 ? 'MB' : 'KB'; g.querySelector('.gv span').textContent = tv; g.querySelector('.gv small').textContent = u;
          f.querySelectorAll('.uchips button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.v === v ? 'true' : 'false')); } }
      const of = PN().querySelector('#outFmt');
      if (of && of.options.length <= 5) { const f = of.closest('.optfield'); let ch = f.querySelector('.uchips');
        if (!ch) { f.classList.add('uchipd'); ch = document.createElement('div'); ch.className = 'uchips'; ch.setAttribute('role', 'group'); ch.setAttribute('aria-label', 'Format');
          [...of.options].forEach(o => { const b = document.createElement('button'); b.type = 'button'; b.dataset.v = o.value; b.textContent = /^same/i.test(o.textContent) ? 'Same' : o.textContent.trim();
            b.addEventListener('click', () => { of.value = o.value; of.dispatchEvent(new Event('change', { bubbles: true })); side(cards); }); ch.append(b); });
          of.after(ch); of.addEventListener('change', () => side(cards)); }
        ch.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === of.value ? 'true' : 'false')); }
      const inn = PN().querySelector('.ws .side-in'); if (!inn) return;
      const ft = document.querySelector('.twfoot'); if (ft && ft.parentNode !== inn) inn.append(ft);   // "Send to" (next tool) sits in the panel
      let rows = inn.querySelector('.urows'); if (!rows) { rows = document.createElement('ul'); rows.className = 'urows'; inn.append(rows); }
      const all = cards.map(info), b = all.reduce((a, x) => a + x.before, 0), done = all.every(x => x.after), a = all.reduce((s3, x) => s3 + x.after, 0);
      const ch = window.__tws && window.__tws.chain, html = [...(ch && ch.steps.length ? [['Original', fmt(ch.orig)]] : []), ['Photos', String(cards.length)], ['Total before', b ? fmt(b) : '-'], ['Total after', done && a ? fmt(a) : '-'], ['Saved', done && a && b ? (a < b ? '-' + Math.round((1 - a / b) * 100) + '%' : 'Not smaller') : '-']].map(([k, v]) => '<li>' + k + '<b>' + v + '</b></li>').join('');
      if (rows.innerHTML !== html) rows.innerHTML = html;
    }
    /* Your steps: run this tool, keep the result in memory and carry on in the next tool; one download at the end */
    const NEXT = [['pxcrop', 'Crop'], ['pxresize', 'Resize'], ['pxrotate', 'Rotate'], ['pxconvert', 'Convert'], ['pxcompress', 'Compress'], ['pxwm', 'Watermark'], ['pxblur', 'Blur'], ['pxmeta', 'Clean info']];
    const bar = document.createElement('div'); bar.className = 'usteps'; bar.setAttribute('aria-label', 'Your steps');
    const stepBtn = document.createElement('button'); stepBtn.type = 'button'; stepBtn.className = 'ustepbtn';
    const T = () => window.__tws, now = () => { const t = T(); return t && t.state && t.state.active; };
    function steps() {
      const t = T(), id = now(), g = PN().querySelector('#grid'), has = g && g.querySelector('.card.pix'), go = PN().querySelector('#go');
      const ok = t && id && /^px/.test(id) && id !== 'pxgifmake' && id !== 'pxico' && has && go;
      if (!ok) { bar.remove(); stepBtn.remove(); return; }
      if (stepBtn.parentNode !== go.parentNode || stepBtn.previousSibling !== go) go.after(stepBtn);
      stepBtn.textContent = 'Apply and add a next step'; stepBtn.disabled = busyStep;
      const c = t.chain, n = c.steps.length, nm = ((document.querySelector('.twpane[data-tool="' + id + '"] .ws-head h1') || {}).textContent || '').trim();
      if (!n) { bar.remove(); return; }
      if (stage.parentNode) { if (bar.nextSibling !== stage) stage.before(bar); } else if (bar.nextSibling !== g) g.before(bar);
      const h = ['<span class="ulab">Your steps</span>'];
      c.steps.forEach((x, i) => h.push('<span class="uchip2 prev">' + (i + 1) + ' · ' + x.name + '</span><i aria-hidden="true">›</i>'));
      h.push('<span class="uchip2 now">Now · ' + (nm || 'this tool') + '</span>');
      h.push('<span class="ures">Original ' + fmt(c.orig) + '</span><button type="button" class="uover">Start over</button>');
      const html = h.join(''); if (bar.innerHTML !== html) bar.innerHTML = html;
    }
    let busyStep = false;
    stepBtn.addEventListener('click', async () => {
      const t = T(), id = now(); if (!t || !id || busyStep) return; busyStep = true; stepBtn.disabled = true;
      const ok = await t.stepFrom(id); busyStep = false; stepBtn.disabled = false;
      if (!ok) return; showNext(id);
    });
    function showNext(from) {
      document.querySelectorAll('.unext').forEach(x => x.remove());
      const box = document.createElement('div'); box.className = 'unext'; box.innerHTML = '<p>Step saved. What next?</p>';
      const row = document.createElement('div'); row.className = 'uchips';
      NEXT.filter(([id]) => id !== from).forEach(([id, l]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = l; b.addEventListener('click', () => { box.remove(); T().activate(id); }); row.append(b); });
      const fin = document.createElement('button'); fin.type = 'button'; fin.className = 'ufin'; fin.textContent = 'Finish here'; fin.addEventListener('click', () => box.remove()); row.append(fin);
      box.append(row); const sp = PN().querySelector('.ws .side-in'); if (sp) sp.prepend(box);
    }
    bar.addEventListener('click', e => { if (e.target.closest('.uover') && T()) { document.querySelectorAll('.unext').forEach(x => x.remove()); T().chainReset(); } });
    addEventListener('dilia-chain', () => { steps(); soon(); });
    let q2 = 0; const soon = () => { if (q2 || busy) return; q2 = requestAnimationFrame(() => { q2 = 0; draw(); }); };
    new MutationObserver(soon).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
    draw();
  })();
  /* ---------- QR tools: eyebrow, segmented choices, style and colour presets; the code card on the right (CSS) ---------- */
  (() => {
   if (!document.body || !document.body.hasAttribute('data-tws')) return;
   const setup = R => {
    const root = document.documentElement, card = R.querySelector('.qr.wrap .qcard'); if (!card || R.__uqr) return; R.__uqr = true;
    root.classList.add('uqr');
    const fire = el => { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    const seg = (sel, wrap, label) => { if (!sel || sel.options.length > 4 || wrap.querySelector('.usegs')) return; wrap.classList.add('useg');
      const g = document.createElement('div'); g.className = 'usegs'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', label || 'Choice');
      const mark = () => g.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === sel.value ? 'true' : 'false'));
      [...sel.options].forEach(o => { const b = document.createElement('button'); b.type = 'button'; b.dataset.v = o.value; b.textContent = o.textContent.replace(/ \/ WPA3$/, '');
        b.addEventListener('click', () => { sel.value = o.value; fire(sel); mark(); }); g.append(b); });
      sel.after(g); sel.addEventListener('change', mark); mark(); };
    const head = R.querySelector('.ws-head > div'), h1 = head && head.querySelector('h1');
    const eye = () => { if (!head || head.querySelector('.ueye')) return; const e = document.createElement('p'); e.className = 'ueye'; e.textContent = 'QR · ' + (h1 ? h1.textContent.replace(/\s*QR code( generator)?\s*$/i, '').trim() || 'Code' : 'Code'); head.prepend(e); };
    const style = () => {
      const fields = R.querySelector('#qfields'); if (!fields) return;
      fields.querySelectorAll('.qf').forEach(f => { const s2 = f.querySelector(':scope > select'); if (s2) seg(s2, f, (f.querySelector('.lbl') || {}).textContent); });
      const dot = R.querySelector('#qDot'), c1 = R.querySelector('#qC1'), c2 = R.querySelector('#qC2'), gr = R.querySelector('#qGrad'), des = R.querySelector('#qdesign');
      if (!des || R.querySelector('.ustyle')) return;
      const box = document.createElement('div'); box.className = 'ustyle';
      if (dot) { const w = document.createElement('div'); w.innerHTML = '<p class="lbl">Style</p>'; const h = document.createElement('div'); h.className = 'uchips'; h.setAttribute('role', 'group'); h.setAttribute('aria-label', 'Dot style');
        const order = ['dot', 'square', 'round'], name = { dot: 'Dots', square: 'Squares', round: 'Rounded' };
        const mark = () => h.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === dot.value ? 'true' : 'false'));
        order.filter(v => [...dot.options].some(o => o.value === v)).forEach(v => { const b = document.createElement('button'); b.type = 'button'; b.dataset.v = v; b.textContent = name[v]; b.addEventListener('click', () => { dot.value = v; fire(dot); mark(); }); h.append(b); });
        dot.addEventListener('change', mark); mark(); w.append(h); box.append(w); }
      if (c1) { const w = document.createElement('div'); w.innerHTML = '<p class="lbl">Colour</p>'; const h = document.createElement('div'); h.className = 'sw'; h.setAttribute('role', 'group'); h.setAttribute('aria-label', 'Code colour');
        const P = [['Magenta to blue', '#e5007d', '#009fe3', true], ['Ink', '#0b1220', null, false], ['Magenta', '#e5007d', null, false], ['Blue', '#009fe3', null, false]].filter(p => !p[3] || (gr && c2));
        const mark = () => h.querySelectorAll('button').forEach(b => { const p = P[+b.dataset.i]; const on = c1.value.toLowerCase() === p[1] && (p[3] ? gr.checked && c2.value.toLowerCase() === p[2] : !(gr && gr.checked)); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
        P.forEach((p, i) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.i = i; b.title = p[0]; b.setAttribute('aria-label', p[0]); b.style.background = p[3] ? `linear-gradient(135deg,${p[1]},#7a5cff,${p[2]})` : p[1];
          b.addEventListener('click', () => { c1.value = p[1]; fire(c1); if (gr) { if (gr.checked !== !!p[3]) { gr.checked = !!p[3]; fire(gr); } if (p[3]) { c2.value = p[2]; fire(c2); } } mark(); }); h.append(b); });
        [c1, c2, gr].forEach(x => x && x.addEventListener('change', mark)); mark(); w.append(h); box.append(w); }
      des.before(box);
    };
    const all = () => { eye(); style(); };
    new MutationObserver(() => all()).observe(card, { childList: true, subtree: true });
    all();
    // the Dilia mark sits in the middle of every code by default (Remove logo clears it)
    (async () => { const lf = R.querySelector('#qLogo'); if (!lf || lf.files.length) return;
      const gr = R.querySelector('#qGrad'), c1 = R.querySelector('#qC1'), c2 = R.querySelector('#qC2'), dot = R.querySelector('#qDot');      // the Dilia look: magenta-to-blue and the mark in the middle
      if (c1 && c2 && gr) { c1.value = '#e5007d'; fire(c1); c2.value = '#009fe3'; fire(c2); if (!gr.checked) { gr.checked = true; fire(gr); } }
      try { const r = await fetch('/assets/mark.svg'); if (!r.ok) return; const f = new File([await r.blob()], 'dilia-mark.svg', { type: 'image/svg+xml' });
        const dt = new DataTransfer(); dt.items.add(f); lf.files = dt.files; lf.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) { /* the code just has no logo */ } })();
   };
   const scan = () => { const ps = document.querySelectorAll('.twpane'); (ps.length ? [...ps] : [document]).forEach(setup); };
   new MutationObserver(scan).observe(document.body, { childList: true, subtree: true }); scan();
  })();

  /* ---------- Print screen: the page row under the preview (click a page to add or skip it) and "Print N pages" on the button ---------- */
  (() => {
    let busy = false;
    const parse = (s2, n) => { const out = new Set(); String(s2 || '').split(',').forEach(p => { const m = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(p); if (!m) return; let a = +m[1], b = m[2] ? +m[2] : a; if (a > b) [a, b] = [b, a]; for (let i = Math.max(1, a); i <= Math.min(n, b); i++) out.add(i); }); return out; };
    const fire = el => { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    function run() {
      const d = document.getElementById('rdlg'); if (!d || !d.open || !d.classList.contains('rpd') || busy) return;
      const r = window.__reader, t = r && r.T, pv = d.querySelector('.rppv'), range = d.querySelector('.rrange'); if (!t || !pv || !range) return;
      const radio = v => d.querySelector('input[name=pages][value=' + v + ']'), picked = () => { const c = d.querySelector('input[name=pages]:checked'); return c ? c.value : 'all'; };
      const set = () => { const k = picked(); if (k === 'all') return new Set(Array.from({ length: t.n }, (_, i) => i + 1)); if (k === 'some') return parse(range.value, t.n); return new Set([t.cur]); };
      let row = pv.querySelector('.upg');
      if (!row) { busy = true; row = document.createElement('div'); row.className = 'upg'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Pages to print');
        const lim = Math.min(t.n, 60);
        for (let i = 1; i <= lim; i++) { const b = document.createElement('button'); b.type = 'button'; b.dataset.n = i; b.setAttribute('aria-label', 'Page ' + i); b.innerHTML = '<i></i><b>' + i + '</b>';
          b.addEventListener('click', () => { const cur = set(); cur.has(i) ? cur.delete(i) : cur.add(i); const arr = [...cur].sort((a, c) => a - c); radio('some').checked = true; range.value = arr.join(','); fire(radio('some')); fire(range); sync(); }); row.append(b); }
        const note = document.createElement('p'); note.className = 'upgl'; note.textContent = t.n > 60 ? 'Pages 1 to 60 shown. Use the Pages box for the rest.' : 'Click a page to add it or skip it'; pv.append(row, note); busy = false;
        // small pictures from the page strip where they are ready
        row.querySelectorAll('button').forEach(b => { const src = document.querySelector('#rd .rth .rthb canvas, #rd .rth .rthb img'); void src; }); }
      sync();
      function sync() { const s3 = set(); row.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', s3.has(+b.dataset.n) ? 'true' : 'false'));
        const ok = d.querySelector('button[value=ok]'), n = s3.size; if (ok && n && ok.dataset.upn !== String(n)) { ok.dataset.upn = String(n); ok.textContent = 'Print ' + n + (n === 1 ? ' page' : ' pages'); }
        row.querySelectorAll('button i').forEach(i => { if (i.firstChild) return; const th = document.querySelector('#rd .rth[data-n="' + i.parentNode.dataset.n + '"] canvas, #rd .rthw:nth-child(' + i.parentNode.dataset.n + ') canvas'); if (th && th.width) { const c = document.createElement('canvas'); c.width = 54; c.height = 76; try { c.getContext('2d').drawImage(th, 0, 0, 54, 76); i.append(c); } catch (e) { /* tainted or empty */ } } }); }
    }
    new MutationObserver(() => requestAnimationFrame(run)).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    document.addEventListener('change', e => { if (e.target && e.target.closest && e.target.closest('#rdlg')) requestAnimationFrame(run); }, true);
    document.addEventListener('input', e => { if (e.target && e.target.closest && e.target.closest('#rdlg')) requestAnimationFrame(run); }, true);
  })();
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
    const strip = $('#rtabs'); if (strip && !strip.__wheel) { strip.__wheel = true; strip.addEventListener('wheel', e => { if (strip.scrollWidth > strip.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); strip.scrollLeft += e.deltaY; } }, { passive: false }); }   // more tabs than fit: the mouse wheel moves the strip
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
    const te = t.tabEl; if (te) { let m = te.querySelector('.umeta'); if (!m) { m = document.createElement('span'); m.className = 'umeta'; te.insertBefore(m, te.querySelector('.rtx')); } if (m.textContent !== s.textContent) m.textContent = s.textContent; m.classList.toggle('dirty', !!t.dirty); }
  }
  const col = document.createElement('button'); col.type = 'button'; col.className = 'ucol'; col.setAttribute('aria-label', 'Hide the page strip'); col.title = 'Hide the page strip (F4)';
  col.innerHTML = '<span></span><span aria-hidden="true">»</span>'; col.addEventListener('click', () => { const b = document.getElementById('rSide'); if (b) b.click(); });
  function strip() { const sd = app.querySelector('.rside'); if (!sd) return; if (col.parentNode !== sd) sd.prepend(col); const r = R(), n = r && r.T ? r.T.n : 0, t = 'Pages · ' + n; if (col.firstChild.textContent !== t) col.firstChild.textContent = t; }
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
  // the app opens every PDF at Actual size (a choice made later in the zoom list is kept for that tab)
  const seen = new Set();
  function fit() { const r = R(), t = r && r.T; if (!t || seen.has(t.id)) return; seen.add(t.id); const z = document.getElementById('rZoom'); if (z && (t.zoom === 'width' || t.zoom === 'page')) { z.value = '1'; z.dispatchEvent(new Event('change')); } }
  const all = () => { mount(); meta(); strip(); panel(); insp(); fit(); };
  let q = 0; const soon = () => { if (q) return; q = requestAnimationFrame(() => { q = 0; all(); }); };
  new MutationObserver(soon).observe(app, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-selected', 'data-state'], characterData: true });
  setInterval(meta, 1000);   // saved state and page count also change without any visible change in the page
  all();
})();
