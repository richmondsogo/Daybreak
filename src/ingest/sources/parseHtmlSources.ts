import * as cheerio from "cheerio";
import { isReadableArticleUrl, normalizeWebUrl } from "../url";
import { sourceCandidateSchema, type SourceCandidate, type SourceDefinition } from "./types";

const COMMENT_LINK_RE = /^\[[^\]]+\]$/;
const HIRING_TITLE_RE = /\b(?:is hiring|who is hiring)\b/i;
const DISCUSSION_TITLE_RE = /^(?:ask|tell)\s+hn\s*:/i;
const MEDIA_TAG_TITLE_RE = /\[(?:pdf|video|audio)\]\s*$/i;

function isBareGitHubRepoUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname.toLowerCase() !== "github.com") {
      return false;
    }
    const segments = parsed.pathname.split("/").filter(Boolean);
    return segments.length <= 2;
  } catch {
    return false;
  }
}

function extractBrutalistCandidateFromLi(
  $: cheerio.CheerioAPI,
  li: Parameters<cheerio.CheerioAPI>[0],
  source: SourceDefinition
): SourceCandidate | null {
  const anchors = $(li).find("a[href]").toArray();
  for (const anchor of anchors) {
    const $anchor = $(anchor);
    const title = $anchor.text().replace(/\s+/g, " ").trim();
    const href = $anchor.attr("href") ?? "";

    if (!title || title.length < 8) continue;
    if (COMMENT_LINK_RE.test(title) || title.startsWith("[")) continue;
    if (HIRING_TITLE_RE.test(title)) continue;
    if (DISCUSSION_TITLE_RE.test(title)) continue;
    if (MEDIA_TAG_TITLE_RE.test(title)) continue;

    const normalized = normalizeWebUrl(href, source.url);
    if (!normalized || !isReadableArticleUrl(normalized) || isBareGitHubRepoUrl(normalized)) {
      continue;
    }

    const parsed = sourceCandidateSchema.safeParse({
      url: normalized,
      title,
      sourceName: source.name,
      contentMode: source.contentMode,
    });

    if (parsed.success) {
      return parsed.data;
    }
    break;
  }
  return null;
}

export function parseBrutalistReport(
  html: string,
  source: SourceDefinition,
  candidateLimit = source.maxItems
): SourceCandidate[] {
  if (!html || !html.trim()) {
    return [];
  }

  const $ = cheerio.load(html);
  const seenUrls = new Set<string>();
  const results: SourceCandidate[] = [];

  const buckets: SourceCandidate[][] = [];
  const headings = $("h3").toArray();

  if (headings.length > 0) {
    for (const heading of headings) {
      const nextUl = $(heading).nextAll("ul").first();
      if (!nextUl.length) continue;

      const bucket: SourceCandidate[] = [];
      for (const li of nextUl.find("li").toArray()) {
        const candidate = extractBrutalistCandidateFromLi($, li, source);
        if (candidate) {
          bucket.push(candidate);
        }
      }
      if (bucket.length > 0) {
        buckets.push(bucket);
      }
    }
  }

  if (buckets.length === 0) {
    const flatBucket: SourceCandidate[] = [];
    for (const li of $("ul li").toArray()) {
      const candidate = extractBrutalistCandidateFromLi($, li, source);
      if (candidate) {
        flatBucket.push(candidate);
      }
    }
    if (flatBucket.length > 0) {
      buckets.push(flatBucket);
    }
  }

  // Round-robin across sections so Brutalist Report pulls a balanced mix instead of only Hacker News.
  const maxDepth = buckets.reduce((max, b) => Math.max(max, b.length), 0);
  for (let depth = 0; depth < maxDepth && results.length < candidateLimit; depth++) {
    for (const bucket of buckets) {
      if (results.length >= candidateLimit) {
        break;
      }
      const candidate = bucket[depth];
      if (!candidate || seenUrls.has(candidate.url)) {
        continue;
      }
      seenUrls.add(candidate.url);
      results.push(candidate);
    }
  }

  return results;
}

export function parseLiteCnn(
  html: string,
  source: SourceDefinition,
  candidateLimit = source.maxItems
): SourceCandidate[] {
  if (!html || !html.trim()) {
    return [];
  }

  const $ = cheerio.load(html);
  const seenUrls = new Set<string>();
  const results: SourceCandidate[] = [];

  let anchors = $("li.card--lite a[href]").toArray();
  if (anchors.length === 0) {
    anchors = $('ul li a[href^="/20"]').toArray();
  }

  for (const anchor of anchors) {
    if (results.length >= candidateLimit) {
      break;
    }

    const $anchor = $(anchor);
    const title = $anchor.text().replace(/\s+/g, " ").trim();
    const href = $anchor.attr("href") ?? "";

    if (!title) continue;

    const normalized = normalizeWebUrl(href, source.url);
    if (!normalized || !isReadableArticleUrl(normalized) || seenUrls.has(normalized)) {
      continue;
    }

    const parsed = sourceCandidateSchema.safeParse({
      url: normalized,
      title,
      sourceName: source.name,
      contentMode: source.contentMode,
    });

    if (parsed.success) {
      seenUrls.add(normalized);
      results.push(parsed.data);
    }
  }

  return results;
}
