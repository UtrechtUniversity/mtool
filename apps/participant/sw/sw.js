// Service worker of the offline app. scripts/build-sw.mjs prepends VERSION and PRECACHE (the app
// shell of the build) and writes the result to build/client/sw.js.
/* global VERSION, PRECACHE */

const SHELL = `mtool-shell-${VERSION}`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      // index.html has no Cache-Control, so the browser's cache may still hold the one of the previous
      // deploy; "no-cache" asks the server whether it changed.
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: "no-cache" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("mtool-shell-") && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (request.mode === "navigate") {
    event.respondWith(page(request));
  } else if (url.origin !== self.location.origin || url.pathname.startsWith("/api/files/") || !url.pathname.startsWith("/api/")) {
    event.respondWith(cached(request, event.clientId));
  }
  // Other API requests always go to the network: the offline app keeps its data in IndexedDB.
});

// Pages come from the network while it answers within a few seconds, otherwise from the app
// shell; the client-side router then shows the page or a message that it is not available offline.
// Asked with "no-cache", so the first load after a deploy gets the new page and its new files (#191).
async function page(request) {
  const shell = () => caches.match("/index.html", { cacheName: SHELL });
  try {
    const response = await Promise.race([fetch(request, { cache: "no-cache" }), new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 4000))]);
    if (response.ok || response.status === 404) return response;
    return (await shell()) ?? response;
  } catch {
    return (await shell()) ?? Response.error();
  }
}

// Files of the app and downloaded study media come from the cache, the rest from the network.
async function cached(request, clientId) {
  const shell = await caches.match(request.url, { cacheName: SHELL, ignoreVary: true });
  const match = shell ?? (await caches.match(request.url, { ignoreVary: true }));
  if (!match) return fetch(request);
  if (!shell && (await isOnlineStudyMedia(request, clientId))) {
    const response = await Promise.race([fetch(request).catch(() => null), new Promise((resolve) => setTimeout(resolve, 4000, null))]);
    if (response?.ok) return response;
  }
  return request.headers.has("range") ? ranged(request, match) : match;
}

// Default media are replaced under the same name, so a study opened with its online link asks the
// server for them first; the copy of a download may be old (#446).
async function isOnlineStudyMedia(request, clientId) {
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith("/participant/")) return false;
  const client = await self.clients.get(clientId);
  return client !== undefined && !new URL(client.url).pathname.startsWith("/offline");
}

// Video and audio ask for byte ranges; Safari only plays media that answers them with 206.
async function ranged(request, response) {
  const blob = await response.blob();
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (!m || (m[1] === "" && m[2] === "")) return new Response(blob, { status: 200, headers: response.headers });
  const size = blob.size;
  let start = m[1] === "" ? size - Number(m[2]) : Number(m[1]);
  let end = m[1] === "" || m[2] === "" ? size - 1 : Number(m[2]);
  start = Math.max(0, start);
  end = Math.min(size - 1, end);
  if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  const headers = new Headers(response.headers);
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(blob.slice(start, end + 1), { status: 206, statusText: "Partial Content", headers });
}
