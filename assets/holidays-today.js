// Public holidays today: every country with a day off on one date, and the week ahead. One small file per month.
{
  const K = LifeKit, $ = id => document.getElementById(id), DIR = new URL('day/', K.SRC), cache = {}, pad = n => (n < 10 ? '0' : '') + n;
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const keyOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()), add = (k, n) => { const [y, m, d] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
  const LO = '2026-01-01', HI = '2029-12-31', ok = k => /^\d{4}-\d\d-\d\d$/.test(k) && k >= LO && k <= HI && add(k, 0) === k, long = (k, o) => new Date(k + 'T00:00:00Z').toLocaleDateString('en-GB', Object.assign({ timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, o));
  const month = m => (cache[m] = cache[m] || fetch(new URL(m + '.json', DIR)).then(r => { if (!r.ok) throw new Error(); return r.json(); })), day = async k => (k > HI || k < LO ? [] : (await month(k.slice(0, 7)))[k.slice(8)] || []);
  const count = n => n + (n === 1 ? ' country or territory' : ' countries and territories');
  // the same day has many spellings; group the plain ones
  const base = n => n.replace(/ \(.*\)$/, '').replace(/ Holiday$/, '').replace(/^Labor/, 'Labour').replace(/^Christmas$/, 'Christmas Day').replace(/^(St\.?|Saint) /, 'Saint ').replace(/^New Year$/, "New Year's Day").replace(/^(Christmas Second Day|Day (after|following) Christmas|Second Christmas Day|The first weekday after Christmas Day)$/i, 'Second Day of Christmas');
  let today = keyOf(new Date()), key = today, turn = 0;
  const h = new URLSearchParams(location.hash.slice(1)).get('d'); if (h && ok(h)) key = h; if (!ok(key)) key = key < LO ? LO : HI;
  async function show() {
    const my = ++turn, isT = key === today; $('htdate').value = key; $('htt').hidden = isT; $('htp').disabled = key === LO; $('htn').disabled = key === HI;
    try { history.replaceState(null, '', isT ? location.pathname : '#d=' + key); } catch (e) {}
    let l, w; try { l = await day(key); w = await Promise.all([1, 2, 3, 4, 5, 6, 7].map(n => day(add(key, n)))); } catch (e) { if (my === turn) { $('hth').textContent = 'The holiday lists could not be loaded.'; $('htd').textContent = 'Check your connection and reload the page.'; } return; }
    if (my !== turn) return;
    $('htk').textContent = isT ? 'TODAY' : key === add(today, 1) ? 'TOMORROW' : key === add(today, -1) ? 'YESTERDAY' : 'ON THIS DAY'; $('hth').textContent = l.length ? count(l.length) + (l.length === 1 ? ' has a day off' : ' have a day off') : 'No national holidays'; $('htd').textContent = long(key);
    const G = new Map(); l.forEach(([c, n, e]) => { const b = base(n); if (!G.has(b)) G.set(b, []); G.get(b).push([c, e]); });
    const box = $('htlist'); box.textContent = '';
    [...G].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).forEach(([n, cs]) => {
      const s = el('section', 'htg'), ul = el('ul', 'hylinks'); s.append(el('h2', '', n), el('p', 'lnote', count(cs.length) + (cs.some(c => c[1]) ? ', moon date, may move by a day' : '')));
      cs.map(c => [c[0], K.cname(c[0])]).sort((a, b) => a[1].localeCompare(b[1], 'en')).forEach(([c, name]) => { const li = el('li'), a = el('a', '', name); a.href = '../public-holidays/#c=' + c + '&y=' + key.slice(0, 4); li.append(a); ul.append(li); }); s.append(ul); box.append(s);
    });
    if (!l.length) box.append(el('p', 'lnote', 'No country in our lists has a national holiday on this day.'));
    const ul = $('htweek'); ul.textContent = '';
    w.forEach((x, i) => { const k = add(key, i + 1); if (k > HI) return; const top = {}; x.forEach(r => { const b = base(r[1]); top[b] = (top[b] || 0) + 1; }); const names = Object.keys(top).sort((a, b) => top[b] - top[a]), li = el('li'), b = el('button', '', long(k, { year: undefined })); b.type = 'button'; b.addEventListener('click', () => { key = k; show(); $('hth').scrollIntoView({ block: 'center' }); });
      li.append(b, el('span', '', x.length ? count(x.length) : 'No national holidays'), el('small', '', names.slice(0, 2).join(', ') + (names.length > 2 ? ' and ' + (names.length - 2) + ' more' : ''))); ul.append(li); });
  }
  const go = k => { if (ok(k) && k !== key) { key = k; show(); } };
  $('htp').addEventListener('click', () => go(add(key, -1))); $('htn').addEventListener('click', () => go(add(key, 1))); $('htt').addEventListener('click', () => go(today)); $('htdate').addEventListener('change', e => go(e.target.value));
  document.addEventListener('visibilitychange', () => { const t = keyOf(new Date()); if (!document.hidden && t !== today) { const was = key === today; today = t; if (was && ok(t)) key = t; show(); } });   // a page left open past midnight
  show();
}
