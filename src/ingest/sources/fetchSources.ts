import type { DbClient } from "../../db/client";
import { getExistingOkArticleUrls, upsertArticle, type InsertArticle } from "../../db/articles";
import { finishIngestRun, startIngestRun } from "../../db/ingestRuns";
import { cleanArticleMarkdown } from "../../lib/cleanArticleMarkdown";
import { extractLeadImageUrl } from "../../lib/extractLeadImage";
import { countVideoEmbedsInMarkdown } from "../../lib/videoEmbeds";
import { assessCompleteness, isBlockedOrErrorPage } from "../completeness";
import { extractArticleContent, htmlFragmentToMarkdown } from "../extractArticleContent";
import { resolveExternalVideoWidgets } from "../resolveExternalVideos";
import { extractSubtitle, validateSubtitle } from "../extractSubtitle";
import type { HttpFetchFn } from "../httpFetch";
import { parseFeed } from "./parseFeed";
import type {
  PerSourceResult,
  SourceCandidate,
  SourceDefinition,
  SourceRunSummary,
} from "./types";

const MIN_READING_TIME_MINUTES = 3;
const WORDS_PER_MINUTE = 225;
const CANDIDATE_POOL_MULTIPLIER = 4;

export interface FetchSourcesDeps {
  db?: DbClient;
  sources: readonly SourceDefinition[];
  httpFetch: HttpFetchFn;
  sleep: (ms: number) => Promise<void>;
  articleFetchDelayMs: number;
  concurrency?: number;
  dryRun?: boolean;
}

function parseSourceCandidates(
  body: string,
  source: SourceDefinition
): SourceCandidate[] {
  const candidateLimit = source.maxItems * CANDIDATE_POOL_MULTIPLIER;

  return parseFeed(body, source, candidateLimit);
}

function isHtmlContentType(contentType?: string): boolean {
  if (!contentType) return true;
  return /text\/html|application\/xhtml\+xml/i.test(contentType);
}

function computeReadingTimeMinutes(wordCount: number): number {
  return Math.max(1, Math.round(wordCount / WORDS_PER_MINUTE));
}

function stripTrailingSourceSuffix(title: string, sourceName: string): string {
  const trimmed = title.trim();
  const escaped = sourceName.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!escaped) return trimmed;
  const cleaned = trimmed
    .replace(new RegExp(`\\s*(?:\\||—|–|-|·|:)\\s*${escaped}$`, "i"), "")
    .trim();
  return cleaned.length >= 8 ? cleaned : trimmed;
}

const KOTTKE_VIDEO_LINK_HINT_RE =
  /https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch|shorts|live)|youtu\.be\/|vimeo\.com\/\d)/i;

function isKottkeHost(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === "kottke.org" || host === "www.kottke.org";
  } catch {
    return false;
  }
}

