// Play main page: today's six on one line, streak and week, the games by mood, a small wheel. Read from this browser only.
{
  const G = DiliaPlayGen, P = DiliaPlay, $ = id => document.getElementById(id), KEY = P.today();
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const rdj = k => { try { return JSON.parse(localStorage.getItem(k) || 'null') || {}; } catch (e) { return {}; } };
  const no = G.dayNo(KEY), n = [7, 5, 5, 6, 6, 6, 7][G.weekday(KEY)], days = v => v + (v === 1 ? ' day' : ' days');
  const saved = g => { try { return !!localStorage.getItem('dilia-play-save:' + g + ':' + KEY); } catch (e) { return false; } };
  $('hno').textContent = 'Day #' + no + ', ' + P.niceDate(KEY);

  // today's six: solved, started or new
  const path = P.result('path', KEY), merge = P.result('merge', KEY), mines = P.result('mines', KEY), sol = P.result('solitaire', KEY);
  const LV = ['easy', 'medium', 'hard'], sud = LV.map(l => P.result('sudoku-' + l, KEY)), chess = P.result('chess', KEY) || (rdj('dilia-cpuz-stats').last === KEY ? { tries: 0 } : null);
  const put = (k, r, text, game) => { const c = $('c-' + k), s = $('s-' + k); c.classList.toggle('on', !!r); if (text) { s.textContent = ''; s.append(el('span', 'ok', text)); } else if (game && saved(game)) { s.textContent = ''; s.append(el('span', 'go', 'Continue')); } };
  put('path', path, path && '✓ Solved in ' + P.fmt(path.t), 'path'); put('merge', merge, merge && '✓ ' + merge.s + ' points', 'merge'); put('mines', mines, mines && '✓ Cleared in ' + P.fmt(mines.t), 'mines'); put('sol', sol, sol && '✓ Won in ' + P.fmt(sol.t), 'solitaire'); put('chess', chess, chess && '✓ Checkmate');
  $('n-path') || $('c-path').querySelector('b').append(' ', Object.assign(el('small', '', n + ' × ' + n), { id: 'n-path' }));
  $('c-sudoku').classList.toggle('on', sud.some(Boolean)); $('s-sudoku').textContent = '';
  LV.forEach((l, i) => { const name = l[0].toUpperCase() + l.slice(1), x = sud[i]; $('s-sudoku').append(x ? el('span', 'chip ok', '✓ ' + name + ' ' + P.fmt(x.t)) : saved('sudoku-' + l) ? el('span', 'chip go', name + ': continue') : el('span', 'chip', name)); });
  const wh = P.result('where', KEY); if (wh) $('s-where').textContent = '✓ Found in ' + wh.tries + (wh.tries === 1 ? ' guess' : ' guesses'); else if (saved('where')) $('s-where').textContent = ((P.load('where', KEY) || {}).g || []).length >= 5 ? 'Played today. A new city comes at midnight' : 'Continue';
  const cards = [...document.querySelectorAll('.hbday')], done = cards.filter(c => c.classList.contains('on')).length, left = cards.find(c => !c.classList.contains('on'));
  $('hjoin').textContent = done === 6 ? 'All six joined' : done + ' of 6 joined'; $('hbar').setAttribute('aria-label', "Today's line: " + done + ' of 6 puzzles joined');
  requestAnimationFrame(() => $('hbar').firstElementChild.style.setProperty('--done', done ? (6 - done) / 6 * 100 + '%' : '100%'));
  $('hgo').hidden = !left; $('hshare').hidden = !!left; if (left) $('hgo').href = left.getAttribute('href');
  $('hshare').addEventListener('click', () => { const s = P.streak(); P.share({ title: 'Dilia Play #' + no, line: 'All six daily puzzles, one line.' + (s > 1 ? ' Streak: ' + days(s) + '.' : ''), big: '6 of 6', date: P.niceDate(KEY), lines: ['Path, sudoku, merge, minesweeper,', 'solitaire and chess'], file: 'dilia-play-' + no }, t => { $('hmsg').textContent = t; }); });

  // streak, week, bests
  const s = P.streak(), best = P.bestStreak();
  $('hstreak').textContent = days(s); $('hstreak2').textContent = s ? 'streak. Best ever: ' + days(best) + '.' : 'Solve any daily to start a streak.';
  P.week().forEach((d, i, a) => {
    const [y, m, dd] = d.key.split('-').map(Number), w = el('span'), dot = el('i', (d.done ? 'd' : '') + (i === a.length - 1 ? ' t' : '')); dot.setAttribute('role', 'img'); dot.setAttribute('aria-label', d.key + (d.done ? ' solved' : ' not solved'));
    w.append(dot, document.createTextNode(new Date(y, m - 1, dd).toLocaleDateString('en-GB', { weekday: 'narrow' }))); $('hweek').append(w);
  });
  const bits = [['Path', 'path'], ['Easy', 'sudoku-easy'], ['Medium', 'sudoku-medium'], ['Hard', 'sudoku-hard']].map(([k, g]) => { const st = P.stats(g); return st.best ? k + ' ' + P.fmt(st.best) : ''; }).filter(Boolean);
  let mbest = 0; const all = rdj('dilia-play-v1').days || {}; for (const k in all) if (all[k].merge && all[k].merge.s > mbest) mbest = all[k].merge.s;
  if (mbest) bits.push('Merge ' + mbest + ' points'); if (bits.length) $('hbest').textContent = 'Your bests: ' + bits.join(', ');

  // best scores and levels on the game cards
  const top = P.levelTop('path'); if (top > 1) $('s-levels').textContent = 'Continue: level ' + top;
  const sb = rdj('dilia-snake-best'), sbest = Math.max(sb.classic || 0, sb.modern || 0); if (sbest) $('s-snake').textContent = 'Best ' + sbest;
  const tb = rdj('dilia-typing-v1').best || {}, tw = Math.max(0, ...Object.values(tb).map(b => (b && b.wpm) || 0)); if (tw) $('s-typing').textContent = 'Best ' + tw + ' WPM';
  const ra = (rdj('dilia-reaction-v1').a || []).filter(x => typeof x === 'number'); if (ra.length) $('s-rx').textContent = 'Fastest ' + Math.min(...ra) + ' ms';

  // mood
  $('hmood').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const m = b.dataset.m; let k = 0;
    document.querySelectorAll('#hmood button').forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false')); document.querySelectorAll('.hbgame').forEach(g => { g.hidden = !!m && !g.dataset.m.includes(m); if (!g.hidden) k++; });
    $('hcount').textContent = b.textContent + ': ' + k + ' games';
  });

  // the small wheel: a fair pick from six example names, then the turn that lands on it
  const N = ['Ana', 'Ben', 'Chloe', 'Dev', 'Ema', 'Finn']; let turn = 0, to = 0;
  $('hspin').addEventListener('click', () => {
    const r = new Uint32Array(1); do crypto.getRandomValues(r); while (r[0] >= 4294967292); const k = r[0] % 6, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    turn = Math.ceil(turn / 360) * 360 + 1440 - k * 60; $('hwheel').style.transform = 'rotate(' + turn + 'deg)'; $('hwin').textContent = ' '; clearTimeout(to); to = setTimeout(() => { $('hwin').textContent = N[k] + ' wins.'; $('hspin').textContent = 'Spin again'; }, calm ? 0 : 3050);
  });
  window.PlayHub = { show: DiliaPlayShow.start($('playhub')), wheel: () => ((360 - turn % 360) % 360) / 60 };
}
