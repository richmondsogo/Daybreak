const CACHE_VERSION = "v1";
const SAVED_CACHE = `daybreak-saved-${CACHE_VERSION}`;
const PAGES_CACHE = `daybreak-pages-${CACHE_VERSION}`;
const RSC_CACHE = `daybreak-rsc-${CACHE_VERSION}`;
const STATIC_CACHE = `daybreak-static-${CACHE_VERSION}`;
const IMAGES_CACHE = `daybreak-images-${CACHE_VERSION}`;

const ACTIVE_CACHES = new Set([
  SAVED_CACHE,
  PAGES_CACHE,
  RSC_CACHE,
  STATIC_CACHE,
  IMAGES_CACHE,
]);

const MAX_CACHED_ARTICLES = 60;
const MAX_CACHED_IMAGES = 48;
const MAX_SAVED_ARTICLE_IMAGES = 6;
const SHELL_PRECACHE_URLS = [
  "/",
  "/offline",
  "/manifest.webmanifest",
  "/icon.svg",
];

function isArticlePath(pathname) {
  return /^\/read\/[1-9]\d*$/.test(pathname);
}

function parseArticleId(pathname) {
  const match = /^\/read\/([1-9]\d*)$/.exec(pathname);
  return match ? Number.parseInt(match[1], 10) : null;
}

function normalizedCacheKey(url) {
  return `${url.origin}${url.pathname}`;
}

function extractStaticAssetUrlsFromHtml(html) {
  if (!html || typeof html !== "string") return [];
  const matches = html.match(/\/_next\/static\/[^"'\s<>\\)]+/g);
  if (!matches) return [];
  return Array.from(new Set(matches));
}

function extractArticleImageUrlsFromHtml(html) {
  if (!html || typeof html !== "string") return [];
  const urls = new Set();
  const imgSrcRe = /<img[^>]+src=["'](https:\/\/[^"']+)["']/gi;
  let match = imgSrcRe.exec(html);
  while (match !== null && urls.size < MAX_SAVED_ARTICLE_IMAGES) {
    urls.add(match[1]);
    match = imgSrcRe.exec(html);
  }
  return Array.from(urls);
}

async function pruneCache(cacheName, maxEntries, preserveFn) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  const evictable = preserveFn ? keys.filter((k) => !preserveFn(k)) : keys;
  const excess = evictable.length - maxEntries;
  if (excess <= 0) return;
  for (let i = 0; i < excess; i++) {
    await cache.delete(evictable[i]);
  }
}

async function collectCachedArticleIds() {
  const ids = new Set();
  for (const cacheName of [SAVED_CACHE, PAGES_CACHE, RSC_CACHE]) {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    for (const req of keys) {
      try {
        const id = parseArticleId(new URL(req.url).pathname);
        if (id !== null) ids.add(id);
      } catch {
        // Ignore malformed URLs.
      }
    }
  }
  return Array.from(ids);
}

async function broadcastCachedIds() {
  try {
    const ids = await collectCachedArticleIds();
    const clients = await self.clients.matchAll({ type: "window" });
    for (const client of clients) {
      client.postMessage({ type: "CACHED_ARTICLES_UPDATED", ids });
    }
  } catch {
    // Ignore client messaging errors.
  }
}

function isProtectedPageKey(req) {
  try {
    const { pathname } = new URL(req.url);
    return pathname === "/" || pathname === "/offline";
  } catch {
    return false;
  }
}

function minimalOfflineHtml() {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline · Daybreak</title><style>:root{color-scheme:light dark}body{margin:0;min-height:100dvh;display:grid;place-items:center;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#fff;color:#171717;padding:24px}@media(prefers-color-scheme:dark){body{background:#0a0a0a;color:#fafafa}}main{max-width:420px;text-align:center}p{color:#737373;line-height:1.5}a{color:inherit}</style></head><body><main><h1>You're offline.</h1><p>This article isn't saved on your device yet.</p><p><a href="/">Back to Daybreak</a></p></main></body></html>`,
    {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const pageCache = await caches.open(PAGES_CACHE);
      const staticCache = await caches.open(STATIC_CACHE);
      await Promise.allSettled(
        SHELL_PRECACHE_URLS.map(async (path) => {
          const res = await fetch(path, { credentials: "same-origin" });
          if (!res.ok) return;
          const targetCache =
            path === "/" || path === "/offline" ? pageCache : staticCache;
          await targetCache.put(
            new URL(path, self.location.origin).toString(),
            res.clone()
          );
          if (path === "/" || path === "/offline") {
            const html = await res.text();
            const assetUrls = extractStaticAssetUrlsFromHtml(html);
            if (assetUrls.length > 0) {
              await cacheAssetsList(assetUrls);
            }
          }
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith("daybreak-") && !ACTIVE_CACHES.has(name))
          .map((name) => caches.delete(name))
      );
      await self.clients.claim();
      await broadcastCachedIds();
    })()
  );
});

