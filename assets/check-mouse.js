/* Mouse test: buttons, wheel, faulty double clicks and how often the mouse reports. */
(function () {
  'use strict';
  const C = DiliaCheck, $ = C.$, pad = $('mpad'), N = ['Left button', 'Wheel button', 'Right button', 'Back button', 'Forward button'], PART = ['mL', 'mM', 'mR', 'mB', 'mF'], count = [0, 0, 0, 0, 0], last = [0, 0, 0, 0, 0];
  let fast = 0, ups = 0, downs = 0, best = 0, gap = Infinity; const seen = new Set();
  const lit = (id, on) => { const p = $(id); if (!p) return; p.classList.toggle('down', on); if (on) { p.classList.add('seen'); seen.add(id); const r = $('r' + id); if (r) r.classList.add('seen'); } };
  const stop = e => e.preventDefault();
  pad.addEventListener('mousedown', e => {
    e.preventDefault(); const b = e.button; if (b > 4) return; const now = performance.now();
    if (last[b]) { const g = now - last[b]; gap = Math.min(gap, g); $('mgap').textContent = Math.round(gap) + ' ms'; if (g < 80) { fast++; $('mfault').textContent = fast === 1 ? 'One very fast double click (' + Math.round(g) + ' ms). Click slowly a few more times: if it comes again, the switch is worn.' : 'Possible fault: ' + fast + ' double clicks came faster than a finger can make.'; } }
    last[b] = now; count[b]++; lit(PART[b], true); $('mlast').textContent = N[b]; $('c' + PART[b]).textContent = count[b];
  });
  addEventListener('mouseup', e => { if (e.button <= 4) { if (e.button > 2 && pad.contains(e.target)) e.preventDefault(); lit(PART[e.button], false); } });
  ['contextmenu', 'auxclick', 'dragstart', 'selectstart'].forEach(t => pad.addEventListener(t, stop));
  addEventListener('blur', () => PART.forEach(p => lit(p, false)));
  let wt = 0;
  pad.addEventListener('wheel', e => { e.preventDefault(); const u = e.deltaY < 0; if (!e.deltaY) return; u ? ups++ : downs++; $('mlast').textContent = u ? 'Wheel up' : 'Wheel down'; const r = $(u ? 'rmU' : 'rmD'); r.classList.add('seen'); seen.add(u ? 'mU' : 'mD'); $(u ? 'cmU' : 'cmD').textContent = u ? ups : downs; $('mM').classList.add('down'); clearTimeout(wt); wt = setTimeout(() => $('mM').classList.remove('down'), 160); }, { passive: false });
  // reports in the last second, counted while the mouse moves
  const T = []; pad.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return; const l = e.getCoalescedEvents ? e.getCoalescedEvents() : [], now = performance.now(); (l.length ? l : [e]).forEach(() => T.push(now)); while (T.length && T[0] < now - 1000) T.shift();
    if (now - T[0] > 700) { best = Math.max(best, Math.round(T.length / ((now - T[0]) / 1000))); $('mhz').textContent = best + ' per second'; }
    const r = pad.getBoundingClientRect(), d = $('mdot'); d.style.transform = 'translate(' + (e.clientX - r.left) + 'px,' + (e.clientY - r.top) + 'px)'; d.classList.add('on');
  });
  pad.addEventListener('pointerleave', () => $('mdot').classList.remove('on'));
  pad.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { $('mfault').textContent = 'That was a finger. This test needs a mouse or a trackpad. For fingers, use the touch screen test.'; } });
  $('mreset').addEventListener('click', () => { fast = ups = downs = best = 0; gap = Infinity; count.fill(0); last.fill(0); T.length = 0; seen.clear(); document.querySelectorAll('.ckmouse .seen,.ckrows .seen').forEach(x => x.classList.remove('seen')); document.querySelectorAll('.ckrows b').forEach(b => { b.textContent = '0'; }); $('mgap').textContent = $('mhz').textContent = 'Not measured yet'; $('mfault').textContent = ''; $('mlast').textContent = 'Click, scroll and move here'; });
  C.detail = () => { const l = [count[0] && 'left', count[2] && 'right', count[1] && 'wheel button', (ups || downs) && 'scroll'].filter(Boolean); return (l.length ? l.join(', ') + ' tested' : '') + (fast > 1 ? ', double clicks found' : ''); };
})();
