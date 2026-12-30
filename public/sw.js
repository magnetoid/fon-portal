/* Keeps the Show day screen and its files on this device, so the last released timetable opens without a network.
   It touches nothing else: other pages and all data requests go to the network as before. */
const CACHE = "fon-show-day-v1";
const PAGE = "/show-day";
const FILES = /\/_next\/static\/[^"'\\\s)<>]+/g;
const NO_NETWORK = `<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>No network</title><body style="margin:0;padding:32px 20px;font:16px/1.5 system-ui,sans-serif;color:#111"><h1 style="font-size:26px;margin:0 0 10px">No network</h1><p>This page needs a network. The show day screen is kept on this device.</p><p><a href="${PAGE}" style="color:#ac255e;font-weight:700">Open Show day</a></p></body></html>`;

async function keep() {
  const cache = await caches.open(CACHE);
  const page = await fetch(PAGE, { cache: "no-store", credentials: "same-origin" });
  // Signed out, the portal answers with the sign-in page. That must never replace the kept copy.
  if (!page.ok || page.redirected) throw new Error("The page did not load.");
  const html = await page.text();
  const files = [...new Set(html.match(FILES) ?? [])];
  const got = await Promise.all(files.map(async (file) => {
    if (await cache.match(file)) return true;
    const r = await fetch(file);
    if (r.ok) await cache.put(file, r);
    return r.ok;
  }));
  if (got.includes(false)) throw new Error("A file did not load.");
  // Files of an older version of the portal are not needed any more.
  for (const old of await cache.keys()) {
    const path = new URL(old.url).pathname;
    if (path !== PAGE && !files.includes(path)) await cache.delete(old);
  }
  const headers = new Headers(page.headers);
  headers.set("x-saved-at", new Date().toISOString());
  // The page goes in last, so a copy is either whole or the earlier one.
  await cache.put(PAGE, new Response(html, { status: 200, headers }));
}

self.addEventListener("install", (event) => event.waitUntil(keep().catch(() => {}).then(() => self.skipWaiting())));
self.addEventListener("activate", (event) => event.waitUntil(
  caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("fon-show-day-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()),
));
self.addEventListener("message", (event) => {
  if (event.data !== "keep") return;
  event.waitUntil(keep().then(() => true, () => false).then((kept) => event.source?.postMessage({ kept })));
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(caches.open(CACHE).then((c) => c.match(url.pathname)).then((hit) => hit ?? fetch(request)));
  } else if (request.mode === "navigate" && !url.pathname.startsWith("/website")) {
    event.respondWith(fetch(request).catch(async () => {
      const kept = url.pathname === PAGE ? await (await caches.open(CACHE)).match(PAGE) : undefined;
      return kept ?? new Response(NO_NETWORK, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
    }));
  }
});