async function handleStaticAsset(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  if (cached) {
    return cached;
  }
  const response = await fetch(request);
  if (response.ok) {
    await cache.put(request, response.clone());
  }
  return response;
}

async function handleStaleWhileRevalidate(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  const networkPromise = fetch(request)
    .then(async (res) => {
      if (res.ok) {
        await cache.put(request, res.clone());
      }
      return res;
    })
    .catch(() => null);

  if (cached) {
    return cached;
  }
  const fresh = await networkPromise;
  return fresh || Response.error();
}

async function handleRscRequest(request, url) {
  const isPrefetch =
    request.headers.get("Next-Router-Prefetch") === "1" ||
    request.headers.has("Next-Router-Segment-Prefetch");
  const key = normalizedCacheKey(url);
  const cache = await caches.open(RSC_CACHE);

  try {
    const response = await fetch(request);
    if (
      !isPrefetch &&
      response.ok &&
      (url.pathname === "/" || isArticlePath(url.pathname))
    ) {
      await cache.put(key, response.clone());
      await pruneCache(RSC_CACHE, MAX_CACHED_ARTICLES, isProtectedPageKey);
      if (isArticlePath(url.pathname)) {
        void broadcastCachedIds();
      }
    }
    return response;
  } catch {
    const cached = await cache.match(key);
    if (cached) {
      return cached;
    }
    // Let Next.js App Router fall back to hard document navigation,
    // which serves cached full HTML from SAVED_CACHE or PAGES_CACHE.
    return Response.error();
  }
}

async function handleNavigationRequest(request, url) {
  const key = normalizedCacheKey(url);
  const pageCache = await caches.open(PAGES_CACHE);

  try {
    const response = await fetch(request);
    if (
      response.ok &&
      (url.pathname === "/" ||
        url.pathname === "/offline" ||
        isArticlePath(url.pathname))
    ) {
      await pageCache.put(key, response.clone());
      await pruneCache(PAGES_CACHE, MAX_CACHED_ARTICLES, isProtectedPageKey);
      if (isArticlePath(url.pathname)) {
        void broadcastCachedIds();
      }
    }
    return response;
  } catch {
    // Check dedicated non-evicted Saved cache first, then rolling Pages cache.
    const savedCache = await caches.open(SAVED_CACHE);
    const savedMatch = await savedCache.match(key);
    if (savedMatch) {
      return savedMatch;
    }
    const cached = await pageCache.match(key);
    if (cached) {
      return cached;
    }
    const offlineFallback = await pageCache.match(`${url.origin}/offline`);
    if (offlineFallback) {
      return offlineFallback;
    }
    return minimalOfflineHtml();
  }
}

async function handleImageRequest(request) {
  const cache = await caches.open(IMAGES_CACHE);
  const cached = await cache.match(request);
  if (cached) {
    return cached;
  }

  try {
    const response = await fetch(request);
    if (response.ok || response.type === "opaque") {
      await cache.put(request, response.clone());
      await pruneCache(IMAGES_CACHE, MAX_CACHED_IMAGES);
    }
    return response;
  } catch {
    return Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return;
  }

  // Never intercept range-based media streams, API routes, HMR, or analytics.
  if (
    request.headers.has("range") ||
    request.destination === "video" ||
    request.destination === "audio" ||
    url.pathname.startsWith("/_next/webpack-hmr") ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/_vercel/")
  ) {
    return;
  }

  const isSameOrigin = url.origin === self.location.origin;

  if (isSameOrigin && url.pathname.startsWith("/_next/static/")) {
    event.respondWith(handleStaticAsset(request));
    return;
  }

  if (
    isSameOrigin &&
    (url.pathname.startsWith("/icons/") ||
      url.pathname === "/icon.svg" ||
      url.pathname === "/apple-icon.png" ||
      url.pathname === "/manifest.webmanifest")
  ) {
    event.respondWith(handleStaleWhileRevalidate(request));
    return;
  }

  if (isSameOrigin && request.headers.get("RSC") === "1") {
    event.respondWith(handleRscRequest(request, url));
    return;
  }

  if (isSameOrigin && request.mode === "navigate") {
    event.respondWith(handleNavigationRequest(request, url));
    return;
  }

  if (request.destination === "image") {
    event.respondWith(handleImageRequest(request));
  }
});

async function cacheAssetsList(urls) {
  const cache = await caches.open(STATIC_CACHE);
  for (const rawUrl of urls) {
    try {
      const parsed = new URL(rawUrl, self.location.origin);
      if (
        parsed.origin !== self.location.origin ||
        !parsed.pathname.startsWith("/_next/static/")
      ) {
        continue;
      }
      const existing = await cache.match(parsed.toString());
      if (existing) continue;
      const res = await fetch(parsed.toString(), { credentials: "same-origin" });
      if (res.ok) {
        await cache.put(parsed.toString(), res.clone());
      }
    } catch {
      // Skip failing individual assets.
    }
  }
}

