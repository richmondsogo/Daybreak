import * as cheerio from "cheerio";
import { assessCompleteness, isBlockedOrErrorPage } from "../completeness";
import {
  extractArticleContent,
  htmlFragmentToMarkdown,
} from "../extractArticleContent";
import type { HttpFetchFn } from "../httpFetch";
import { countVideoEmbedsInMarkdown } from "../../lib/videoEmbeds";
import { parseFeed } from "./parseFeed";
import type { SourceContentMode, SourceDefinition } from "./types";

export interface SourceLabCandidate {
  id: string;
  name: string;
  url: string;
  note?: string;
}

export interface SampledArticleMetrics {
  url: string;
  title: string;
  publishedDate?: string;
  inlineWords: number;
  fetchedWords?: number;
  fetchStatus?: "ok" | "blocked" | "locked" | "thin" | "error";
  hasImages: boolean;
  hasTables: boolean;
  videoCount: number;
}

export type SourceLabVerdict = "ready" | "watch" | "reject";

export interface SourceLabReport {
  id: string;
  name: string;
  inputUrl: string;
  resolvedFeedUrl: string;
  note?: string;
  feedHttpStatus?: number;
  feedLatencyMs: number;
  itemsFound: number;
  latestPublishedDate?: string;
  recommendedMode: SourceContentMode | null;
  medianWords: number;
  readableRatio: number;
  verdict: SourceLabVerdict;
  reason: string;
  samples: SampledArticleMetrics[];
  suggestedDefinition?: SourceDefinition;
}

/**
 * Curated scouting bench of high-signal indie writers & essayists to evaluate
 * before promoting into Daybreak's live `DEFAULT_SOURCES` roster.
 */
export const SOURCE_LAB_BENCH: readonly SourceLabCandidate[] = [
  {
    id: "benkuhn",
    name: "Ben Kuhn",
    url: "https://www.benkuhn.net/index.xml",
    note: "Engineering leadership, agency, and deep technical reflections",
  },
  {
    id: "dynomight",
    name: "Dynomight",
    url: "https://dynomight.net/feed.xml",
    note: "Quantitative essays, science, and sharp internet criticism",
  },
  {
    id: "constructionphysics",
    name: "Construction Physics",
    url: "https://www.construction-physics.com/feed",
    note: "Industrial history, engineering economics, and physical progress",
  },
  {
    id: "escapingflatland",
    name: "Escaping Flatland",
    url: "https://www.henrikkarlsson.xyz/feed",
    note: "Henrik Karlsson — essays on taste, agency, and thinking in public",
  },
  {
    id: "experimentalhistory",
    name: "Experimental History",
    url: "https://www.experimental-history.com/feed",
    note: "Adam Mastroianni — psychology, science, and cultural essays",
  },
  {
    id: "antirez",
    name: "Antirez",
    url: "https://antirez.com/rss",
    note: "Salvatore Sanfilippo — C systems programming, AI, and Redis creator notes",
  },
  {
    id: "bitsaboutmoney",
    name: "Bits about Money",
    url: "https://www.bitsaboutmoney.com/archive/rss/",
    note: "Patrick McKenzie (patio11) — financial infrastructure and institutional craft",
  },
  {
    id: "rachelbythebay",
    name: "Rachel by the Bay",
    url: "https://rachelbythebay.com/w/atom.xml",
    note: "War stories from systems engineering and Unix debugging",
  },
  {
    id: "craigmod",
    name: "Craig Mod",
    url: "https://craigmod.com/essays/index.xml",
    note: "Walking, books, photography, and slow publishing craft",
  },
];

const INLINE_FULL_TEXT_THRESHOLD = 180;
const FETCH_MIN_READABLE_WORDS = 80;
const STALE_DAYS_THRESHOLD = 365;

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

