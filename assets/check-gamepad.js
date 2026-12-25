/* Gamepad test: every button, both sticks, drift at rest and vibration. */
(function () {
  'use strict';
  const C = DiliaCheck, $ = C.$, STD = ['Lower button', 'Right button', 'Left button', 'Upper button', 'L1', 'R1', 'L2', 'R2', 'Select', 'Start', 'Left stick press', 'Right stick press', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Home'];
  let cur = -1, made = '', B = [], S = [], seen = new Set(), rest = [], raf = 0, off = [];
  const pads = () => { try { return [...navigator.getGamepads()].filter(Boolean); } catch (e) { return []; } };
  function build(p) {
    made = p.index + '|' + p.id + '|' + p.buttons.length + '|' + p.axes.length; seen = new Set(); rest = p.axes.map(() => []); off = []; B = []; S = [];
    $('gname').textContent = p.id.replace(/\s*\((?:STANDARD GAMEPAD\s*)?(?:Vendor|vendor).*$/, '').slice(0, 60) || 'Gamepad'; const b = $('gbtn'), s = $('gstk'); b.textContent = s.textContent = '';
    p.buttons.forEach((_, i) => { const li = C.el('li', 'gb'), f = C.el('i'); li.append(f, C.el('span', '', p.mapping === 'standard' && STD[i] || 'Button ' + (i + 1))); b.append(li); B.push([li, f]); });
    for (let i = 0; i + 1 < p.axes.length && i < 8; i += 2) { const d = C.el('div', 'gs'), c = C.el('div', 'gc'), k = C.el('i'), n = i / 2, t = C.el('b', '', p.mapping === 'standard' && n < 2 ? (n ? 'Right stick' : 'Left stick') : 'Stick ' + (n + 1)), v = C.el('span', '', '0.00, 0.00'), r = C.el('em', '', 'Leave it alone to measure drift'); c.append(k); d.append(c, t, v, r); s.append(d); S.push([k, v, r]); }
    const a = p.vibrationActuator; $('gvib').hidden = !(a && a.playEffect);
  }
  function tick() {
    const l = pads(); if (!l.length) { document.body.classList.remove('live'); $('gwait').hidden = false; $('gon').hidden = true; raf = 0; made = ''; return; }
    raf = requestAnimationFrame(tick); let p = l.find(x => x.index === cur); if (!p) { p = l[0]; cur = p.index; } if (made !== p.index + '|' + p.id + '|' + p.buttons.length + '|' + p.axes.length) build(p);
    const sel = $('gsel'); if (sel.options.length !== l.length) { sel.textContent = ''; l.forEach(x => { const o = C.el('option', '', 'Gamepad ' + (x.index + 1)); o.value = x.index; o.selected = x.index === cur; sel.append(o); }); $('gsell').hidden = l.length < 2; }
    $('gwait').hidden = true; $('gon').hidden = false; document.body.classList.add('live');
    p.buttons.forEach((x, i) => { const v = x.value || (x.pressed ? 1 : 0), [li, f] = B[i]; f.style.width = v * 100 + '%'; li.classList.toggle('down', x.pressed || v > .5); if (x.pressed || v > .5) { li.classList.add('seen'); seen.add(i); } });
    $('gcount').textContent = seen.size + ' of ' + p.buttons.length;
    S.forEach(([k, v, r], n) => {
      const x = p.axes[n * 2], y = p.axes[n * 2 + 1]; k.style.transform = 'translate(' + x * 46 + 'px,' + y * 46 + 'px)'; v.textContent = x.toFixed(2) + ', ' + y.toFixed(2);
      const q = rest[n]; q.push([x, y]); if (q.length > 90) q.shift(); if (q.length === 90) { const mx = q.map(a => a[0]), my = q.map(a => a[1]), still = Math.max(...mx) - Math.min(...mx) < .03 && Math.max(...my) - Math.min(...my) < .03, d = Math.hypot(x, y); if (still && d < .5) { off[n] = d; r.textContent = d < .05 ? 'Rests in the middle' : d < .12 ? 'Small drift: ' + Math.round(d * 100) + '%, games hide this' : 'Drift: ' + Math.round(d * 100) + '% away from the middle'; r.classList.toggle('bad', d >= .12); } }
    });
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(tick); };
  addEventListener('gamepadconnected', wake); addEventListener('gamepaddisconnected', wake); if (pads().length) wake(); if (!navigator.getGamepads) $('gwt').textContent = 'This browser cannot read gamepads.';
  $('gsel').addEventListener('change', () => { cur = +$('gsel').value; });
  $('gvib').addEventListener('click', () => { const p = pads().find(x => x.index === cur); if (p && p.vibrationActuator) p.vibrationActuator.playEffect('dual-rumble', { duration: 700, strongMagnitude: 1, weakMagnitude: .6 }).catch(() => { $('gmsg').textContent = 'This gamepad did not vibrate.'; }); });
  C.detail = () => (seen.size ? seen.size + ' buttons tested' : '') + (off.some(d => d >= .12) ? ', stick drift found' : '');
})();
