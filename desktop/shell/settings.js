// Settings. Theme: System (default) removes the saved choice so pages follow Windows; Light and Dark save one (assets/theme.js applies it everywhere).
// Text size and Motion are kept by the app (desktop bridge) and applied to every page.
(() => {
  const $ = id => document.getElementById(id), root = document.documentElement, D = window.diliaDesktop;
  /* sections */
  const navs = [...document.querySelectorAll('.snav [data-sec]')];
  const show = k => { navs.forEach(b => b.setAttribute('aria-current', b.dataset.sec === k ? 'true' : 'false')); document.querySelectorAll('[data-s]').forEach(s => { s.hidden = s.dataset.s !== k; }); };
  navs.forEach(b => b.addEventListener('click', () => show(b.dataset.sec)));
  /* theme */
  const btns = [...document.querySelectorAll('[data-theme-pick]')];
  const saved = () => { try { return localStorage.getItem('dilia-theme'); } catch (e) { return null; } };
  const mark = () => { const s = saved() === 'dark' ? 'dark' : saved() === 'light' ? 'light' : 'system'; btns.forEach(b => b.setAttribute('aria-checked', b.dataset.themePick === s ? 'true' : 'false')); };
  const apply = k => {
    try { if (k === 'system') localStorage.removeItem('dilia-theme'); else localStorage.setItem('dilia-theme', k); } catch (e) { /* storage blocked */ }
    const dark = k === 'dark' || (k === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) root.dataset.theme = 'dark'; else delete root.dataset.theme;
    mark();
  };
  btns.forEach(b => b.addEventListener('click', () => apply(b.dataset.themePick)));
  mark();
  /* text size, motion, version */
  const zoom = $('zoom'), motion = $('motion');
  if (D && D.prefs) {
    D.prefs.get().then(p => { if (!p) return; zoom.value = String(p.zoom); motion.value = p.motion; $('ver').textContent = p.version || '-'; }).catch(() => {});
    zoom.addEventListener('change', () => D.prefs.set('zoom', +zoom.value).catch(() => {}));
    motion.addEventListener('change', () => D.prefs.set('motion', motion.value).catch(() => {}));
  } else { zoom.disabled = motion.disabled = true; }
  /* recent files */
  $('forget').addEventListener('click', async () => {
    try { await new Promise((ok, no) => { const r = indexedDB.open('dilia-reader', 1); r.onupgradeneeded = () => r.result.createObjectStore('recent', { keyPath: 'key' });
      r.onsuccess = () => { const db = r.result; const tx = db.transaction('recent', 'readwrite'); tx.objectStore('recent').clear(); tx.oncomplete = () => { db.close(); ok(); }; tx.onerror = () => { db.close(); no(tx.error); }; }; r.onerror = () => no(r.error); }); } catch (e) { /* nothing kept */ }
    if (D) { try { await D.forget(null); } catch (e) { /* ignore */ } }
    $('forgot').textContent = 'Done.';
  });
})();
