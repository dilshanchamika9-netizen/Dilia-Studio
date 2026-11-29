// Country + year holiday page: next-holiday countdown, calendar file, print. The list itself is plain HTML.
{
  const K = LifeKit, $ = id => document.getElementById(id);
  const rows = [...document.querySelectorAll('#hyrows tr')].map(r => ({ d: r.dataset.d, n: r.dataset.n, el: r }));
  const now = new Date(), pad = v => (v < 10 ? '0' : '') + v, today = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  rows.forEach(r => r.el.classList.toggle('past', r.d < today));
  const next = rows.find(r => r.d >= today), year = rows.length ? rows[0].d.slice(0, 4) : '';
  if (!next) { $('hyk').textContent = year + ' IS OVER'; $('hyn').textContent = 'No more holidays in this list'; $('hyd').textContent = ''; }
  else {
    const [y, m, d] = next.d.split('-').map(Number), nice = new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    $('hyk').textContent = next.d === today ? 'TODAY' : today.slice(0, 4) < year ? 'FIRST HOLIDAY OF ' + year : 'NEXT HOLIDAY';
    $('hyn').textContent = next.n; $('hyd').textContent = nice;
    if (next.d !== today) K.countdown($('hycd'), y, m - 1, d);
  }
  document.querySelectorAll('a[data-hash]').forEach(a => { a.hash = a.dataset.hash; });   // pre-select this country and year on the linked page
  $('hyics').addEventListener('click', () => {
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dilia//Public holidays//EN', 'CALSCALE:GREGORIAN'];
    rows.forEach((r, k) => { const a = r.d.replace(/-/g, ''), e = new Date(Date.parse(r.d) + 864e5).toISOString().slice(0, 10).replace(/-/g, ''); L.push('BEGIN:VEVENT', 'UID:dilia-hol-' + a + '-' + k + '@dilia', 'DTSTAMP:' + a + 'T000000Z', 'DTSTART;VALUE=DATE:' + a, 'DTEND;VALUE=DATE:' + e, 'SUMMARY:' + r.n.replace(/([,;\\])/g, '\\$1'), 'TRANSP:TRANSPARENT', 'END:VEVENT'); });
    L.push('END:VCALENDAR'); K.download('holidays-' + location.pathname.split('/').filter(Boolean).slice(-2).join('-') + '.ics', L.join('\r\n') + '\r\n', 'text/calendar');
  });
  $('hyprint').addEventListener('click', () => print());
}
