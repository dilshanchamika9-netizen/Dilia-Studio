// Copies the static site into desktop/site so the app runs fully offline from its own files.
// Skips repo-only folders and docs. Run from desktop/: node copy-site.js
const fs = require('fs'), path = require('path');
const SRC = path.resolve(__dirname, '..'), DST = path.join(__dirname, 'site');
const SKIP = new Set(['.git', '.github', '.well-known', 'desktop', 'dev', 'blog', 'node_modules', '_headers', 'HANDOVER.md', 'README.md', 'SECURITY.md', '.nojekyll', 'CNAME', 'robots.txt', 'sitemap.xml']);
fs.rmSync(DST, { recursive: true, force: true });
fs.mkdirSync(DST, { recursive: true });
let n = 0;
(function walk(rel) {
  for (const e of fs.readdirSync(path.join(SRC, rel), { withFileTypes: true })) {
    if (!rel && SKIP.has(e.name)) continue;
    if (e.name.startsWith('_g_') || e.name.startsWith('.')) continue;   // no dotfiles (.gitattributes, .nojekyll)
    const r = path.join(rel, e.name);
    if (e.isDirectory()) { fs.mkdirSync(path.join(DST, r), { recursive: true }); walk(r); }
    else if (e.isFile()) { fs.copyFileSync(path.join(SRC, r), path.join(DST, r)); n++; }
  }
})('');
// security headers: the same policy the website uses (_headers, block "/*"), minus HSTS (not HTTP)
const H = {};
let block = '';
for (const l of fs.readFileSync(path.join(SRC, '_headers'), 'utf8').split(/\r?\n/)) {   // Windows checkouts use CRLF
  if (l.startsWith('/')) block = l.trim();
  if (block !== '/*') continue;
  const m = /^\s+([A-Za-z-]+):\s*(.+)$/.exec(l);
  if (m && m[1] !== 'Strict-Transport-Security') H[m[1]] = m[2].trim();
}
for (const k of ['Content-Security-Policy', 'X-Content-Type-Options', 'Referrer-Policy', 'Permissions-Policy']) if (!H[k] || /[\r\n]/.test(H[k])) throw new Error('security header missing or broken: ' + k);
// The app has no analytics: drop the website's analytics hosts from its policy and empty the loader
H['Content-Security-Policy'] = H['Content-Security-Policy'].replace(/ https:\/\/(static\.)?cloudflareinsights\.com/g, '');
if (/https?:\/\//.test(H['Content-Security-Policy'])) throw new Error('app policy allows an outside host');
// app-only pages (side bar, home, settings) live in desktop/shell and are served at /app/
fs.cpSync(path.join(__dirname, 'shell'), path.join(DST, 'app'), { recursive: true });
fs.writeFileSync(path.join(DST, 'assets', 'analytics.js'), '/* no analytics in the app */\n');
fs.writeFileSync(path.join(DST, 'headers.json'), JSON.stringify(H, null, 1));
console.log('site copied:', n, 'files');
