// Home hero and the live Check panel. The hero shows one real page: the photo, and what the Dilia Scan engine made of it. Nothing here reads files or uses the camera.
{
  const $ = id => document.getElementById(id), stage = $('fx-stage'), paper = $('fx-paper'), shade = stage.querySelector('.fx-shade'), clean = $('fx-clean'), beam = $('fx-beam'), net = $('fx-net'), r = $('fx-r'), st = $('fx-st');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, W = 380, H = 537.5, ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t), part = (t, a, b) => ease((t - a) / (b - a));
  // four corners -> the matrix that lays the flat sheet onto them
  function lay(q) {
    const [a, b, c, d] = q, x1 = b[0] - c[0], x2 = d[0] - c[0], x3 = a[0] - b[0] + c[0] - d[0], y1 = b[1] - c[1], y2 = d[1] - c[1], y3 = a[1] - b[1] + c[1] - d[1], D = x1 * y2 - x2 * y1 || 1e-9, g = (x3 * y2 - x2 * y3) / D, h = (x1 * y3 - x3 * y1) / D;
    return `matrix3d(${(b[0] - a[0] + g * b[0]) / W},${(b[1] - a[1] + g * b[1]) / W},0,${g / W},${(d[0] - a[0] + h * d[0]) / H},${(d[1] - a[1] + h * d[1]) / H},0,${h / H},0,0,1,0,${a[0]},${a[1]},0,1)`;
  }
  let t = 0;
  function draw() {
    const w = stage.clientWidth, h = stage.clientHeight, room = h - 84, k = Math.min(room / H, w * .92 / W, 1.24), pw = W * k, ph = H * k, x = (w - pw) / 2, y = (h - 64 - ph) / 2 + 4;
    const flat = [[x, y], [x + pw, y], [x + pw, y + ph], [x, y + ph]], s = Math.min(w / 640, 1.05), cx = w / 2, cy = (h - 64) / 2;
    const lying = [[-.36, -.46], [.42, -.37], [.53, .43], [-.52, .50]].map(([u, v]) => [cx + u * pw * 1.06, cy + v * ph * .98]), m = part(t, .22, .52), q = lying.map((p, i) => [p[0] + (flat[i][0] - p[0]) * m, p[1] + (flat[i][1] - p[1]) * m]);
    paper.style.transform = lay(q); shade.style.transform = lay(q.map((p, i) => [p[0] + (i === 0 || i === 3 ? 4 : 16), p[1] + 14 + 18 * m])); shade.style.opacity = .26 + .06 * m;
    const b = part(t, .5, .97); clean.style.clipPath = `inset(0 0 ${100 - b * 100}% 0)`; beam.style.top = b * 100 + '%'; beam.style.opacity = b > .002 && b < .998 ? 1 : 0;
    net.style.opacity = part(t, .04, .16) * (1 - part(t, .46, .54)); net.querySelector('path').setAttribute('d', 'M' + q.map(p => p.map(v => v.toFixed(1)).join()).join('L') + 'Z'); net.querySelectorAll('circle').forEach((c, i) => { c.setAttribute('cx', q[i][0]); c.setAttribute('cy', q[i][1]); });
    st.textContent = 'Photo'; stage.classList.add('fx-on');
  }
  const set = v => { t = v; r.value = Math.round(v * 100); draw(); };
  let raf = 0; const play = () => { let from = 0; const step = now => { from = from || now; const v = Math.min(1, (now - from) / 4200); set(v); raf = v < 1 ? requestAnimationFrame(step) : 0; }; raf = requestAnimationFrame(step); };
  r.addEventListener('input', () => { cancelAnimationFrame(raf); t = r.value / 100; draw(); });
  new ResizeObserver(draw).observe(stage); set(calm ? 1 : 0);
  if (!calm) Promise.all([...paper.querySelectorAll('img')].map(i => i.decode().catch(() => {}))).then(() => { const o = new IntersectionObserver(e => { if (e[0].isIntersecting) { o.disconnect(); setTimeout(() => { if (!raf && t === 0) play(); }, 700); } }, { threshold: .35 }); o.observe(stage); });
  // the lamp over the desk follows the pointer
  const hero = stage.closest('.fx-hero'); if (!calm && matchMedia('(pointer: fine)').matches) hero.addEventListener('pointermove', e => { const b = hero.getBoundingClientRect(); hero.style.setProperty('--lx', (e.clientX - b.left) / b.width * 100 + '%'); hero.style.setProperty('--ly', (e.clientY - b.top) / b.height * 100 + '%'); }, { passive: true });

  /* ---------- Check: what this device answers right now ---------- */
  const key = $('iv-key'), kb = key.parentElement, dot = $('iv-dot'), say = (id, x) => { $('cv-' + id).textContent = x; }, NAME = { ' ': 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', Control: 'Ctrl', Backspace: 'Back', Delete: 'Del', CapsLock: 'Caps' };
  addEventListener('keydown', e => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range') return; const n = NAME[e.key] || (e.key.length === 1 ? e.key.toUpperCase() : e.key); if (n.length > 9) return; key.textContent = n; kb.classList.add('on'); say('key', 'This key works. Test all of them'); });
  addEventListener('keyup', () => kb.classList.remove('on'));
  addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; dot.style.left = 8 + 84 * e.clientX / innerWidth + '%'; dot.style.top = 12 + 76 * e.clientY / innerHeight + '%'; }, { passive: true });
  addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') say('mouse', ['Left', 'Middle', 'Right'][e.button] ? ['Left', 'Middle', 'Right'][e.button] + ' button works' : 'Side button works'); else say('touch', 'Touch works. Test every corner'); }, { passive: true });
  const size = () => { $('iv-scr').textContent = Math.round(screen.width * devicePixelRatio) + ' × ' + Math.round(screen.height * devicePixelRatio); }; size(); addEventListener('resize', size);
  if (!navigator.maxTouchPoints) say('touch', 'No touch screen found here');
  addEventListener('gamepadconnected', () => say('pad', 'Gamepad found. Test the buttons'));
}
