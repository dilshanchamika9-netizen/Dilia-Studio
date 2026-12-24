// Shared bits for Life pages: country names, holiday data loading, weekend defaults, countdown boxes, escaping.
window.LifeKit = (() => {
  const SRC = new URL('../assets/holidays/', document.baseURI), cache = {};
  let idx = null;
  const WK = { SA: [5, 6], KW: [5, 6], BH: [5, 6], QA: [5, 6], OM: [5, 6], EG: [5, 6], JO: [5, 6], IQ: [5, 6], IL: [5, 6], DZ: [5, 6], BD: [5, 6], YE: [5, 6], LY: [5, 6], SY: [5, 6], SD: [5, 6], MV: [5, 6], BN: [5, 0], IR: [5], AF: [4, 5] };
  const wkOf = c => (WK[c] || [6, 0]).slice();
  const DN = typeof Intl !== 'undefined' && Intl.DisplayNames ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
  const cname = c => { try { return (DN && DN.of(c)) || c; } catch (e) { return c; } };
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function index() { if (!idx) { const r = await fetch(new URL('index.json', SRC)); if (!r.ok) throw new Error('Holiday data could not be loaded.'); idx = await r.json(); } return idx; }
  async function country(cc) { if (!cache[cc]) { const r = await fetch(new URL(cc + '.json', SRC)); if (!r.ok) throw new Error('Holiday data could not be loaded.'); cache[cc] = await r.json(); } return cache[cc]; }
  // The visitor's country: device time zone first, then the browser language. Same order as the home page.
  const TZC = { 'Asia/Dubai': 'AE', 'Asia/Muscat': 'OM', 'Asia/Riyadh': 'SA', 'Asia/Qatar': 'QA', 'Asia/Bahrain': 'BH', 'Asia/Kuwait': 'KW', 'Asia/Colombo': 'LK', 'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Karachi': 'PK', 'Asia/Dhaka': 'BD', 'Asia/Kathmandu': 'NP', 'Asia/Manila': 'PH', 'Asia/Jakarta': 'ID', 'Asia/Singapore': 'SG', 'Asia/Kuala_Lumpur': 'MY', 'Asia/Bangkok': 'TH', 'Asia/Tokyo': 'JP', 'Asia/Seoul': 'KR', 'Asia/Shanghai': 'CN', 'Asia/Hong_Kong': 'HK', 'Asia/Cairo': 'EG', 'Africa/Cairo': 'EG', 'Asia/Amman': 'JO', 'Asia/Beirut': 'LB', 'Asia/Baghdad': 'IQ', 'Asia/Tehran': 'IR', 'Europe/Istanbul': 'TR', 'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Paris': 'FR', 'Europe/Berlin': 'DE', 'Europe/Madrid': 'ES', 'Europe/Rome': 'IT', 'Europe/Amsterdam': 'NL', 'Europe/Lisbon': 'PT', 'Europe/Moscow': 'RU', 'Africa/Lagos': 'NG', 'Africa/Nairobi': 'KE', 'Africa/Johannesburg': 'ZA', 'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 'America/Los_Angeles': 'US', 'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'America/Mexico_City': 'MX', 'America/Sao_Paulo': 'BR', 'America/Argentina/Buenos_Aires': 'AR', 'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU', 'Pacific/Auckland': 'NZ', 'Asia/Aden': 'YE', 'Asia/Almaty': 'KZ', 'Asia/Baku': 'AZ', 'Asia/Ho_Chi_Minh': 'VN', 'Asia/Saigon': 'VN', 'Asia/Jerusalem': 'IL', 'Asia/Taipei': 'TW', 'Asia/Yangon': 'MM', 'Indian/Maldives': 'MV', 'Europe/Athens': 'GR', 'Europe/Brussels': 'BE', 'Europe/Bucharest': 'RO', 'Europe/Budapest': 'HU', 'Europe/Copenhagen': 'DK', 'Europe/Helsinki': 'FI', 'Europe/Kyiv': 'UA', 'Europe/Kiev': 'UA', 'Europe/Oslo': 'NO', 'Europe/Prague': 'CZ', 'Europe/Sofia': 'BG', 'Europe/Stockholm': 'SE', 'Europe/Vienna': 'AT', 'Europe/Warsaw': 'PL', 'Europe/Zurich': 'CH', 'Africa/Accra': 'GH', 'Africa/Addis_Ababa': 'ET', 'Africa/Algiers': 'DZ', 'Africa/Casablanca': 'MA', 'Africa/Tunis': 'TN', 'America/Anchorage': 'US', 'America/Bogota': 'CO', 'America/Caracas': 'VE', 'America/Detroit': 'US', 'America/Edmonton': 'CA', 'America/Halifax': 'CA', 'America/Lima': 'PE', 'America/Phoenix': 'US', 'America/Santiago': 'CL', 'America/Winnipeg': 'CA', 'Pacific/Honolulu': 'US', 'Australia/Adelaide': 'AU', 'Australia/Brisbane': 'AU', 'Australia/Hobart': 'AU', 'Australia/Perth': 'AU' };
  function guess(list, def) {
    try { const c = TZC[Intl.DateTimeFormat().resolvedOptions().timeZone]; if (list.includes(c)) return c; } catch (e) {}
    try { for (const l of navigator.languages || [navigator.language]) { const r = (l.split('-')[1] || '').toUpperCase(); if (list.includes(r)) return r; } } catch (e) {}
    return def;
  }
  // The visitor's own place, from the device time zone only (no location permission, nothing sent).
  const ALIAS = { 'Asia/Calcutta': 'Asia/Kolkata', 'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Asia/Katmandu': 'Asia/Kathmandu' };
  function zone() { try { const z = Intl.DateTimeFormat().resolvedOptions().timeZone; if (z) return ALIAS[z] || z; } catch (e) {} return 'UTC'; }
  // nearest city in our list: same zone, then same region and clock, then same clock, then London
  function homeCity() {
    const L = window.DiliaCities || [], z = zone(), at = (t, m) => { try { return new Date(Date.UTC(new Date().getUTCFullYear(), m, 1, 12)).toLocaleString('en-US', { timeZone: t }); } catch (e) { return ''; } };
    const same = c => at(c[1], 0) === at(z, 0) && at(c[1], 6) === at(z, 6), rg = z.split('/')[0] + '/';
    return L.find(c => c[1] === z) || (z === 'UTC' ? null : L.find(c => c[1].startsWith(rg) && same(c)) || L.find(same)) || L.find(c => c[0] === 'London') || L[0];
  }
  function fillCountries(sel, list, none) { sel.innerHTML = (none ? '<option value="">None</option>' : '') + list.map(c => [c, cname(c)]).sort((a, b) => a[1].localeCompare(b[1])).map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join(''); }
  function cdBoxes(s) { s = Math.max(0, s); const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = Math.floor(s % 60); return [[d, d === 1 ? 'day' : 'days'], [h, 'hours'], [m, 'min'], [x, 'sec']].map(([v, l]) => `<div><b>${String(v).padStart(2, '0')}</b><small>${l}</small></div>`).join(''); }
  // live countdown into el until local midnight starting the given date; returns a stop function
  function countdown(el, y, m, d) { const target = new Date(y, m, d).getTime(); const tick = () => { el.innerHTML = cdBoxes((target - Date.now()) / 1000); }; tick(); const t = setInterval(tick, 1000); return () => clearInterval(t); }
  function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  return { SRC, WK, wkOf, cname, esc, index, country, guess, zone, homeCity, fillCountries, cdBoxes, countdown, download };
})();
