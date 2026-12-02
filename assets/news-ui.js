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
// On a story page the search box sends the reader to the front page with the search words (a plain form is blocked by the site's security policy).
(() => {
  const box = document.querySelector('.psi'); if (!box || document.getElementById('pgrid')) return;
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && box.value.trim()) { e.preventDefault(); location.href = '../?q=' + encodeURIComponent(box.value.trim().slice(0, 80)); } });
})();
