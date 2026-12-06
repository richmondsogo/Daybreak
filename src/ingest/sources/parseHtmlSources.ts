import * as cheerio from "cheerio";
import { isReadableArticleUrl, normalizeWebUrl } from "../url";
import { sourceCandidateSchema, type SourceCandidate, type SourceDefinition } from "./types";

const COMMENT_LINK_RE = /^\[[^\]]+\]$/;
const HIRING_TITLE_RE = /\bis hiring\b/i;

export function parseBrutalistReport(
  html: string,
  source: SourceDefinition
): SourceCandidate[] {
  if (!html || !html.trim()) {
    return [];
  }

  const $ = cheerio.load(html);
  const seenUrls = new Set<string>();
  const results: SourceCandidate[] = [];

  for (const li of $("ul li").toArray()) {
    if (results.length >= source.maxItems) {
      break;
    }

    const anchors = $(li).find("a[href]").toArray();
    for (const anchor of anchors) {
      const $anchor = $(anchor);
      const title = $anchor.text().replace(/\s+/g, " ").trim();
      const href = $anchor.attr("href") ?? "";

      if (!title || title.length < 8) continue;
      if (COMMENT_LINK_RE.test(title) || title.startsWith("[")) continue;
      if (HIRING_TITLE_RE.test(title)) continue;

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
      break;
    }
  }

  return results;
}

export function parseLiteCnn(
  html: string,
  source: SourceDefinition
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
    if (results.length >= source.maxItems) {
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

function formatIsoDatePart(rawDateText: string): string | null {
  const ms = Date.parse(rawDateText);
  if (!Number.isFinite(ms)) {
    return null;
  }
  const d = new Date(ms);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseLegibleNews(
  html: string,
  source: SourceDefinition
): SourceCandidate[] {
  if (!html || !html.trim()) {
    return [];
  }

  const $ = cheerio.load(html);
  const dateHeading =
    $("h2").first().text().replace(/\s+/g, " ").trim() ||
    $("title").text().split("•")[0].replace(/\s+/g, " ").trim();

  const container = $("article").first().length ? $("article").first() : $("main").first();
  if (!container.length) {
    return [];
  }

  container.find("script, style, nav").remove();
  const inlineHtml = container.html()?.trim();
  if (!inlineHtml) {
    return [];
  }

  const isoDay = dateHeading ? formatIsoDatePart(dateHeading) : null;
  const canonicalUrl = isoDay
    ? new URL(`/daily/${isoDay}`, source.url).toString()
    : source.url;

  const title = dateHeading ? `Legible News — ${dateHeading}` : "Legible News";

  const parsed = sourceCandidateSchema.safeParse({
    url: canonicalUrl,
    title,
    sourceName: source.name,
    publishedDate: isoDay ? `${isoDay}T00:00:00.000Z` : undefined,
    inlineHtml,
    contentMode: "inline",
  });

  return parsed.success ? [parsed.data] : [];
}
