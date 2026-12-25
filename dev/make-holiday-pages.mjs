// Country + year holiday pages: /public-holidays/<slug>/<year>/. Only countries in dev/holiday-pages.json (checked against an official
// source; `dates` is the checked list). Run by dev/make-pages.py. If the library data changes, this stops: check the source again.
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'; import { createRequire } from 'module';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); createRequire(import.meta.url)(path.join(ROOT, 'assets/holidayplan.js'));
const H = globalThis.DiliaHolPlan;
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'dev/holiday-pages.json'))), PAGES = CFG.pages;
const ML = ['January','February','March','April','May','June','July','August','September','October','November','December'], WD = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]));
for (const P of PAGES) {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/holidays', P.cc + '.json'))), y = P.year, WKND = [6, 0];
  const got = data[y].map(r => r[0]).join(' ');
  if (got !== P.dates.join(' ')) throw new Error(`${P.cc} ${y}: data differs from the checked dates. Data: ${got}`);
  const A = H.buildYear(y, WKND, data[y]), B = H.buildYear(y + 1, WKND, data[y + 1]);
  const off = A.off.concat(B.off.slice(0, 20)), n = A.n;   // run into January so a New Year break is not cut at 31 December
  const day = i => { const d = new Date(Date.UTC(y, 0, 1 + i)); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), w: d.getUTCDay(), iso: d.toISOString().slice(0, 10) }; };
  const short = i => { const a = day(i); return WD[a.w].slice(0, 3) + ' ' + a.d + ' ' + ML[a.m].slice(0, 3) + (a.y !== y ? ' ' + a.y : ''); };
  const long = i => { const a = day(i); return WD[a.w] + ', ' + a.d + ' ' + ML[a.m] + ' ' + a.y; };
  const idx = md => Math.round((Date.UTC(y, +md.slice(0, 2) - 1, +md.slice(3)) - Date.UTC(y, 0, 1)) / 864e5);
  // one row per holiday. US only: the day off work, with the calendar date when the two differ
  let rows;
  if (P.merge) {
    const by = new Map(); for (const [md, name] of data[y]) { const obs = / \(observed\)$/.test(name), base = name.replace(/ \(observed\)$/, ''); const k = base + (obs && md === '12-31' ? '|next' : ''); const r = by.get(k) || { name: base }; r[obs ? 'obs' : 'act'] = idx(md); by.set(k, r); }
    rows = [...by.values()].map(r => ({ name: r.act === undefined && r.obs === n - 1 ? r.name + ' ' + (y + 1) : r.name, off: r.obs ?? r.act, act: r.act, moved: r.obs !== undefined }));
  } else rows = data[y].map(([md, name]) => ({ name: name.replace(/; /g, ', '), off: idx(md), moved: false }));
  rows.sort((a, b) => a.off - b.off);
  const count = H.countHolidays(data[y]);
  const weekendDay = i => WKND.includes(A.wd[i]), work = rows.filter(r => !weekendDay(r.off)), onWknd = rows.filter(r => weekendDay(r.off));
  const runs = []; for (let i = 0, s = -1; i <= off.length; i++) { const f = i < off.length && off[i] !== 0; if (f && s < 0) s = i; if (!f && s >= 0) { if (s < n && i - s >= 3) { const hs = work.filter(r => r.off >= s && r.off < i); if (hs.length) runs.push({ a: s, b: i - 1, len: i - s, names: hs.map(r => r.name) }); } s = -1; } }
  // leave ideas: every "1 day off, 4 days" window, then up to 4 long breaks (9+ days for 4 leave days or fewer). Each must include a listed holiday.
  const pick = (need, min, count) => H.bestBreaks(off, need, min, 999).filter(w => w.a < n && work.some(r => r.off >= w.a && r.off <= w.b)).slice(0, count).sort((a, b) => a.a - b.a);
  const ideas = pick(1, 4, 12).concat(pick(4, 9, 4));
  const url = `https://getdilia.com/public-holidays/${P.slug}/${y}/`;
  const head1 = P.title || `${P.name} Public Holidays ${y}`, h1 = P.merge ? `US federal holidays ${y}` : `${P.name} public holidays ${y}`;
  const title = `${head1} - Dates and Long Weekends`;
  const desc = `${P.name} ${y} holidays with weekdays, ${runs.length} long weekends, leave ideas, a printable calendar and a calendar file.`;
  const first = rows[0], wkMoved = rows.filter(r => r.moved), list = a => a.map(r => r.name).join(', ');
  const kind = P.merge ? 'US federal' : 'public', where = P.merge ? '' : ` in ${P.the}`;
  const faq = [
    [`How many ${kind} holidays are there${where} in ${y}?`, P.merge ? `${rows.length} days off fall in ${y} for a Monday to Friday schedule, including New Year's Day ${y + 1}, which is observed on 31 December ${y}.` : `This list has ${count} holidays${rows.length > count ? ` and ${rows.length - count} replacement days off` : ''}. ${work.length} of the dates fall on a Monday to Friday and ${onWknd.length} on a Saturday or Sunday.`],
    [`What is the first holiday of ${y}?`, `${first.name}, ${long(first.off)}.`],
    [`How many long weekends are there in ${y}?`, `${runs.length} breaks of three or more days need no leave: ${runs.map(r => short(r.a) + ' to ' + short(r.b)).join('; ')}.`],
    [`What happens when a holiday falls on a weekend?`, P.merge ? `For federal employees on a Monday to Friday schedule, a Saturday holiday is usually observed on the Friday before and a Sunday holiday on the Monday after. In ${y} this moves ${list(wkMoved)}.` : (onWknd.length ? `In ${y} these fall on a Saturday or Sunday: ${list(onWknd)}. ` : '') + P.weekend]];
  const cal = ML.map((m, mi) => { const f = new Date(Date.UTC(y, mi, 1)).getUTCDay(); let c = ['S','M','T','W','T','F','S'].map(d => `<i>${d}</i>`).join('') + '<span></span>'.repeat(f); for (let d = 1; d <= H.dim(y, mi); d++) { const i = idx(String(mi + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0')), r = rows.find(q => q.off === i); c += r ? `<b title="${esc(r.name)}">${d}</b>` : `<span${weekendDay(i) ? ' class="w"' : ''}>${d}</span>`; } return `<div class="hym"><h3>${m}</h3><div class="hyg">${c}</div></div>`; }).join('');
  const table = rows.map(r => `<tr data-d="${day(r.off).iso}" data-n="${esc(r.name)}"><td><b>${short(r.off)}</b></td><td>${esc(r.name)}${r.moved ? `<small>${r.act !== undefined ? 'Observed. The date itself is ' + long(r.act).replace(' ' + y, '') + '.' : 'Observed. The date itself is Saturday, 1 January ' + (y + 1) + '.'}</small>` : weekendDay(r.off) ? '<small>Falls on a weekend.</small>' : ''}</td></tr>`).join('');
  const lw = runs.map(r => `<li><b>${r.len} days</b><span>${short(r.a)} to ${short(r.b)}</span><small>${esc(r.names.join(', '))}</small></li>`).join('');
  const br = ideas.map(w => `<li><b>Take ${w.cost} ${w.cost === 1 ? 'day' : 'days'} off, get ${w.len} days</b><span>${short(w.a)} to ${short(w.b)}</span><small>Leave on ${w.leave.map(short).join(', ')}</small></li>`).join('');
  const body = `<main>
<link rel="stylesheet" href="../../../assets/lifefx.css"><link rel="stylesheet" href="../../../assets/lifefx-light.css">
<link rel="stylesheet" href="../../../assets/dark.css"><link rel="stylesheet" href="../../../assets/holiday-year.css">
<section class="lx hy"><div class="wrap">
<p class="crumbp"><a href="../../../">Dilia</a> › <a href="../../../life/">Life</a> › <a href="../../">Public holidays</a> › <b>${esc(P.name)} ${y}</b></p>
<h1>${h1}</h1><p class="lsub">${P.merge ? rows.length + ' days off' : count + ' holidays, ' + work.length + ' days off on weekdays'}, ${runs.length} long weekends without using any leave.</p>
<div class="lhero" aria-live="polite"><div class="k" id="hyk">FIRST HOLIDAY OF ${y}</div><div class="n" id="hyn">${esc(first.name)}</div><div class="d" id="hyd">${long(first.off)}</div><div class="lcd" id="hycd"></div></div>
<h2>All holidays in ${y}</h2><p class="lnote">${P.scope}</p>
<div class="lglass hyt"><table><thead><tr><th scope="col">${P.merge ? 'Day off' : 'Date'}</th><th scope="col">Holiday</th></tr></thead><tbody id="hyrows">${table}</tbody></table></div>
<div class="lact"><button type="button" class="go" id="hyics">Add to calendar (.ics)</button><button type="button" id="hyprint">Print this page</button><a class="lbtn" href="../../../holiday-planner/" data-hash="c=${P.cc}&amp;y=${y}&amp;l=10&amp;w=6.0&amp;s=2" id="hyplan">Plan your own leave →</a></div>
<h2>Long weekends in ${y}</h2><p class="lnote">No leave needed (Saturday and Sunday weekend).</p><ul class="hyl">${lw}</ul>
${br ? `<h2>Best days to take leave</h2><p class="lnote">Most days off for the fewest leave days.</p><ul class="hyl">${br}</ul>` : ''}
<h2>${y} calendar</h2><p class="lnote">Pink days are holidays.</p><div class="hycal">${cal}</div>
<p class="lnote hysrc">Checked against the <a href="${P.source[1]}" rel="noopener">${P.source[0]}</a> list on ${CFG.checked}. Governments can add or move a day at short notice.</p>
</div></section>
<div class="wrap"><section class="gtext"><h2>Questions</h2>${faq.map(([q, a]) => `<details class="hyq" open><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}
<h2>More for ${P.name}</h2><ul class="hylinks"><li><a href="../../../country-card/" data-hash="c=${P.cc}">Time, money and phone code</a></li><li><a href="../../../holiday-planner/" data-hash="c=${P.cc}&amp;y=${y}&amp;l=10&amp;s=2">Best breaks from your leave</a></li><li><a href="../../../trip-planner/">Plan a trip</a></li><li><a href="../../../public-holidays-today/">Holidays around the world today</a></li><li><a href="../../" data-hash="c=${P.cc}&amp;y=${y}">Other countries and years</a></li></ul></section></div>
</main>`;
  let s = fs.readFileSync(path.join(ROOT, 'public-holidays/index.html'), 'utf8');
  const head = s.slice(0, s.indexOf('<main>')), tail = s.slice(s.indexOf('</main>') + 7);
  const up = t => t.replace(/(href|src)="\.\.\//g, '$1="../../../');
  const h = up(head.replace(/<!-- seo -->.*?<!-- \/seo -->\n?/s, '').replace(/<script type="application\/ld\+json">.*?<\/script>\n?/gs, '').replace(/<link rel="canonical"[^>]*>\n?/g, '')).replace(/<title>.*?<\/title>/, () => `<title>${esc(title)}</title>`).replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${esc(desc)}">`);
  const t = up(tail).replace(/<script src="[^"]*holidayplan\.js">.*?<\/script>(?=\s*<\/body>)/s, '<script src="../../../assets/lifekit.js"></script><script src="../../../assets/holiday-year.js"></script>');
  const dir = path.join(ROOT, 'public-holidays', P.slug, String(y)); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'index.html'), h + body + t);
  console.log(url, rows.length, 'holidays,', runs.length, 'long weekends,', ideas.length, 'ideas');
}
