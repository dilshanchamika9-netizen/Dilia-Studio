// Dilia Pulse front page: section tabs filter the story grid (Top stories shows everything). The section can come from the address, e.g. news/#ai.
(() => {
  const tabs = [...document.querySelectorAll('.psec .ptab[data-sec]')]; if (!tabs.length) return;
  const grid = document.getElementById('pgrid'), head = document.getElementById('pgh'), empty = document.getElementById('pempty');
  const hide = [...document.querySelectorAll('.phero')];
  const ok = new Set(tabs.map(t => t.dataset.sec));
  const box = document.querySelector('.psi'); let query = '';
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
  const show = (sec, push) => {
    if (!ok.has(sec)) sec = 'all';
    const words = norm(query).split(' ').filter(Boolean);
    tabs.forEach(t => t.setAttribute('aria-pressed', t.dataset.sec === sec ? 'true' : 'false'));
    let n = 0;
    grid.querySelectorAll('.pcd').forEach(c => {
      const on = words.length ? words.every(w => (c.dataset.q || '').includes(w)) : (sec === 'all' ? !c.classList.contains('ptop') : c.dataset.sec === sec);
      c.hidden = !on; if (on) n++;
    });
    hide.forEach(h => { h.hidden = words.length > 0 || sec !== 'all'; });
    head.textContent = words.length ? 'Search results (' + n + ')' : (sec === 'all' ? 'Latest' : tabs.find(t => t.dataset.sec === sec).textContent);
    empty.textContent = words.length ? 'No stories match your search.' : 'No stories in this section yet.';
    empty.hidden = n > 0;
    if (push) { try { history.replaceState(null, '', sec === 'all' ? location.pathname : '#' + sec); } catch (e) { /* file:// or blocked */ } }
  };
  tabs.forEach(t => t.addEventListener('click', () => { show(t.dataset.sec, true); if (t.dataset.sec !== 'all') head.scrollIntoView({ block: 'start', behavior: 'smooth' }); }));
  const fromHash = () => show(decodeURIComponent(location.hash.slice(1)).toLowerCase(), false);
  addEventListener('hashchange', fromHash);
  if (box) {
    const q0 = new URLSearchParams(location.search).get('q'); if (q0) { query = q0.slice(0, 80); box.value = query; }
    box.addEventListener('input', () => { query = box.value.slice(0, 80); fromHash(); });
  }
  fromHash();
})();
// The magnifier in the site header opens the tools palette elsewhere. On Pulse it takes the reader to the Pulse search box instead.
(() => {
  const box = document.querySelector('.psi'); if (!box) return;
  const go = () => {
    const q = box.value.trim().slice(0, 80);
    if (!document.getElementById('pgrid')) { if (q) location.href = '../?q=' + encodeURIComponent(q); else box.focus(); return; }
    box.blur(); const h = document.getElementById('pgh'); if (h && q) h.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  document.addEventListener('click', e => {
    if (e.target.closest('.psgo')) { e.preventDefault(); go(); return; }
    if (e.target.closest('.sbtn')) { e.preventDefault(); e.stopImmediatePropagation(); scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(() => box.focus(), 250); }
  }, true);
  box.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
})();

// Stale notice: Pulse publishes about every second day, so one quiet run is normal. When the newest story is more than 4 days old, say so on every Pulse page instead of calling it "latest".
(() => {
  const l = document.querySelector('.plive[data-d]'); if (!l) return;
  const d = new Date(l.dataset.d + 'T12:00:00Z'), days = Math.floor((Date.now() - d) / 864e5);
  if (!(days > 4)) return;
  l.textContent = 'LAST UPDATE · ' + d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const b = document.createElement('p'); b.className = 'pstale'; b.setAttribute('role', 'note');
  b.textContent = 'Pulse is not updated daily. The newest story is ' + days + ' days old, so the stories and market figures below are an archive: check the date on each one.';
  const bar = l.closest('.ptick'); if (bar) bar.after(b);
})();
