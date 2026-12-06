import { JSDOM } from "jsdom";
import { htmlFragmentToMarkdown } from "./extractArticleContent";
import type { HttpFetchFn } from "./httpFetch";

export interface KottkeComment {
  id: string;
  author: string;
  via?: string;
  viaUrl?: string;
  publishedAt?: string;
  isReply: boolean;
  bodyMarkdown: string;
}

interface CacheEntry {
  comments: KottkeComment[];
  expiresAt: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 50;
const FETCH_TIMEOUT_MS = 5000;

const globalForComments = globalThis as typeof globalThis & {
  __daybreakKottkeCommentsCache?: Map<string, CacheEntry>;
};

function getCache(): Map<string, CacheEntry> {
  if (!globalForComments.__daybreakKottkeCommentsCache) {
    globalForComments.__daybreakKottkeCommentsCache = new Map();
  }
  return globalForComments.__daybreakKottkeCommentsCache;
}

export function clearKottkeCommentsCache(): void {
  globalForComments.__daybreakKottkeCommentsCache?.clear();
}

export function isKottkeArticleUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      (parsed.hostname === "kottke.org" || parsed.hostname === "www.kottke.org")
    );
  } catch {
    return false;
  }
}

function sanitizeHttpUrl(rawHref: string | null, baseUrl: string): string | undefined {
  if (!rawHref) return undefined;
  try {
    const resolved = new URL(rawHref, baseUrl);
    if (resolved.protocol === "http:" || resolved.protocol === "https:") {
      return resolved.href;
    }
  } catch {
    // Ignore malformed via links in comment metadata.
  }
  return undefined;
}

export function parseKottkeComments(html: string, postUrl: string): KottkeComment[] {
  const dom = new JSDOM(html, { url: postUrl });
  const doc = dom.window.document;
  const elements = Array.from(doc.querySelectorAll(".comment-contain"));
  const comments: KottkeComment[] = [];

  for (let index = 0; index < elements.length; index++) {
    const el = elements[index];
    const textEl = el.querySelector(".comment-text");
    if (!textEl) continue;

    const { contentMarkdown } = htmlFragmentToMarkdown(textEl.innerHTML, postUrl);
    const trimmedBody = contentMarkdown.trim();
    if (!trimmedBody) continue;

    const author =
      el.querySelector(".comment-head .comment-author")?.textContent?.trim() || "Reader";
    const repostLink = el.querySelector<HTMLAnchorElement>(".comment-head a.ch-repost-link");
    const viaNodeText = el.querySelector(".comment-head .ch-via")?.textContent?.trim();
    const via = repostLink?.textContent?.trim() || viaNodeText || undefined;
    const viaUrl = sanitizeHttpUrl(repostLink?.getAttribute("href") ?? null, postUrl);
    const publishedAt =
      el.querySelector(".comment-head time")?.getAttribute("datetime")?.trim() || undefined;
    const id =
      el.getAttribute("data-comment-id")?.trim() ||
      el.getAttribute("id")?.trim() ||
      `comment-${index}`;

    comments.push({
      id,
      author,
      via,
      viaUrl,
      publishedAt,
      isReply: el.classList.contains("reply-contain"),
      bodyMarkdown: trimmedBody,
    });
  }

  return comments;
}

async function fetchHtmlWithTimeout(postUrl: string): Promise<{ html: string; httpStatus: number }> {
  const response = await fetch(postUrl, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      Accept: "text/html,application/xhtml+xml",
      "User-Agent": "DaybreakReader/1.0",
    },
  });
  const html = response.ok ? await response.text() : "";
  return { html, httpStatus: response.status };
}

export async function fetchKottkeComments(
  postUrl: string,
  deps?: { httpFetch?: HttpFetchFn }
): Promise<KottkeComment[]> {
  if (!isKottkeArticleUrl(postUrl)) {
    return [];
  }

  const now = Date.now();
  const cache = getCache();
  const cached = cache.get(postUrl);
  if (cached && cached.expiresAt > now) {
    // Touch LRU order.
    cache.delete(postUrl);
    cache.set(postUrl, cached);
    return cached.comments;
  }
  if (cached) {
    cache.delete(postUrl);
  }

  try {
    const res = deps?.httpFetch
      ? await deps.httpFetch(postUrl)
      : await fetchHtmlWithTimeout(postUrl);

    if (res.httpStatus < 200 || res.httpStatus >= 300 || !res.html) {
      return [];
    }

    const comments = parseKottkeComments(res.html, postUrl);
    if (cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) {
        cache.delete(oldestKey);
      }
    }
    cache.set(postUrl, { comments, expiresAt: Date.now() + CACHE_TTL_MS });
    return comments;
  } catch {
    return [];
  }
}
