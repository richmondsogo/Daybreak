import type { ReaderArticle } from "./articles";

const MAX_ENTRIES = 50;
const TTL_MS = 5 * 60 * 1000;

interface CacheEntry {
  article: ReaderArticle;
  expiresAt: number;
}

declare global {
  var __daybreakArticleCache: Map<number, CacheEntry> | undefined;
}

function getStore(): Map<number, CacheEntry> {
  if (!globalThis.__daybreakArticleCache) {
    globalThis.__daybreakArticleCache = new Map();
  }
  return globalThis.__daybreakArticleCache;
}

export function getCachedArticle(
  id: number,
  now = Date.now()
): ReaderArticle | undefined {
  const store = getStore();
  const entry = store.get(id);
  if (!entry) {
    return undefined;
  }

  if (entry.expiresAt <= now) {
    store.delete(id);
    return undefined;
  }

  // Refresh insertion order for LRU eviction.
  store.delete(id);
  store.set(id, entry);
  return entry.article;
}

export function setCachedArticle(
  id: number,
  article: ReaderArticle,
  now = Date.now()
): void {
  const store = getStore();
  if (store.has(id)) {
    store.delete(id);
  } else if (store.size >= MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey !== undefined) {
      store.delete(oldestKey);
    }
  }

  store.set(id, {
    article,
    expiresAt: now + TTL_MS,
  });
}

export function markCachedArticleRead(id: number): void {
  const store = getStore();
  const entry = store.get(id);
  if (entry && !entry.article.isRead) {
    entry.article = { ...entry.article, isRead: true };
  }
}

export function clearArticleCache(): void {
  getStore().clear();
}
