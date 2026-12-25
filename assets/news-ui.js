// Dilia Pulse front page: section tabs filter the story grid (Top stories shows everything). The section can come from the address, e.g. news/#ai.
(() => {
  const tabs = [...document.querySelectorAll('.psec .ptab[data-sec]')]; if (!tabs.length) return;
  const grid = document.getElementById('pgrid'), head = document.getElementById('pgh'), empty = document.getElementById('pempty'), box0 = document.getElementById('parch'), cnt = document.getElementById('pcnt');
  const hide = [document.getElementById('pedition')];
  const ok = new Set(tabs.map(t => t.dataset.sec));
  const box = document.querySelector('.psi'); let query = '', was = false;
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
  const show = (sec, push) => {
    if (!ok.has(sec)) sec = 'all';
    const words = norm(query).split(' ').filter(Boolean);
    tabs.forEach(t => t.setAttribute('aria-pressed', t.dataset.sec === sec ? 'true' : 'false'));
    let n = 0;
    grid.querySelectorAll('.pcd').forEach(c => {
      const on = words.length ? words.every(w => (c.dataset.q || '').includes(w)) : (sec === 'all' || c.dataset.sec === sec);
      c.hidden = !on; if (on) n++;
    });
    hide.forEach(h => { h.hidden = words.length > 0 || sec !== 'all'; });
    head.textContent = words.length ? 'Search results' : (sec === 'all' ? 'Every story so far' : tabs.find(t => t.dataset.sec === sec).textContent); cnt.textContent = n;
    const sub = words.length > 0 || sec !== 'all'; if (sub) box0.open = true; else if (was) box0.open = false; was = sub;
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
// The edition: five beats per story, then the next story. Buttons, arrow keys and a sideways swipe.
// The page holds the stories of the last seven days, newest first. Every day shows another set: on the day of a release the new
// stories lead, on the days after it the ones not shown yet, and once all were shown the week goes round again.
(() => {
  const root = document.getElementById('pedition'); if (!root) return;
  const D = root.dataset, all = [...root.querySelectorAll('.ped')], btn = [...root.querySelectorAll('.ppk')], N = all.length, S = Math.min(+D.top, N); if (!N) return;
  const now = new Date(), today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5, k = Math.max(0, today - Date.parse(D.day + 'T00:00:00Z') / 864e5);
  const set = Array.from({ length: S }, (_, j) => (k * S + j) % N);
  if (k) { const s = document.getElementById('ptd'), t = document.createElement('time'); t.dateTime = new Date(today * 864e5).toISOString().slice(0, 10); t.textContent = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }); s.replaceChildren('The top stories for ', t, '.'); }
  all.forEach((e, i) => { if (!set.includes(i)) { e.remove(); btn[i].remove(); } });
  set.forEach((i, n) => { all[i].parentNode.append(all[i]); btn[i].parentNode.append(btn[i]); btn[i].hidden = false; btn[i].querySelector('b').textContent = n + 1; });
  root.querySelectorAll('.pdm').forEach(a => a.addEventListener('click', e => { e.preventDefault(); const x = document.getElementById('parch'); x.open = true; x.scrollIntoView({ block: 'start', behavior: 'smooth' }); }));
})();
(() => {
  const eds = [...document.querySelectorAll('.ped')], picks = [...document.querySelectorAll('.ppk')], say = document.getElementById('psay'); if (!eds.length) return;
  let i = 0, b = 0;
  const show = (speak, focus) => {
    eds.forEach((e, k) => { e.hidden = k !== i; }); picks.forEach((p, k) => p.setAttribute('aria-pressed', k === i ? 'true' : 'false'));
    const e = eds[i]; e.querySelectorAll('.pbt').forEach((x, k) => x.classList.toggle('on', k === b));
    e.querySelectorAll('.psteps button').forEach((x, k) => { x.classList.toggle('on', k <= b); if (k === b) x.setAttribute('aria-current', 'step'); else x.removeAttribute('aria-current'); });
    e.querySelector('.pnx').textContent = b < 4 ? 'Next' : i < eds.length - 1 ? 'Next story' : 'Start again'; e.querySelector('.pbk').disabled = !i && !b;
    if (focus) e.querySelector(focus === 'back' && !e.querySelector('.pbk').disabled ? '.pbk' : '.pnx').focus({ preventScroll: true });
    if (speak) { const t = e.querySelector('.pbt.on'); say.textContent = [...t.children].map(x => x.textContent).join('. '); }
  };
  const next = f => { if (b < 4) b++; else { i = (i + 1) % eds.length; b = 0; } show(true, f); }, back = f => { if (b) b--; else if (i) { i--; b = 4; } else return; show(true, f); };
  eds.forEach(e => {
    e.addEventListener('click', v => { const t = v.target.closest('button'); if (!t) return; if (t.classList.contains('pnx')) next('next'); else if (t.classList.contains('pbk')) back('back'); else if (t.dataset.b) { b = +t.dataset.b; show(true); } });
    e.addEventListener('keydown', v => { if (v.key === 'ArrowRight') { v.preventDefault(); next('next'); } else if (v.key === 'ArrowLeft') { v.preventDefault(); back('back'); } });
    let x = 0, y = 0; e.addEventListener('touchstart', v => { x = v.changedTouches[0].clientX; y = v.changedTouches[0].clientY; }, { passive: true });
    e.addEventListener('touchend', v => { const dx = v.changedTouches[0].clientX - x, dy = v.changedTouches[0].clientY - y; if (Math.abs(dx) > 48 && Math.abs(dx) > 2 * Math.abs(dy)) { if (dx < 0) next(); else back(); } }, { passive: true });
  });
  picks.forEach((p, k) => p.addEventListener('click', () => { i = k; b = 0; show(true); const r = eds[k].getBoundingClientRect(); if (r.top < 0) eds[k].scrollIntoView({ block: 'start' }); }));
  show(false);
  const rss = document.getElementById('prss'), m = document.getElementById('prssm');
  rss.addEventListener('click', () => { const u = rss.dataset.u; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => { m.textContent = 'Copied.'; }, () => { m.textContent = u; }); });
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
  l.textContent = 'Last update: ' + d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const b = document.createElement('p'); b.className = 'pstale'; b.setAttribute('role', 'note');
  b.textContent = 'Pulse is not updated daily. The newest story is ' + days + ' days old, so the stories and market figures below are an archive: check the date on each one.';
  const bar = l.closest('.pmast'); if (bar) bar.after(b);
})();

// Guess first: move the slider, then see the real figure next to your guess. Nothing is stored or sent.
(() => {
  const s = document.querySelector('.pgs'); if (!s) return; s.hidden = false;
  const r = s.querySelector('input'), o = s.querySelector('output'), b = s.querySelector('.pgb'), a = s.querySelector('.pga'), m = s.querySelector('.pgm'), D = s.dataset, f = v => D.pre + Number(v).toFixed(+D.d) + D.post, real = +D.a;
  r.addEventListener('input', () => { o.textContent = f(r.value); r.setAttribute('aria-valuetext', f(r.value)); });
  b.addEventListener('click', () => {
    const v = +r.value, span = r.max - r.min, off = Math.abs(v - real) / span, w = off < .5 * r.step / span ? 'Exactly right.' : off < .06 ? 'Very close.' : off < .2 ? 'Not far off.' : v > real ? 'Too high.' : 'Too low.';
    r.setAttribute('inert', ''); b.hidden = true; m.hidden = false; m.style.left = (real - r.min) / span * 100 + '%'; s.classList.add('shown');
    a.textContent = w + ' You said ' + f(v) + '. The real figure is ' + f(real) + ' (' + a.dataset.s + '). ' + a.dataset.x;
  });
})();
