// Your data page: shows what Dilia keeps in THIS browser and erases all of it on request. Nothing is sent anywhere.
(() => {
  const out = document.getElementById('yd-status'), list = document.getElementById('yd-list'), btn = document.getElementById('yd-erase');
  if (!btn) return;
  const keys = () => { try { return Object.keys(localStorage).filter(k => k.startsWith('dilia-')); } catch (e) { return []; } };
  const dbs = async () => { try { return indexedDB.databases ? (await indexedDB.databases()).map(d => d.name).filter(n => n && n.startsWith('dilia-')) : []; } catch (e) { return []; } };
  const cch = async () => { try { return window.caches ? (await caches.keys()).filter(n => n.startsWith('dilia-')) : []; } catch (e) { return []; } };
  const show = async () => {
    const k = keys(), d = await dbs(), c = await cch();
    list.textContent = '';
    const add = (t) => { const li = document.createElement('li'); li.textContent = t; list.appendChild(li); };
    add(k.length + ' saved setting' + (k.length === 1 ? '' : 's') + ' (local storage)');
    add(d.length + ' PDF workspace database' + (d.length === 1 ? '' : 's') + ' (open files kept for a refresh)');
    add(c.length + ' offline app cache' + (c.length === 1 ? '' : 's') + ' (site files only, never your files)');
  };
  btn.addEventListener('click', async () => {
    btn.disabled = true; let fail = 0;
    try { keys().forEach(k => localStorage.removeItem(k)); } catch (e) { fail++; }
    try { sessionStorage.clear(); } catch (e) { fail++; }
    try { for (const n of await dbs()) await new Promise(r => { const q = indexedDB.deleteDatabase(n); q.onsuccess = q.onerror = q.onblocked = () => r(); }); } catch (e) { fail++; }
    try { for (const n of await cch()) await caches.delete(n); } catch (e) { fail++; }
    try { if (navigator.serviceWorker) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch (e) { fail++; }
    out.textContent = fail ? 'Some data could not be erased. Close other Dilia tabs and try again.' : 'Done. Everything Dilia kept in this browser is erased.';
    btn.disabled = false; show();
  });
  show();
})();
