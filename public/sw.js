// Service worker for Gasolinha PWA
// Strategy:
//   - App shell precache (offline fallback + critical icons)
//   - Stale-while-revalidate for static assets and Google Fonts
//   - Network-first for navigation requests. App pages on the allowlist
//     (/dashboard, /vehicles/...) are stored in PAGES_CACHE and served from it
//     when the network fails or takes longer than NAV_NETWORK_TIMEOUT_MS (weak
//     signal); a late network response still refreshes the cache. Anything
//     else (or an allowlisted page never stored) waits for the network and
//     falls back to /offline
//   - WARM_ROUTES message: the page asks for app routes never visited to be
//     stored ahead of time (HTML + the /_next/static assets it references), so
//     the installed app opens them cold with no signal
//   - Pass-through (no caching) for Supabase, RSC requests and any non-GET
//
// No per-deploy versioning on purpose: /_next/static chunk URLs are
// content-hashed, so old chunks kept in RUNTIME_CACHE are what lets an HTML
// stored before a deploy still open offline. Online, network-first and
// re-warming refresh both.

const CACHE_VERSION = "v2";
const STATIC_CACHE = `gasolinha-static-${CACHE_VERSION}`;
const RUNTIME_CACHE = `gasolinha-runtime-${CACHE_VERSION}`;
const PAGES_CACHE = `gasolinha-pages-${CACHE_VERSION}`;

const PRECACHE_URLS = [
  "/offline",
  "/icons/icon-192x192.png",
  "/icons/icon-96x96.png",
];

// Limite de URLs por mensagem WARM_ROUTES: a página não é confiável a ponto de
// mandar o SW baixar uma lista sem fim.
const MAX_WARM_URLS = 300;

// Exatamente a regex medida no spike (docs/superpowers/specs/...-design.md):
// o `\` excluído evita capturar a barra final dos caminhos escapados dentro do
// payload `self.__next_f`.
const STATIC_ASSET_IN_HTML = /\/_next\/static\/[^"'\s\\)]+/g;

// Incrementado a cada CLEAR_PAGES: um aquecimento que começou antes do logout
// não grava, depois da limpeza, o HTML renderizado com a sessão antiga.
let pagesGeneration = 0;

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

// Única porta de entrada do cache de páginas: só rotas do app que funcionam
// offline. /login, /offline, /account, /assinatura, a landing e /api ficam de fora.
function isOfflinePage(url) {
  if (url.origin !== self.location.origin) return false;
  return url.pathname === "/dashboard" || url.pathname.startsWith("/vehicles/");
}

// Chave do cache de páginas: origem + caminho, sem query. Só grava quem não
// tem query (ver canStorePage), então a chave é sempre a URL exata do HTML
// guardado; no fallback, qualquer variação com query cai na página base.
function pageKey(url) {
  return url.origin + url.pathname;
}

function canStorePage(url) {
  return isOfflinePage(url) && url.search === "";
}

// Resposta redirecionada é outra página (rota protegida sem sessão volta como
// o HTML do /login com ok: true): nunca guardar.
function isStorableResponse(response) {
  return Boolean(response && response.ok && !response.redirected);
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

// Página guardada para a URL (qualquer query cai na página base), ou undefined.
async function cachedPage(url) {
  if (!isOfflinePage(url)) return undefined;
  try {
    const pages = await caches.open(PAGES_CACHE);
    return (await pages.match(pageKey(url), { ignoreSearch: true })) || undefined;
  } catch {
    return undefined; // cache indisponível
  }
}

async function offlineFallback(url) {
  const cached = await cachedPage(url);
  if (cached) return cached;
  const cache = await caches.open(STATIC_CACHE);
  const fallback = await cache.match("/offline");
  return fallback || Response.error();
}

// Sinal fraco: a requisição fica pendurada sem nunca falhar. Com uma página
// guardada para a URL, a rede tem este prazo antes de o cache responder.
const NAV_NETWORK_TIMEOUT_MS = 4000;

function navigationHandler(event) {
  const { request } = event;
  const url = new URL(request.url);

  // A rede sai primeiro e grava a página quando responde — mesmo que o cache já
  // tenha respondido por ela; o waitUntil mantém o SW vivo até lá.
  const network = fetch(request).then((response) => {
    if (canStorePage(url) && isStorableResponse(response)) {
      const copy = response.clone();
      return caches
        .open(PAGES_CACHE)
        .then((cache) => cache.put(pageKey(url), copy))
        .catch(() => {})
        .then(() => response);
    }
    return response;
  });
  event.waitUntil(network.catch(() => {}));

  return cachedPage(url).then((cached) => {
    // Sem página guardada: espera a rede, e /offline se ela falhar.
    if (!cached) return network.catch(() => offlineFallback(url));
    // Com página guardada: rede primeiro, até o prazo; falha ou prazo, cache.
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(cached), NAV_NETWORK_TIMEOUT_MS);
      network.then(
        (response) => {
          clearTimeout(timer);
          resolve(response);
        },
        () => {
          clearTimeout(timer);
          resolve(cached);
        }
      );
    });
  });
}

async function cacheReferencedAssets(html) {
  const paths = [...new Set(html.match(STATIC_ASSET_IN_HTML) || [])];
  const runtime = await caches.open(RUNTIME_CACHE);
  await Promise.all(
    paths.map((path) =>
      runtime
        .match(path)
        .then((hit) => hit || runtime.add(path))
        .catch(() => {})
    )
  );
}

async function warmRoute(url, generation) {
  const response = await fetch(url.href, { credentials: "same-origin" });
  if (!isStorableResponse(response)) return;
  const html = await response.clone().text();
  if (generation !== pagesGeneration) return;
  const pages = await caches.open(PAGES_CACHE);
  await pages.put(pageKey(url), response);
  await cacheReferencedAssets(html);
}

// Nunca confia na lista da página: só mesma origem, só allowlist, sem query.
function parseWarmUrls(urls) {
  if (!Array.isArray(urls)) return [];
  const accepted = new Map();
  for (const raw of urls.slice(0, MAX_WARM_URLS)) {
    if (typeof raw !== "string") continue;
    let url;
    try {
      url = new URL(raw, self.location.origin);
    } catch {
      continue;
    }
    if (!canStorePage(url) || url.hash !== "") continue;
    accepted.set(pageKey(url), url);
  }
  return [...accepted.values()];
}

async function warmRoutes(urls) {
  const generation = pagesGeneration;
  // Em sequência: rotas do mesmo app dividem chunks, e o match-antes-do-add
  // evita baixar de novo o que a rota anterior já guardou.
  for (const url of urls) {
    try {
      await warmRoute(url, generation);
    } catch {
      // uma rota que falha não impede as outras
    }
  }
}

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "WARM_ROUTES") {
    const urls = parseWarmUrls(data.urls);
    if (urls.length > 0) event.waitUntil(warmRoutes(urls));
    return;
  }

  if (data.type === "CLEAR_PAGES") {
    pagesGeneration += 1;
    event.waitUntil(caches.delete(PAGES_CACHE).catch(() => {}));
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (isSupabaseRequest(url)) return;

  if (request.mode === "navigate") {
    event.respondWith(navigationHandler(event));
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
