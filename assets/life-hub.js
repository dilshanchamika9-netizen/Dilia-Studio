// Life main page: a live globe (day, night, cities), the next holiday, the year on one line, and a life in weeks.
// The globe may turn by itself (owner decision 24 Dec 2026). It stops off screen, in a hidden tab, after a touch, on slow devices and with reduced motion.
{
  const K = LifeKit, H = DiliaHolPlan, S = SunMath, G = DiliaCityGeo, $ = id => document.getElementById(id), R = Math.PI / 180, DAY = 864e5;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), css = n => getComputedStyle($('lifehub')).getPropertyValue(n).trim();
  const doyOf = (y, m, d) => Math.round((Date.UTC(y, m, d) - Date.UTC(y, 0, 1)) / DAY), dt = (y, i) => new Date(Date.UTC(y, 0, 1 + i));

  // ---- the globe ----
  const cities = DiliaCities.filter(c => G[c[0]]), hc = K.homeCity(), home = G[hc[0]] ? hc : cities.find(c => c[0] === 'London');
  const chips = [home[0], 'New York', 'London', 'Dubai', 'Delhi', 'Tokyo', 'Sydney', 'Nairobi', 'Sao Paulo'].filter((n, i, a) => a.indexOf(n) === i && G[n]).slice(0, 8);
  const cv = $('lhglobe'), ctx = cv.getContext('2d'), nc = document.createElement('canvas'), nx = nc.getContext('2d'), N = 200; nc.width = nc.height = N; const im = nx.createImageData(N, N), D = im.data;
  let sel = home, shift = 0, land = null, lon = G[home[0]][1], lat = Math.max(-35, Math.min(35, G[home[0]][0])), goal = null, drag = null, touched = false, seen = true, cost = 0, dots = [];
  const now = () => Date.now() + shift * 6e4;
  const proj = (la, lo) => { const a = la * R, d = (lo - lon) * R, b = lat * R; return [Math.cos(a) * Math.sin(d), Math.cos(b) * Math.sin(a) - Math.sin(b) * Math.cos(a) * Math.cos(d), Math.sin(b) * Math.sin(a) + Math.cos(b) * Math.cos(a) * Math.cos(d)]; };
  function draw() {
    const w = cv.clientWidth; if (!w) return; const t0 = performance.now(), dpr = Math.min(2, devicePixelRatio || 1), px = Math.round(w * dpr); if (cv.width !== px) { cv.width = px; cv.height = px; }
    const C = w / 2, r = w * .455, p = S.pos(now()), sv = proj(p.dec, p.lon); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, w);
    let g = ctx.createRadialGradient(C, C, r * .96, C, C, r * 1.1); g.addColorStop(0, '#009fe355'); g.addColorStop(1, '#009fe300'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(C, C, r * 1.1, 0, 7); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(C, C, r, 0, 7); ctx.clip();
    g = ctx.createRadialGradient(C + sv[0] * r * .6, C - sv[1] * r * .6, 0, C, C, r * 1.5); g.addColorStop(0, '#9fdcf7'); g.addColorStop(1, '#3f9fd6'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, w);
    if (land) {
      ctx.fillStyle = '#fbfdf9'; ctx.beginPath();
      for (const L of land) { const P = []; let any = false; for (let i = 0; i < L.length; i += 2) { const v = proj(L[i + 1], L[i]); if (v[2] > 0) any = true; else { const h = Math.hypot(v[0], v[1]) || 1; v[0] /= h; v[1] /= h; } P.push(v); } if (!any) continue; for (let i = 0; i < P.length; i++) { const x = C + P[i][0] * r, y = C - P[i][1] * r; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.closePath(); }
      ctx.fill();
    }
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i += 4) { const a = (x + .5) / N * 2 - 1, b = 1 - (y + .5) / N * 2, q = a * a + b * b, k = a * sv[0] + b * sv[1] + (q < 1 ? Math.sqrt(1 - q) : 0) * sv[2], n = k > .05 ? 0 : k < -.23 ? 1 : (.05 - k) / .28; D[i] = 11; D[i + 1] = 18; D[i + 2] = 48; D[i + 3] = 205 * n * n * (3 - 2 * n); }
    nx.putImageData(im, 0, 0); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(nc, C - r, C - r, r * 2, r * 2);
    dots = []; let me = null;
    for (const c of cities) { const [la, lo] = G[c[0]], v = proj(la, lo); if (v[2] < .05) continue; const x = C + v[0] * r, y = C - v[1] * r, night = S.altP(p, la, lo) < 0, on = c === sel; dots.push([c, x, y]); ctx.fillStyle = night ? '#ffe500' : '#0b1220'; ctx.shadowColor = night ? '#ffe500' : 'transparent'; ctx.shadowBlur = night ? 8 : 0; ctx.beginPath(); ctx.arc(x, y, on ? 4.4 : 2.6, 0, 7); ctx.fill(); ctx.shadowBlur = 0; if (on) me = [x, y, night]; }
    if (me) { ctx.strokeStyle = '#e5007d'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(me[0], me[1], 12, 0, 7); ctx.stroke(); ctx.font = '700 ' + Math.max(14, w * .026) + 'px Archivo,sans-serif'; const left = me[0] + 19 + ctx.measureText(sel[0]).width > C + r * .96; ctx.textAlign = left ? 'right' : 'left'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.strokeStyle = me[2] ? '#0b1230cc' : '#ffffffcc'; ctx.strokeText(sel[0], me[0] + (left ? -19 : 19), me[1] + 6); ctx.fillStyle = me[2] ? '#fff' : '#0b1220'; ctx.fillText(sel[0], me[0] + (left ? -19 : 19), me[1] + 6); }
    ctx.restore(); cost = cost * .8 + (performance.now() - t0) * .2;
  }
  let last = 0, raf = 0;
  const busy = () => seen && !document.hidden && !calm.matches && (goal || (!touched && cost < 24));
  function loop(t) {
    raf = 0; if (!busy()) { last = 0; return; }
    if (!last || t - last >= (cost > 10 ? 64 : 31)) {
      const dtm = last ? Math.min(.1, (t - last) / 1000) : 0; last = t;
      if (goal) { const d = ((goal[1] - lon + 540) % 360) - 180, e = goal[0] - lat, k = Math.min(1, dtm * 5); if (Math.abs(d) + Math.abs(e) < .3) { lon = goal[1]; lat = goal[0]; goal = null; } else { lon += d * k; lat += e * k; } }
      else lon += dtm * 3;
      draw();
    }
    raf = requestAnimationFrame(loop);
  }
  const wake = () => { if (!raf && busy()) raf = requestAnimationFrame(loop); };
  const face = c => { const [la, lo] = G[c[0]], to = [Math.max(-40, Math.min(40, la)), lo]; if (calm.matches) { lat = to[0]; lon = to[1]; goal = null; } else goal = to; };
  cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, lon, lat, far: 0 }; goal = null; touched = true; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* gone */ } });
  cv.addEventListener('pointermove', e => { if (!drag) return; const k = cv.clientWidth / 180, dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.far = Math.max(drag.far, Math.hypot(dx, dy)); if (drag.far < 5) return; lon = drag.lon - dx / k; lat = Math.max(-60, Math.min(60, drag.lat + dy / k)); draw(); });
  cv.addEventListener('pointerup', e => { const d = drag; drag = null; if (!d || d.far >= 5) return; const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, hit = dots.map(q => [Math.hypot(q[1] - x, q[2] - y), q[0]]).sort((m, n) => m[0] - n[0])[0]; if (hit && hit[0] < 24) choose(hit[1]); });
  cv.addEventListener('pointercancel', () => { drag = null; });

  // ---- the chosen city ----
  // next holiday on or after a local date: {y, i, name, est} or null
  async function nextHol(cc, y, t) { const data = await K.country(cc); for (let yy = y; yy <= Math.min(y + 1, 2035); yy++) { if (!data[yy]) continue; const Y = H.buildYear(yy, K.wkOf(cc), data[yy]); for (let i = yy === y ? t : 0; i < Y.n; i++) if (Y.off[i] === 2) return { y: yy, i, name: Y.names[i], est: Y.est[i], Y }; } return null; }
  const local = z => { const p = {}; new Intl.DateTimeFormat('en-US', { timeZone: z, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now()).forEach(q => { p[q.type] = +q.value; }); return p; };
  let holKey = '';
  function clock() {
    const ms = now(), z = sel[1], a = S.altitude(ms, G[sel[0]][0], G[sel[0]][1]), f = o => new Intl.DateTimeFormat('en-US', { timeZone: z, ...o }).format(ms), set = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
    set('lhcity', sel[0]); set('lhtime', f({ hour: 'numeric', minute: '2-digit' })); set('lhphase', (a > 6 ? 'Daytime' : a > -.833 ? 'Low sun' : a > -12 ? 'Twilight' : 'Night') + ', ' + f({ weekday: 'long' }));
    $('lhsky').dataset.sky = a > 6 ? 'day' : a > -.833 ? 'low' : a > -12 ? 'dusk' : 'night';
    const p = local(z), key = sel[2] + p.year + '-' + p.month + '-' + p.day; if (key === holKey) return; holKey = key; const at = doyOf(p.year, p.month - 1, p.day);
    nextHol(sel[2], p.year, at).then(h => { if (key !== holKey) return; const d = h && dt(h.y, h.i); $('lhcityhol').textContent = !h ? 'Not in our data' : h.name + (h.y === p.year && h.i === at ? ', today' : ', ' + d.getUTCDate() + ' ' + MON[d.getUTCMonth()]) + (h.est ? ' (may shift)' : ''); }).catch(() => { if (key === holKey) $('lhcityhol').textContent = 'Could not be loaded'; });
  }
  function choose(c, quiet) {
    sel = c; if (!quiet) { touched = true; face(c); } document.querySelectorAll('#lhchips button').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === c[0] ? 'true' : 'false')); $('lhmore').value = chips.includes(c[0]) ? '' : c[0];
    clock(); draw(); wake(); if (!quiet) $('lhsay').textContent = c[0] + ', ' + $('lhtime').textContent + ', ' + $('lhphase').textContent;
  }
  $('lhchips').innerHTML = chips.map(n => `<button type="button" data-c="${K.esc(n)}" aria-pressed="false">${K.esc(n)}</button>`).join('');
  $('lhchips').addEventListener('click', e => { const b = e.target.closest('button'); if (b) choose(cities.find(c => c[0] === b.dataset.c)); });
  $('lhmore').innerHTML = '<option value="">Choose</option>' + cities.map(c => c[0]).filter(n => !chips.includes(n)).sort().map(n => `<option>${K.esc(n)}</option>`).join('');
  $('lhmore').addEventListener('change', e => { const c = cities.find(q => q[0] === e.target.value); if (c) choose(c); });
  const slid = () => { const o = Math.abs(shift), t = Math.floor(o / 60) + ' h' + (o % 60 ? ' ' + o % 60 + ' min' : ''); $('lhshiftl').textContent = !shift ? 'Live now' : shift > 0 ? 'In ' + t : t + ' ago'; $('lhshift').setAttribute('aria-valuetext', $('lhshiftl').textContent); clock(); draw(); };
  $('lhshift').addEventListener('input', e => { shift = +e.target.value; slid(); }); $('lhback').addEventListener('click', () => { shift = 0; $('lhshift').value = 0; slid(); });

  // ---- the year on one line ----
  const T = new Date(), TY = T.getFullYear(), TD = doyOf(TY, T.getMonth(), T.getDate()); let cc = 'US', yr = T.getMonth() >= 9 ? TY + 1 : TY, stop = () => {}, Yr = null;
  const isoWeek = d => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())), n = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - n); return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / DAY + 1) / 7); };
  const long = (y, i) => { const d = dt(y, i); return WD[d.getUTCDay()] + ', ' + d.getUTCDate() + ' ' + MONL[d.getUTCMonth()]; }, X = (i, n) => 4 + i * 1184 / n;
  { const n = H.leap(TY) ? 366 : 365; $('lhmeta').textContent = 'Today is day ' + (TD + 1) + ' of ' + n + ' in ' + TY + ', week ' + isoWeek(T) + '. ' + (n - TD - 1) + ' days left.'; }
  $('lhyrs').innerHTML = [TY, TY + 1].filter(y => y <= 2035).map(y => `<button type="button" data-y="${y}">${y}</button>`).join('');
  async function year() {
    const c = cc, y = yr; $('lhy').textContent = y; document.querySelectorAll('#lhyrs button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.y === y ? 'true' : 'false')); $('lhall').href = '../public-holidays/#c=' + c + '&y=' + y; $('lhpick').textContent = 'Tap a pink line to see the holiday.';
    let data; try { data = await K.country(c); } catch (e) { $('lhline').innerHTML = ''; $('lhtix').innerHTML = `<p>${K.esc(e.message)}</p>`; return; } if (c !== cc || y !== yr) return;
    const Y = Yr = H.buildYear(y, K.wkOf(c), data[y] || []), from = y === TY ? TD : 0, P = [['', '', ''], ['', '', '']];
    for (let i = 0; i < Y.n; i++) { const o = Y.off[i]; P[i < from ? 0 : 1][o] += 'M' + X(i, Y.n).toFixed(1) + ' 118V' + (o === 2 ? 18 : o ? 78 : 100); }
    const set = (p, k) => `<g class="${k}"><path class="bw" d="${p[0] || 'M0 0'}" stroke-width="1.6"/><path class="be" d="${p[1] || 'M0 0'}" stroke-width="1.6"/><path class="bh" d="${p[2] || 'M0 0'}" stroke-width="5" stroke-linecap="round"/></g>`;
    const cnt = H.countHolidays(data[y] || []);
    $('lhline').innerHTML = `<svg viewBox="0 0 1192 150" role="img" aria-label="${y}: ${cnt} public holidays in ${K.esc(K.cname(c))}, marked on a line of the year">${set(P[0], 'past')}${set(P[1], '')}${from ? `<path class="now" d="M${X(from, Y.n).toFixed(1)} 118V6" stroke-width="2.5"/>` : ''}${MON.map((m, i) => `<text x="${X(doyOf(y, i, 1), Y.n).toFixed(0)}" y="146">${m}</text>`).join('')}</svg>`;
    if (!data[y]) { $('lhtix').innerHTML = `<p>We have no ${y} holidays for ${K.esc(K.cname(c))} yet.</p>`; return; }
    // three breaks, spread over what is left of the year, from the planner's own ranking
    const left = m => H.bestBreaks(Y.off, 4, m, 12).filter(b => b.a >= from).sort((m, n) => m.a - n.a), big = left(9), all = big.length > 2 ? big : left(5), k = Math.min(3, all.length), pick = Array.from({ length: k }, (_, i) => all[k < 2 ? 0 : Math.round(i * (all.length - 1) / (k - 1))]);
    $('lhtix').innerHTML = pick.map(b => { const A = dt(y, b.a), B = dt(y, b.b), names = [...new Set(Y.names.slice(b.a, b.b + 1).filter(Boolean).map(n => n.replace(/\s*\((observed|in lieu|substitute day)[^)]*\)/, '')))]; return `<a class="hbtk" href="../holiday-planner/#c=${c}&y=${y}"><span><small>${A.getUTCDate()}${A.getUTCMonth() === B.getUTCMonth() ? '' : ' ' + MON[A.getUTCMonth()]} to ${B.getUTCDate()} ${MON[B.getUTCMonth()]}</small><strong>${K.esc(names[0] || 'A break')}${names.length > 1 ? ' and more' : ''}</strong><em>Take ${b.cost} leave ${b.cost === 1 ? 'day' : 'days'}</em></span><span><b>${b.len}</b>days off</span></a>`; }).join('') || '<p>No long breaks left this year. Try next year.</p>';
  }
  async function next() {
    stop(); stop = () => {}; const c = cc; let h; try { h = await nextHol(c, TY, TD); } catch (e) { $('lhhn').textContent = e.message; return; } if (c !== cc) return;
    if (!h) { $('lhhn').textContent = 'No upcoming holiday in the data'; $('lhhd').textContent = ''; $('lhcd').innerHTML = ''; return; }
    const d = dt(h.y, h.i), lw = H.freeBreaks(h.Y.off, 3).find(f => h.i >= f.a && h.i <= f.b); $('lhhn').textContent = h.name; $('lhhd').textContent = long(h.y, h.i) + ' ' + h.y + (lw ? ', ' + lw.len + '-day long weekend' : '') + (h.est ? ', moon date, may shift' : '');
    if (h.y === TY && h.i === TD) $('lhcd').innerHTML = '<div><b>Today</b><small>enjoy</small></div>'; else stop = K.countdown($('lhcd'), h.y, d.getUTCMonth(), d.getUTCDate());
  }
  $('lhline').addEventListener('click', e => { if (!Yr) return; const b = $('lhline').getBoundingClientRect(), at = ((e.clientX - b.left) / b.width * 1192 - 4) / 1184 * Yr.n; let best = -1; for (let i = 0; i < Yr.n; i++) if (Yr.off[i] === 2 && (best < 0 || Math.abs(i - at) < Math.abs(best - at))) best = i; if (best >= 0) $('lhpick').textContent = long(Yr.y, best) + ': ' + Yr.names[best] + (Yr.est[best] ? ' (may shift)' : ''); });
  $('lhyrs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { yr = +b.dataset.y; year(); } });
  $('lhc').addEventListener('change', e => { cc = e.target.value; try { localStorage.setItem('dilia-life-country', cc); } catch (x) { /* private mode */ } next(); year(); });
  (async () => {
    try { const idx = await K.index(); K.fillCountries($('lhc'), idx.countries, false); let saved = ''; try { saved = localStorage.getItem('dilia-life-country') || ''; } catch (e) { /* private mode */ } cc = idx.countries.includes(saved) ? saved : K.guess(idx.countries, 'US'); $('lhc').value = cc; } catch (e) { $('lhhn').textContent = e.message; return; }
    next(); year();
  })();

  // ---- a life in weeks ----
  const wk = $('lhweeks'), bn = $('lhborn'); bn.max = TY; const lived = () => Math.max(0, Math.floor((TY + TD / 365 - (+bn.value + .5)) * 52.18));
  function paintWeeks(c, x0, y0, w, h, col) {
    const a = w / 90, b = h / 52, n = Math.min(4680, lived()), q = Math.max(.8, Math.min(a, b) * .34), P = [new Path2D(), new Path2D()];
    for (let y = 0; y < 90; y++) for (let k = 0; k < 52; k++) { const i = y * 52 + k; if (i === n) continue; const X0 = x0 + (y + .5) * a, Y0 = y0 + (k + .5) * b, p = P[i < n ? 0 : 1]; p.moveTo(X0 + q, Y0); p.arc(X0, Y0, q, 0, 7); }
    c.fillStyle = col[0]; c.fill(P[0]); c.fillStyle = col[1]; c.fill(P[1]); if (n < 4680) { c.fillStyle = '#e5007d'; c.beginPath(); c.arc(x0 + (Math.floor(n / 52) + .5) * a, y0 + (n % 52 + .5) * b, q * 2.4, 0, 7); c.fill(); }
  }
  function weeks() {
    const w = wk.clientWidth, h = wk.clientHeight; if (!w) return; const dpr = Math.min(2, devicePixelRatio || 1); wk.width = Math.round(w * dpr); wk.height = Math.round(h * dpr); const c = wk.getContext('2d'); c.scale(dpr, dpr); paintWeeks(c, 0, 0, w, h, [css('--hi'), css('--hg')]);
    $('lhbornv').textContent = bn.value; $('lhlived').textContent = 'About ' + lived().toLocaleString('en-US') + ' weeks lived';
  }
  bn.addEventListener('input', weeks);
  $('lhsave').addEventListener('click', () => {
    const o = document.createElement('canvas'); o.width = 1600; o.height = 1160; const c = o.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, 1600, 1160); c.fillStyle = '#0b1220'; c.font = '800 64px Archivo,sans-serif'; c.fillText('My life in weeks', 80, 128); c.font = '600 30px Archivo,sans-serif'; c.fillStyle = '#3a4252'; c.fillText($('lhlived').textContent + ' of 4,680. Each dot is one week of 90 years.', 80, 180);
    paintWeeks(c, 80, 226, 1440, 832, ['#0b1220', '#d3d8e2']); c.font = '600 24px Archivo,sans-serif'; c.fillStyle = '#5d6573'; c.fillText('getdilia.com', 80, 1112);
    o.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'Dilia-life-in-weeks.png'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/png');
  });

  // ---- start ----
  choose(home, true); weeks(); setInterval(() => { if (!document.hidden) clock(); }, 1000); setInterval(() => { if (!raf && seen && !document.hidden && !drag) draw(); }, 60000);
  new ResizeObserver(() => { draw(); weeks(); }).observe($('lifehub'));
  if ('IntersectionObserver' in window) new IntersectionObserver(e => { seen = e[e.length - 1].isIntersecting; wake(); }).observe(cv);
  document.addEventListener('visibilitychange', wake); if (calm.addEventListener) calm.addEventListener('change', wake);
  new MutationObserver(weeks).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
  fetch(new URL('../assets/land110.json', document.baseURI)).then(r => r.ok ? r.json() : null).then(j => { land = j; draw(); wake(); }).catch(() => {});
  window.LifeHub = { state: () => ({ lon, lat, shift, sel: sel[0], cc, yr, land: !!land, running: !!raf, cost, dots: dots.map(d => [d[0][0], d[1], d[2]]) }) };
}
