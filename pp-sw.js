// Offline copy of the Plans and packages page only. Other pages on this site are left alone.
const CACHE = "pp-v4";
const JSPDF = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(["./", "./index.html"]).then(() => c.add(JSPDF).catch(() => {}))));
  self.skipWaiting();
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("pp-") && k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url), scope = new URL(self.registration.scope);
  const page = u.origin === scope.origin && (u.pathname === scope.pathname || u.pathname === scope.pathname + "index.html");
  if (e.request.method !== "GET" || !(page || u.href === JSPDF)) return;
  // page: newest from the network, saved copy when offline; PDF maker: saved copy first
  if (page) e.respondWith(fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put("./index.html", cp)); } return r; }).catch(() => caches.match("./index.html")));
  else e.respondWith(caches.match(JSPDF).then(r => r || fetch(e.request).then(n => { const cp = n.clone(); caches.open(CACHE).then(c => c.put(JSPDF, cp)); return n; })));
});
