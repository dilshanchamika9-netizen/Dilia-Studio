// Title bar: names the open area, opens search in the page (Ctrl K), and tells the app the theme so the window buttons match.
(() => {
  const S = window.diliaShell; if (!S) return;
  const NAMES = { home: 'Home', studio: 'PDF', pixel: 'Image', convert: 'Convert', qr: 'QR', calc: 'Calc', text: 'Text', settings: 'Settings' };
  const area = document.getElementById('area');
  S.onActive(id => { area.textContent = NAMES[id] || ''; });
  document.getElementById('search').addEventListener('click', () => S.search());
  const dark = () => document.documentElement.dataset.theme === 'dark';
  const tell = () => S.theme(dark());
  const tb = document.getElementById('themebtn'), root = document.documentElement;
  const paint = () => { const d = dark(); tb.setAttribute('aria-label', d ? 'Switch to light mode' : 'Switch to dark mode'); tb.title = d ? 'Light mode' : 'Dark mode'; };
  tb.addEventListener('click', () => { const d = !dark(); if (d) root.dataset.theme = 'dark'; else delete root.dataset.theme; try { localStorage.setItem('dilia-theme', d ? 'dark' : 'light'); } catch (e) { /* storage blocked */ } paint(); });
  paint(); new MutationObserver(paint).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  tell(); new MutationObserver(tell).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();
