/* Cloudflare Web Analytics, loaded only by the pages listed in dev/analytics.py. It runs on the live site only,
   and not when the address carries a shared state (#...) or a search (?q=). The token is a public site ID. */
(() => {
  if (location.hostname !== 'getdilia.com' || location.hash || /[?&]q=/.test(location.search)) return;
  const s = document.createElement('script');
  s.type = 'module';
  s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  // The line below holds the public site ID, visible in every page that loads it: not a secret.
  s.setAttribute('data-cf-beacon', JSON.stringify({ token: '077653ffec3945e9a28534d846e5fa1f', spa: false }));   // pragma: allowlist secret
  document.head.append(s);
})();
