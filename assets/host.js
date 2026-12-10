/* Dilia workspace host: runs a PDF tool page's own code inside the workspace instead of in a frame.
   The tool page (for example rotate-pdf/app/) stays the single source: its markup is read once from that page, and its code runs
   from assets/mod/*.js (the same files wrapped by dev/make-mods.py). Inside a tool, window and document are the host's versions:
   page queries stay inside the tool's area, its scrolling is the tool area's scrolling, listeners, timers and PDF documents are
   removed when the tool closes, and the PDF engine (pdf.js, its worker, pdf-lib) is the workspace's own, loaded once.
   Nothing leaves the device: the page and scripts come from this site only. */
window.DiliaHost = (() => {
  const ROOT = new URL('../', document.currentScript.src).href;           // the site root
  const SKIP = /\/assets\/(theme|tools|palette|menu|common|analytics)\.js$/;      // the workspace already has these, or they are page chrome
  const MODS = new Set(['kit', 'ptool', 'filetool', 'editor', 'mixer', 'merge', 'office', 'imgtool', 'qrtool', 'texttool', 'calctool', 'lifecalc', 'invoice', 'resume', 'holidays-ui', 'img2pdf', 'html2pdf', 'ai2pdf']);
  const pages = new Map(), scripts = new Map();
  let worker = null, current = null;
  // A tool closed while it was still opening can finish a step afterwards; in a frame that work stopped with the frame.
  // A dialog opened by such a step belongs to a page that is gone: nothing to show, so no error.
  const showModal = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () { if (!this.isConnected) return; return showModal.call(this); };
  const sharedWorker = () => { try { if (!worker || worker.destroyed) worker = new pdfjsLib.PDFWorker(); } catch (e) { worker = null; } return worker; };

  function script(url) {          // all of a tool's scripts download at once and still run in page order (async = false)
    if (scripts.has(url)) return scripts.get(url);
    if ([...document.scripts].some(s => s.src === url)) { const p = Promise.resolve(); scripts.set(url, p); return p; }
    const p = new Promise((ok, no) => { const s = document.createElement('script'); s.src = url; s.async = false; s.onload = ok; s.onerror = () => { scripts.delete(url); no(new Error('Could not load ' + url)); }; document.head.append(s); });
    scripts.set(url, p); return p;
  }
  const codeOf = P => P.scripts.filter(u => !SKIP.test(u)).map(u => { const m = /\/assets\/([a-z0-9-]+)\.js$/.exec(u); return m && MODS.has(m[1]) ? { url: ROOT + 'assets/mod/' + m[1] + '.js', mod: m[1] } : { url: u }; });
  const load = P => { const list = codeOf(P); if (!list.some(x => x.mod === 'kit')) list.unshift({ url: ROOT + 'assets/mod/kit.js', mod: 'kit' }); return Promise.all([...list.map(x => script(x.url)), ...P.styles.map(style)]).then(() => list.filter(x => x.mod).map(x => x.mod)); };
  function style(url) {
    if ([...document.querySelectorAll('link[rel=stylesheet]')].some(l => l.href === url)) return Promise.resolve();
    return new Promise(ok => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = url; l.onload = l.onerror = ok;
      const dark = [...document.querySelectorAll('link[rel=stylesheet]')].find(x => /\/dark\.css/.test(x.href));     // dark.css stays last
      if (dark) dark.before(l); else document.head.append(l); });
  }
  const absolute = (root, base) => {               // markup moves to another address: make its relative links point where they did
    root.querySelectorAll('[src],[href]').forEach(n => ['src', 'href'].forEach(a => { const v = n.getAttribute(a); if (v && !/^(#|[a-z][a-z0-9+.-]*:|\/\/)/i.test(v)) n.setAttribute(a, new URL(v, base).href); }));
  };
  async function page(slug) {          // slug: a PDF tool screen (slug/app/); 'page:slug' the Tools workspace runs that tool's own page (slug/)
    if (pages.has(slug)) return pages.get(slug);
    const url = /^page:/.test(slug) ? ROOT + slug.slice(5) + '/' : ROOT + slug + '/app/';
    const r = await fetch(url); if (!r.ok) throw new Error('Could not load the ' + slug + ' tool');
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    const keep = [...doc.body.children].filter(n => !n.matches('header.nav, footer, script, .mega, nav.mega, #mega, .pal, #pal'));
    const frag = document.createDocumentFragment(); keep.forEach(n => frag.append(document.importNode(n, true))); absolute(frag, url);
    const P = { url, frag, cls: doc.body.className, data: { ...doc.body.dataset }, title: doc.title,
      scripts: [...doc.querySelectorAll('script[src]')].map(s => new URL(s.getAttribute('src'), url).href),
      styles: [...doc.querySelectorAll('link[rel=stylesheet]')].map(l => new URL(l.getAttribute('href'), url).href) };
    pages.set(slug, P); return P;
  }
  const preload = slug => page(slug).then(load).catch(() => {});     // everything a tool needs, fetched and run ahead (nothing is shown)

  /* mount(box, { slug, focus, onReady(host), onResult({name, bytes, session}) }) -> host with .receive(data) and .close() */
  async function mount(box, opts) {
    const P = await page(opts.slug);
    const run = await load(P);

    const outer = document.createElement('div'); outer.className = 'dmod';
    const html = document.createElement('div'); html.className = 'dmod-html inapp' + (opts.wait === false ? '' : ' wait') + (opts.focus ? ' infocus' : '');   // hidden until the document is in (kit.js removes wait), so no empty drop screen flashes html.tabIndex = -1;   // a click on the tool's empty area keeps the keys in the tool
    const body = document.createElement('div'); body.className = 'dbody ' + P.cls; Object.assign(body.dataset, P.data);
    body.append(P.frag.cloneNode(true)); html.append(body); outer.append(html);

    const subs = [], timers = new Set(), tasks = new Set(), sorts = new Set(), fns = new WeakMap(), local = Object.create(null);
    // several tools can be open at once (Tools workspace tabs): page-wide drops and pastes reach only the tool that is showing
    const PAGEWIDE = /^(drag|drop|paste)/;
    const on = tgt => (type, fn, o) => { const t = type === 'scroll' && (tgt === window || tgt === document) ? html : tgt;
      let f = fn; if ((tgt === window || tgt === document) && PAGEWIDE.test(type) && typeof fn === 'function') { f = function (e) { if (outer.offsetParent === null && getComputedStyle(outer).position !== 'fixed') return; return fn.call(this, e); }; fns.set(fn, f); }
      t.addEventListener(type, f, o); subs.push([t, type, f, o]); };
    const off = tgt => (type, fn, o) => { const t = type === 'scroll' && (tgt === window || tgt === document) ? html : tgt; t.removeEventListener(type, fns.get(fn) || fn, o); };
    const bind = (t, k, v) => typeof v === 'function' && typeof k === 'string' && /^[a-z]/.test(k) ? v.bind(t) : v;
    const W = {
      addEventListener: on(window), removeEventListener: off(window),
      scrollTo: (...a) => html.scrollTo(...a), scrollBy: (...a) => html.scrollBy(...a), scroll: (...a) => html.scrollTo(...a),
      get scrollY() { return html.scrollTop; }, get pageYOffset() { return html.scrollTop; }, get scrollX() { return html.scrollLeft; }, get pageXOffset() { return html.scrollLeft; },
      setInterval: (f, ms, ...a) => { const id = setInterval(f, ms, ...a); timers.add(id); return id; }, clearInterval: id => { timers.delete(id); clearInterval(id); },
      location: new URL(P.url + '?app=1'), __diliaHost: null, document: null, window: null, self: null
    };
    const D = {
      documentElement: html, body,
      getElementById: id => html.querySelector('#' + CSS.escape(id)), querySelector: s => html.querySelector(s), querySelectorAll: s => html.querySelectorAll(s),
      getElementsByClassName: c => html.getElementsByClassName(c), getElementsByTagName: t => html.getElementsByTagName(t),
      addEventListener: on(document), removeEventListener: off(document), currentScript: null, get baseURI() { return P.url; }
    };
    const doc = new Proxy(document, { get: (t, k) => (k in D ? D[k] : bind(t, k, Reflect.get(t, k))) });
    const win = new Proxy(window, {
      get: (t, k) => (k in local ? local[k] : k in W ? W[k] : bind(t, k, Reflect.get(t, k))),
      set: (t, k, v) => { local[k] = v; return true; },
      has: (t, k) => k in local || k in W || k in t
    });
    const pjs = window.pdfjsLib && new Proxy(pdfjsLib, { get: (t, k) => k === 'getDocument' ? src => {
      if (src && typeof src === 'object' && !ArrayBuffer.isView(src) && !(src instanceof ArrayBuffer) && !src.worker) { const w = sharedWorker(); if (w) src = { ...src, worker: w }; }
      const task = t.getDocument(src); tasks.add(task); return task; } : Reflect.get(t, k) });
    const H = {
      slug: opts.slug, root: outer, html, body, local, receive: null,
      kit: k => { H.receive = k.receive; },
      result: data => { if (!H.closed && opts.onResult) opts.onResult(data); },
      close() {
        if (H.closed) return; H.closed = true;
        subs.forEach(([t, ty, f, o]) => { try { t.removeEventListener(ty, f, o); } catch (e) { /* gone */ } });
        timers.forEach(id => clearInterval(id)); tasks.forEach(k => { try { k.destroy(); } catch (e) { /* gone */ } }); sorts.forEach(x => { try { x.destroy(); } catch (e) { /* gone */ } });
        outer.remove(); if (current === H) current = null;
      },
      scope: null
    };
    W.__diliaHost = H; W.document = doc; W.window = win; W.self = win;
    const base = { window: win, document: doc, addEventListener: W.addEventListener, removeEventListener: W.removeEventListener, scrollTo: W.scrollTo, scrollBy: W.scrollBy,
      location: W.location, setInterval: W.setInterval, clearInterval: W.clearInterval, pdfjsLib: window.pdfjsLib ? pjs : undefined,
      history: { state: null, length: 1, pushState() {}, replaceState() {}, back() {}, forward() {}, go() {} },     // a tool inside a workspace does not change the workspace's address
      Sortable: window.Sortable && new Proxy(window.Sortable, { get: (t, k) => k === 'create' ? (...a) => { const i = t.create(...a); sorts.add(i); return i; } : Reflect.get(t, k),
        construct: (t, a) => { const i = new t(...a); sorts.add(i); return i; } }) };      // drag lists bind to the whole page: removed with the tool
    H.scope = new Proxy(base, { get: (t, k) => (k in t ? t[k] : local[k]) });       // plus what earlier modules published (Kit, DiliaOffice)

    box.append(outer); current = H;
    try { for (const n of run) { D.currentScript = { src: ROOT + 'assets/' + n + '.js' }; window.DiliaMods[n](H); } D.currentScript = null; }
    catch (e) { H.close(); throw e; }
    setTimeout(() => html.classList.remove('wait'), 8000);     // never stay hidden
    if (opts.onReady) opts.onReady(H);
    return H;
  }
  return { mount, preload, page, get current() { return current; } };     // current: the open tool (tests reach its page through it)
})();
