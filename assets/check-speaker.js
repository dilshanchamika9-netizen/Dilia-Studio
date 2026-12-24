/* Speaker test: left, right, both, and a tone from 20 Hz to 20,000 Hz. Made in the browser, no sound files. */
(function () {
  'use strict';
  const C = DiliaCheck, $ = C.$; let ctx = null, out = null, tone = null, heard = new Set(), tm = 0;
  const vol = () => (+$('avol').value / 100) ** 2 * .5;                     // gentle at the start: half of full scale is the most this page plays
  function start() { if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) { $('amsg').textContent = 'This browser cannot make test sounds.'; return false; } ctx = new A(); out = ctx.createGain(); out.gain.value = vol(); out.connect(ctx.destination); } ctx.resume(); return true; }
  const pan = p => { const n = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (n) n.pan.value = p; return n; };
  function chime(side) {
    if (!start()) return; stopTone(); const p = side === 'left' ? -1 : side === 'right' ? 1 : 0, n = pan(p), t0 = ctx.currentTime + .03;
    if (!n) { $('amsg').textContent = 'This browser cannot send sound to one side.'; return; } n.connect(out);
    [523.25, 659.25, 783.99].forEach((f, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), t = t0 + i * .22; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.8, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .5); o.connect(g).connect(n); o.start(t); o.stop(t + .52); });
    document.querySelectorAll('.ckspk').forEach(x => x.classList.toggle('on', side === 'both' || x.dataset.side === side)); clearTimeout(tm); tm = setTimeout(() => document.querySelectorAll('.ckspk').forEach(x => x.classList.remove('on')), 1100);
    heard.add(side); $('amsg').textContent = side === 'both' ? 'Playing on both sides.' : 'Playing on the ' + side + ' only. If you hear it on the other side, the cables or earbuds are swapped.';
  }
  document.querySelectorAll('[data-play]').forEach(b => b.addEventListener('click', () => chime(b.dataset.play)));
  const hz = () => Math.round(20 * Math.pow(1000, +$('ahz').value / 3000)), hzt = v => (v >= 1000 ? (v / 1000).toFixed(v < 10000 ? 1 : 0) + ' kHz' : v + ' Hz');
  function label() { const v = hz(); $('ahzo').textContent = hzt(v); $('ahz').setAttribute('aria-valuetext', hzt(v)); if (tone) tone.o.frequency.setTargetAtTime(v, ctx.currentTime, .02); }
  function stopTone() { if (!tone) return; const t = tone; tone = null; t.g.gain.setTargetAtTime(0, ctx.currentTime, .02); t.o.stop(ctx.currentTime + .15); clearTimeout(t.end); $('atone').textContent = 'Play tone'; $('atone').setAttribute('aria-pressed', 'false'); }
  $('atone').addEventListener('click', () => { if (tone) return stopTone(); if (!start()) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = hz(); g.gain.value = 0; g.gain.setTargetAtTime(.6, ctx.currentTime, .03); o.connect(g).connect(out); o.start(); tone = { o, g, end: setTimeout(stopTone, 30000) }; heard.add('tone'); $('atone').textContent = 'Stop tone'; $('atone').setAttribute('aria-pressed', 'true'); $('amsg').textContent = 'The tone stops by itself after 30 seconds.'; });
  $('ahz').addEventListener('input', label); $('avol').addEventListener('input', () => { $('avolo').textContent = $('avol').value + '%'; if (out) out.gain.setTargetAtTime(vol(), ctx.currentTime, .02); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopTone(); }); addEventListener('pagehide', stopTone); label();
  C.detail = () => ['left', 'right', 'both', 'tone'].filter(x => heard.has(x)).join(', ') + (heard.size ? ' played' : '');
  window.CheckSpeaker = { state: () => ({ tone: !!tone, hz: hz(), gain: vol(), heard: [...heard] }) };
})();
