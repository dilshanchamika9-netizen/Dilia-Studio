/* "Where is it now?": one mystery city a day, the same for everyone. The clues come from the clock, the sun and the calendar,
   using the same data as Dilia Life. Every clue is fixed for the date (the clock is read at noon in London), so everyone sees the same ones. */
(function (root) {
  'use strict';
  const DAY = 864e5, FMT = {};
  const fmt = z => FMT[z] || (FMT[z] = new Intl.DateTimeFormat('en-GB', { timeZone: z, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }));
  const wall = (ms, z) => { const o = {}; fmt(z).formatToParts(ms).forEach(p => { o[p.type] = +p.value; }); return Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute); };
  const utc = key => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  // the moment when a zone's clock shows this wall time
  const at = (w, z) => { let t = w - (wall(w, z) - w); return t - (wall(t, z) - w); };
  const hm = ms => { const d = new Date(ms), p = n => (n < 10 ? '0' : '') + n; return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()); };
  // a new order of all cities for every round, so no city comes back before all have been used
  // two cities are never the answer: their clocks changed rules in 2026, and older phones still show the old time
  const SKIP = ['Vancouver', 'Casablanca'];
  function pick(key, C, G) { const pool = C.map((_, i) => i).filter(i => !SKIP.includes(C[i][0])), n = pool.length, no = G.dayNo(key) - 1, r = Math.floor(no / n), a = G.rng('where:' + r).shuffle(pool); return a[((no % n) + n) % n]; }
  function dist(a, b) { const R = Math.PI / 180, x = Math.sin((b[0] - a[0]) * R / 2) ** 2 + Math.cos(a[0] * R) * Math.cos(b[0] * R) * Math.sin((b[1] - a[1]) * R / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(x))); }
  const DIR = [['↑', 'north'], ['↗', 'northeast'], ['→', 'east'], ['↘', 'southeast'], ['↓', 'south'], ['↙', 'southwest'], ['←', 'west'], ['↖', 'northwest']];
  function dir(a, b) { const R = Math.PI / 180, dl = (b[1] - a[1]) * R, y = Math.sin(dl) * Math.cos(b[0] * R), x = Math.cos(a[0] * R) * Math.sin(b[0] * R) - Math.sin(a[0] * R) * Math.cos(b[0] * R) * Math.cos(dl); return DIR[Math.round(((Math.atan2(y, x) / R + 360) % 360) / 45) % 8]; }
  const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  // holidays shared by half the world, or that name the place, say too little or too much
  const DULL = /christmas|new year's|boxing day|second day of|day off|st(?:ephen|\. stephen)|substitut|observed|in lieu|weekday after/i, MOON = /eid|ramadan|muharram|hijri|mawlid|muhammad|isra|sha'ban|arafat|ashura|mahdi|diwali|holi\b|vesak/i;
  function holiday(H, key, city, country) {
    const y = +key.slice(0, 4), md = key.slice(5), stem = [country, city].map(s => s.toLowerCase().slice(0, 5));
    for (const [yy, l] of [[y, H[y]], [y + 1, H[y + 1]]]) for (const h of l || []) if ((yy > y || h[0] > md) && !DULL.test(h[1]) && !/republic of china|korean/i.test(h[1]) && !stem.some(s => h[1].toLowerCase().includes(s))) return { key: yy + '-' + h[0], name: h[1], est: !!h[2] || MOON.test(h[1]) };
    return null;
  }
  function clues(key, city, geo, sun, info, H, country) {
    const [name, zone] = city, noon = at(utc(key) + 12 * 36e5, 'Europe/London'), there = wall(noon, zone), dd = Math.round((Math.floor(there / DAY) * DAY - utc(key)) / DAY);
    const s = sun.events(at(utc(key), zone), DAY, geo[0], geo[1]), out = [];
    out.push(['The clock', 'When it is 12:00 noon in London, it is ' + hm(there) + ' there' + (dd === 1 ? ', already the next day' : dd === -1 ? ', still the day before' : '') + '.']);
    out.push(['The sun', s.rise && s.set ? 'Today the sun rises at ' + hm(wall(s.rise, zone)) + ' and sets at ' + hm(wall(s.set, zone)) + '.' : 'Today the sun ' + (sun.altitude(noon, geo[0], geo[1]) > 0 ? 'does not set.' : 'does not rise.')]);
    const w = info.wk; out.push(['The weekend', w.length === 1 ? 'The weekly day off is ' + WD[w[0]] + '.' : 'The weekend is ' + w.map(d => WD[d]).join(' and ') + '.']);
    const h = holiday(H, key, name, country); let t = 'The next local public holidays are not published yet.';
    if (h) t = 'Coming up: ' + h.name + ', ' + (h.est ? 'around ' : 'on ') + new Date(utc(h.key)).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }) + '.';
    out.push(['The calendar', t]);
    out.push(['The phone book', 'Phone numbers in this country start with +' + info.tel + ', and the city begins with ' + name[0] + '.']);
    return out;
  }
  const api = { pick, dist, dir, clues, holiday, wall, at, hm };
  root.DiliaWhere = api; if (typeof module !== 'undefined') module.exports = api;
  if (typeof document === 'undefined' || !document.getElementById('wmap')) return;

  // ---------------- the page ----------------
  const P = DiliaPlay, G = DiliaPlayGen, $ = id => document.getElementById(id), C = DiliaCities, GEO = DiliaCityGeo, KEY = P.today(), MAX = 5;
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const ans = pick(KEY, C, G), A = C[ans], names = (() => { try { const d = new Intl.DisplayNames(['en'], { type: 'region' }); return c => d.of(c); } catch (e) { return c => c; } })();
  const no = G.dayNo(KEY), base = new URL('../assets/', document.baseURI), km = d => Math.round(d / 10) * 10, big = d => km(d).toLocaleString('en-US') + ' km', tone = d => (d < 1500 ? 0 : d < 5000 ? 1 : 2), COL = ['#e5007d', '#7a5cff', '#009fe3'];
  let guesses = [], done = false, won = false, list = null, land = null, chosen = -1;
  const say = t => { $('msg').textContent = t; };
  $('wno').textContent = '#' + no; $('wdate').textContent = P.niceDate(KEY);

  function stats() { const st = P.stats('where'); $('streak').textContent = P.streak(); $('wsolved').textContent = st.solved; }
  function showClues() {
    const n = done ? 5 : Math.min(5, guesses.length + 1), ol = $('wclues'); ol.textContent = '';
    list.forEach((c, i) => { const li = el('li', i < n ? (i === n - 1 && !done ? 'new' : '') : 'shut'); li.append(el('b', '', c[0]), el('span', '', i < n ? c[1] : 'Opens after ' + (i === 1 ? 'your next guess' : i - n + 1 === 1 ? 'your next guess' : (i - n + 1) + ' more guesses'))); ol.append(li); });
  }
  function showGuesses() {
    const ol = $('wguess'); ol.textContent = '';
    guesses.forEach(g => { const c = C[g], li = el('li'), d = dist(GEO[c[0]], GEO[A[0]]), w = dir(GEO[c[0]], GEO[A[0]]); li.append(el('b', '', c[0])); if (g === ans) li.append(el('span', 'hit', 'Correct')); else { const dot = el('i'); dot.style.background = COL[tone(d)]; li.prepend(dot); li.append(el('span', '', big(d) + ' away, go ' + w[1] + ' ' + w[0])); } ol.append(li); });
    $('wleft').textContent = MAX - guesses.length;
  }
  function map() {
    const cv = $('wmap'), W = cv.clientWidth, H = W * .46, dpr = Math.min(2, devicePixelRatio || 1); if (!W) return; cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext('2d'); g.scale(dpr, dpr);
    const X = lon => (lon + 180) / 360 * W, Y = lat => (78 - lat) / 136 * H, dark = document.documentElement.dataset.theme === 'dark';
    g.fillStyle = dark ? '#141d33' : '#e8edf8'; g.fillRect(0, 0, W, H);
    if (land) { g.fillStyle = dark ? '#3a4a70' : '#b9c4dc'; g.beginPath(); land.forEach(r => { for (let i = 0; i < r.length; i += 2) g[i ? 'lineTo' : 'moveTo'](X(r[i]), Y(r[i + 1])); g.closePath(); }); g.fill(); }
    const s = SunMath.pos(at(utc(KEY) + 12 * 36e5, 'Europe/London')); g.fillStyle = dark ? '#02040c80' : '#0b122038'; // night at noon in London
    g.beginPath();
    for (let x = 0; x < 180; x++) { let a = -1; for (let y = 0; y <= 68; y++) { const n = y < 68 && SunMath.altP(s, 78 - y * 2, x * 2 - 179) < 0; if (n && a < 0) a = y; if (!n && a >= 0) { g.rect(x * W / 180, a * H / 68, W / 180 + .3, (y - a) * H / 68); a = -1; } } }
    g.fill();
    const dot = (c, col, r, t) => { const p = GEO[c[0]], x = X(p[1]), y = Y(p[0]); g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = col; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); if (t) { g.fillStyle = '#fff'; g.font = '700 11px Archivo, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y + .5); } };
    guesses.forEach((q, i) => { if (q !== ans) dot(C[q], COL[tone(dist(GEO[C[q][0]], GEO[A[0]]))], 9, String(i + 1)); });
    if (done) dot(A, '#ffd400', 10);
    cv.setAttribute('aria-label', 'World map. ' + (guesses.length ? guesses.length + (guesses.length === 1 ? ' guess' : ' guesses') + ' marked.' : 'No guesses yet.') + (done ? ' The city is marked in yellow.' : ''));
  }
  const sorted = C.map((c, i) => i).sort((a, b) => C[a][0].localeCompare(C[b][0], 'en'));
  function cities() {
    const q = $('wq').value.trim().toLowerCase(), box = $('wcity'); box.textContent = '';
    sorted.filter(i => !q || C[i][0].toLowerCase().includes(q) || names(C[i][2]).toLowerCase().includes(q)).forEach(i => { const b = el('button', '', C[i][0]); b.type = 'button'; b.dataset.i = i; b.disabled = guesses.includes(i); b.setAttribute('aria-pressed', i === chosen ? 'true' : 'false'); box.append(b); });
    if (!box.firstChild) box.append(el('p', 'small', 'No city here has that name. There are ' + C.length + ' to choose from.'));
    $('wgo').disabled = chosen < 0; $('wgo').textContent = chosen < 0 ? 'Choose a city' : 'Guess ' + C[chosen][0];
  }
  function guess(i) {
    if (done || !list || !(i >= 0) || guesses.includes(i)) return; guesses.push(i); chosen = -1; $('wq').value = '';
    if (i === ans) { done = won = true; P.record('where', KEY, { tries: guesses.length, g: guesses }); P.burst($('done').parentNode); }
    else { if (guesses.length === MAX) done = true; P.save('where', KEY, { g: guesses }); const d = dist(GEO[C[i][0]], GEO[A[0]]); say(done ? '' : C[i][0] + ' is ' + big(d) + ' away. Go ' + dir(GEO[C[i][0]], GEO[A[0]])[1] + '. A new clue is open.'); }
    draw(); if (done) { say(''); $('done').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
  }
  const row = () => guesses.map(g => (g === ans ? '🟩' : ['🟪', '🟦', '⬜'][tone(dist(GEO[C[g][0]], GEO[A[0]]))])).join('');
  const shareData = () => ({ title: 'Where is it now? #' + no, line: (won ? row() + ' ' + guesses.length + '/5' : row() + ' X/5'), big: won ? guesses.length + ' of 5' : 'X of 5', lines: [won ? 'Found the city in ' + guesses.length + (guesses.length === 1 ? ' guess' : ' guesses') : 'The city got away today'], date: P.niceDate(KEY), file: 'dilia-where-' + no, foot: 'Same city for everyone today. No sign-up, no ads.' });
  function draw() {
    showClues(); showGuesses(); map(); stats(); $('wpick').hidden = done; if (!done) { cities(); return; }
    $('done').dataset.win = won ? '1' : '0'; $('deb').textContent = won ? 'Solved' : 'Not this time'; $('dtime').textContent = A[0] + ', ' + names(A[2]);
    const now = hm(wall(Date.now(), A[1])); $('dline').textContent = (won ? 'Found in ' + guesses.length + (guesses.length === 1 ? ' guess.' : ' guesses.') : 'Five guesses used.') + ' It is ' + now + ' there right now. A new city comes at midnight.';
    $('dcard').href = '../country-card/#c=' + A[2]; $('dcard').textContent = 'About ' + names(A[2]); $('done').classList.add('on'); P.prepare(shareData());
  }
  $('wq').addEventListener('input', () => { chosen = -1; const q = $('wq').value.trim().toLowerCase(), i = C.findIndex(c => c[0].toLowerCase() === q); if (i >= 0 && !guesses.includes(i)) chosen = i; cities(); });
  $('wq').addEventListener('keydown', e => { if (e.key !== 'Enter') return; e.preventDefault(); const b = [...$('wcity').querySelectorAll('button:not(:disabled)')]; if (chosen >= 0) guess(chosen); else if (b.length === 1) { chosen = +b[0].dataset.i; cities(); $('wgo').focus(); } });
  $('wcity').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; const y = $('wcity').scrollTop; chosen = +b.dataset.i; cities(); $('wcity').scrollTop = y; const n = $('wcity').querySelector('[data-i="' + chosen + '"]'); if (n) n.focus({ preventScroll: true }); });
  $('wgo').addEventListener('click', () => guess(chosen));
  $('share').addEventListener('click', () => P.share(shareData(), say)); $('saveimg').addEventListener('click', () => P.saveImage(shareData()));
  let rz = 0; addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(map); });
  new MutationObserver(map).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  const st = P.result('where', KEY) || P.load('where', KEY); if (st && Array.isArray(st.g)) { guesses = [...new Set(st.g.filter(i => Number.isInteger(i) && i >= 0 && i < C.length))].slice(0, MAX); won = guesses.includes(ans); if (won) guesses.length = guesses.indexOf(ans) + 1; done = won || guesses.length === MAX; }
  stats(); map(); cities(); $('wgo').disabled = true;
  const get = f => fetch(new URL(f, base)).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
  get('land110.json').then(l => { land = l; map(); }).catch(() => {});
  Promise.all([get('countrydata.json'), get('holidays/' + A[2] + '.json')]).then(([D, H]) => { list = clues(KEY, A, GEO[A[0]], SunMath, D.countries[A[2]], H, names(A[2])); draw(); }).catch(() => say('The clues could not be loaded. Check your connection and reload the page.'));
  root.WhereGame = { guess, answer: () => ans };
})(typeof window !== 'undefined' ? window : globalThis);
