/* Dilia: keeps copies of the site's own tool files, so a PDF tool that is already open still works if the internet drops.
   Network first: a fresh copy is always used when online; the saved copy is used only when the network fails.
   Only files under assets/ on this site, and the page of Dilia Scan, so the scanner opens without a connection. It never sees, stores or sends the visitor's files. */
'use strict';
const CACHE = 'dilia-assets-v1';
const ASSETS = new URL('assets/', self.location.href).href, SCAN = new URL('scan-to-pdf/', self.location.href).href;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k.startsWith('dilia-assets-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
const keep = async (req, res) => { if (res.status === 200) { try { await (await caches.open(CACHE)).put(req, res); } catch (e) { /* storage full or blocked */ } } };
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method === 'GET' && r.mode === 'navigate' && r.url.split(/[?#]/)[0] === SCAN) {
    e.respondWith(fetch(r).then(res => { if (!res.redirected) e.waitUntil(keep(SCAN, res.clone())); return res; }).catch(async err => { const hit = await (await caches.open(CACHE)).match(SCAN); if (hit) return hit; throw err; })); return;
  }
  if (r.method !== 'GET' || !r.url.startsWith(ASSETS) || r.headers.has('range')) return;   // everything else goes straight to the network
  e.respondWith(fetch(r).then(res => { e.waitUntil(keep(r, res.clone())); return res; })
    .catch(async err => { const hit = await (await caches.open(CACHE)).match(r, { ignoreSearch: true }); if (hit) return hit; throw err; }));
});
/* a tool page names the files it loads only when a file is added, so they are saved while the connection is there */
self.addEventListener('message', e => {
  const urls = e.data && e.data.keep;
  if (!Array.isArray(urls)) return;
  e.waitUntil(Promise.all(urls.filter(u => typeof u === 'string' && (u.startsWith(ASSETS) || u === SCAN)).map(u => fetch(u).then(res => keep(u, res)).catch(() => {}))));
});
