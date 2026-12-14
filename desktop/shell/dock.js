// Side bar: asks the app to open a tool page, and marks the page that is open.
(() => {
  const S = window.diliaShell; const btns = [...document.querySelectorAll('#dock button[data-go]')];
  btns.forEach(b => b.addEventListener('click', () => { if (S) S.go(b.dataset.go); }));
  if (S) S.onActive(id => btns.forEach(b => { if (b.dataset.go === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }));
})();
