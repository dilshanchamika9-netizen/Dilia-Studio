/* Screen test: full-screen colours for dead pixels, and the real size and refresh rate. */
(function () {
  'use strict';
  const C = DiliaCheck, $ = C.$, F = $('sfull'), S = [['White', '#fff'], ['Black', '#000'], ['Red', '#f00'], ['Green', '#0f0'], ['Blue', '#00f'], ['Grey', '#808080'], ['Fade from black to white', 'linear-gradient(90deg,#000,#fff)'], ['Fine lines', 'repeating-linear-gradient(90deg,#000 0 1px,#fff 1px 2px)']];
  let i = 0, back = null, hz = 0, tip = 0, seen = new Set();
  function info() { const d = window.devicePixelRatio || 1; $('sres').textContent = Math.round(screen.width * d) + ' × ' + Math.round(screen.height * d); $('slog').textContent = screen.width + ' × ' + screen.height; $('sdpr').textContent = Math.round(d * 100) + '%'; $('sdep').textContent = screen.colorDepth + ' bit'; $('swin').textContent = innerWidth + ' × ' + innerHeight; $('sgam').textContent = matchMedia('(color-gamut: rec2020)').matches ? 'Rec. 2020' : matchMedia('(color-gamut: p3)').matches ? 'Wide (P3)' : 'Standard (sRGB)'; }
  info(); addEventListener('resize', info);
  function rate() { const t = []; let p = 0; const f = n => { if (document.hidden) { p = 0; t.length = 0; } else { if (p) t.push(n - p); p = n; } if (t.length < 90) requestAnimationFrame(f); else { t.sort((a, b) => a - b); const mid = t.slice(20, 70), ms = mid.reduce((a, b) => a + b, 0) / mid.length; hz = Math.round(1000 / ms); $('shz').textContent = 'About ' + hz + ' Hz'; } }; requestAnimationFrame(f); }
  rate();
  function draw() { const [n, c] = S[i]; F.style.background = c; F.dataset.dark = i === 1 || i === 4 || i === 2 ? '1' : '0'; $('sname').textContent = n + ', ' + (i + 1) + ' of ' + S.length; seen.add(i); const t = $('stip'); t.classList.add('on'); clearTimeout(tip); tip = setTimeout(() => t.classList.remove('on'), 2600); }
  const go = d => { i = (i + d + S.length) % S.length; draw(); };
  function open(k) { i = k || 0; back = document.activeElement; F.hidden = false; document.documentElement.classList.add('ckfull'); draw(); F.focus(); if (F.requestFullscreen) F.requestFullscreen().catch(() => {}); }
  function close() { if (F.hidden) return; F.hidden = true; document.documentElement.classList.remove('ckfull'); const f = () => back && back.focus(); if (document.fullscreenElement) document.exitFullscreen().then(f, f); else f(); }
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) close(); });
  $('sgo').addEventListener('click', () => open(0)); document.querySelectorAll('[data-sc]').forEach(b => b.addEventListener('click', () => open(+b.dataset.sc)));
  F.addEventListener('click', e => { if (e.target.closest('#sx')) close(); else go(1); });
  F.addEventListener('pointermove', () => { $('stip').classList.add('on'); clearTimeout(tip); tip = setTimeout(() => $('stip').classList.remove('on'), 1800); });
  F.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); } else if (e.key === 'ArrowRight' || (e.key === ' ' || e.key === 'Enter') && e.target === F) { e.preventDefault(); go(1); } else if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === F ? $('sx') : F).focus(); } });
  C.detail = () => $('sres').textContent + (hz ? ', ' + hz + ' Hz' : '') + (seen.size ? ', ' + seen.size + ' of ' + S.length + ' pictures seen' : '');
})();
