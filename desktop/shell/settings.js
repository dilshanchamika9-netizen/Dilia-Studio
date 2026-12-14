// Theme: System (default) removes the saved choice so the page follows Windows; Light and Dark save one. assets/theme.js applies it on every page.
(() => {
  const root = document.documentElement, btns = [...document.querySelectorAll('[data-theme-pick]')];
  const saved = () => { try { return localStorage.getItem('dilia-theme'); } catch (e) { return null; } };
  const mark = () => { const s = saved() === 'dark' ? 'dark' : saved() === 'light' ? 'light' : 'system'; btns.forEach(b => b.setAttribute('aria-checked', b.dataset.themePick === s ? 'true' : 'false')); };
  const apply = k => {
    try { if (k === 'system') localStorage.removeItem('dilia-theme'); else localStorage.setItem('dilia-theme', k); } catch (e) { /* storage blocked */ }
    const dark = k === 'dark' || (k === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) root.dataset.theme = 'dark'; else delete root.dataset.theme;
    mark();
  };
  btns.forEach(b => b.addEventListener('click', () => apply(b.dataset.themePick)));
  mark();
})();
