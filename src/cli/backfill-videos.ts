import "dotenv/config";
import path from "node:path";
import { env } from "../lib/env";
import { createDb, type DbClient } from "../db/client";
import {
  listRecentArticlesForBackfill,
  updateArticleContent,
} from "../db/articles";
import { httpFetch, type HttpFetchFn } from "../ingest/httpFetch";
import { assessCompleteness, isBlockedOrErrorPage } from "../ingest/completeness";
import {
  extractArticleContent,
  htmlFragmentToMarkdown,
} from "../ingest/extractArticleContent";
import { resolveExternalVideoWidgets } from "../ingest/resolveExternalVideos";
import { DEFAULT_SOURCES } from "../ingest/sources/registry";
import { parseFeed } from "../ingest/sources/parseFeed";
import { cleanArticleMarkdown } from "../lib/cleanArticleMarkdown";
import {
  countVideoEmbedsInMarkdown,
  extractVideoEmbedSignatures,
} from "../lib/videoEmbeds";

const WORDS_PER_MINUTE = 225;
const MIN_BACKFILL_WORDS = 30;
const MIN_WORD_RETENTION_RATIO = 0.8;
const LESSWRONG_SSR_MAX_BYTES = 750_000;
const KOTTKE_VIDEO_LINK_HINT_RE =
  /https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch|shorts|live)|youtu\.be\/|vimeo\.com\/\d)/i;

function isLessWrongArticleUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === "lesswrong.com" || host === "www.lesswrong.com";
  } catch {
    return false;
  }
}

function isKottkeArticleUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === "kottke.org" || host === "www.kottke.org";
  } catch {
    return false;
  }
}

export interface VideoBackfillOptions {
  apply: boolean;
  limit: number;
  ids?: number[];
  concurrency: number;
}

export function parseVideoBackfillArgs(argv: string[]): VideoBackfillOptions {
  const apply = argv.includes("--apply");
  let limit = 150;
  let concurrency = 4;
  let ids: number[] | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--limit" && argv[i + 1]) {
      const parsed = parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed > 0) limit = parsed;
    } else if (arg.startsWith("--limit=")) {
      const parsed = parseInt(arg.slice("--limit=".length), 10);
      if (Number.isFinite(parsed) && parsed > 0) limit = parsed;
    } else if (arg === "--concurrency" && argv[i + 1]) {
      const parsed = parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed > 0) concurrency = parsed;
    } else if (arg.startsWith("--ids=")) {
      ids = arg
        .slice("--ids=".length)
        .split(/[,\s]+/)
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => Number.isFinite(n) && n > 0);
    } else if (arg === "--ids" && argv[i + 1]) {
      ids = argv[++i]
        .split(/[,\s]+/)
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => Number.isFinite(n) && n > 0);
    }
  }

  return { apply, limit, ids, concurrency };
}

export interface VideoBackfillDeps {
  db?: DbClient;
  httpFetch?: HttpFetchFn;
  probeMp4Fps?: (url: string) => Promise<number | undefined>;
  includeInlineFeeds?: boolean;
}

export interface VideoBackfillSummary {
  scanned: number;
  candidatesWithNewVideos: number;
  updated: number;
  skippedNoNewVideos: number;
  skippedSafetyGuard: number;
  failed: number;
  updatedArticles: Array<{
    id: number;
    title: string | null;
    publicationName: string | null;
    videosBefore: number;
    videosAfter: number;
    wordsBefore: number;
    wordsAfter: number;
  }>;
}

async function buildInlineFeedLookup(
  fetchFn: HttpFetchFn
): Promise<Map<string, string>> {
  const lookup = new Map<string, string>();
  const inlineSources = DEFAULT_SOURCES.filter(
    (s) => s.kind === "feed" && s.contentMode === "inline"
  );

  for (const source of inlineSources) {
    try {
      const res = await fetchFn(source.url);
      if (res.httpStatus < 200 || res.httpStatus >= 300) continue;
      const items = parseFeed(res.html, source, 100);
      for (const item of items) {
        if (item.inlineHtml) {
          lookup.set(item.url, item.inlineHtml);
        }
      }
    } catch {
      // Non-fatal: direct page fetch fallback will still be tried.
    }
  }

  return lookup;
}

