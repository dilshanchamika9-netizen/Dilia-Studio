/* Touch screen test: colour every square with a finger; counts fingers at the same time. */
(function () {
  'use strict';
  const C = DiliaCheck, $ = C.$, F = $('tfull'), cv = $('tcv'), g = cv.getContext('2d'); let W, H, nx, ny, cell, hit = new Set(), on = new Map(), most = 0, back = null, done = false;
  const has = navigator.maxTouchPoints || 0; $('tmax').textContent = has ? has + (has === 1 ? ' finger' : ' fingers') + ' at once' : 'No touch screen found';
  if (!has) $('tnote').textContent = 'This device reports no touch screen. Open this page on your phone or tablet.';
  function size() { const d = Math.min(2, devicePixelRatio || 1), old = nx + 'x' + ny; W = F.clientWidth; H = F.clientHeight; if (!W) return; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); nx = Math.max(5, Math.round(W / 58)); ny = Math.max(5, Math.round(H / 58)); if (old !== nx + 'x' + ny) hit = new Set(); draw(); }
  function draw() {
    const w = W / nx, h = H / ny; g.fillStyle = '#0b1220'; g.fillRect(0, 0, W, H);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { g.fillStyle = hit.has(y * nx + x) ? '#7a5cff' : '#1c2740'; g.fillRect(x * w + 1, y * h + 1, w - 2, h - 2); }
    on.forEach(p => { g.beginPath(); g.arc(p[0], p[1], 34, 0, 7); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke(); });
    $('tpct').textContent = Math.floor(hit.size / (nx * ny) * 100) + '%'; $('tnow').textContent = on.size + (on.size === 1 ? ' finger' : ' fingers');
  }
  const mark = (x, y) => { if (x >= 0 && y >= 0 && x < W && y < H) hit.add(Math.floor(y / (H / ny)) * nx + Math.floor(x / (W / nx))); };
  function move(e) {
    if (e.pointerType === 'mouse') { $('tmsg').textContent = 'That is a mouse. Use a finger or a pen.'; return; }
    if (e.type === 'pointermove' && !on.has(e.pointerId)) return; e.preventDefault(); const l = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    (l.length ? l : [e]).forEach(p => { const a = on.get(e.pointerId), b = [p.clientX, p.clientY]; if (a) { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12); for (let i = 1; i <= n; i++) mark(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n); } else mark(b[0], b[1]); on.set(e.pointerId, b); });
    most = Math.max(most, on.size); $('tmost').textContent = most; draw();
    if (!done && hit.size === nx * ny) { done = true; $('tmsg').textContent = 'Every part of the screen answers.'; }
  }
  const up = e => { on.delete(e.pointerId); if (!F.hidden) draw(); };
  cv.addEventListener('pointerdown', move); cv.addEventListener('pointermove', move); ['pointerup', 'pointercancel'].forEach(t => addEventListener(t, up)); cv.addEventListener('contextmenu', e => e.preventDefault());
  function open() { back = document.activeElement; hit = new Set(); on.clear(); done = false; $('tmsg').textContent = 'Slide your finger over every square.'; F.hidden = false; document.documentElement.classList.add('ckfull'); size(); $('tx').focus(); if (F.requestFullscreen) F.requestFullscreen().catch(() => {}); }
  function close() { if (F.hidden) return; $('tres').textContent = 'Last run: ' + $('tpct').textContent + ' of the screen answered, ' + most + (most === 1 ? ' finger' : ' fingers') + ' at once.' + (hit.size < nx * ny && hit.size ? ' Squares that stay dark after several tries point to a dead area.' : ''); F.hidden = true; document.documentElement.classList.remove('ckfull'); const f = () => back && back.focus(); if (document.fullscreenElement) document.exitFullscreen().then(f, f); else f(); }
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) close(); else size(); }); addEventListener('resize', () => { if (!F.hidden) size(); }); addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  $('tgo').addEventListener('click', open); $('tx').addEventListener('click', close);
  C.detail = () => (hit.size ? $('tpct').textContent + ' of the screen answered, ' + most + ' at once' : '');
})();
