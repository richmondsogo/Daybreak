import type { NetworkInformationLike } from "./prefetchStrategy";
import { articlePath, parseArticleIdFromPath } from "./routes";

export const OFFLINE_CACHE_VERSION = "v1";
export const OFFLINE_SAVED_CACHE = `daybreak-saved-${OFFLINE_CACHE_VERSION}`;
export const OFFLINE_PAGES_CACHE = `daybreak-pages-${OFFLINE_CACHE_VERSION}`;
export const OFFLINE_RSC_CACHE = `daybreak-rsc-${OFFLINE_CACHE_VERSION}`;
export const OFFLINE_STATIC_CACHE = `daybreak-static-${OFFLINE_CACHE_VERSION}`;
export const OFFLINE_IMAGES_CACHE = `daybreak-images-${OFFLINE_CACHE_VERSION}`;

export const DEFAULT_OFFLINE_WARM_COUNT = 12;
export const SLOW_LINK_OFFLINE_WARM_COUNT = 4;
export const MAX_OFFLINE_SAVED_WARM = 24;

export function buildOfflineWarmUrls({
  articleIds,
  savedArticleIds,
  connection,
  maxRecent = DEFAULT_OFFLINE_WARM_COUNT,
}: {
  articleIds: readonly number[];
  savedArticleIds: ReadonlySet<number>;
  connection?: NetworkInformationLike | null;
  maxRecent?: number;
}): string[] {
  if (connection?.saveData) {
    return [];
  }

  const effectiveType = connection?.effectiveType?.toLowerCase();
  if (effectiveType === "slow-2g" || effectiveType === "2g") {
    return [];
  }

  const recentBudget =
    effectiveType === "3g"
      ? Math.min(maxRecent, SLOW_LINK_OFFLINE_WARM_COUNT)
      : maxRecent;

  const seen = new Set<number>();
  const urls: string[] = [];

  // Saved articles always come first so anything the user bookmarked is ready offline.
  let savedCount = 0;
  for (const id of savedArticleIds) {
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    urls.push(articlePath(id));
    savedCount++;
    if (savedCount >= MAX_OFFLINE_SAVED_WARM) break;
  }

  // Fill remaining offline pack slots with the latest articles in the feed.
  let recentCount = 0;
  for (const id of articleIds) {
    if (recentCount >= recentBudget) break;
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    urls.push(articlePath(id));
    recentCount++;
  }

  return urls;
}

export function extractCachedArticleIdsFromUrls(
  urls: readonly string[]
): number[] {
  const ids = new Set<number>();
  for (const rawUrl of urls) {
    try {
      const pathname = rawUrl.startsWith("/")
        ? rawUrl.split(/[?#]/)[0]
        : new URL(rawUrl).pathname;
      const id = parseArticleIdFromPath(pathname);
      if (id !== null) {
        ids.add(id);
      }
    } catch {
      // Ignore malformed cache keys.
    }
  }
  return Array.from(ids);
}

/**
 * Collects currently loaded same-origin Next.js static assets (JS, CSS, fonts)
 * so first-visit service worker activation caches the active app shell immediately.
 */
export function collectCurrentPageAssetUrls(
  doc: Document | undefined = typeof document !== "undefined"
    ? document
    : undefined,
  origin: string | undefined = typeof window !== "undefined"
    ? window.location.origin
    : undefined,
  perf: Pick<Performance, "getEntriesByType"> | undefined = typeof performance !==
  "undefined"
    ? performance
    : undefined
): string[] {
  if (!doc || !origin) return [];
  const assets = new Set<string>();

  const addIfStatic = (rawUrl: string | null | undefined) => {
    if (!rawUrl) return;
    try {
      const parsed = new URL(rawUrl, origin);
      if (
        parsed.origin === origin &&
        parsed.pathname.startsWith("/_next/static/")
      ) {
        assets.add(parsed.pathname + parsed.search);
      }
    } catch {
      // Ignore invalid URLs.
    }
  };

  doc
    .querySelectorAll<HTMLScriptElement>("script[src]")
    .forEach((el) => addIfStatic(el.src));
  doc
    .querySelectorAll<HTMLLinkElement>(
      'link[rel="stylesheet"][href], link[rel="preload"][href]'
    )
    .forEach((el) => addIfStatic(el.href));

  if (perf && typeof perf.getEntriesByType === "function") {
    try {
      const entries = perf.getEntriesByType("resource");
      for (const entry of entries) {
        addIfStatic(entry.name);
      }
    } catch {
      // Ignore Performance API restrictions.
    }
  }

  return Array.from(assets);
}

export async function readCachedArticleIdsFromBrowserCaches(): Promise<
  Set<number>
> {
  if (typeof window === "undefined" || !("caches" in window)) {
    return new Set();
  }

  try {
    const urls: string[] = [];
    for (const cacheName of [
      OFFLINE_SAVED_CACHE,
      OFFLINE_PAGES_CACHE,
      OFFLINE_RSC_CACHE,
    ]) {
      const hasCache = await window.caches.has(cacheName);
      if (!hasCache) continue;
      const cache = await window.caches.open(cacheName);
      const keys = await cache.keys();
      for (const req of keys) {
        urls.push(req.url);
      }
    }
    return new Set(extractCachedArticleIdsFromUrls(urls));
  } catch {
    return new Set();
  }
}