async function resolveCandidateArticle(
  candidate: SourceCandidate,
  httpFetch: HttpFetchFn
): Promise<{ insertData: InsertArticle } | { skipReason: string }> {
  if (candidate.contentMode === "inline") {
    const inline = htmlFragmentToMarkdown(
      candidate.inlineHtml ?? "",
      candidate.url,
      { preserveUnresolvedVideoWidgets: true }
    );

    const inlineMinutes = computeReadingTimeMinutes(inline.wordCount);
    if (inlineMinutes >= MIN_READING_TIME_MINUTES) {
      let resolvedInline = inline.unresolvedVideoWidgets?.length
        ? await resolveExternalVideoWidgets(
            inline.contentMarkdown,
            inline.unresolvedVideoWidgets,
            { httpFetch }
          )
        : inline.contentMarkdown;
      let resolvedWordCount = inline.wordCount;

      // Kottke's RSS omits `<lite-youtube>` / `<lite-vimeo>` cards on link-blog posts;
      // when a Kottke RSS post links to YouTube/Vimeo without an inline embed, upgrade from the web post.
      if (
        isKottkeHost(candidate.url) &&
        countVideoEmbedsInMarkdown(resolvedInline) === 0 &&
        KOTTKE_VIDEO_LINK_HINT_RE.test(candidate.inlineHtml ?? "")
      ) {
        try {
          const webRes = await httpFetch(candidate.url, { timeoutMs: 12000 });
          if (webRes.httpStatus >= 200 && webRes.httpStatus < 300) {
            const webExt = extractArticleContent(
              webRes.html,
              webRes.finalUrl || candidate.url
            );
            if (
              webExt.wordCount >= Math.floor(inline.wordCount * 0.8) &&
              countVideoEmbedsInMarkdown(webExt.contentMarkdown) > 0
            ) {
              resolvedInline = webExt.contentMarkdown;
              resolvedWordCount = webExt.wordCount;
            }
          }
        } catch {
          // Keep RSS inline body if web upgrade fails
        }
      }

      const readingTimeMinutes = computeReadingTimeMinutes(resolvedWordCount);
      if (readingTimeMinutes < MIN_READING_TIME_MINUTES) {
        return {
          skipReason: `inline content too short (${resolvedWordCount} words, ${readingTimeMinutes} min read)`,
        };
      }

      const cleaned = cleanArticleMarkdown(
        resolvedInline,
        candidate.title
      );
      const subtitleResult = validateSubtitle({
        candidate: candidate.snippet,
        title: candidate.title,
        bodyMarkdown: cleaned,
      });

      return {
        insertData: {
          url: candidate.url,
          title: candidate.title,
          authorName: candidate.authorName,
          publicationName: candidate.sourceName,
          snippet: candidate.snippet,
          subtitle: subtitleResult.subtitle || null,
          contentMarkdown: cleaned,
          wordCount: resolvedWordCount,
          readingTimeMinutes,
          memberOnly: false,
          fetchStatus: "ok",
          fetchedVia: "direct",
          thumbnailUrl: extractLeadImageUrl(cleaned),
          publishedDate: candidate.publishedDate,
          ingestedAt: new Date().toISOString(),
        },
      };
    }

    return {
      skipReason: `inline content too short (${inline.wordCount} words, ${inlineMinutes} min read)`,
    };
  }

  const fetched = await httpFetch(candidate.url);
  if (fetched.httpStatus < 200 || fetched.httpStatus >= 300) {
    throw new Error(`HTTP ${fetched.httpStatus}`);
  }
  if (!isHtmlContentType(fetched.contentType)) {
    return { skipReason: `unsupported content-type (${fetched.contentType})` };
  }
  if (isBlockedOrErrorPage(fetched.html)) {
    return { skipReason: "blocked or challenge page" };
  }
  if (assessCompleteness(fetched.html) === "locked") {
    return { skipReason: "paywalled preview" };
  }

  const extracted = extractArticleContent(
    fetched.html,
    fetched.finalUrl || candidate.url,
    { preserveUnresolvedVideoWidgets: true }
  );
  const readingTimeMinutes = computeReadingTimeMinutes(extracted.wordCount);
  if (readingTimeMinutes < MIN_READING_TIME_MINUTES) {
    return {
      skipReason: `extracted content too short (${extracted.wordCount} words, ${readingTimeMinutes} min read)`,
    };
  }

  const resolvedMarkdown = extracted.unresolvedVideoWidgets?.length
    ? await resolveExternalVideoWidgets(
        extracted.contentMarkdown,
        extracted.unresolvedVideoWidgets,
        { httpFetch }
      )
    : extracted.contentMarkdown;

  const finalTitle = stripTrailingSourceSuffix(
    extracted.title || candidate.title,
    candidate.sourceName
  );
  const cleaned = cleanArticleMarkdown(resolvedMarkdown, finalTitle);
  const subtitleResult = extractSubtitle({
    html: fetched.html,
    via: "direct",
    title: finalTitle,
    bodyMarkdown: cleaned,
  });

  return {
    insertData: {
      url: candidate.url,
      title: finalTitle,
      authorName: candidate.authorName || extracted.byline,
      publicationName: candidate.sourceName,
      snippet: candidate.snippet,
      subtitle: subtitleResult.subtitle || null,
      contentMarkdown: cleaned,
      wordCount: extracted.wordCount,
      readingTimeMinutes,
      memberOnly: false,
      fetchStatus: "ok",
      fetchedVia: "direct",
      thumbnailUrl: extractLeadImageUrl(cleaned),
      publishedDate: candidate.publishedDate,
      ingestedAt: new Date().toISOString(),
    },
  };
}

