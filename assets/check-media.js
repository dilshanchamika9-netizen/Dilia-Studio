/* Webcam test and microphone test. The picture and the sound stay in this page: no upload, nothing is kept after you leave. */
(function () {
  'use strict';
  const C = DiliaCheck, $ = C.$, kind = document.body.querySelector('[data-media]').dataset.media, video = kind === 'video', what = video ? 'webcam' : 'microphone';
  let stream = null, raf = 0, busy = false, devs = false;
  const say = t => { $('xmsg').textContent = t; };
  const ready = () => { if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) return true; say(window.isSecureContext === false ? 'The ' + what + ' only works on a secure (https) page.' : 'This browser cannot use the ' + what + '.'); return false; };
  async function list() { const l = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === kind + 'input'), s = $('xdev'), cur = stream && stream.getTracks()[0].getSettings().deviceId; s.textContent = ''; l.forEach((d, i) => { const o = C.el('option', '', d.label || (video ? 'Webcam ' : 'Microphone ') + (i + 1)); o.value = d.deviceId; o.selected = d.deviceId === cur; s.append(o); }); $('xdevl').hidden = l.length < 2; devs = true; }
  function stop(quiet) { cancelAnimationFrame(raf); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; page.off(); $('xgo').textContent = 'Start the ' + what; document.body.classList.remove('live'); if (!quiet) say('The ' + what + ' is off.'); }
  async function start(id) {
    if (busy || !ready()) return; busy = true; if (stream) stop(true); say('Waiting for your permission. Press Allow in the browser message.');
    try {
      const want = video ? { width: { ideal: 1920 }, height: { ideal: 1080 } } : { echoCancellation: false, noiseSuppression: false, autoGainControl: false }; if (id) want.deviceId = { exact: id };
      stream = await navigator.mediaDevices.getUserMedia({ [kind]: want }); const tr = stream.getTracks()[0]; tr.addEventListener('ended', () => { if (stream) { stop(true); say('The ' + what + ' was unplugged or switched off.'); } });
      $('xgo').textContent = 'Stop the ' + what; document.body.classList.add('live'); $('xname').textContent = tr.label || 'Unnamed ' + what; say(''); page.on(tr); await list();
    } catch (e) { stop(true); say(C.mediaError(e, what)); }
    busy = false;
  }
  $('xgo').addEventListener('click', () => (stream ? stop() : start(devs && $('xdev').value || ''))); $('xdev').addEventListener('change', () => start($('xdev').value));
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => { if (stream) list(); });
  addEventListener('pagehide', () => stop(true));

  const cam = (() => {
    if (!video) return null; const v = $('xvid'), small = document.createElement('canvas'); let n = 0, t0 = 0, tb = 0, ok = '', gen = 0; small.width = 32; small.height = 18; const g = small.getContext('2d', { willReadFrequently: true });
    function light() { g.drawImage(v, 0, 0, 32, 18); const d = g.getImageData(0, 0, 32, 18).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; s /= 576; $('xlight').textContent = s < 6 ? 'No picture: check the lens cover' : s < 55 ? 'Too dark' : s > 215 ? 'Too bright' : 'Good'; }
    const frame = my => now => { if (!stream || my !== gen) return; n++; if (!t0) { t0 = now; n = 0; } if (now - t0 > 1500) { $('xfps').textContent = Math.round(n / ((now - t0) / 1000)) + ' frames per second'; t0 = now; n = 0; } if (now - tb > 700 && v.videoWidth) { tb = now; light(); $('xres').textContent = ok = v.videoWidth + ' × ' + v.videoHeight; } next(my); };
    const next = my => { v.requestVideoFrameCallback ? v.requestVideoFrameCallback(frame(my)) : (raf = requestAnimationFrame(frame(my))); };
    $('xflip').addEventListener('click', () => { const f = v.classList.toggle('flip'); $('xflip').setAttribute('aria-pressed', f ? 'true' : 'false'); });
    $('xshot').addEventListener('click', () => { if (!v.videoWidth) { say('Start the webcam first.'); return; } const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; const x = c.getContext('2d'); if (v.classList.contains('flip')) { x.translate(c.width, 0); x.scale(-1, 1); } x.drawImage(v, 0, 0); c.toBlob(b => { const a = document.createElement('a'), u = URL.createObjectURL(b); a.href = u; a.download = 'webcam-test.jpg'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); say('Photo saved to your downloads.'); }, 'image/jpeg', .92); });
    return { on() { gen++; n = t0 = tb = 0; v.srcObject = stream; v.play().catch(() => {}); next(gen); $('xshot').disabled = false; }, off() { v.srcObject = null; $('xshot').disabled = true; }, detail: () => ok };
  })();

  const mic = (() => {
    if (video) return null; const cv = $('xwave'), g = cv.getContext('2d'), bar = $('xbar'); let ctx, an, src, buf, peak = 0, t0 = 0, heard = false, rec = null, url = '', told = false, spoke = 0;
    function draw(now) {
      if (!stream) return; raf = requestAnimationFrame(draw); an.getFloatTimeDomainData(buf); let s = 0, m = 0; for (const x of buf) { s += x * x; m = Math.max(m, Math.abs(x)); }
      const db = 20 * Math.log10(Math.sqrt(s / buf.length) || 1e-6), pct = Math.max(0, Math.min(100, (db + 60) / 60 * 100)); bar.style.width = pct + '%'; peak = Math.max(peak, m); $('xpeak').textContent = Math.round(peak * 100) + '% of the maximum';
      const st = m >= .99 ? 'Too loud: the sound is cut off' : db > -38 ? 'Good level' : db > -55 ? 'Quiet' : 'Silence'; if (!t0) t0 = now; if (now - spoke > 250) { spoke = now; $('xlev').textContent = st; }
      if (db > -38 && !heard) { heard = true; say('Your microphone works: we can hear it.'); } if (!heard && !told && now - t0 > 6000) { told = true; say('Nothing heard yet. Speak, check the mute switch, or choose another microphone.'); }
      const W = cv.clientWidth, H = cv.clientHeight, d = Math.min(2, devicePixelRatio || 1); if (cv.width !== Math.round(W * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); } g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.beginPath(); g.lineWidth = 2.5; g.strokeStyle = '#a08bff'; for (let i = 0; i < buf.length; i += 4) { const x = i / buf.length * W, y = H / 2 - Math.max(-1, Math.min(1, buf[i] * 2.2)) * H * .46; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
    }
    const type = () => (window.MediaRecorder && ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported(t))) || '';
    $('xrec').addEventListener('click', () => {
      if (!stream || rec) return; if (!window.MediaRecorder) { say('This browser cannot record, but the level still works.'); return; } const parts = []; let left = 5; const T = type(), r = rec = new MediaRecorder(stream, T ? { mimeType: T } : {}); $('xaud').pause();
      r.ondataavailable = e => e.data.size && parts.push(e.data); const b = $('xrec'); b.disabled = true; b.textContent = 'Recording, ' + left; const iv = setInterval(() => { left--; b.textContent = 'Recording, ' + Math.max(0, left); if (left <= 0 && r.state !== 'inactive') r.stop(); }, 1000);
      r.onstop = () => { clearInterval(iv); rec = null; b.textContent = 'Record 5 seconds'; b.disabled = !stream; if (!parts.length) return; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(new Blob(parts, { type: r.mimeType })); $('xaud').src = url; $('xaudb').hidden = false; $('xaud').play().catch(() => {}); say('Playing your recording.'); }; r.start();
    });
    return { on() { ctx = new (window.AudioContext || window.webkitAudioContext)(); ctx.resume(); an = ctx.createAnalyser(); an.fftSize = 2048; buf = new Float32Array(an.fftSize); src = ctx.createMediaStreamSource(stream); src.connect(an); peak = t0 = spoke = 0; heard = told = false; $('xrec').disabled = false; raf = requestAnimationFrame(draw); }, off() { if (rec && rec.state !== 'inactive') rec.stop(); if (ctx) ctx.close().catch(() => {}); ctx = null; $('xrec').disabled = true; bar.style.width = '0%'; $('xlev').textContent = 'Off'; }, detail: () => (peak ? 'peak ' + Math.round(peak * 100) + '%' : '') };
  })();
  const page = cam || mic; C.detail = page.detail;
})();