function isLikelyFeedDocument(body: string, contentType?: string): boolean {
  if (
    contentType &&
    /(?:application|text)\/(?:rss\+xml|atom\+xml|xml)/i.test(contentType)
  ) {
    return true;
  }
  const head = body.slice(0, 600).trimStart();
  return /^<\?xml\b|^<rss\b|^<feed\b|^<rdf:RDF\b/i.test(head);
}

/**
 * Extracts `<link rel="alternate" type="application/rss+xml|atom+xml">` feed
 * URLs from an HTML homepage so `pnpm source-lab --url=https://blog.example.com`
 * works without manually hunting for feed endpoints.
 */
export function discoverAlternateFeedUrls(
  html: string,
  pageUrl: string
): string[] {
  const $ = cheerio.load(html);
  const seen = new Set<string>();
  const urls: string[] = [];

  for (const el of $('link[rel="alternate"]').toArray()) {
    const type = ($(el).attr("type") ?? "").toLowerCase();
    if (!/(?:rss|atom|xml)/.test(type)) continue;
    const href = ($(el).attr("href") ?? "").trim();
    if (!href) continue;
    try {
      const resolved = new URL(href, pageUrl).toString();
      if (!seen.has(resolved)) {
        seen.add(resolved);
        urls.push(resolved);
      }
    } catch {
      // Ignore invalid link hrefs
    }
  }

  return urls;
}

function deriveCandidateId(rawUrl: string): string {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
    const first = host.split(".")[0] || "source";
    return first.replace(/[^a-z0-9-]/g, "");
  } catch {
    return "source";
  }
}

function hasMarkdownTable(markdown: string): boolean {
  return /^\s*\|.+\|\s*$\n^\s*\|[\s:|-]+\|\s*$/m.test(markdown);
}

function hasMarkdownImage(markdown: string): boolean {
  return /!\[[^\]]*\]\([^)]+\)/.test(markdown);
}

function isStaleDate(isoDate?: string, nowMs = Date.now()): boolean {
  if (!isoDate) return false;
  const ms = Date.parse(isoDate);
  if (!Number.isFinite(ms)) return false;
  const ageDays = (nowMs - ms) / (1000 * 60 * 60 * 24);
  return ageDays > STALE_DAYS_THRESHOLD;
}