export async function fetchSources(
  deps: FetchSourcesDeps
): Promise<SourceRunSummary> {
  const {
    db,
    sources,
    httpFetch,
    sleep,
    articleFetchDelayMs,
    concurrency = 3,
    dryRun = false,
  } = deps;

  if (!dryRun && !db) {
    throw new Error("Database client is required when dryRun is false.");
  }

  const workerCount = Math.max(1, Math.floor(concurrency));
  const runId = !dryRun && db ? await startIngestRun(db) : null;
  const errorSummary: Array<{ context: string; message: string }> = [];
  const perSource: PerSourceResult[] = [];

  let sourcesFailed = 0;
  let candidatesFound = 0;
  let skippedExisting = 0;
  let articlesUpserted = 0;
  let articlesSkippedQuality = 0;
  let articlesFailed = 0;

  for (const source of sources) {
    const result: PerSourceResult = {
      sourceId: source.id,
      sourceName: source.name,
      candidatesFound: 0,
      skippedExisting: 0,
      articlesUpserted: 0,
      articlesSkippedQuality: 0,
      articlesFailed: 0,
      sampleTitles: [],
    };

    try {
      const feedRes = await httpFetch(source.url, { timeoutMs: 25000 });
      if (feedRes.httpStatus < 200 || feedRes.httpStatus >= 300) {
        throw new Error(`HTTP ${feedRes.httpStatus} fetching ${source.url}`);
      }

      const candidates = parseSourceCandidates(feedRes.html, source);
      result.candidatesFound = candidates.length;
      candidatesFound += candidates.length;

      const existingOk = db
        ? await getExistingOkArticleUrls(
            db,
            candidates.map((c) => c.url)
          )
        : new Set<string>();

      let nextIndex = 0;
      const quotaReached = () =>
        result.skippedExisting + result.articlesUpserted >= source.maxItems;
      const activeWorkers = Math.min(workerCount, candidates.length, source.maxItems);
      const workers = Array.from({ length: activeWorkers }, async () => {
        let processedByWorker = 0;
        while (nextIndex < candidates.length && !quotaReached()) {
          const idx = nextIndex++;
          const candidate = candidates[idx];

          if (existingOk.has(candidate.url)) {
            result.skippedExisting++;
            skippedExisting++;
            continue;
          }

          const needsExternalFetch = candidate.contentMode === "fetch";

          if (
            needsExternalFetch &&
            articleFetchDelayMs > 0 &&
            processedByWorker > 0
          ) {
            await sleep(articleFetchDelayMs);
          }

          try {
            const resolved = await resolveCandidateArticle(candidate, httpFetch);
            if ("skipReason" in resolved) {
              result.articlesSkippedQuality++;
              articlesSkippedQuality++;
            } else if (!quotaReached()) {
              if (!dryRun && db) {
                await upsertArticle(db, resolved.insertData);
              }
              result.articlesUpserted++;
              articlesUpserted++;
              if (result.sampleTitles.length < 3 && resolved.insertData.title) {
                result.sampleTitles.push(resolved.insertData.title);
              }
            }
          } catch (err) {
            result.articlesFailed++;
            articlesFailed++;
            errorSummary.push({
              context: `${source.id}:${candidate.url}`,
              message: err instanceof Error ? err.message : String(err),
            });
          }

          if (needsExternalFetch) {
            processedByWorker++;
          }
        }
      });

      await Promise.all(workers);
    } catch (err) {
      sourcesFailed++;
      const message = err instanceof Error ? err.message : String(err);
      result.error = message;
      errorSummary.push({
        context: `source:${source.id}`,
        message,
      });
    }

    perSource.push(result);
  }

  let status: SourceRunSummary["status"] = "success";
  if (sources.length > 0 && sourcesFailed === sources.length) {
    status = "failed";
  } else if (sourcesFailed > 0 || articlesFailed > 0) {
    status = "partial";
  }

  const finalErrorSummary = errorSummary.length > 0 ? errorSummary : null;

  if (runId !== null && db) {
    await finishIngestRun(db, runId, {
      status,
      emailsFound: sources.length,
      emailsProcessed: sources.length - sourcesFailed,
      articlesUpserted,
      articlesFailed,
      errorSummary: finalErrorSummary,
    });
  }

  return {
    status,
    sourcesAttempted: sources.length,
    sourcesFailed,
    candidatesFound,
    skippedExisting,
    articlesUpserted,
    articlesSkippedQuality,
    articlesFailed,
    perSource,
    errorSummary: finalErrorSummary,
  };
}
