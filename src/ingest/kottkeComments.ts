import * as cheerio from "cheerio";
import TurndownService from "turndown";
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

const commentTurndown = createCommentTurndownService();

function createCommentTurndownService(): TurndownService {
  const service = new TurndownService({
    headingStyle: "atx",
    codeBlockStyle: "fenced",
    bulletListMarker: "-",
  });

  service.addRule("preserveSupSub", {
    filter: (node) => node.nodeName === "SUP" || node.nodeName === "SUB",
    replacement: (content, node) => {
      const tag = node.nodeName.toLowerCase();
      return content.trim() ? `<${tag}>${content}</${tag}>` : "";
    },
  });

  return service;
}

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

function sanitizeHttpUrl(rawHref: string | undefined | null, baseUrl: string): string | undefined {
  if (!rawHref) return undefined;
  try {
    const resolved = new URL(rawHref.trim(), baseUrl);
    if (resolved.protocol === "http:" || resolved.protocol === "https:") {
      return resolved.href;
    }
  } catch {
    // Ignore malformed links inside comment HTML.
  }
  return undefined;
}

export function parseKottkeComments(html: string, postUrl: string): KottkeComment[] {
  const $ = cheerio.load(html);
  const elements = $(".comment-contain").toArray();
  const comments: KottkeComment[] = [];

  for (let index = 0; index < elements.length; index++) {
    const $el = $(elements[index]);
    const $textEl = $el.find(".comment-text").first();
    if ($textEl.length === 0) continue;

    $textEl.find("script, style, iframe").remove();

    for (const anchor of $textEl.find("a[href]").toArray()) {
      const $anchor = $(anchor);
      const resolvedHref = sanitizeHttpUrl($anchor.attr("href"), postUrl);
      if (resolvedHref) {
        $anchor.attr("href", resolvedHref);
      } else {
        $anchor.removeAttr("href");
      }
    }

    for (const img of $textEl.find("img").toArray()) {
      const $img = $(img);
      const resolvedSrc = sanitizeHttpUrl($img.attr("src"), postUrl);
      if (resolvedSrc) {
        $img.attr("src", resolvedSrc);
      } else {
        $img.remove();
      }
    }

    const fragmentHtml = $textEl.html() ?? "";
    const trimmedBody = commentTurndown.turndown(fragmentHtml).trim();
    if (!trimmedBody) continue;

    const $head = $el.find(".comment-head").first();
    const author = $head.find(".comment-author").first().text().trim() || "Reader";
    const $repostLink = $head.find("a.ch-repost-link").first();
    const viaNodeText = $head.find(".ch-via").first().text().trim();
    const via = $repostLink.text().trim() || viaNodeText || undefined;
    const viaUrl = sanitizeHttpUrl($repostLink.attr("href"), postUrl);
    const publishedAt = $head.find("time").first().attr("datetime")?.trim() || undefined;
    const id =
      $el.attr("data-comment-id")?.trim() ||
      $el.attr("id")?.trim() ||
      `comment-${index}`;

    comments.push({
      id,
      author,
      via,
      viaUrl,
      publishedAt,
      isReply: $el.hasClass("reply-contain"),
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
