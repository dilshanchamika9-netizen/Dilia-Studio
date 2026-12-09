/* Dilia workspace host: runs a PDF tool page's own code inside the workspace instead of in a frame.
   The tool page (for example rotate-pdf/app/) stays the single source: its markup is read once from that page, and its code runs
   from assets/mod/*.js (the same files wrapped by dev/make-mods.py). Inside a tool, window and document are the host's versions:
   page queries stay inside the tool's area, its scrolling is the tool area's scrolling, listeners, timers and PDF documents are
   removed when the tool closes, and the PDF engine (pdf.js, its worker, pdf-lib) is the workspace's own, loaded once.
   Nothing leaves the device: the page and scripts come from this site only. */
window.DiliaHost = (() => {
  const ROOT = new URL('../', document.currentScript.src).href;           // the site root
  const SKIP = /\/assets\/(theme|tools|palette|menu|common)\.js$/;      // the workspace already has these, or they are page chrome
  const MODS = new Set(['kit', 'ptool', 'filetool', 'editor', 'mixer', 'merge', 'office']);
  const pages = new Map(), scripts = new Map();
  let worker = null;
  const sharedWorker = () => { try { if (!worker || worker.destroyed) worker = new pdfjsLib.PDFWorker(); } catch (e) { worker = null; } return worker; };

  function script(url) {
    if (scripts.has(url)) return scripts.get(url);
    if ([...document.scripts].some(s => s.src === url)) { const p = Promise.resolve(); scripts.set(url, p); return p; }
    const p = new Promise((ok, no) => { const s = document.createElement('script'); s.src = url; s.onload = ok; s.onerror = () => { scripts.delete(url); no(new Error('Could not load ' + url)); }; document.head.append(s); });
    scripts.set(url, p); return p;
  }
  function style(url) {
    if ([...document.querySelectorAll('link[rel=stylesheet]')].some(l => l.href === url)) return Promise.resolve();
    return new Promise(ok => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = url; l.onload = l.onerror = ok;
      const dark = [...document.querySelectorAll('link[rel=stylesheet]')].find(x => /\/dark\.css/.test(x.href));     // dark.css stays last
      if (dark) dark.before(l); else document.head.append(l); });
  }
  const absolute = (root, base) => {               // markup moves to another address: make its relative links point where they did
    root.querySelectorAll('[src],[href]').forEach(n => ['src', 'href'].forEach(a => { const v = n.getAttribute(a); if (v && !/^(#|[a-z][a-z0-9+.-]*:|\/\/)/i.test(v)) n.setAttribute(a, new URL(v, base).href); }));
  };
  async function page(slug) {
    if (pages.has(slug)) return pages.get(slug);
    const url = ROOT + slug + '/app/';
    const r = await fetch(url); if (!r.ok) throw new Error('Could not load the ' + slug + ' tool');
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    const keep = [...doc.body.children].filter(n => !n.matches('header.nav, footer, script, .mega, nav.mega, #mega, .pal, #pal'));
    const frag = document.createDocumentFragment(); keep.forEach(n => frag.append(document.importNode(n, true))); absolute(frag, url);
    const P = { url, frag, cls: doc.body.className, data: { ...doc.body.dataset },
      scripts: [...doc.querySelectorAll('script[src]')].map(s => new URL(s.getAttribute('src'), url).href),
      styles: [...doc.querySelectorAll('link[rel=stylesheet]')].map(l => new URL(l.getAttribute('href'), url).href) };
    pages.set(slug, P); return P;
  }
  const preload = slug => page(slug).then(P => Promise.all(P.styles.map(style))).catch(() => {});

  /* mount(box, { slug, focus, onReady(host), onResult({name, bytes, session}) }) -> host with .receive(data) and .close() */
  async function mount(box, opts) {
    const P = await page(opts.slug);
    await Promise.all(P.styles.map(style));
    const run = [];
    for (const u of P.scripts) {
      if (SKIP.test(u)) continue;
      const m = /\/assets\/([a-z0-9-]+)\.js$/.exec(u);
      if (m && MODS.has(m[1])) { await script(ROOT + 'assets/mod/' + m[1] + '.js'); run.push(m[1]); } else await script(u);
    }
    if (!run.includes('kit')) run.unshift('kit');

    const outer = document.createElement('div'); outer.className = 'dmod';
    const html = document.createElement('div'); html.className = 'dmod-html inapp' + (opts.focus ? ' infocus' : ''); html.tabIndex = -1;   // a click on the tool's empty area keeps the keys in the tool
    const body = document.createElement('div'); body.className = 'dbody ' + P.cls; Object.assign(body.dataset, P.data);
    body.append(P.frag.cloneNode(true)); html.append(body); outer.append(html);

    const subs = [], timers = new Set(), tasks = new Set(), local = Object.create(null);
    const on = tgt => (type, fn, o) => { const t = type === 'scroll' && (tgt === window || tgt === document) ? html : tgt; t.addEventListener(type, fn, o); subs.push([t, type, fn, o]); };
    const off = tgt => (type, fn, o) => { const t = type === 'scroll' && (tgt === window || tgt === document) ? html : tgt; t.removeEventListener(type, fn, o); };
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
      addEventListener: on(document), removeEventListener: off(document)
    };
    const doc = new Proxy(document, { get: (t, k) => (k in D ? D[k] : bind(t, k, Reflect.get(t, k))) });
    const win = new Proxy(window, {
      get: (t, k) => (k in local ? local[k] : k in W ? W[k] : bind(t, k, Reflect.get(t, k))),
      set: (t, k, v) => { local[k] = v; return true; },
      has: (t, k) => k in local || k in W || k in t
    });
    const pjs = new Proxy(pdfjsLib, { get: (t, k) => k === 'getDocument' ? src => {
      if (src && typeof src === 'object' && !ArrayBuffer.isView(src) && !(src instanceof ArrayBuffer) && !src.worker) { const w = sharedWorker(); if (w) src = { ...src, worker: w }; }
      const task = t.getDocument(src); tasks.add(task); return task; } : Reflect.get(t, k) });
    const H = {
      slug: opts.slug, root: outer, html, body, local, receive: null,
      kit: k => { H.receive = k.receive; },
      result: data => { if (!H.closed && opts.onResult) opts.onResult(data); },
      close() {
        if (H.closed) return; H.closed = true;
        subs.forEach(([t, ty, f, o]) => { try { t.removeEventListener(ty, f, o); } catch (e) { /* gone */ } });
        timers.forEach(id => clearInterval(id)); tasks.forEach(k => { try { k.destroy(); } catch (e) { /* gone */ } });
        outer.remove();
      },
      scope: null
    };
    W.__diliaHost = H; W.document = doc; W.window = win; W.self = win;
    H.scope = { window: win, document: doc, addEventListener: W.addEventListener, removeEventListener: W.removeEventListener, scrollTo: W.scrollTo, scrollBy: W.scrollBy,
      location: W.location, setInterval: W.setInterval, clearInterval: W.clearInterval, pdfjsLib: pjs, get Kit() { return local.Kit; } };

    box.append(outer);
    try { for (const n of run) window.DiliaMods[n](H); }
    catch (e) { H.close(); throw e; }
    if (opts.onReady) opts.onReady(H);
    return H;
  }
  return { mount, preload, page };
})();
