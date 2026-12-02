/*
 * Offline support for the driver tools only (registered with scope /driver/).
 * - Driver pages: network first, saved copy when offline.
 * - /_next/static files (content-hashed): saved on first use, served from cache.
 * On install it saves the three driver pages and the files they load, so the
 * Inspector opens with no signal. Trip data itself is saved by the page
 * (localStorage), never by this worker. Supabase/Google requests pass through.
 */
const CACHE = "driver-v1";
const BASE = new URL(self.registration.scope).pathname.replace(/driver\/$/, ""); // e.g. "/dc-metro-black-car/"
const PAGES = ["driver/", "driver/inspector/", "driver/earnings/"].map((p) => BASE + p);

async function precache() {
  const cache = await caches.open(CACHE);
  for (const page of PAGES) {
    try {
      const res = await fetch(page, { cache: "no-cache" });
      if (!res.ok) continue;
      await cache.put(page, res.clone());
      const html = await res.text();
      const assets = new Set([...html.matchAll(/["'(]([^"'()\s]*\/_next\/static\/[^"'()\s]+)/g)].map((m) => m[1]));
      await Promise.all(
        [...assets].map((a) =>
          cache.match(a).then((hit) => hit || fetch(a).then((r) => r.ok && cache.put(a, r)).catch(() => {})),
        ),
      );
    } catch {
      /* offline during install: pages are cached as they're visited instead */
    }
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("driver-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.includes("/_next/static/")) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  if (url.pathname.startsWith(BASE + "driver")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && req.mode === "navigate") {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(url.pathname, copy));
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE);
          const hit = (await cache.match(req, { ignoreSearch: true })) || (await cache.match(url.pathname));
          if (hit) return hit;
          if (req.mode === "navigate") {
            const page = url.pathname.endsWith("/") ? url.pathname : url.pathname + "/";
            const fallback = (await cache.match(page)) || (await cache.match(BASE + "driver/inspector/"));
            if (fallback) return fallback;
          }
          return Response.error();
        }),
    );
  }
});
