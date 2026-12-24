/* Dilia Check, main page: the drawing answers to what the visitor does, and the list keeps the report. */
(function () {
  'use strict';
  const C = DiliaCheck, $ = C.$, el = C.el, map = DiliaCheckKeys.render($('hkb'), true), live = {}, keys = new Set(); let hz = 0;
  const NICE = { ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };
  const WHEN = t => { try { return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); } catch (e) { return ''; } };
  function rows() {
    const R = C.all().r; let ok = 0, bad = 0;
    C.LIST.forEach(([id]) => { const li = $('row-' + id), v = R[id], st = li.querySelector('.st'); li.dataset.s = v ? v.s : live[id] ? 'live' : 'none'; if (v) v.s === 'ok' ? ok++ : bad++; st.textContent = v ? (v.s === 'ok' ? 'Works' : 'Has a problem') + (v.d ? ', ' + v.d : '') + (v.t ? ', ' + WHEN(v.t) : '') : live[id] || li.dataset.ask; });
    $('hsum').textContent = ok + bad ? ok + bad + ' of ' + C.LIST.length + ' checked' + (bad ? ', ' + bad + (bad === 1 ? ' problem' : ' problems') : ', no problems') : 'Nothing checked yet'; $('hrep').hidden = !(ok + bad);
  }
  const alive = (id, t) => { if (live[id] !== t) { live[id] = t; rows(); } };
  const big = (a, b) => { $('hbig').textContent = a; $('hsub').textContent = b; };
  addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('input,textarea') || e.repeat || (e.key === 'Unidentified' && !e.code)) return; if (e.key === '/' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopImmediatePropagation(); } keys.add(e.code || e.key); const k = map[e.code]; if (k) k.classList.add('down', 'seen');
    big(NICE[e.key] || (e.key.length === 1 ? e.key.toUpperCase() : e.key), keys.size + (keys.size === 1 ? ' key answers' : ' keys answer') + '. Test the rest in the keyboard test.'); alive('keyboard', keys.size + (keys.size === 1 ? ' key answers' : ' keys answer'));
  }, true);
  const rel = c => { const k = map[c]; if (k) k.classList.remove('down'); };
  addEventListener('keyup', e => rel(e.code)); addEventListener('blur', () => Object.keys(map).forEach(rel));
  let dn = 0; addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { $('hpad').classList.add('seen'); alive('mouse', live.mouse && /click/.test(live.mouse) ? live.mouse : 'Moves'); } }, { passive: true });
  addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { dn++; $('hpad').classList.add('down', 'seen'); alive('mouse', 'Moves and clicks'); } else { alive('touch', 'Answers to touch'); if (e.target.closest('.lap')) big('Touch', 'Your touch screen answers here.'); } }, { passive: true });
  ['pointerup', 'pointercancel'].forEach(t => addEventListener(t, () => $('hpad').classList.remove('down')));
  const scr = () => { const d = devicePixelRatio || 1; alive('screen', Math.round(screen.width * d) + ' × ' + Math.round(screen.height * d) + (hz ? ', about ' + hz + ' Hz' : '')); };
  { const t = []; let p = 0; const f = n => { if (document.hidden) { p = 0; t.length = 0; } else { if (p) t.push(n - p); p = n; } if (t.length < 60) requestAnimationFrame(f); else { t.sort((a, b) => a - b); hz = Math.round(1000 / t[30]); scr(); } }; requestAnimationFrame(f); }
  addEventListener('gamepadconnected', () => alive('gamepad', 'Connected'));
  if (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) big('Touch here', 'Or open this page on the computer you want to check.');
  const nm = $('hname'); nm.value = C.all().name; nm.addEventListener('input', () => C.name(nm.value));
  function text() { const o = C.all(), L = ['Dilia Check report, ' + new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })]; if (o.name.trim()) L.push(o.name.trim()); L.push(''); C.LIST.forEach(([id, n]) => { const v = o.r[id]; L.push(n + ': ' + (v ? (v.s === 'ok' ? 'works' : 'HAS A PROBLEM') + (v.d ? ' (' + v.d + ')' : '') : 'not checked')); }); L.push('', 'Filled in by the person who ran the checks. ' + location.origin + '/check/'); return L.join('\n'); }
  $('hcopy').addEventListener('click', () => (navigator.clipboard ? navigator.clipboard.writeText(text()) : Promise.reject()).then(() => { $('hmsg').textContent = 'Report copied. Paste it into a message or a sale ad.'; }, () => { $('htxt').hidden = false; $('htxt').value = text(); $('htxt').select(); $('hmsg').textContent = 'Copy the text below.'; }));
  let sure = 0; $('hclear').addEventListener('click', () => { if (!sure) { $('hclear').textContent = 'Press again to clear'; sure = setTimeout(() => { sure = 0; $('hclear').textContent = 'Clear results'; }, 4000); return; } clearTimeout(sure); sure = 0; $('hclear').textContent = 'Clear results'; C.clear(); nm.value = ''; $('hmsg').textContent = ''; $('htxt').hidden = true; rows(); });
  addEventListener('pageshow', rows); addEventListener('storage', rows); scr(); rows();
  window.CheckHub = { text };
})();
