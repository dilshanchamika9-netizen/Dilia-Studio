// Country + year holiday pages: /public-holidays/<slug>/<year>/. PILOT: only pages listed in PAGES. Run: node dev/make-holiday-pages.mjs
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'; import { createRequire } from 'module';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); createRequire(import.meta.url)(path.join(ROOT, 'assets/holidayplan.js'));
const H = globalThis.DiliaHolPlan;
const PAGES = [{ cc: 'US', slug: 'united-states', name: 'United States', the: 'the United States', adj: 'US federal', year: 2027, weekend: [6, 0],
  source: ['US Office of Personnel Management', 'https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/'], checked: '29 November 2026',
  scope: 'These are the federal holidays. They apply to federal employees. States, schools, banks and private employers can follow a different list.' }];
const ML = ['January','February','March','April','May','June','July','August','September','October','November','December'], WD = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]));
for (const P of PAGES) {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/holidays', P.cc + '.json'))), y = P.year;
  const A = H.buildYear(y, P.weekend, data[y]), B = H.buildYear(y + 1, P.weekend, data[y + 1]);
  const off = A.off.concat(B.off.slice(0, 20)), n = A.n;   // run into January so a New Year break is not cut at 31 December
  const day = i => { const d = new Date(Date.UTC(y, 0, 1 + i)); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), w: d.getUTCDay(), iso: d.toISOString().slice(0, 10) }; };
  const short = i => { const a = day(i); return WD[a.w].slice(0, 3) + ' ' + a.d + ' ' + ML[a.m].slice(0, 3) + (a.y !== y ? ' ' + a.y : ''); };
  const long = i => { const a = day(i); return WD[a.w] + ', ' + a.d + ' ' + ML[a.m] + ' ' + a.y; };
  const idx = md => Math.round((Date.UTC(y, +md.slice(0, 2) - 1, +md.slice(3)) - Date.UTC(y, 0, 1)) / 864e5);
  // one row per holiday: the day off work, plus the calendar date when the two differ
  const by = new Map(); for (const [md, name] of data[y]) { const obs = / \(observed\)$/.test(name), base = name.replace(/ \(observed\)$/, ''); const k = base + (obs && md === '12-31' ? '|next' : ''); const r = by.get(k) || { name: base }; r[obs ? 'obs' : 'act'] = idx(md); by.set(k, r); }
  const rows = [...by.values()].map(r => ({ name: r.act === undefined && r.obs === n - 1 ? r.name + ' ' + (y + 1) : r.name, off: r.obs ?? r.act, act: r.act, moved: r.obs !== undefined })).sort((a, b) => a.off - b.off);
  const hol = new Set(rows.map(r => r.off));
  const runs = []; for (let i = 0, s = -1; i <= off.length; i++) { const f = i < off.length && off[i] !== 0; if (f && s < 0) s = i; if (!f && s >= 0) { if (s < n && i - s >= 3) { const hs = rows.filter(r => r.off >= s && r.off < i); if (hs.length) runs.push({ a: s, b: i - 1, len: i - s, names: hs.map(r => r.name) }); } s = -1; } }
  // leave ideas: every "1 day off, 4 days" window, then up to 4 long breaks (9+ days for 4 leave days or fewer). Each must include a listed holiday.
  const pick = (need, min, count) => H.bestBreaks(off, need, min, 999).filter(w => w.a < n && rows.some(r => r.off >= w.a && r.off <= w.b)).slice(0, count).sort((a, b) => a.a - b.a);
  const ideas = pick(1, 4, 12).concat(pick(4, 9, 4));
  const url = `https://getdilia.com/public-holidays/${P.slug}/${y}/`;
  const title = `${P.adj} Holidays ${y} - Dates and Long Weekends`;
  const desc = `All ${rows.length} ${P.adj} holiday days off in ${y} with weekdays, ${runs.length} long weekends, leave ideas, printable calendar and calendar file.`;
  const first = rows[0], wkMoved = rows.filter(r => r.moved);
  const faq = [
    [`How many ${P.adj} holidays are there in ${y}?`, `${rows.length} days off fall in ${y} for a Monday to Friday schedule${rows.some(r => r.name.endsWith(String(y + 1))) ? `, including New Year's Day ${y + 1}, which is observed on 31 December ${y}` : ''}.`],
    [`What is the first holiday of ${y}?`, `${first.name}, ${long(first.off)}.`],
    [`How many long weekends are there in ${y}?`, `${runs.length} breaks of three or more days need no leave: ${runs.map(r => short(r.a) + ' to ' + short(r.b)).join('; ')}.`],
    [`What happens when a holiday falls on a weekend?`, `For federal employees on a Monday to Friday schedule, a Saturday holiday is usually observed on the Friday before and a Sunday holiday on the Monday after. In ${y} this moves ${wkMoved.map(r => r.name).join(', ')}.`]];
  const cal = ML.map((m, mi) => { const f = new Date(Date.UTC(y, mi, 1)).getUTCDay(); let c = ['S','M','T','W','T','F','S'].map(d => `<i>${d}</i>`).join('') + '<span></span>'.repeat(f); for (let d = 1; d <= H.dim(y, mi); d++) { const i = idx(String(mi + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0')), r = rows.find(q => q.off === i); c += r ? `<b title="${esc(r.name)}">${d}</b>` : `<span${P.weekend.includes(A.wd[i]) ? ' class="w"' : ''}>${d}</span>`; } return `<div class="hym"><h3>${m}</h3><div class="hyg">${c}</div></div>`; }).join('');
  const table = rows.map(r => `<tr data-d="${day(r.off).iso}" data-n="${esc(r.name)}"><td><b>${short(r.off)}</b></td><td>${esc(r.name)}${r.moved ? `<small>${r.act !== undefined ? 'Observed. The date itself is ' + long(r.act).replace(' ' + y, '') + '.' : 'Observed. The date itself is Saturday, 1 January ' + (y + 1) + '.'}</small>` : ''}</td></tr>`).join('');
  const lw = runs.map(r => `<li><b>${r.len} days</b><span>${short(r.a)} to ${short(r.b)}</span><small>${esc(r.names.join(', '))}</small></li>`).join('');
  const br = ideas.map(w => `<li><b>Take ${w.cost} ${w.cost === 1 ? 'day' : 'days'} off, get ${w.len} days</b><span>${short(w.a)} to ${short(w.b)}</span><small>Leave on ${w.leave.map(short).join(', ')}</small></li>`).join('');
  const body = `<main>
<link rel="stylesheet" href="../../../assets/lifefx.css"><link rel="stylesheet" href="../../../assets/lifefx-light.css">
<link rel="stylesheet" href="../../../assets/dark.css"><link rel="stylesheet" href="../../../assets/holiday-year.css">
<section class="lx hy"><div class="wrap">
<p class="crumbp"><a href="../../../">Dilia</a> › <a href="../../../life/">Life</a> › <a href="../../">Public holidays</a> › <b>${esc(P.name)} ${y}</b></p>
<h1>${P.adj} holidays ${y}</h1><p class="lsub">${rows.length} days off, ${runs.length} long weekends without using any leave.</p>
<div class="lhero" aria-live="polite"><div class="k" id="hyk">FIRST HOLIDAY OF ${y}</div><div class="n" id="hyn">${esc(first.name)}</div><div class="d" id="hyd">${long(first.off)}</div><div class="lcd" id="hycd"></div></div>
<h2>All holidays in ${y}</h2><p class="lnote">${P.scope}</p>
<div class="lglass hyt"><table><thead><tr><th scope="col">Day off</th><th scope="col">Holiday</th></tr></thead><tbody id="hyrows">${table}</tbody></table></div>
<div class="lact"><button type="button" class="go" id="hyics">Add to calendar (.ics)</button><button type="button" id="hyprint">Print this page</button><a class="lbtn" href="../../../holiday-planner/" data-hash="c=${P.cc}&amp;y=${y}&amp;l=10&amp;w=6.0&amp;s=2" id="hyplan">Plan your own leave →</a></div>
<h2>Long weekends in ${y}</h2><p class="lnote">No leave needed (Saturday and Sunday weekend).</p><ul class="hyl">${lw}</ul>
<h2>Best days to take leave</h2><p class="lnote">Most days off for the fewest leave days.</p><ul class="hyl">${br}</ul>
<h2>${y} calendar</h2><p class="lnote">Pink days are holidays.</p><div class="hycal">${cal}</div>
<p class="lnote hysrc">Checked against the <a href="${P.source[1]}" rel="noopener">${P.source[0]}</a> list on ${P.checked}. Governments can add or move a day at short notice.</p>
</div></section>
<div class="wrap"><section class="gtext"><h2>Questions</h2>${faq.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}
<p><a href="../../" data-hash="c=${P.cc}&amp;y=${y}">See other countries and years</a></p></section></div>
</main>`;
  const ld = { '@context': 'https://schema.org', '@graph': [{ '@type': 'BreadcrumbList', itemListElement: [['Home', ''], ['Life', 'life/'], ['Public holidays', 'public-holidays/'], [P.name + ' ' + y, `public-holidays/${P.slug}/${y}/`]].map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x[0], item: 'https://getdilia.com/' + x[1] })) }, { '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] };
  let s = fs.readFileSync(path.join(ROOT, 'public-holidays/index.html'), 'utf8');
  const head = s.slice(0, s.indexOf('<main>')), tail = s.slice(s.indexOf('</main>') + 7);
  const up = t => t.replace(/(href|src)="\.\.\//g, '$1="../../../');
  const h = up(head).replace(/<title>.*?<\/title>/, () => `<title>${esc(title)}</title>`).replace(/(<meta (?:name|property)="(?:description|og:description|twitter:description)" content=")[^"]*/g, (m, a) => a + esc(desc)).replace(/(<meta (?:name|property)="(?:og:title|twitter:title)" content=")[^"]*/g, (m, a) => a + esc(title)).replace(/(rel="canonical" href="|property="og:url" content=")[^"]*/g, (m, a) => a + url).replace(/<script type="application\/ld\+json">.*?<\/script>/, () => `<script type="application/ld+json">${JSON.stringify(ld)}</script>`);
  const t = up(tail).replace(/<script src="[^"]*holidayplan\.js">.*?<\/script>(?=\s*<\/body>)/s, '<script src="../../../assets/lifekit.js"></script><script src="../../../assets/holiday-year.js"></script>');
  const dir = path.join(ROOT, 'public-holidays', P.slug, String(y)); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'index.html'), h + body + t);
  console.log(url, rows.length, 'rows', runs.length, 'long weekends', ideas.length, 'ideas'); console.log(rows.map(r => short(r.off) + ' ' + r.name).join('\n')); console.log(runs.map(r => r.len + ' ' + short(r.a) + '-' + short(r.b)).join('\n')); console.log(ideas.map(w => w.cost + '>' + w.len + ' ' + short(w.a) + '-' + short(w.b) + ' | ' + w.leave.map(short)).join('\n'));
}
