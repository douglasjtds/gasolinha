// Service worker for Gasolinha PWA
// Strategy:
//   - App shell precache (offline fallback + critical icons)
//   - Stale-while-revalidate for static assets and Google Fonts
//   - Network-first for navigation requests, falling back to /offline
//   - Pass-through (no caching) for Supabase and any non-GET request

const CACHE_VERSION = "v1";
const STATIC_CACHE = `gasolinha-static-${CACHE_VERSION}`;
const RUNTIME_CACHE = `gasolinha-runtime-${CACHE_VERSION}`;

const PRECACHE_URLS = [
  "/offline",
  "/icons/icon-192x192.png",
  "/icons/icon-96x96.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith("gasolinha-") && !key.endsWith(CACHE_VERSION)
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isSupabaseRequest(url) {
  return url.host.endsWith("supabase.co") || url.pathname.startsWith("/auth/");
}

function isStaticAsset(url) {
  if (url.pathname.startsWith("/_next/static/")) return true;
  if (url.pathname.startsWith("/icons/")) return true;
  return /\.(?:png|svg|jpg|jpeg|webp|ico)$/i.test(url.pathname);
}

function isGoogleFonts(url) {
  return (
    url.host === "fonts.gstatic.com" || url.host === "fonts.googleapis.com"
  );
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(request);
  const networkPromise = fetch(request)
    .then((response) => {
      if (response && response.ok) {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => cached);
  return cached || networkPromise;
}

async function navigationHandler(request) {
  try {
    return await fetch(request);
  } catch {
    const cache = await caches.open(STATIC_CACHE);
    const fallback = await cache.match("/offline");
    return fallback || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (isSupabaseRequest(url)) return;

  if (request.mode === "navigate") {
    event.respondWith(navigationHandler(request));
    return;
  }

  if (url.origin === self.location.origin && isStaticAsset(url)) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  if (isGoogleFonts(url)) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }
});
