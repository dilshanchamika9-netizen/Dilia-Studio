{
  const nav = document.querySelector('.nav');
  if (nav) {
    const set = () => nav.classList.toggle('solid', scrollY > 8 || nav.dataset.solid === '1');
    set(); addEventListener('scroll', set, { passive: true });
  }
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.remove('pre'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
    document.querySelectorAll('.rise').forEach(el => { if (el.getBoundingClientRect().top > innerHeight) { el.classList.add('pre'); io.observe(el); } });
  }
  document.querySelectorAll('[data-year]').forEach(e => e.textContent = new Date().getFullYear());
}

// Warm-up: downloads the PDF engine and the editor in the background so the browser already has them when a PDF is opened.
// Only this site's own files, fetched at low priority; skipped on Data Saver and slow connections. Nothing is run, nothing leaves the device.
window.DiliaWarm = (() => {
  let done = false;
  const root = document.currentScript ? new URL('../', document.currentScript.src).href : location.origin + '/';
  const FILES = ['assets/vendor/pdfjs/pdf.js', 'assets/vendor/pdfjs/pdf.worker.min.mjs', 'assets/vendor/pdf-lib.min.js', 'assets/guard.js', 'assets/tools.js', 'assets/palette.js', 'assets/menu.js', 'assets/common.js', 'assets/kit.js', 'assets/host.js', 'assets/mod/kit.js', 'assets/mod/editor.js', 'assets/mod/ptool.js',
    'assets/site.css', 'assets/palette.css', 'assets/work.css', 'assets/editor.css', 'assets/dark.css', 'edit-pdf/app/'];
  const ok = () => { const c = navigator.connection; return !(c && (c.saveData || /3g|2g/.test(c.effectiveType || ''))); };
  const run = force => {
    if (done || location.protocol === 'file:' || (!force && !ok())) return; done = true;
    let i = 0;
    const next = () => { if (i >= FILES.length) return; const u = new URL(FILES[i++], root).href; fetch(u, { priority: 'low' }).then(r => r.arrayBuffer()).catch(() => {}).then(next); };
    next(); next();
  };
  const later = () => { const go = () => setTimeout(run, 1200); if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 4000 }); else go(); };
  return { run, later };
})();

// File hand-off between pages. The hub stores a dropped file in this browser's own IndexedDB; the tool page
// takes it out once, within two minutes, and gives it to the normal file picker. Nothing leaves the device.
window.DiliaHandoff = (() => {
  const open = () => new Promise((res, rej) => { const r = indexedDB.open('dilia-handoff', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('f', mode), s = t.objectStore('f'); const q = fn(s); t.oncomplete = () => { db.close(); res(q && q.result); }; t.onerror = () => { db.close(); rej(t.error); }; }); };
  // second route: this site's own Cache storage (works in private windows that refuse files in IndexedDB); never leaves the device
  const C = 'dilia-handoff', K = i => new URL('__handoff/' + i, location.origin + '/').href;
  const cput = async files => { const c = await caches.open(C); await Promise.all((await c.keys()).map(k => c.delete(k)));
    await Promise.all(files.map((f, i) => c.put(K(i), new Response(f, { headers: { 'x-name': encodeURIComponent(f.name), 'x-type': f.type || '', 'x-at': String(Date.now()), 'x-mod': String(f.lastModified || Date.now()) } })))); };
  const ctake = async () => { const c = await caches.open(C), ks = await c.keys(); if (!ks.length) return null; const out = [];
    for (const k of ks.sort((a, b) => a.url.localeCompare(b.url, undefined, { numeric: true }))) { const r = await c.match(k); if (!r) continue; if (Date.now() - Number(r.headers.get('x-at') || 0) < 120000)
      out.push(new File([await r.blob()], decodeURIComponent(r.headers.get('x-name') || 'document.pdf'), { type: r.headers.get('x-type') || '', lastModified: Number(r.headers.get('x-mod')) || Date.now() })); }
    await Promise.all(ks.map(k => c.delete(k))); return out.length ? out : null; };
  return {
    put: async files => { files = [...files]; let ok = false;
      try { await tx('readwrite', s => { s.clear(); s.put({ at: Date.now(), files }, 'job'); }); const back = await tx('readonly', s => s.get('job')); ok = !!(back && back.files && back.files.length === files.length); } catch (e) { ok = false; }
      if (!ok && window.caches) await cput(files); },
    take: async () => { let job = null; try { job = await tx('readonly', s => s.get('job')); await tx('readwrite', s => s.clear()); } catch (e) { job = null; }
      if (job && Date.now() - job.at < 120000 && job.files && job.files.length) return job.files;
      try { return window.caches ? await ctake() : null; } catch (e) { return null; } }
  };
})();
document.querySelectorAll('[data-mod]').forEach(e => { e.textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'; });
addEventListener('DOMContentLoaded', async () => {
  const pick = document.getElementById('pick');
  if (!pick || !window.indexedDB) return;
  const files = await DiliaHandoff.take();
  if (!files || !files.length) return;
  try { const dt = new DataTransfer(); files.forEach(f => dt.items.add(f)); pick.files = dt.files; pick.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) { /* the person can add the file by hand */ }
});
