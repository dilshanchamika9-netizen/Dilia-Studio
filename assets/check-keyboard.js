/* Keyboard test. Keys are read on this page only; no text is kept, only which keys worked. */
(function () {
  'use strict';
  const C = DiliaCheck, $ = C.$, map = DiliaCheckKeys.render($('kb')), total = Object.keys(map).length;
  let tested = new Set(), held = new Map(), most = 0, up = {}, twice = {}, extra = {};
  const NICE = { ' ': 'Space', ArrowUp: 'Up arrow', ArrowDown: 'Down arrow', ArrowLeft: 'Left arrow', ArrowRight: 'Right arrow', Dead: 'Accent key', Meta: DiliaCheckKeys.mac ? 'Command' : 'Windows key' };
  const nice = e => NICE[e.key] || (e.key.length === 1 ? e.key.toUpperCase() : e.key);
  const keyOf = e => e.code || e.key;
  function stats() { $('kn').textContent = tested.size; $('kh').textContent = held.size; $('km').textContent = most; }
  function faults() { const l = Object.keys(twice).filter(k => twice[k].n > 1); $('kf').textContent = l.length ? 'Possible fault: ' + l.map(k => twice[k].t).join(', ') + ' sent double presses.' : ''; }
  function el(e) {
    const k = keyOf(e); if (map[k]) return map[k];
    if (!extra[k]) { const s = C.el('span', 'key other', nice(e).slice(0, 14)); extra[k] = s; $('kother').hidden = false; $('kol').append(s); } return extra[k];
  }
  const inUse = t => t && t.closest && t.closest('a,button,input,select,textarea,summary');
  addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('.pal,input,textarea,select')) return;   // the search box is open
    if (e.key === 'Unidentified' && !e.code) return;                      // phone keyboards do not say which key it was
    const act = inUse(e.target) && (e.key === 'Enter' || e.key === ' ');
    // Tab still moves between the page's buttons, and Ctrl or Cmd shortcuts still belong to the browser
    if (!act && e.key !== 'Tab' && !((e.ctrlKey || e.metaKey) && !['Control', 'Meta'].includes(e.key))) { e.preventDefault(); e.stopImmediatePropagation(); }   // also keeps "/" from opening the site search here
    if (e.repeat) return;
    const k = keyOf(e), s = el(e), now = performance.now();
    if (up[k] && now - up[k] < 35) { twice[k] = twice[k] || { n: 0, t: nice(e) }; twice[k].n++; faults(); if (twice[k].n > 1) s.classList.add('fault'); }
    if (/^(Key|Digit|Minus|Equal|Bracket|Semicolon|Quote|Comma|Period|Slash|Back(quote|slash)|Intl)/.test(k) && e.key.length === 1 && !e.shiftKey && !e.altKey && map[k]) s.textContent = e.key.toUpperCase();
    held.set(k, s); tested.add(k); most = Math.max(most, held.size); s.classList.add('down', 'seen');
    $('klast').textContent = nice(e); $('kcode').textContent = 'Position on the keyboard: ' + (e.code || 'not given'); stats();
  }, true);
  function release(k) { const s = held.get(k); if (s) s.classList.remove('down'); held.delete(k); up[k] = performance.now(); }
  addEventListener('keyup', e => { const k = keyOf(e); release(k); if (e.key === 'Meta') [...held.keys()].forEach(release); if (k === 'PrintScreen' && !tested.has(k)) { tested.add(k); el(e).classList.add('seen'); $('klast').textContent = 'Print Screen'; } stats(); });   // Mac sends no release for keys held with Cmd; Windows sends only the release of Print Screen
  addEventListener('blur', () => { [...held.keys()].forEach(release); stats(); });
  $('kreset').addEventListener('click', () => { [...held.keys()].forEach(release); tested = new Set(); most = 0; up = {}; twice = {}; Object.values(map).forEach(s => s.classList.remove('seen', 'down', 'fault')); Object.values(extra).forEach(s => s.remove()); extra = {}; $('kother').hidden = true; $('klast').textContent = 'Press any key'; $('kcode').textContent = 'Every key you press lights up below.'; faults(); stats(); $('kreset').blur(); });
  $('kt').textContent = total; stats();
  C.detail = () => tested.size + (tested.size === 1 ? ' key' : ' keys') + ' tested' + ($('kf').textContent ? ', double presses found' : '');
})();
