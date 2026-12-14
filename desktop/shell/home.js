// App home: search, and "drop or open a PDF". PDFs open in the PDF workspace through the same bridge the workspace uses.
(() => {
  DiliaSearch.mount(document.getElementById('q'), document.getElementById('plist'), 4);
  document.getElementById('plist').addEventListener('mousedown', e => { if (e.button === 0) e.preventDefault(); });
  const D = window.diliaDesktop, drop = document.getElementById('drop');
  document.getElementById('open').addEventListener('click', () => { if (D) D.open(); });
  ['dragenter', 'dragover'].forEach(t => addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(t => addEventListener(t, e => { e.preventDefault(); if (t === 'drop' || !e.relatedTarget) drop.classList.remove('over'); }));
  addEventListener('drop', async e => {
    const f = [...(e.dataTransfer && e.dataTransfer.files || [])].filter(x => /\.pdf$/i.test(x.name));
    if (!D) return;
    for (const x of f) { const r = await D.dropped(x); if (r) await D.reopen(r.id); }
  });
})();
