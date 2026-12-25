/* Ghost Race: a finished run fits in a link, and a friend plays the same board against it. The run is only a list of times
   (when each new square was filled), never the moves, so a link cannot give the answer away. It sits after the # sign, which
   browsers do not send to the site. Links are read by one strict pattern; anything else is ignored. No names, no server. */
(function (root) {
  'use strict';
  // game letters: p daily path, e m h daily sudoku (easy, medium, hard)
  const RX = /^#?r=1([pemh])(\d{4})(\d\d)(\d\d)-(\d{1,2})-([0-9a-z]{1,4}(?:\.[0-9a-z]{1,4}){3,80})$/, MAX = 6 * 36000;
  const pad = n => (n < 10 ? '0' : '') + n;
  // times: tenths of a second, one per step, never going back
  function encode(game, key, hints, times) {
    let last = 0; const d = times.map(t => { const v = Math.max(last, Math.min(MAX, Math.round(t))), x = v - last; last = v; return x.toString(36); });
    return 'r=1' + game + key.replace(/-/g, '') + '-' + Math.min(99, hints | 0) + '-' + d.join('.');
  }
  // {game, key, hints, times} or null. today: the visitor's date key; a link may be one day ahead (time zones), never more.
  function decode(hash, today) {
    const m = RX.exec(String(hash || '')); if (!m) return null;
    const y = +m[2], mo = +m[3], d = +m[4], at = Date.UTC(y, mo - 1, d), dt = new Date(at); if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    const [ty, tm, td] = today.split('-').map(Number); if (at < Date.UTC(2026, 10, 23) || at > Date.UTC(ty, tm - 1, td) + 864e5) return null;
    let t = 0; const times = m[6].split('.').map(x => (t += parseInt(x, 36))); if (t > MAX || t < 10) return null;
    return { game: m[1], key: y + '-' + pad(mo) + '-' + pad(d), hints: +m[5], times };
  }
  // records when each new step was reached. seen: times already known (after a reload)
  function recorder(seen) { const t = Array.isArray(seen) ? seen.filter(x => x >= 0) : []; return { times: t, at(count, secs) { while (t.length < count) t.push(Math.max(t.length ? t[t.length - 1] : 0, Math.round(secs * 10))); }, cut(n) { t.length = Math.min(t.length, n); } }; }
  const count = (times, secs) => { let n = 0; while (n < times.length && times[n] <= secs * 10 + 1e-6) n++; return n; };
  const secs = run => run.times[run.times.length - 1] / 10;
  root.DiliaGhostRun = { encode, decode, recorder, count, secs, RX };
  if (typeof module !== 'undefined') module.exports = root.DiliaGhostRun;
  if (typeof document === 'undefined') return;

  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const fmt = s => { const t = Math.round(s * 10), m = Math.floor(t / 600), r = (t % 600) / 10; return m ? m + ':' + (r < 10 ? '0' : '') + Math.floor(r) : r.toFixed(1) + ' s'; };
  const words = s => { s = Math.abs(s); return s < 60 ? s.toFixed(1) + ' seconds' : Math.floor(s / 60) + ' min ' + Math.round(s % 60) + ' s'; };
  /* The race panel. o: {run, total, label}. Call go(secs, mine) as often as you like, then end(secs). */
  function panel(host, o) {
    host.textContent = ''; host.hidden = false; host.className = 'gr';
    const head = el('div', 'gr-h'); head.append(el('b', '', o.title || 'Race against a ghost'), el('span', '', o.label)); host.append(head);
    const row = (name, cls) => { const r = el('div', 'gr-r ' + cls), t = el('span', 'gr-n', name), v = el('span', 'gr-t'), b = el('div', 'gr-b'), i = el('i'); b.append(i); r.append(t, v, b); host.append(r); return { v, i }; };
    const you = row('You', 'you'), gh = row(o.ghost || 'Ghost', 'gh'), line = el('p', 'gr-m', 'The clock starts with your first move.'); if (host.id !== 'grdemo') line.setAttribute('role', 'status'); host.append(line);
    const G = secs(o.run); gh.v.textContent = fmt(G) + (o.run.hints ? ' with ' + o.run.hints + (o.run.hints === 1 ? ' hint' : ' hints') : ''); you.v.textContent = '0.0 s';
    let said = '', over = false; const say = t => { if (t !== said) { said = t; line.textContent = t; } };
    const w = (i, n) => { i.style.width = Math.min(100, n / o.total * 100) + '%'; };
    return {
      go(s, mine) { if (over) return; const g = count(o.run.times, s); you.v.textContent = fmt(s); w(you.i, mine); w(gh.i, g); if (s > 0) say(g >= o.total ? 'The ghost has finished. Keep going.' : mine > g ? 'You are ahead.' : mine === g ? 'Neck and neck.' : 'The ghost is ahead.'); },
      end(s, hints) { over = true; w(you.i, o.total); w(gh.i, count(o.run.times, s)); you.v.textContent = fmt(s) + (hints ? ' with ' + hints + (hints === 1 ? ' hint' : ' hints') : ''); const d = G - s, win = d > .049; say(Math.abs(d) < .05 ? 'A dead heat!' : win ? 'You beat the ghost by ' + words(d) + '.' : 'The ghost was ' + words(d) + ' faster.'); host.classList.add(win ? 'won' : 'lost'); return win; }
    };
  }
  // the challenge link for this page. name: what was played, e.g. "Daily path #32"
  const link = (path, code) => location.origin + path + '#' + code;
  function send(name, s, url, note) {
    const text = 'I finished ' + name + ' in ' + fmt(s) + '. Race my ghost:';
    const copy = () => (navigator.clipboard ? navigator.clipboard.writeText(text + ' ' + url) : Promise.reject()).then(() => note('Race link copied. Paste it to a friend.'), () => note(url));
    if (navigator.share) return navigator.share({ text, url }).catch(e => { if (!e || e.name !== 'AbortError') copy(); });
    return copy();
  }
  Object.assign(root.DiliaGhostRun, { panel, send, link, fmt });

  // the example on the Ghost Race page: two made-up runs, played again and again (one still picture with reduced motion)
  const demo = document.getElementById('grdemo');
  if (demo) {
    const G = [0, 9, 14, 22, 30, 41, 55, 60, 66, 78, 90, 97, 104, 118, 126, 131, 140, 152, 158, 163, 171, 180, 186, 190, 197], M = [0, 12, 20, 27, 33, 39, 46, 58, 72, 80, 86, 92, 99, 107, 119, 125, 130, 137, 141, 150, 156, 161, 168, 173, 179];
    const start = () => panel(demo, { run: { times: G, hints: 0 }, total: 25, title: 'Example race', label: 'a 5 × 5 path' });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { const x = start(); x.go(12.5, count(M, 12.5)); } else {
      let x = start(), t0 = performance.now(), over = false, on = true, raf = 0;
      const tick = now => { raf = 0; if (!on) return; const s = (now - t0) / 1000; if (!over && s >= 17.9) { over = true; x.end(17.9); } else if (!over) x.go(s, count(M, s)); if (s > 22) { demo.classList.remove('won'); x = start(); t0 = now; over = false; } raf = requestAnimationFrame(tick); };
      new IntersectionObserver(es => { on = es[0].isIntersecting && !document.hidden; if (on && !raf) { x = start(); t0 = performance.now(); over = false; raf = requestAnimationFrame(tick); } }).observe(demo);
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
