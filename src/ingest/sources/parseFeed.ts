import * as cheerio from "cheerio";
import { isReadableArticleUrl, normalizeWebUrl } from "../url";
import { sourceCandidateSchema, type SourceCandidate, type SourceDefinition } from "./types";

type CheerioSelection = ReturnType<cheerio.CheerioAPI>;

function getTagName(el: CheerioSelection): string {
  const propName = el.prop("tagName");
  return typeof propName === "string" ? propName.toLowerCase() : "";
}

function findDirectChild(
  $: cheerio.CheerioAPI,
  parent: CheerioSelection,
  tagNames: string[]
): CheerioSelection | null {
  const lowered = new Set(tagNames.map((t) => t.toLowerCase()));
  for (const node of parent.children().toArray()) {
    const child = $(node);
    if (lowered.has(getTagName(child))) {
      return child;
    }
  }
  return null;
}

function findAllDirectChildren(
  $: cheerio.CheerioAPI,
  parent: CheerioSelection,
  tagName: string
): CheerioSelection[] {
  const target = tagName.toLowerCase();
  const matches: CheerioSelection[] = [];
  for (const node of parent.children().toArray()) {
    const child = $(node);
    if (getTagName(child) === target) {
      matches.push(child);
    }
  }
  return matches;
}

function extractPlainText(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (!trimmed.includes("<")) {
    return trimmed.replace(/\s+/g, " ").trim();
  }
  const frag = cheerio.load(trimmed);
  return frag.root().text().replace(/\s+/g, " ").trim();
}

function truncateSnippet(text: string, maxLen = 240): string | undefined {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return undefined;
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

function parseIsoDate(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return undefined;
  return new Date(ms).toISOString();
}

function normalizeAuthor(raw: string): string | undefined {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return undefined;
  const domainByUser = cleaned.match(/^[a-z0-9.-]+\.[a-z]{2,}\s+by\s+(.+)$/i);
  if (domainByUser && domainByUser[1]) {
    return domainByUser[1].trim();
  }
  return cleaned;
}

function resolveCandidateUrl(
  $: cheerio.CheerioAPI,
  itemEl: CheerioSelection,
  isAtom: boolean,
  descriptionHtml: string,
  source: SourceDefinition
): string | null {
  if (source.linkExtraction === "first-external-in-description" && descriptionHtml) {
    const feedHost = new URL(source.url).host.toLowerCase().replace(/^www\./, "");
    const frag = cheerio.load(descriptionHtml);
    const anchors = frag("a[href]").toArray();
    for (const anchor of anchors) {
      const href = frag(anchor).attr("href");
      if (!href) continue;
      const normalized = normalizeWebUrl(href, source.url);
      if (!normalized || !isReadableArticleUrl(normalized)) continue;
      const candidateHost = new URL(normalized).host.toLowerCase().replace(/^www\./, "");
      const isSameSite =
        candidateHost === feedHost ||
        candidateHost.endsWith(`.${feedHost}`) ||
        feedHost.endsWith(`.${candidateHost}`);
      if (!isSameSite) {
        return normalized;
      }
    }
  }

  if (isAtom) {
    const links = findAllDirectChildren($, itemEl, "link");
    const alternate = links.find(
      (l) => (l.attr("rel") ?? "alternate").toLowerCase() === "alternate" && l.attr("href")
    );
    const fallback = links.find((l) => {
      const rel = (l.attr("rel") ?? "").toLowerCase();
      return l.attr("href") && rel !== "self" && rel !== "replies" && rel !== "enclosure";
    });
    const rawHref = alternate?.attr("href") || fallback?.attr("href") || "";
    const normalized = normalizeWebUrl(rawHref, source.url);
    return normalized && isReadableArticleUrl(normalized) ? normalized : null;
  }

  const linkEl = findDirectChild($, itemEl, ["link"]);
  const rawLink = linkEl ? linkEl.text().trim() : "";
  const normalized = normalizeWebUrl(rawLink, source.url);
  return normalized && isReadableArticleUrl(normalized) ? normalized : null;
}

export function parseFeed(xml: string, source: SourceDefinition): SourceCandidate[] {
  if (!xml || !xml.trim()) {
    return [];
  }

  const $ = cheerio.load(xml, { xmlMode: true });
  const rssItems = $("item").toArray();
  const isAtom = rssItems.length === 0;
  const entries = isAtom ? $("entry").toArray() : rssItems;

  const seenUrls = new Set<string>();
  const results: SourceCandidate[] = [];

  for (const node of entries) {
    if (results.length >= source.maxItems) {
      break;
    }

    const itemEl = $(node);
    const titleEl = findDirectChild($, itemEl, ["title"]);
    const rawTitle = titleEl ? titleEl.text() : "";
    const title = extractPlainText(rawTitle);
    if (!title) {
      continue;
    }

    const descEl = findDirectChild($, itemEl, ["description", "summary"]);
    const descriptionHtml = descEl ? descEl.text() : "";

    const url = resolveCandidateUrl($, itemEl, isAtom, descriptionHtml, source);
    if (!url || seenUrls.has(url)) {
      continue;
    }

    const contentEl = findDirectChild($, itemEl, ["content:encoded", "content"]);
    const contentHtml = contentEl ? contentEl.text() : "";
    const inlineHtml = contentHtml.trim() || descriptionHtml.trim() || undefined;

    const creatorEl = findDirectChild($, itemEl, ["dc:creator"]);
    const authorEl = findDirectChild($, itemEl, ["author"]);
    let rawAuthor = creatorEl ? creatorEl.text() : "";
    if (!rawAuthor && authorEl) {
      const nameEl = findDirectChild($, authorEl, ["name"]);
      rawAuthor = nameEl ? nameEl.text() : authorEl.text();
    }
    const authorName = normalizeAuthor(rawAuthor);

    const dateEl = findDirectChild($, itemEl, ["pubDate", "published", "updated", "dc:date"]);
    const publishedDate = dateEl ? parseIsoDate(dateEl.text()) : undefined;

    const snippet = truncateSnippet(extractPlainText(descriptionHtml || contentHtml));

    const parsed = sourceCandidateSchema.safeParse({
      url,
      title,
      sourceName: source.name,
      authorName,
      publishedDate,
      snippet,
      inlineHtml,
      contentMode: source.contentMode,
    });

    if (parsed.success) {
      seenUrls.add(url);
      results.push(parsed.data);
    }
  }

  return results;
}
