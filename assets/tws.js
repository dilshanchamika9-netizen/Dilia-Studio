/* Dilia Tools workspace (Phase 2, owner approved Option B and mockups A-F on 5 Dec 2026).
   The Image, QR, Calc and Text tools open in one workspace: toolkits on the left, tool tabs on top, the tool in the middle,
   and on the right what is on this tab, where to send the result next, and recent results.
   - This page's own tool stays where it is (it is the page search engines see). Other tabs run their tool's own page inside
     this one through assets/host.js, so every tab keeps its work while you switch.
   - Tab list: this browser tab only (sessionStorage). Recent results: names only, on this device (localStorage).
   - Files never leave the device: a result sent to the next tool is handed over in memory. */
(() => {
  const body = document.body; if (!body || !body.hasAttribute('data-tws') || !window.DILIA_TOOLS || !window.DILIA_LINES) return;
  const ROOT = window.DROOT || '/';
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = d => { const t = document.createElement('template'); t.innerHTML = window.diliaIcon(d); return t.content.firstElementChild; };
  const IC = { search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', plus: 'M12 5v14M5 12h14',
    tabs: 'M4 6h16M4 12h16M4 18h10', dl: 'M12 4v11m0 0-4-4m4 4 4-4M5 20h14', pdf: 'M6 3h8l4 4v14H6zM14 3v4h4' };

  /* ---------- the four toolkits, from the site's tool list ---------- */
  const TOOLS = {}, BYSLUG = {};
  window.DILIA_TOOLS.forEach(([, list]) => list.forEach(t => { if (!TOOLS[t.id]) TOOLS[t.id] = t; }));
  Object.values(TOOLS).forEach(t => { BYSLUG[t.slug] = t; });
  const KITS = [
    ['image', 'Image', 'Image toolkit', '#0079b0', '#e6f5fc', 'M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M15 8.5h.01'],
    ['qr', 'QR codes', 'QR toolkit', '#a86f00', '#fff3cc', 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2'],
    ['calc', 'Calculators', 'Calculator toolkit', '#0f7a43', '#e3f6ec', 'M6 3h12v18H6zM9 7h6M9 11h1M12 11h1M9 15h1M12 15h1M9 18h6'],
    ['text', 'Text', 'Text toolkit', '#6b3fd6', '#efeafd', 'M5 5h14M12 5v14M9 19h6']];
  const G = {};
  KITS.forEach(([id, label, title, hue, tint, ic]) => {
    const L = window.DILIA_LINES.find(x => x.id === id); if (!L) return;
    const cats = L.cats.map(c => [c[0], [...c[1], ...(c[2] || [])].filter(x => TOOLS[x])]).filter(c => c[1].length);
    G[id] = { id, label, title, hue, tint, ic, href: L.href, cats, all: cats.flatMap(c => c[1]) };
  });
  const kitOf = id => Object.values(G).find(g => g.all.includes(id));
  const EXT = new Set((body.dataset.twsExt || '').split(',').filter(Boolean));   // tools with their own page look (Life dates and holidays): they open as their page
  const catOf = id => { const g = kitOf(id); return g && g.cats.find(c => c[1].includes(id)); };
  const paint = (node, g) => { if (g) { node.style.setProperty('--hue', g.hue); node.style.setProperty('--tint', g.tint); } return node; };
  const urlOf = id => ROOT + TOOLS[id].slug + '/';

  const path = location.pathname.replace(/index\.html$/, '');
  const here = (() => { const m = /\/([^/]+)\/$/.exec(path); return m && BYSLUG[m[1]] && kitOf(BYSLUG[m[1]].id) ? BYSLUG[m[1]].id : null; })();
  const hub = body.dataset.twsHub && G[body.dataset.twsHub] ? body.dataset.twsHub : null;
  if (!here && !hub) return;

  /* ---------- state ---------- */
  const SK = 'dilia-tws', RK = 'dilia-tws-recent';
  let st = { tabs: [], active: null };
  try { const v = JSON.parse(sessionStorage.getItem(SK) || 'null'); if (v && Array.isArray(v.tabs)) st = { tabs: v.tabs.filter(x => TOOLS[x] && kitOf(x) && !EXT.has(x)).slice(0, 12), active: null }; } catch (e) { /* storage blocked */ }
  const keep = () => { try { sessionStorage.setItem(SK, JSON.stringify(st)); } catch (e) { /* storage blocked */ } };
  const recent = () => { try { return (JSON.parse(localStorage.getItem(RK) || '[]') || []).filter(r => r && TOOLS[r.tool]).slice(0, 6); } catch (e) { return []; } };
  const addRecent = (name, tool) => { try { const r = recent().filter(x => !(x.name === name && x.tool === tool)); r.unshift({ name: String(name).slice(0, 120), tool, t: Date.now() }); localStorage.setItem(RK, JSON.stringify(r.slice(0, 6))); } catch (e) { /* storage blocked */ } };
  const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : 'earlier'; };
  const kb = b => b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toFixed(1) + ' MB';

  /* ---------- layout ---------- */
  const shell = el('div', 'tws'); shell.id = 'tws';
  const bar = el('div', 'twbar');
  const q = el('button', 'twq'); q.type = 'button'; q.setAttribute('data-palette', ''); q.setAttribute('aria-keyshortcuts', 'Control+K');
  q.append(icon(IC.search), el('span', '', 'Search tools'), el('kbd', '', 'Ctrl K'));
  const tabsEl = el('div', 'twtabs'); tabsEl.setAttribute('role', 'group'); tabsEl.setAttribute('aria-label', 'Open tools');
  const add = el('button', 'twadd', '+'); add.type = 'button'; add.title = 'Open another tool'; add.setAttribute('aria-label', 'Open another tool');
  const priv = el('span', 'twpriv'); priv.append(el('b'), document.createTextNode('On this device · nothing uploaded'));
  bar.append(q, tabsEl, add, priv);
  const chips = el('div', 'twchips'); chips.setAttribute('aria-label', 'Toolkits');
  const bodyEl = el('div', 'twbody');
  const rail = el('nav', 'twrail'); rail.setAttribute('aria-label', 'Toolkits'); const railIn = el('div', 'in'); rail.append(railIn);
  const stage = el('div', 'twmain');
  const flow = el('aside', 'twflow'); flow.setAttribute('aria-label', 'Files and next steps'); const flowIn = el('div', 'in'); flow.append(flowIn);
  /* command deck (owner approved 10 Dec 2026): toolkits and every tool of the open toolkit one tap away, like the PDF workspace ribbon */
  const deck = el('div', 'twdeck'), dk1 = el('div', 'tdk1'), dk2 = el('div', 'tdk2');
  const kitTabs = el('nav', 'tdtabs tdkits'); kitTabs.setAttribute('aria-label', 'Toolkits');
  const catTabs = el('div', 'tdtabs tdcats'); catTabs.setAttribute('role', 'tablist'); catTabs.setAttribute('aria-label', 'Groups');
  dk1.append(q, kitTabs, catTabs, priv); deck.append(dk1, dk2);
  bodyEl.append(stage); shell.append(deck, bodyEl);
  const home = el('section', 'twhome'); home.hidden = true; home.setAttribute('aria-label', 'Toolkit');
  const foot = el('div', 'twfoot');                       // narrow screens: Send to sits under the tool
  const dock = el('nav', 'twdock'); dock.setAttribute('aria-label', 'Workspace');
  const sheet = el('div', 'twsheet'); sheet.hidden = true;

  const main = $('main.ws-page');                     // this page's own tool
  const anchor = main || $('.lib-hero') || $('main');
  anchor.before(shell);
  const panes = new Map();                            // id -> { el, host, own }
  stage.append(chips, home);
  if (here && main) { const p = el('div', 'twpane'); p.dataset.tool = here; p.append(main); stage.append(p); panes.set(here, { el: p, own: true }); }
  stage.append(foot);
  document.body.append(dock, sheet);
  const ownTitle = document.title;
  const hubH1 = hub ? $('.lib-hero h1') : null;

  /* ---------- On this tab: files and results per tool ---------- */
  const items = new Map();                            // id -> [{name, size, blob, kind, at}]
  const lastResult = new Map();                       // id -> {blob, name} | {text}
  const note = (id, it) => { const a = items.get(id) || []; a.unshift(it); items.set(id, a.slice(0, 4)); if (id === st.active) drawFlow(); };
  /* ---------- photo basket: photos chosen in one image tool follow you into the next image tool ---------- */
  let basket = [], feeding = false;
  const isImgKit = id => { const g = kitOf(id); return !!g && g.id === 'image'; };
  const isPhoto = f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|avif|tiff?|heic|ico|svg)$/i.test(f.name);
  const chain = { steps: [], orig: 0, origFiles: [] };            // Your steps: each tool's results carry on to the next tool, one download at the end
  const chainTell = () => dispatchEvent(new CustomEvent('dilia-chain'));
  async function feedBasket(id, force) {
    if (!basket.length || !isImgKit(id)) return;
    const p = panes.get(id); if (!p) return; if (p.ready) await p.ready;
    const root = paneRoot(id); if (!root || (p.fed === basket && !force)) return;
    const own = root.querySelector('.card.pix');
    if ((chain.steps.length || force) && own) { const rs = root.querySelector('#reset'); if (rs) rs.click(); }   // the next step starts from the carried-on results
    else if (own) { p.fed = basket; return; }                                 // this tool already has its own photos
    const pick = root.querySelector('#pick'); if (!pick) return;
    const fs = basket.filter(f => !pick.accept || accepts(pick.accept, f)); p.fed = basket;
    if (!fs.length) return;
    const dt = new DataTransfer(); fs.forEach(f => dt.items.add(f));
    feeding = true; try { pick.files = dt.files; pick.dispatchEvent(new Event('change', { bubbles: true })); } finally { feeding = false; }
  }
  async function stepFrom(id) {
    const root = paneRoot(id), w = root && root.querySelector('#ws'); if (!w || !isImgKit(id)) return false;
    const first = !chain.steps.length; if (first) { chain.origFiles = basket.slice(); chain.orig = basket.reduce((n, f) => n + f.size, 0); }
    const done = new Promise(r => w.addEventListener('dilia-step-done', e => r(e.detail.files), { once: true }));
    w.dispatchEvent(new Event('dilia-step'));
    const files = await done;
    if (!files.length) { say('That step did not finish, so there is nothing to carry on with.'); return false; }
    basket = files.map(f => new File([f.blob], f.name, { type: f.blob.type || 'application/octet-stream', lastModified: Date.now() }));
    chain.steps.push({ id, name: TOOLS[id].name }); panes.forEach(q => { q.fed = null; }); const p = panes.get(id); if (p) p.fed = basket;
    chainTell(); return true;
  }
  async function chainReset() {
    const id = st.active; basket = chain.origFiles.slice(); chain.steps = []; chain.orig = 0; panes.forEach(q => { q.fed = null; }); chainTell();
    if (id && basket.length) await feedBasket(id, true);
  }
  const watch = (id, root) => {
    root.addEventListener('change', e => { const t = e.target; if (t && t.id === 'pick' && isImgKit(id) && t.files && t.files.length && !feeding) { const fs = [...t.files].filter(isPhoto); if (fs.length) { basket = fs; chain.steps = []; chain.orig = 0; chain.origFiles = []; const p = panes.get(id); if (p) p.fed = basket; chainTell(); } } }, true);
    root.addEventListener('change', e => { const t = e.target; if (t && t.type === 'file' && t.files && t.files.length) { const fs = [...t.files]; note(id, { name: fs.length > 1 ? fs.length + ' files' : fs[0].name, size: fs.reduce((n, f) => n + f.size, 0), kind: 'in', blob: fs.length === 1 && /^image\//.test(fs[0].type) ? fs[0] : null, at: Date.now() }); } }, true);
    root.addEventListener('input', e => { const t = e.target; if (t && t.id === 'tIn') { const w = (t.value.match(/\S+/g) || []).length; items.set(id, [{ name: 'Your text', size: 0, words: w, kind: 'text', at: Date.now() }].concat((items.get(id) || []).filter(x => x.kind !== 'text'))); if (id === st.active) drawFlow(); } }, true);
  };
  addEventListener('dilia-saved', e => {
    const d = e.detail || {}; const id = d.tab ? (BYSLUG[d.tab.replace(/^page:/, '')] || {}).id : here; if (!id || !d.blob) return;
    lastResult.set(id, { blob: d.blob, name: d.name }); note(id, { name: d.name, size: d.blob.size, kind: 'out', blob: /^image\//.test(d.blob.type) ? d.blob : null, at: Date.now() }); addRecent(d.name, id); drawFlow();
  });
  if (here && panes.get(here)) watch(here, panes.get(here).el);

  /* ---------- tabs ---------- */
  function drawTabs() {
    tabsEl.textContent = '';
    st.tabs.forEach(id => {
      const t = TOOLS[id], g = kitOf(id), b = paint(el('div', 'twtab' + (id === st.active ? ' on' : '')), g);
      b.dataset.tool = id;
      const tb = el('button', 'twtl'); tb.type = 'button'; if (id === st.active) tb.setAttribute('aria-current', 'true');
      const d = el('span', 'd'); d.append(icon(t.icon || g.ic)); tb.append(d, el('span', '', t.name));
      tb.addEventListener('click', () => activate(id));
      tb.addEventListener('keydown', e => { if (e.key === 'Delete') closeTab(id); });
      const x = el('button', 'twx', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Close ' + t.name);
      x.addEventListener('click', e => { e.stopPropagation(); closeTab(id); });
      b.append(tb, x);
      tabsEl.append(b);
    });
    const on = tabsEl.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    drawDock();
  }
  async function ensure(id) {
    let p = panes.get(id); if (p) return p;
    const box = el('div', 'twpane'); box.dataset.tool = id; box.hidden = true; if (foot.parentNode === stage) foot.before(box); else stage.append(box);   // the app moves "Send to" into a tool's side panel: a new tool must never land inside that panel
    p = { el: box, host: null, ready: null }; panes.set(id, p); watch(id, box);
    p.ready = window.DiliaHost.mount(box, { slug: 'page:' + TOOLS[id].slug, wait: false,
      onResult: d => { const u = URL.createObjectURL(new Blob([d.bytes], { type: 'application/pdf' })); const a = el('a'); a.href = u; a.download = d.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000); } })
      .then(h => { p.host = h; dress(id, box); return p; })
      .catch(() => { panes.delete(id); box.remove(); location.href = urlOf(id); return null; });   // could not run here: open its own page
    return p.ready;
  }
  function dress(id, box) {                          // the tool's heading in workspace style: first word in the toolkit colour, related tools under it
    const g = kitOf(id); paint(box, g);
    const h1 = box.querySelector('.ws-head h1'); if (h1 && !h1.querySelector('.twgrad')) { const w = h1.textContent.trim().split(/\s+/); if (w.length > 1) { h1.textContent = ''; h1.append(el('span', 'twgrad', w[0]), document.createTextNode(' ' + w.slice(1).join(' '))); } }
    const head = box.querySelector('.ws-head > div') || box.querySelector('.ws-head'); const c = catOf(id);
    const ob = box.querySelector('#ws .board > .optbar'), si = box.querySelector('#ws .side-in');
    if (ob && si && !si.contains(ob)) {                // settings sit under the button, so name and button stay in view
      ob.classList.add('inside'); const sum = si.querySelector('.sum'), lab = el('p', 'twset', 'Settings');
      const after = si.querySelector('.done') || si.querySelector('.note') || si.querySelector('.go');
      if (sum) [si.querySelector('.field'), si.querySelector('.go'), si.querySelector('.note'), si.querySelector('.done')].filter(Boolean).reverse().forEach(n => sum.after(n));
      const last = si.querySelector('.done') || si.querySelector('.note') || si.querySelector('.go'); (last || after).after(lab); lab.after(ob);
    }
    if (false && head && c && !head.querySelector('.twrel')) {
      const rel = el('div', 'twrel'); c[1].filter(x => x !== id).slice(0, 4).forEach(x => { const a = el('a', '', TOOLS[x].name); a.href = urlOf(x); rel.append(a); });
      if (rel.children.length) head.append(rel);
    }
  }
  async function activate(id, push = true) {
    if (!TOOLS[id] || !kitOf(id)) return;
    if (EXT.has(id)) { location.href = urlOf(id); return; }
    if (!st.tabs.includes(id)) st.tabs.push(id);
    while (st.tabs.length > 5) {                                   // keep the last five tools in memory; older ones close quietly
      const old = st.tabs.find(x => x !== id && x !== here); if (!old) break;
      const op = panes.get(old); if (op && op.host) { op.host.close(); op.el.remove(); panes.delete(old); items.delete(old); lastResult.delete(old); }
      st.tabs.splice(st.tabs.indexOf(old), 1);
    }
    st.active = id; deckCat = null; keep(); drawTabs(); closeSheet();
    home.hidden = true;
    panes.forEach((p, k) => { p.el.hidden = k !== id; });
    document.documentElement.classList.toggle('tws-off', !!here && id !== here);   // this page's own tool ignores page-wide drops and pastes while hidden
    const p = await ensure(id); if (!p || st.active !== id) return;
    p.el.hidden = false;
    document.title = id === here ? ownTitle : (p.host && p.host.title) || TOOLS[id].name + ' - Free Online | Dilia';
    if (push && location.pathname !== new URL(urlOf(id)).pathname) history.pushState({ tws: id }, '', urlOf(id));
    drawRail(); drawFlow(); drawChips();
    feedBasket(id);
  }
  function closeTab(id) {
    const i = st.tabs.indexOf(id); if (i < 0) return;
    st.tabs.splice(i, 1);
    const p = panes.get(id);
    if (p && p.host) { p.host.close(); p.el.remove(); panes.delete(id); items.delete(id); lastResult.delete(id); }
    else if (p) p.el.hidden = true;
    if (st.active === id) { const nx = st.tabs[i] || st.tabs[i - 1]; if (nx) activate(nx); else showHome((kitOf(id) || G.image).id); }
    keep(); drawTabs();
  }

  /* ---------- toolkit home: every tool of a toolkit, by group; 1-9 open the first nine ---------- */
  let homeKit = null, homeCat = null;
  function showHome(gid, cat, push = true) {
    const g = G[gid] || G.image; homeKit = g.id; homeCat = cat || null;
    st.active = null; keep(); drawTabs();
    panes.forEach(p => { p.el.hidden = true; }); document.documentElement.classList.toggle('tws-off', !!here);
    home.hidden = false; home.textContent = ''; paint(home, g);
    const hd = el('div', 'twhd');
    const h = hubH1 && hub === g.id ? hubH1 : el('h2', 't1');
    if (h === hubH1) h.classList.add('t1');
    const w = g.title.split(' '); h.textContent = ''; h.append(el('span', 'twgrad', w[0]), document.createTextNode(' ' + w.slice(1).join(' ')));
    hd.append(h, el('p', '', g.all.length + ' tools. Press a number or type to jump. Nothing is uploaded.'));
    const fil = el('div', 'twfil'); fil.setAttribute('role', 'group'); fil.setAttribute('aria-label', 'Show');
    const fb = (label, c) => { const b = el('button', (c || null) === homeCat ? 'on' : '', label); b.type = 'button'; b.setAttribute('aria-pressed', (c || null) === homeCat ? 'true' : 'false'); b.addEventListener('click', () => showHome(g.id, c, false)); return b; };
    fil.append(fb('All ' + g.all.length, null)); g.cats.forEach(c => fil.append(fb(c[0], c[0])));
    hd.append(fil); home.append(hd);
    const gal = el('div', 'twgal'); let n = 0;
    g.cats.filter(c => !homeCat || c[0] === homeCat).forEach(c => {
      gal.append(el('div', 'twcl', c[0]));
      c[1].forEach(id => {
        const t = TOOLS[id], a = el('a', 'twt'); a.href = urlOf(id); a.dataset.tool = id;
        const i = el('span', 'ic'); i.append(icon(t.icon || g.ic)); const s = el('span'); s.append(el('b', '', t.name), el('small', '', t.desc || ''));
        a.append(i, s); if (++n <= 9) { a.append(el('kbd', '', String(n))); a.dataset.n = n; }
        gal.append(a);
      });
    });
    home.append(gal);
    document.title = (hub === g.id && ownTitle) || g.title + ' - Free online tools | Dilia';
    if (push && hub !== g.id && location.pathname !== new URL(ROOT + g.href).pathname) history.pushState({ twsHome: g.id }, '', ROOT + g.href);
    else if (push && hub === g.id && location.pathname !== new URL(ROOT + g.href).pathname) history.pushState({ twsHome: g.id }, '', ROOT + g.href);
    drawRail(); drawFlow(); drawChips();
  }
  addEventListener('keydown', e => {
    if (home.hidden || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || '')) return;
    if (/^[1-9]$/.test(e.key)) { const a = home.querySelector('.twt[data-n="' + e.key + '"]'); if (a) { e.preventDefault(); activate(a.dataset.tool); } }
  });

  /* ---------- rail and chips ---------- */
  const current = () => st.active ? kitOf(st.active) : G[homeKit] || G[hub] || kitOf(here);
  function drawRail() {
    drawDeck();
    railIn.textContent = ''; railIn.append(el('p', 'twh', 'Toolkits'));
    const cur = current();
    Object.values(G).forEach(g => {
      const b = paint(el('button', 'twg' + (cur === g ? ' on' : '')), g); b.type = 'button'; b.setAttribute('aria-current', cur === g ? 'true' : 'false');
      const r = el('span', 'ring'); r.append(icon(g.ic)); const s = el('span'); s.append(document.createTextNode(g.label), el('small', '', g.cats.slice(0, 2).map(c => c[0]).join(' · ')));
      b.append(r, s, el('em', '', String(g.all.length))); b.addEventListener('click', () => showHome(g.id));
      railIn.append(b);
      if (cur === g) {
        const sub = el('div', 'twsub'); const ac = st.active ? (catOf(st.active) || [])[0] : homeCat;
        g.cats.forEach(c => { const x = el('button', c[0] === ac ? 'on' : ''); x.type = 'button'; x.append(document.createTextNode(c[0]), el('b', '', String(c[1].length))); x.addEventListener('click', () => showHome(g.id, c[0])); sub.append(x); });
        railIn.append(sub);
      }
    });
    const pdf = el('a', 'twpdf'); pdf.href = ROOT + 'pdf-reader/'; const r = el('span', 'ring'); r.append(icon(IC.pdf)); const s = el('span'); s.append(document.createTextNode('PDF tools'), el('small', '', 'Open the PDF workspace →'));
    pdf.append(r, s); railIn.append(pdf);
  }
  let deckCat = null;
  function drawDeck() {
    const cur = current(); if (!cur) return;
    const ac = st.active && kitOf(st.active) === cur ? (catOf(st.active) || [])[0] : null;
    if (!deckCat || !cur.cats.some(c => c[0] === deckCat)) deckCat = ac || homeCat || cur.cats[0][0];
    kitTabs.textContent = '';
    Object.values(G).forEach(g => {
      const b = paint(el('button', 'tdtab'), g); b.type = 'button'; if (cur === g) b.setAttribute('aria-current', 'true');
      const r = el('span', 'tdk'); r.append(icon(g.ic)); b.append(r, el('span', '', { qr: 'QR', calc: 'Calc' }[g.id] || g.label)); b.title = g.title;
      b.addEventListener('click', () => { if (cur === g) { showHome(g.id); return; } deckCat = null; const first = st.tabs.slice().reverse().find(x => kitOf(x) === g); if (first) activate(first); else showHome(g.id); });
      kitTabs.append(b);
    });
    const pdf = el('a', 'tdtab tdpdf'); pdf.href = ROOT + 'pdf-reader/'; const pr = el('span', 'tdk'); pr.append(icon(IC.pdf)); pdf.append(pr, el('span', '', 'PDF'));
    kitTabs.append(pdf);
    catTabs.textContent = '';
    cur.cats.forEach(c => { const b = el('button', 'tdtab', c[0]); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', c[0] === deckCat ? 'true' : 'false'); b.addEventListener('click', () => { deckCat = c[0]; drawDeck(); }); catTabs.append(b); });
    dk2.textContent = ''; paint(deck, cur);
    const all = el('button', 'tdt tdall'); all.type = 'button'; const ai = el('span', 'tdi'); ai.append(icon(IC.grid)); all.append(ai, el('span', 'tdl', 'All ' + cur.all.length)); all.setAttribute('aria-pressed', home.hidden ? 'false' : 'true');
    all.addEventListener('click', () => showHome(cur.id)); dk2.append(all, el('span', 'tdsep'));
    const c = cur.cats.find(x => x[0] === deckCat) || cur.cats[0];
    const isl = el('div', 'tdisl'), row = el('div', 'tdrow');
    c[1].forEach(id => { const t = TOOLS[id], b = el('button', 'tdt'); b.type = 'button'; b.dataset.tool = id; b.title = t.desc || t.name; b.setAttribute('aria-pressed', id === st.active ? 'true' : 'false'); const i = el('span', 'tdi'); i.append(icon(t.icon || cur.ic)); b.append(i, el('span', 'tdl', t.name)); b.addEventListener('click', () => activate(id)); row.append(b); });
    isl.append(row, el('span', 'tdil', c[0])); dk2.append(isl);
    const on = dk2.querySelector('[aria-pressed=true]:not(.tdall)'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function drawChips() {
    chips.textContent = ''; const cur = current();
    Object.values(G).forEach(g => { const b = paint(el('button', cur === g ? 'on' : ''), g); b.type = 'button'; const r = el('span', 'ring'); r.append(icon(g.ic)); b.append(r, document.createTextNode(g.label.split(' ')[0] + ' ' + g.all.length)); b.addEventListener('click', () => showHome(g.id)); chips.append(b); });
  }

  /* ---------- right: On this tab, Drop, Send the result to, Recent ---------- */
  const NEXT = { image: ['pxcompress', 'pxresize', 'pxconvert', 'pxwm'], qr: ['pxcompress', 'pxconvert', 'qrread'], text: ['txcount', 'txcase', 'txfind', 'qrtext'], calc: [] };
  function targets(id) {
    const c = catOf(id), g = kitOf(id); const out = [];
    (NEXT[g.id] || []).forEach(x => { if (x !== id && TOOLS[x] && !out.includes(x)) out.push(x); });
    if (c) c[1].forEach(x => { if (x !== id && out.length < 4 && !out.includes(x)) out.push(x); });
    return out.slice(0, 4);
  }
  function sendButtons(id) {
    const wrap = el('div', 'twsend');
    targets(id).forEach(x => { const b = el('button', '', TOOLS[x].name); b.type = 'button'; b.addEventListener('click', () => sendTo(id, x)); wrap.append(b); });
    return wrap;
  }
  function drawFlow() {
    flowIn.textContent = ''; foot.textContent = '';
    const id = st.active;
    flowIn.append(el('h3', '', 'On this tab'));
    const list = id ? items.get(id) || [] : [];
    if (!list.length) flowIn.append(el('p', 'twempty', id ? 'Files you add and results you save show here.' : 'Open a tool to start.'));
    list.forEach(it => {
      const f = el('div', 'twfile'), th = it.blob ? el('img', 'th') : el('span', 'th');
      if (it.blob) { th.alt = ''; th.src = URL.createObjectURL(it.blob); th.onload = () => URL.revokeObjectURL(th.src); }
      const s = el('span'); s.append(el('b', '', it.name), el('small', '', it.kind === 'text' ? it.words.toLocaleString() + ' words' : kb(it.size) + (it.kind === 'out' ? ' · result' : ' · added')));
      f.append(th, s); flowIn.append(f);
    });
    const drop = el('div', 'twdrop'); drop.append(el('b', '', 'Drop files anywhere'), document.createTextNode('Images go to image tools, PDFs open in the PDF workspace, text to text tools.'));
    flowIn.append(drop);
    if (id && targets(id).length) flowIn.append(el('h3', '', 'Send the result to'), sendButtons(id));
    const res = id && lastResult.get(id);
    const txt = id && kitOf(id).id === 'text' && (items.get(id) || []).some(x => x.kind === 'text' && x.words);
    foot.classList.toggle('on', !!((res && res.blob) || txt));
    if (txt && !(res && res.blob) && targets(id).length) foot.append(el('span', 'h', 'Send your text to'), sendButtons(id));
    if (res && res.blob) {
      const ok = el('span', 'tnok'); ok.append(el('b', '', 'Saved'), document.createTextNode(' ' + res.name + ' · ' + kb(res.blob.size)));
      foot.append(ok); if (targets(id).length) foot.append(el('span', 'h', 'Next'), sendButtons(id));
    }
    const rec = recent(); if (rec.length) {
      flowIn.append(el('h3', '', 'Recent'));
      rec.forEach(r => { const b = paint(el('button', 'twfile'), kitOf(r.tool)); b.type = 'button'; const s = el('span'); s.append(el('b', '', r.name), el('small', '', TOOLS[r.tool].name + ' · ' + ago(r.t))); b.append(el('span', 'th'), s); b.addEventListener('click', () => activate(r.tool)); flowIn.append(b); });
    }
  }

  /* ---------- Send the result to: the next tool gets the file or text, in memory ---------- */
  const paneRoot = id => { const p = panes.get(id); return p ? (p.host ? p.host.html : p.el) : null; };
  function textOf(id) {
    const r = paneRoot(id); if (!r) return '';
    const out = r.querySelector('#tOut textarea, #tOut output, #tOut pre'); const inp = r.querySelector('#tIn');
    const v = out ? (out.value || out.textContent || '') : ''; return (v && v.trim()) ? v : inp ? inp.value : '';
  }
  async function sendTo(from, to) {
    const res = lastResult.get(from), kitFrom = kitOf(from).id, kitTo = kitOf(to).id;
    const text = kitFrom === 'text' ? textOf(from) : '';
    await activate(to); const p = panes.get(to); if (!p) return;
    if (p.ready) await p.ready;
    const root = paneRoot(to); if (!root) return;
    if (text && (kitTo === 'text' || to === 'qrtext')) {
      const box = root.querySelector('#tIn') || root.querySelector('#qfields textarea, #qfields input');
      if (box) { box.value = text; box.dispatchEvent(new Event('input', { bubbles: true })); box.dispatchEvent(new Event('change', { bubbles: true })); }
      return;
    }
    if (res && res.blob) {
      const pick = root.querySelector('#pick'); if (!pick) return;
      const f = new File([res.blob], res.name, { type: res.blob.type || 'application/octet-stream', lastModified: Date.now() });
      if (pick.accept && !accepts(pick.accept, f)) { say('That tool does not take ' + (f.type || 'this file') + ' files.'); return; }
      const dt = new DataTransfer(); dt.items.add(f); pick.files = dt.files; pick.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
  const accepts = (acc, f) => acc.split(',').map(s => s.trim().toLowerCase()).some(a => a && (a === '*/*' || (a.endsWith('/*') ? (f.type || '').startsWith(a.slice(0, -1)) : a.startsWith('.') ? f.name.toLowerCase().endsWith(a) : f.type === a)));
  function say(msg) { const t = $('#toasts'); if (!t) return; const n = el('div', 'toast', msg); t.append(n); setTimeout(() => n.remove(), 4000); }

  /* ---------- drop files anywhere: a file the open tool does not take goes where it belongs ---------- */
  let depth = 0;
  const hasFiles = e => [...((e.dataTransfer && e.dataTransfer.types) || [])].includes('Files');
  addEventListener('dragenter', e => { if (hasFiles(e)) { depth++; shell.classList.add('dropping'); } }, true);
  addEventListener('dragleave', e => { if (hasFiles(e)) { depth = Math.max(0, depth - 1); if (!depth) shell.classList.remove('dropping'); } }, true);
  addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); }, true);
  addEventListener('drop', async e => {
    depth = 0; shell.classList.remove('dropping');
    if (!hasFiles(e)) return;
    const fs = [...e.dataTransfer.files]; if (!fs.length) return;
    const root = st.active ? paneRoot(st.active) : null, pick = root && root.querySelector('#pick'), tfile = root && root.querySelector('#tFile');
    if (pick && (!pick.accept || fs.every(f => accepts(pick.accept, f)))) return;          // the open tool takes them: its own drop handling runs
    if (!pick && tfile && tfile.accept && fs.every(f => !/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name) && accepts(tfile.accept, f))) return;   // a text tool reads text files itself (PDFs still go to the PDF workspace)
    e.preventDefault(); e.stopImmediatePropagation();
    const f = fs[0];
    if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) { if (window.DiliaHandoff) { await DiliaHandoff.put(fs.filter(x => /pdf$/i.test(x.type) || /\.pdf$/i.test(x.name))); location.href = ROOT + 'edit-pdf/'; } return; }
    const to = /^image\//.test(f.type) ? 'pxcompress' : /^text\/|\.(txt|md|csv)$/i.test(f.type + ' ' + f.name) ? 'txcount' : null;
    if (!to) { say('No tool here takes that file.'); return; }
    await activate(to); const p = panes.get(to); if (p && p.ready) await p.ready;
    const r = paneRoot(to), pk = r && (r.querySelector('#pick') || r.querySelector('#tFile'));
    if (pk) { const dt = new DataTransfer(); (pk.multiple ? fs : [f]).forEach(x => dt.items.add(x)); pk.files = dt.files; pk.dispatchEvent(new Event('change', { bubbles: true })); }
  }, true);

  /* ---------- links to these tools open as tabs (menu, search, related tools, toolkit cards) ---------- */
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]'); if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || a.target === '_blank' || a.hasAttribute('download')) return;
    let u; try { u = new URL(a.href, location.href); } catch (x) { return; }
    if (u.origin !== location.origin || u.hash) return;
    const m = /\/([^/]+)\/$/.exec(u.pathname); const t = m && BYSLUG[m[1]];
    if (t && kitOf(t.id) && !EXT.has(t.id)) { e.preventDefault(); const pal = $('.pal:not([hidden])'); if (pal) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); activate(t.id); return; }
    const k = Object.values(G).find(g => new URL(ROOT + g.href).pathname === u.pathname);
    if (k) { e.preventDefault(); showHome(k.id); }
  }, true);
  addEventListener('popstate', () => {
    const p = location.pathname.replace(/index\.html$/, ''); const m = /\/([^/]+)\/$/.exec(p); const t = m && BYSLUG[m[1]];
    if (t && kitOf(t.id)) { activate(t.id, false); return; }
    const k = Object.values(G).find(g => new URL(ROOT + g.href).pathname === p); if (k) showHome(k.id, null, false);
  });

  /* ---------- phone dock ---------- */
  function drawDock() {
    dock.textContent = '';
    const b = (label, ic, fn, cls) => { const x = el('button', cls || ''); x.type = 'button'; if (cls === 'main') { const i = el('i'); i.append(icon(ic)); x.append(i); } else x.append(icon(ic)); x.append(el('span', '', label)); x.addEventListener('click', fn); dock.append(x); return x; };
    b('All tools', IC.grid, () => { if (fsheet.hidden) openFSheet(); else closeFSheet(); });
    const s = b('Search', IC.search, () => {}); s.setAttribute('data-palette', '');
    b('Add file', IC.plus, () => { const r = st.active && paneRoot(st.active); const k = r && (r.querySelector('#pick') || r.querySelector('#tFile')); if (k) k.click(); else showHome((current() || G.image).id); }, 'main');
    b('Tabs ' + st.tabs.length, IC.tabs, () => { if (!sheet.hidden) { closeSheet(); return; } sheet.textContent = ''; st.tabs.forEach(id => { const x = el('button', 'twfile'); x.type = 'button'; const s2 = el('span'); s2.append(el('b', '', TOOLS[id].name), el('small', '', kitOf(id).label + (id === st.active ? ' · open' : ''))); x.append(paint(el('span', 'th'), kitOf(id)), s2); x.addEventListener('click', () => activate(id)); sheet.append(x); }); if (!st.tabs.length) sheet.append(el('p', 'twempty', 'No tools open yet.')); sheet.hidden = false; });
    b('Download', IC.dl, () => { const r = st.active && paneRoot(st.active); const g = r && [...r.querySelectorAll('.go, [data-dl], #go, #bGo')].find(x => !x.disabled && x.offsetParent); if (g) g.click(); else say('Nothing to download yet.'); });
  }
  const closeSheet = () => { sheet.hidden = true; };
  document.addEventListener('click', e => { if (!sheet.hidden && !sheet.contains(e.target) && !dock.contains(e.target)) closeSheet(); });
  add.addEventListener('click', () => showHome((current() || G.image).id));

  /* ---------- PDF-workspace layout (owner 11 Dec 2026): slim top bar, tool rail on the left, All tools drawer — same DNA as the PDF editor ---------- */
  document.documentElement.classList.add('twfx');
  const hdr = $('header.nav'), hwrap = hdr && $('.wrap', hdr);
  const kitNav = el('nav', 'twfkits'); kitNav.setAttribute('aria-label', 'Toolkits');
  if (hwrap) { const sb = $('.sbtn', hwrap); if (sb) sb.before(kitNav); else hwrap.append(kitNav); }
  const frail = el('nav', 'twfrail'); frail.setAttribute('aria-label', 'Tools');
  const fsheet = el('div', 'twfsheet'); fsheet.hidden = true; fsheet.setAttribute('role', 'dialog'); fsheet.setAttribute('aria-label', 'All tools');
  document.body.append(frail, fsheet);
  const MAIN = id => { const L = window.DILIA_LINES.find(x => x.id === id); return L ? L.cats.flatMap(c => c[1]).filter(x => TOOLS[x]) : []; };
  const tbtn = (id, g) => {
    const t = TOOLS[id], b = paint(el('a', 'twft'), g); b.href = urlOf(id); b.dataset.tool = id; b.title = t.desc ? t.name + ': ' + t.desc : t.name;
    const i = el('span', 'twfi'); i.append(icon(t.icon || g.ic)); b.append(i, el('span', 'twfl', t.name));
    if (id === st.active) { b.classList.add('on'); b.setAttribute('aria-current', 'page'); }
    b.addEventListener('click', e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); closeFSheet(); activate(id); });
    return b;
  };
  function drawFx() {
    const cur = current(); if (!cur) return;
    kitNav.textContent = '';
    Object.values(G).forEach(g => {
      const b = paint(el('button', 'twfk'), g); b.type = 'button'; if (cur === g) b.setAttribute('aria-current', 'true');
      const r = el('span', 'tdk'); r.append(icon(g.ic)); b.append(r, el('span', '', { qr: 'QR', calc: 'Calc' }[g.id] || g.label)); b.setAttribute('aria-label', ({ qr: 'QR', calc: 'Calc' }[g.id] || g.label) + ' tools');
      b.addEventListener('click', () => { if (cur === g) { showHome(g.id); return; } const first = st.tabs.slice().reverse().find(x => kitOf(x) === g); if (first) activate(first); else showHome(g.id); });
      kitNav.append(b);
    });
    const pdf = el('a', 'twfk'); pdf.href = ROOT + 'pdf-reader/'; const pr = el('span', 'tdk'); pr.append(icon(IC.pdf)); pdf.append(pr, el('span', '', 'PDF')); pdf.setAttribute('aria-label', 'PDF tools'); kitNav.append(pdf);
    frail.textContent = ''; paint(frail, cur);
    let ids = MAIN(cur.id).slice(0, 8);
    if (st.active && kitOf(st.active) === cur && !ids.includes(st.active)) ids = ids.slice(0, 7).concat(st.active);
    ids.forEach(id => frail.append(tbtn(id, cur)));
    frail.append(el('span', 'twfsep'));
    const all = el('button', 'twft twfall' + (home.hidden ? '' : ' on')); all.type = 'button'; all.title = 'Every tool (Ctrl K to search)';
    const ai = el('span', 'twfi'); ai.append(icon(IC.grid)); all.append(ai, el('span', 'twfl', 'All tools'));
    all.addEventListener('click', () => { if (fsheet.hidden) openFSheet(); else closeFSheet(); });
    frail.append(all);
  }
  function openFSheet() {
    const cur = current() || G.image; fsheet.textContent = '';
    const sq = el('input', 'twfq'); sq.type = 'search'; sq.placeholder = 'Search tools'; sq.setAttribute('aria-label', 'Search tools');
    const body2 = el('div', 'twfsb'); fsheet.append(sq, body2);
    const kits = [cur].concat(Object.values(G).filter(g => g !== cur));
    const draw = () => {
      body2.textContent = ''; const v = sq.value.trim().toLowerCase();
      kits.forEach(g => g.cats.forEach(c => {
        const ids = c[1].filter(id => !v || (TOOLS[id].name + ' ' + (TOOLS[id].desc || '')).toLowerCase().includes(v)); if (!ids.length) return;
        body2.append(el('h3', '', (g === cur ? '' : g.label + ' · ') + c[0])); const gr = el('div', 'twfsg'); ids.forEach(id => gr.append(tbtn(id, g))); body2.append(gr);
      }));
      const pd = el('a', 'twfpdf'); pd.href = ROOT + 'pdf-reader/'; pd.textContent = 'PDF tools: open the PDF workspace →'; body2.append(pd);
      if (v && !body2.querySelector('.twft')) body2.prepend(el('p', 'twfnone', 'No tool matches. Try another word.'));
    };
    sq.addEventListener('input', draw); draw();
    fsheet.hidden = false; document.documentElement.classList.add('twfsheeton'); sq.focus();
  }
  function closeFSheet() { fsheet.hidden = true; document.documentElement.classList.remove('twfsheeton'); }
  fsheet.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeFSheet(); } });
  document.addEventListener('pointerdown', e => { if (!fsheet.hidden && !fsheet.contains(e.target) && !e.target.closest('.twfrail,.twdock')) closeFSheet(); });
  const _drawRail = drawRail; drawRail = function () { _drawRail(); drawFx(); };

  /* ---------- start ---------- */
  drawChips(); drawRail(); drawFlow();
  if (here) {
    if (!st.tabs.includes(here)) st.tabs.push(here);
    const p = panes.get(here); if (p) dress(here, p.el);
    activate(here, false); history.replaceState({ tws: here }, '', location.href);
  } else showHome(hub, null, false);
  window.__tws = { chain, stepFrom, chainReset, activate, showHome, closeTab, sendTo, get state() { return st; }, panes };
})();
