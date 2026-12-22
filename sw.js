/* Aby hra šla nainstalovat jako aplikace a běžela i bez internetu.
   Vždy se nejdřív zkusí internet (nová verze hry), když není, vezme se uložená kopie. Cizí servery (Firebase, Google) se neukládají. */
const CACHE = "hokejbal-v1";
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(["sezona_3d.html", "manifest.json", "ikona192.png", "ikona512.png"]).catch(() => { }))); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
    const r = e.request, u = new URL(r.url);
    if (r.method !== "GET" || u.origin !== location.origin) return;
    e.respondWith(fetch(r).then(res => {
        if (res.ok && res.type === "basic") { const kopie = res.clone(); caches.open(CACHE).then(c => c.put(r, kopie)).catch(() => { }); }
        return res;
    }).catch(() => caches.match(r, { ignoreSearch: true }).then(m => m || (r.mode === "navigate" ? caches.match("sezona_3d.html") : Response.error()))));
});
