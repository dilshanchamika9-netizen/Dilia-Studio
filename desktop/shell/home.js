// App Home: search, "drop any file", tool tiles and the files you opened last (Continue).
// PDFs open in the PDF workspace through the desktop bridge (so Ctrl+S saves over the file). Other files get a short note (no hand-over to tools yet).
(() => {
  const $ = id => document.getElementById(id), D = window.diliaDesktop;
  const q = $('q'), list = $('plist');
  DiliaSearch.mount(q, list, 6);
  list.addEventListener('mousedown', e => { if (e.button === 0) e.preventDefault(); });
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); e.stopImmediatePropagation(); q.focus(); q.select(); } }, true);
  $('all').addEventListener('click', () => { q.focus(); q.dispatchEvent(new Event('input')); });
  document.querySelectorAll('.tile[data-href]').forEach(t => t.addEventListener('click', e => { if (!e.target.closest('a')) location.href = t.dataset.href; }));
  /* open and drop */
  const drop = $('drop'), kind = f => /\.ai$/i.test(f.name) ? 'ai' : /\.pdf$/i.test(f.name) || f.type === 'application/pdf' ? 'pdf' : /\.(jpe?g|png|webp|gif|bmp|avif|tiff?)$/i.test(f.name) || /^image\//.test(f.type) ? 'img' : '';
  $('open').addEventListener('click', () => { if (D) D.open(); });
  let depth = 0; const files = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  addEventListener('dragenter', e => { if (files(e)) { depth++; drop.classList.add('over'); } });
  addEventListener('dragleave', e => { if (files(e) && --depth <= 0) { depth = 0; drop.classList.remove('over'); } });
  addEventListener('dragover', e => { if (files(e)) e.preventDefault(); });
  addEventListener('drop', async e => {
    if (!files(e)) return; e.preventDefault(); depth = 0; drop.classList.remove('over');
    const all = [...e.dataTransfer.files]; if (!all.length) return;   // read now: the drop is emptied after the first await
    const pdfs = all.filter(f => kind(f) === 'pdf'), imgs = all.filter(f => kind(f) === 'img'), ais = all.filter(f => kind(f) === 'ai');
    if (pdfs.length && D) { for (const f of pdfs) { let r = null; try { r = await D.dropped(f); } catch (x) { r = null; } if (r) await D.reopen(r.id); } return; }
    if (imgs.length || ais.length) { say('Home opens PDFs. For pictures, open Image or Images to PDF and add them there.'); return; }
    say('Dilia cannot open that kind of file here. Drop a PDF.');
  });
  function say(t) { let p = drop.querySelector('.msg'); if (!p) { p = document.createElement('p'); p.className = 'msg'; p.setAttribute('role', 'status'); drop.querySelector('p').after(p); } p.textContent = t; }
  /* Continue: the last PDFs opened in the workspace (same list as its Recent files) */
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>';
  const kb = b => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
  const when = t => { const d = new Date(t), now = new Date(); return d.toDateString() === now.toDateString() ? 'Opened ' + d.toTimeString().slice(0, 5) : 'Opened ' + d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); };
  try {
    const r = indexedDB.open('dilia-reader', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('recent', { keyPath: 'key' });
    r.onsuccess = () => { const db = r.result; let tx; try { tx = db.transaction('recent', 'readonly'); } catch (x) { db.close(); return; }
      const g = tx.objectStore('recent').getAll(); g.onsuccess = () => { db.close(); show((g.result || []).filter(x => x && x.desk).sort((a, b) => (b.when || 0) - (a.when || 0)).slice(0, 3)); }; };
  } catch (x) { /* no list */ }
  function show(rs) {
    if (!rs.length) return; $('conth').hidden = false; const box = $('cont');
    rs.forEach(x => { const b = document.createElement('button'); b.type = 'button';
      b.innerHTML = '<span class="ci">' + ICON + '</span><span class="cn"><b></b><span></span></span><span class="go">Open</span>';
      b.querySelector('b').textContent = x.name; b.querySelector('.cn span').textContent = kb(x.size || 0) + ' · ' + when(x.when);
      b.title = x.name;
      b.addEventListener('click', async () => { let ok = false; try { ok = D && await D.reopen(x.desk); } catch (e) { ok = false; } if (!ok) { b.querySelector('.go').textContent = 'Moved'; b.querySelector('.cn span').textContent = 'Moved or deleted. Open it again.'; } });
      box.append(b); });
  }
})();
