/* The on-screen keyboard: 104 keys by position (event.code). A key shows the letter of the visitor's own layout after it is pressed. */
(function () {
  'use strict';
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || '');
  const L = s => s.split(' ').map(x => { const [c, t, w] = x.split('|'); return [c, (t || '').replace(/_/g, ' '), +w || 1]; });
  const letters = s => s.split('').map(c => 'Key' + c + '|' + c).join(' ');
  const F = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => 'F' + (a + i) + '|F' + (a + i)).join(' ');
  const main = [
    L('Escape|Esc -||1 ' + F(1, 4) + ' -||.5 ' + F(5, 8) + ' -||.5 ' + F(9, 12)),
    L('Backquote|` ' + '1234567890'.split('').map(d => 'Digit' + d + '|' + d).join(' ') + ' Minus|- Equal|= Backspace|' + (mac ? 'Delete' : 'Back') + '|2'),
    L('Tab|Tab|1.5 ' + letters('QWERTYUIOP') + ' BracketLeft|[ BracketRight|] Backslash|\\|1.5'),
    L('CapsLock|Caps|1.75 ' + letters('ASDFGHJKL') + " Semicolon|; Quote|' Enter|Enter|2.25"),
    L('ShiftLeft|Shift|2.25 ' + letters('ZXCVBNM') + ' Comma|, Period|. Slash|/ ShiftRight|Shift|2.75'),
    L(mac ? 'ControlLeft|Ctrl|1.25 AltLeft|Opt|1.25 MetaLeft|Cmd|1.25 Space|Space|6.25 MetaRight|Cmd|1.25 AltRight|Opt|1.25 ContextMenu|Menu|1.25 ControlRight|Ctrl|1.25'
      : 'ControlLeft|Ctrl|1.25 MetaLeft|Win|1.25 AltLeft|Alt|1.25 Space|Space|6.25 AltRight|Alt|1.25 MetaRight|Win|1.25 ContextMenu|Menu|1.25 ControlRight|Ctrl|1.25')];
  const nav = [L('PrintScreen|Prt ScrollLock|Scr Pause|Pse'), L('Insert|Ins Home|Hom PageUp|PgU'), L('Delete|Del End|End PageDown|PgD'), L('-||3'), L('- ArrowUp|↑ -'), L('ArrowLeft|← ArrowDown|↓ ArrowRight|→')];
  const pad = [L('-||4'), L('NumLock|Num NumpadDivide|/ NumpadMultiply|* NumpadSubtract|-'), L('Numpad7|7 Numpad8|8 Numpad9|9 NumpadAdd|+'), L('Numpad4|4 Numpad5|5 Numpad6|6 -'), L('Numpad1|1 Numpad2|2 Numpad3|3 NumpadEnter|Ent'), L('Numpad0|0|2 NumpadDecimal|. -')];
  function render(host, mini) {
    const M = {}; host.textContent = '';
    (mini ? [['m', main]] : [['m', main], ['n', nav], ['p', pad]]).forEach(([k, rows]) => {
      const b = document.createElement('div'); b.className = 'kbb kbb-' + k;
      rows.forEach(r => { const d = document.createElement('div'); d.className = 'kbr'; r.forEach(([c, t, w]) => { const s = document.createElement('span'); s.style.flexGrow = w; if (c === '-') s.className = 'gap'; else { s.className = 'key'; if (!mini) s.textContent = t; if (t.length > 1) s.classList.add('w'); M[c] = s; } d.append(s); }); b.append(d); });
      host.append(b);
    });
    return M;
  }
  window.DiliaCheckKeys = { render, mac };
})();
