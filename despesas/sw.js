/* Sempre tenta a versão do site; a cópia guardada só entra sem internet. */
const C = 'ec-app';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('versao.txt')) return;
  e.respondWith((async () => { const c = await caches.open(C); try { const r = await fetch(e.request, { cache:'no-cache' }); if (r.ok) c.put(e.request, r.clone()); return r; } catch (x) { return (await c.match(e.request, { ignoreSearch:true })) || Response.error(); } })());
});
