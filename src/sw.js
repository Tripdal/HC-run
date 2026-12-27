// Offline support. The build fills in the version and the file list.
const VERSION = 'cart-__VERSION__', PHOTO = 'cart-photo', FILES = __FILES__;
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const c = await caches.open(VERSION), queue = [...FILES], one = async () => { for (let f; (f = queue.shift()); ) { const old = f.startsWith('assets/') ? await caches.match(new URL(f, registration.scope).href) : null; if (old) { await c.put(new URL(f, registration.scope).href, old); continue; } const r = await fetch(new URL(f, registration.scope).href); if (!r.ok) throw new Error(f); await c.put(new URL(f, registration.scope).href, r); } };
  await Promise.all([one(), one(), one(), one()]); await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('cart-') && k !== VERSION && k !== PHOTO) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.startsWith('/api/')) { if (u.pathname.startsWith('/api/avatars')) e.respondWith(photo(e.request)); return; }
  e.respondWith((async () => { const c = await caches.open(VERSION), page = e.request.mode === 'navigate'; if (page) { try { return await fetch(e.request, { signal: AbortSignal.timeout(4000) }); } catch { return (await c.match(new URL('index.html', registration.scope).href)) ?? Response.error(); } } const hit = await c.match(e.request, { ignoreSearch: true }); if (hit) return hit; const r = await fetch(e.request); if (r.ok && /\/avatars\/.*\.glb$/.test(u.pathname)) await c.put(e.request, r.clone()); return r; })());
});
// Photo avatars: always ask the server first, so a deleted person also disappears from this device.
async function photo(req) { const c = await caches.open(PHOTO); try { const r = await fetch(req); if (r.ok) await c.put(req, r.clone()); else if (r.status === 404) await c.delete(req); if (r.ok && /\/api\/avatars\/?$/.test(new URL(req.url).pathname)) { const ids = (await r.clone().json()).map((a) => `/api/avatars/${a.id}.`); for (const k of await c.keys()) { const p = new URL(k.url).pathname; if (/\/api\/avatars\/./.test(p) && !ids.some((i) => p.startsWith(i))) await c.delete(k); } } return r; } catch { return (await c.match(req)) ?? Response.error(); } }
