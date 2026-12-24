/** Filled in at build time, see vite.config.ts */
declare const __BUILD__: { version: string; files: string[] };

const worker = self as unknown as ServiceWorkerGlobalScope;
const { version, files } = __BUILD__;
const CACHE_PREFIX = "metronome-";
const CACHE = CACHE_PREFIX + version;
const NETWORK_TIMEOUT_MS = 3000;

// Save a complete copy of this build for offline use
worker.addEventListener("install", (event) => {
  const requests = files.map((file) => new Request(file, { cache: "reload" }));
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(requests))
      .then(() => worker.skipWaiting()),
  );
});

worker.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      ),
  );
});

worker.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  event.respondWith(
    request.mode === "navigate" ? latestPage(request) : asset(request),
  );
});

/** The page always comes from the server if possible, else the offline copy. */
async function latestPage(request: Request): Promise<Response> {
  try {
    const response = await fetch(request, {
      // Revalidate, as GitHub Pages lets browsers reuse the page for 10 minutes
      cache: "no-cache",
      signal: AbortSignal.timeout(NETWORK_TIMEOUT_MS),
    });
    if (response.ok) return response;
  } catch {
    // Offline or too slow
  }
  return (await saved("./")) ?? fetch(request);
}

/** Scripts and styles have a content hash in their name, so are never stale. */
async function asset(request: Request): Promise<Response> {
  return (await saved(request)) ?? fetch(request);
}

function saved(request: RequestInfo): Promise<Response | undefined> {
  // Unlike caches.open(), this doesn't recreate a cache that was cleaned up
  return caches.match(request, { cacheName: CACHE });
}