export async function evaluateSourceCandidate(
  candidate: SourceLabCandidate,
  deps: {
    httpFetch: HttpFetchFn;
    sampleLimit?: number;
    nowMs?: number;
  }
): Promise<SourceLabReport> {
  const sampleLimit = Math.max(1, Math.min(5, deps.sampleLimit ?? 2));
  const nowMs = deps.nowMs ?? Date.now();
  const startedAt = Date.now();

  let resolvedFeedUrl = candidate.url;
  let feedBody = "";
  let feedStatus: number | undefined;

  try {
    const initial = await deps.httpFetch(candidate.url, { timeoutMs: 25000 });
    feedStatus = initial.httpStatus;

    if (initial.httpStatus < 200 || initial.httpStatus >= 300) {
      return {
        id: candidate.id,
        name: candidate.name,
        inputUrl: candidate.url,
        resolvedFeedUrl,
        note: candidate.note,
        feedHttpStatus: initial.httpStatus,
        feedLatencyMs: Date.now() - startedAt,
        itemsFound: 0,
        recommendedMode: null,
        medianWords: 0,
        readableRatio: 0,
        verdict: "reject",
        reason: `HTTP ${initial.httpStatus} fetching source URL`,
        samples: [],
      };
    }

    if (isLikelyFeedDocument(initial.html, initial.contentType)) {
      feedBody = initial.html;
      resolvedFeedUrl = initial.finalUrl || candidate.url;
    } else {
      // Auto-discover RSS/Atom from HTML homepage
      const discovered = discoverAlternateFeedUrls(
        initial.html,
        initial.finalUrl || candidate.url
      );
      if (discovered.length === 0) {
        return {
          id: candidate.id,
          name: candidate.name,
          inputUrl: candidate.url,
          resolvedFeedUrl,
          note: candidate.note,
          feedHttpStatus: initial.httpStatus,
          feedLatencyMs: Date.now() - startedAt,
          itemsFound: 0,
          recommendedMode: null,
          medianWords: 0,
          readableRatio: 0,
          verdict: "reject",
          reason: "HTML page does not expose an RSS/Atom <link rel=\"alternate\"> feed",
          samples: [],
        };
      }

      resolvedFeedUrl = discovered[0];
      const feedRes = await deps.httpFetch(resolvedFeedUrl, { timeoutMs: 25000 });
      feedStatus = feedRes.httpStatus;
      if (feedRes.httpStatus < 200 || feedRes.httpStatus >= 300) {
        return {
          id: candidate.id,
          name: candidate.name,
          inputUrl: candidate.url,
          resolvedFeedUrl,
          note: candidate.note,
          feedHttpStatus: feedRes.httpStatus,
          feedLatencyMs: Date.now() - startedAt,
          itemsFound: 0,
          recommendedMode: null,
          medianWords: 0,
          readableRatio: 0,
          verdict: "reject",
          reason: `Discovered feed returned HTTP ${feedRes.httpStatus}`,
          samples: [],
        };
      }
      feedBody = feedRes.html;
      resolvedFeedUrl = feedRes.finalUrl || resolvedFeedUrl;
    }
  } catch (err) {
    return {
      id: candidate.id,
      name: candidate.name,
      inputUrl: candidate.url,
      resolvedFeedUrl,
      note: candidate.note,
      feedLatencyMs: Date.now() - startedAt,
      itemsFound: 0,
      recommendedMode: null,
      medianWords: 0,
      readableRatio: 0,
      verdict: "reject",
      reason: err instanceof Error ? err.message : String(err),
      samples: [],
    };
  }

  const feedLatencyMs = Date.now() - startedAt;
  const pseudoSource: SourceDefinition = {
    id: candidate.id || deriveCandidateId(resolvedFeedUrl),
    name: candidate.name,
    url: resolvedFeedUrl,
    kind: "feed",
    contentMode: "inline",
    maxItems: Math.max(sampleLimit, 5),
  };

  const parsedItems = parseFeed(feedBody, pseudoSource, 20);
  if (parsedItems.length === 0) {
    return {
      id: pseudoSource.id,
      name: candidate.name,
      inputUrl: candidate.url,
      resolvedFeedUrl,
      note: candidate.note,
      feedHttpStatus: feedStatus,
      feedLatencyMs,
      itemsFound: 0,
      recommendedMode: null,
      medianWords: 0,
      readableRatio: 0,
      verdict: "reject",
      reason: "Feed parsed 0 readable article items",
      samples: [],
    };
  }

  const latestPublishedDate = parsedItems.find((item) => item.publishedDate)?.publishedDate;
  const toSample = parsedItems.slice(0, sampleLimit);
  const samples: SampledArticleMetrics[] = [];

  for (const item of toSample) {
    const inline = htmlFragmentToMarkdown(item.inlineHtml ?? "", item.url);
    const sample: SampledArticleMetrics = {
      url: item.url,
      title: item.title,
      publishedDate: item.publishedDate,
      inlineWords: inline.wordCount,
      hasImages: hasMarkdownImage(inline.contentMarkdown),
      hasTables: hasMarkdownTable(inline.contentMarkdown),
      videoCount: countVideoEmbedsInMarkdown(inline.contentMarkdown),
    };

    if (inline.wordCount < INLINE_FULL_TEXT_THRESHOLD) {
      try {
        const page = await deps.httpFetch(item.url, { timeoutMs: 15000 });
        if (page.httpStatus < 200 || page.httpStatus >= 300) {
          sample.fetchStatus = "error";
        } else if (isBlockedOrErrorPage(page.html)) {
          sample.fetchStatus = "blocked";
        } else if (assessCompleteness(page.html) === "locked") {
          sample.fetchStatus = "locked";
        } else {
          const extracted = extractArticleContent(
            page.html,
            page.finalUrl || item.url
          );
          sample.fetchedWords = extracted.wordCount;
          sample.fetchStatus =
            extracted.wordCount >= FETCH_MIN_READABLE_WORDS ? "ok" : "thin";
          sample.hasImages =
            sample.hasImages || hasMarkdownImage(extracted.contentMarkdown);
          sample.hasTables =
            sample.hasTables || hasMarkdownTable(extracted.contentMarkdown);
          sample.videoCount = Math.max(
            sample.videoCount,
            countVideoEmbedsInMarkdown(extracted.contentMarkdown)
          );
        }
      } catch {
        sample.fetchStatus = "error";
      }
    }

    samples.push(sample);
  }

  const inlineStrongCount = samples.filter(
    (s) => s.inlineWords >= INLINE_FULL_TEXT_THRESHOLD
  ).length;
  const fetchOkCount = samples.filter((s) => s.fetchStatus === "ok").length;
  const inlineReadableCount = samples.filter((s) => s.inlineWords >= 30).length;

  let recommendedMode: SourceContentMode | null = null;
  let effectiveWords: number[] = [];
  let readableCount = 0;

  if (inlineStrongCount >= Math.ceil(samples.length / 2)) {
    recommendedMode = "inline";
    effectiveWords = samples.map((s) => s.inlineWords);
    readableCount = inlineReadableCount;
  } else if (fetchOkCount > 0) {
    recommendedMode = "fetch";
    effectiveWords = samples.map((s) => s.fetchedWords ?? s.inlineWords);
    readableCount = fetchOkCount;
  } else if (inlineReadableCount >= Math.ceil(samples.length / 2)) {
    recommendedMode = "inline";
    effectiveWords = samples.map((s) => s.inlineWords);
    readableCount = inlineReadableCount;
  }

  const medianWords = median(effectiveWords);
  const readableRatio = samples.length > 0 ? readableCount / samples.length : 0;
  const stale = isStaleDate(latestPublishedDate, nowMs);

  let verdict: SourceLabVerdict;
  let reason: string;

  if (!recommendedMode || readableRatio === 0) {
    const blockedCount = samples.filter(
      (s) => s.fetchStatus === "blocked" || s.fetchStatus === "locked"
    ).length;
    verdict = "reject";
    reason =
      blockedCount > 0
        ? "Sampled articles are paywalled or bot-blocked"
        : "No readable full-text content in feed or fetched pages";
  } else if (readableRatio < 1 || stale) {
    verdict = "watch";
    reason = stale
      ? `Clean ${recommendedMode} extraction (~${medianWords} words), but latest post is over 1 year old`
      : `Mixed extraction (${readableCount}/${samples.length} readable via ${recommendedMode})`;
  } else {
    verdict = "ready";
    reason = `Clean ${recommendedMode} extraction (~${medianWords} median words across ${samples.length}/${samples.length} samples)`;
  }

  const suggestedDefinition: SourceDefinition | undefined =
    recommendedMode && verdict !== "reject"
      ? {
          id: pseudoSource.id,
          name: candidate.name,
          url: resolvedFeedUrl,
          kind: "feed",
          contentMode: recommendedMode,
          maxItems: medianWords >= 1200 ? 3 : 4,
        }
      : undefined;

  return {
    id: pseudoSource.id,
    name: candidate.name,
    inputUrl: candidate.url,
    resolvedFeedUrl,
    note: candidate.note,
    feedHttpStatus: feedStatus,
    feedLatencyMs,
    itemsFound: parsedItems.length,
    latestPublishedDate,
    recommendedMode,
    medianWords,
    readableRatio,
    verdict,
    reason,
    samples,
    suggestedDefinition,
  };
}