async function cacheImageUrls(urls) {
  const imageCache = await caches.open(IMAGES_CACHE);
  for (const rawUrl of urls) {
    try {
      const existing = await imageCache.match(rawUrl);
      if (existing) continue;
      const res = await fetch(rawUrl, { mode: "no-cors", referrerPolicy: "no-referrer" });
      if (res.ok || res.type === "opaque") {
        await imageCache.put(rawUrl, res.clone());
      }
    } catch {
      // Skip images that fail to fetch offline or due to upstream errors.
    }
  }
  await pruneCache(IMAGES_CACHE, MAX_CACHED_IMAGES);
}

async function cacheSavedArticle(rawPath) {
  try {
    const parsed = new URL(rawPath, self.location.origin);
    if (
      parsed.origin !== self.location.origin ||
      !isArticlePath(parsed.pathname)
    ) {
      return;
    }
    const key = normalizedCacheKey(parsed);
    const savedCache = await caches.open(SAVED_CACHE);
    const pageCache = await caches.open(PAGES_CACHE);

    const res = await fetch(key, {
      credentials: "same-origin",
      headers: { Accept: "text/html" },
    });
    if (!res.ok) return;

    await savedCache.put(key, res.clone());
    await pageCache.put(key, res.clone());

    const html = await res.text();
    const assetUrls = extractStaticAssetUrlsFromHtml(html);
    if (assetUrls.length > 0) {
      await cacheAssetsList(assetUrls);
    }

    const imageUrls = extractArticleImageUrlsFromHtml(html);
    if (imageUrls.length > 0) {
      await cacheImageUrls(imageUrls);
    }

    // Ensure the home feed shell is also present so Back works seamlessly offline.
    const homeKey = `${self.location.origin}/`;
    if (!(await pageCache.match(homeKey))) {
      const homeRes = await fetch(homeKey, {
        credentials: "same-origin",
        headers: { Accept: "text/html" },
      });
      if (homeRes.ok) {
        await pageCache.put(homeKey, homeRes.clone());
      }
    }

    await broadcastCachedIds();
  } catch {
    // Offline or transient error; ignore cleanly.
  }
}

async function removeSavedArticle(rawPath) {
  try {
    const parsed = new URL(rawPath, self.location.origin);
    if (
      parsed.origin !== self.location.origin ||
      !isArticlePath(parsed.pathname)
    ) {
      return;
    }
    const savedCache = await caches.open(SAVED_CACHE);
    await savedCache.delete(normalizedCacheKey(parsed));
    await broadcastCachedIds();
  } catch {
    // Ignore cache delete failures.
  }
}

async function cacheArticlesList(urls, force = false) {
  const pageCache = await caches.open(PAGES_CACHE);
  let didAddAny = false;
  let hydratedArticleChunks = false;

  for (const rawPath of urls) {
    try {
      const parsed = new URL(rawPath, self.location.origin);
      if (
        parsed.origin !== self.location.origin ||
        !isArticlePath(parsed.pathname)
      ) {
        continue;
      }
      const key = normalizedCacheKey(parsed);
      if (!force) {
        const existing = await pageCache.match(key);
        if (existing) continue;
      }

      const res = await fetch(key, {
        credentials: "same-origin",
        headers: { Accept: "text/html" },
      });
      if (res.ok) {
        await pageCache.put(key, res.clone());
        didAddAny = true;

        if (!hydratedArticleChunks) {
          hydratedArticleChunks = true;
          const html = await res.text();
          const assetUrls = extractStaticAssetUrlsFromHtml(html);
          if (assetUrls.length > 0) {
            await cacheAssetsList(assetUrls);
          }
        }
      }
    } catch {
      break;
    }
  }

  if (didAddAny) {
    await pruneCache(PAGES_CACHE, MAX_CACHED_ARTICLES, isProtectedPageKey);
    await broadcastCachedIds();
  }
}

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "CACHE_ASSETS" && Array.isArray(data.urls)) {
    event.waitUntil(cacheAssetsList(data.urls));
    return;
  }

  if (data.type === "CACHE_SAVED_ARTICLE" && typeof data.url === "string") {
    event.waitUntil(cacheSavedArticle(data.url));
    return;
  }

  if (data.type === "REMOVE_SAVED_ARTICLE" && typeof data.url === "string") {
    event.waitUntil(removeSavedArticle(data.url));
    return;
  }

  if (data.type === "CACHE_ARTICLES" && Array.isArray(data.urls)) {
    event.waitUntil(cacheArticlesList(data.urls, Boolean(data.force)));
    return;
  }

  if (data.type === "REQUEST_CACHED_IDS") {
    event.waitUntil(broadcastCachedIds());
  }
});
