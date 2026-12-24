/* Dilia Check, shared by the main page and the eight tests. Results stay in this browser (dilia-check-v1). Nothing is sent. */
(function () {
  'use strict';
  const KEY = 'dilia-check-v1', LIST = [['keyboard', 'Keyboard', 'keyboard-test'], ['mouse', 'Mouse or trackpad', 'mouse-test'], ['screen', 'Screen', 'screen-test'], ['touch', 'Touch screen', 'touch-screen-test'], ['speaker', 'Speakers', 'speaker-test'], ['webcam', 'Webcam', 'webcam-test'], ['mic', 'Microphone', 'microphone-test'], ['gamepad', 'Gamepad', 'gamepad-test']];
  const $ = id => document.getElementById(id), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  function all() {
    let o = {}; try { o = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
    const out = { name: typeof o.name === 'string' ? o.name.slice(0, 60) : '', r: {} };
    LIST.forEach(([id]) => { const v = o.r && o.r[id]; if (v && (v.s === 'ok' || v.s === 'bad')) out.r[id] = { s: v.s, d: String(v.d || '').slice(0, 120), t: Number(v.t) || 0 }; });
    return out;
  }
  const write = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch (e) { return false; } };
  const set = (id, s, d) => { const o = all(); o.r[id] = { s, d: d || '', t: Date.now() }; return write(o); };
  const name = n => { const o = all(); o.name = String(n).slice(0, 60); write(o); };
  const clear = () => { try { localStorage.removeItem(KEY); } catch (e) {} };
  const D = { LIST, all, set, name, clear, el, $, detail: () => '' };
  window.DiliaCheck = D;

  // plain words for camera and microphone errors
  D.mediaError = (e, what) => ({
    NotAllowedError: 'The browser is not allowed to use the ' + what + '. Press the lock or camera icon next to the address, choose Allow, then try again.',
    NotFoundError: 'No ' + what + ' was found. Plug one in, or switch it on, then try again.',
    NotReadableError: 'Another app is using the ' + what + ', or the system blocks it. Close other video and call apps, then try again.',
    OverconstrainedError: 'That ' + what + ' is no longer there. Choose another one.'
  }[e && e.name] || 'The ' + what + ' could not be started. Reload the page and try again.');

  // the last box on every test page: works or not
  const box = $('ckv');
  if (box) {
    const id = box.dataset.id, i = LIST.findIndex(x => x[0] === id), nx = LIST[(i + 1) % LIST.length], say = $('ckvs');
    const show = () => { const v = all().r[id]; box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', v && v.s === b.dataset.s ? 'true' : 'false')); say.textContent = v ? 'Saved in your report: ' + (v.s === 'ok' ? 'works' : 'has a problem') + (v.d ? ' (' + v.d + ')' : '') + '.' : ''; };
    box.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { if (set(id, b.dataset.s, D.detail())) show(); else say.textContent = 'This browser does not allow saving, so the report stays empty.'; }));
    const a = $('ckvn'); a.href = '../' + nx[2] + '/'; a.textContent = 'Next: ' + nx[1]; show();
  }
})();