export async function runVideoBackfill(
  options: VideoBackfillOptions,
  deps: VideoBackfillDeps = {}
): Promise<VideoBackfillSummary> {
  const db =
    deps.db ??
    createDb({
      url: env.TURSO_DATABASE_URL || path.resolve(process.cwd(), env.DATABASE_PATH),
      authToken: env.TURSO_AUTH_TOKEN,
    });
  const fetchFn = deps.httpFetch ?? httpFetch;
  const includeInlineFeeds = deps.includeInlineFeeds ?? true;

  const rows = await listRecentArticlesForBackfill(db, {
    limit: options.limit,
    ids: options.ids,
  });

  const inlineLookup = includeInlineFeeds
    ? await buildInlineFeedLookup(fetchFn)
    : new Map<string, string>();

  const summary: VideoBackfillSummary = {
    scanned: rows.length,
    candidatesWithNewVideos: 0,
    updated: 0,
    skippedNoNewVideos: 0,
    skippedSafetyGuard: 0,
    failed: 0,
    updatedArticles: [],
  };

  let nextIdx = 0;
  const workerCount = Math.max(1, Math.min(options.concurrency, rows.length || 1));

  const workers = Array.from({ length: workerCount }, async () => {
    while (nextIdx < rows.length) {
      const row = rows[nextIdx++];
      const videosBefore = countVideoEmbedsInMarkdown(row.contentMarkdown);
      const wordsBefore = row.wordCount ?? 0;

      try {
        let cleanedMarkdown = "";
        let newWordCount = 0;

        const inlineHtml = inlineLookup.get(row.url);
        let usedInlineWithVideos = false;
        if (inlineHtml) {
          const inline = htmlFragmentToMarkdown(inlineHtml, row.url, {
            preserveUnresolvedVideoWidgets: true,
          });
          const resolvedInline = inline.unresolvedVideoWidgets?.length
            ? await resolveExternalVideoWidgets(
                inline.contentMarkdown,
                inline.unresolvedVideoWidgets,
                { httpFetch: fetchFn, probeMp4Fps: deps.probeMp4Fps }
              )
            : inline.contentMarkdown;
          cleanedMarkdown = cleanArticleMarkdown(resolvedInline, row.title);
          newWordCount = inline.wordCount;
          usedInlineWithVideos =
            countVideoEmbedsInMarkdown(cleanedMarkdown) > 0 ||
            !(
              isKottkeArticleUrl(row.url) &&
              KOTTKE_VIDEO_LINK_HINT_RE.test(inlineHtml)
            );
        }

        if (!usedInlineWithVideos) {
          const fetchOpts = isLessWrongArticleUrl(row.url)
            ? { timeoutMs: 30000, maxBytes: LESSWRONG_SSR_MAX_BYTES }
            : { timeoutMs: 25000 };
          const fetched = await fetchFn(row.url, fetchOpts);
          if (fetched.httpStatus < 200 || fetched.httpStatus >= 300) {
            summary.failed++;
            continue;
          }
          if (
            fetched.contentType &&
            !/text\/html|application\/xhtml\+xml/i.test(fetched.contentType)
          ) {
            summary.skippedNoNewVideos++;
            continue;
          }
          if (
            isBlockedOrErrorPage(fetched.html) ||
            assessCompleteness(fetched.html) === "locked"
          ) {
            summary.skippedSafetyGuard++;
            continue;
          }
          const extracted = extractArticleContent(
            fetched.html,
            fetched.finalUrl || row.url,
            { preserveUnresolvedVideoWidgets: true }
          );
          const resolvedMarkdown = extracted.unresolvedVideoWidgets?.length
            ? await resolveExternalVideoWidgets(
                extracted.contentMarkdown,
                extracted.unresolvedVideoWidgets,
                { httpFetch: fetchFn, probeMp4Fps: deps.probeMp4Fps }
              )
            : extracted.contentMarkdown;
          cleanedMarkdown = cleanArticleMarkdown(
            resolvedMarkdown,
            extracted.title || row.title
          );
          newWordCount = extracted.wordCount;
        }

        const videosAfter = countVideoEmbedsInMarkdown(cleanedMarkdown);
        const sigBefore = extractVideoEmbedSignatures(row.contentMarkdown).join("|");
        const sigAfter = extractVideoEmbedSignatures(cleanedMarkdown).join("|");
        if (videosAfter === 0 || (videosAfter <= videosBefore && sigAfter === sigBefore)) {
          summary.skippedNoNewVideos++;
          continue;
        }

        // Safety guard: never overwrite an article if re-extraction lost substantial body text.
        const minAllowedWords = Math.max(
          MIN_BACKFILL_WORDS,
          Math.floor(wordsBefore * MIN_WORD_RETENTION_RATIO)
        );
        if (newWordCount < minAllowedWords) {
          summary.skippedSafetyGuard++;
          continue;
        }

        summary.candidatesWithNewVideos++;
        const record = {
          id: row.id,
          title: row.title,
          publicationName: row.publicationName,
          videosBefore,
          videosAfter,
          wordsBefore,
          wordsAfter: newWordCount,
        };
        summary.updatedArticles.push(record);

        if (options.apply) {
          await updateArticleContent(db, row.id, {
            contentMarkdown: cleanedMarkdown,
            wordCount: newWordCount,
            readingTimeMinutes: Math.max(
              1,
              Math.round(newWordCount / WORDS_PER_MINUTE)
            ),
          });
          summary.updated++;
        }
      } catch {
        summary.failed++;
      }
    }
  });

  await Promise.all(workers);
  summary.updatedArticles.sort((a, b) => b.id - a.id);
  return summary;
}

async function main() {
  const options = parseVideoBackfillArgs(process.argv.slice(2));
  console.log("=== Video Embed Backfill ===");
  console.log(
    `Mode: ${options.apply ? "APPLY (writing to DB)" : "DRY RUN (read-only)"}`
  );
  console.log(
    `Scope: ${options.ids?.length ? `ids=[${options.ids.join(",")}]` : `latest ${options.limit} ok articles`}`
  );

  const summary = await runVideoBackfill(options);
  console.log(
    `Scanned=${summary.scanned} | WithNewVideos=${summary.candidatesWithNewVideos} | Updated=${summary.updated} | NoNewVideos=${summary.skippedNoNewVideos} | SafetySkipped=${summary.skippedSafetyGuard} | Failed=${summary.failed}`
  );

  for (const item of summary.updatedArticles) {
    console.log(
      `  [#${item.id}] (${item.publicationName ?? "unknown"}) ${item.title ?? "Untitled"} | videos ${item.videosBefore}->${item.videosAfter} | words ${item.wordsBefore}->${item.wordsAfter}`
    );
  }
}

if (process.argv[1]?.includes("backfill-videos")) {
  main().catch((err) => {
    console.error("Fatal error during video backfill:", err);
    process.exit(1);
  });
}
