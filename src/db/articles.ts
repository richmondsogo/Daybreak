import { eq, lt, and, count, desc, asc, isNull, inArray, SQL } from "drizzle-orm";
import { articles } from "./schema";
import type { DbClient } from "./client";

export type FetchStatus = "ok" | "partial" | "failed";

export function getFetchStatusRank(
  status: FetchStatus | null | undefined
): number {
  if (status === "ok") return 3;
  if (status === "partial") return 2;
  if (status === "failed") return 1;
  return 0; // fallback
}

export type InsertArticle = typeof articles.$inferInsert;

export async function upsertArticle(db: DbClient, article: InsertArticle) {
  const existing = await db
    .select()
    .from(articles)
    .where(eq(articles.url, article.url))
    .get();

  if (!existing) {
    const inserted = await db
      .insert(articles)
      .values(article)
      .returning()
      .get();
    return { row: inserted, action: "inserted" as const };
  }

  const existingRank = getFetchStatusRank(
    existing.fetchStatus as FetchStatus | null | undefined
  );
  const newRank = getFetchStatusRank(
    article.fetchStatus as FetchStatus | null | undefined
  );

  if (newRank >= existingRank) {
    const updated = await db
      .update(articles)
      .set({
        title: article.title,
        authorName: article.authorName,
        authorHandle: article.authorHandle,
        publicationName: article.publicationName,
        snippet: article.snippet,
        subtitle:
          article.subtitle !== null && article.subtitle !== undefined
            ? article.subtitle
            : existing.subtitle,
        contentMarkdown: article.contentMarkdown,
        wordCount: article.wordCount,
        readingTimeMinutes: article.readingTimeMinutes,
        memberOnly: article.memberOnly,
        fetchStatus: article.fetchStatus,
        fetchedVia: article.fetchedVia,
        thumbnailUrl: article.thumbnailUrl,
        claps: article.claps,
        responses: article.responses,
        publishedDate: article.publishedDate,
        updatedAt: article.updatedAt ?? new Date().toISOString(),
      })
      .where(eq(articles.url, article.url))
      .returning()
      .get();

    return { row: updated, action: "updated" as const };
  }

  return { row: existing, action: "unchanged" as const };
}

export async function setArticleRead(
  db: DbClient,
  id: number,
  isRead: boolean
) {
  return await db
    .update(articles)
    .set({ isRead, updatedAt: new Date().toISOString() })
    .where(eq(articles.id, id))
    .returning()
    .get();
}

export async function setArticleSaved(
  db: DbClient,
  id: number,
  isSaved: boolean
) {
  return await db
    .update(articles)
    .set({ isSaved, updatedAt: new Date().toISOString() })
    .where(eq(articles.id, id))
    .returning()
    .get();
}

function purgeCandidatesCondition(olderThanIso: string): SQL {
  return and(
    lt(articles.ingestedAt, olderThanIso),
    eq(articles.isSaved, false)
  )!;
}

export async function countPurgeCandidates(
  db: DbClient,
  olderThanIso: string
): Promise<number> {
  const result = await db
    .select({ value: count() })
    .from(articles)
    .where(purgeCandidatesCondition(olderThanIso))
    .get();
  return result?.value ?? 0;
}

export async function purgeOldArticles(
  db: DbClient,
  olderThanIso: string
): Promise<number> {
  const result = await db
    .delete(articles)
    .where(purgeCandidatesCondition(olderThanIso))
    .run();

  return result.rowsAffected;
}

export const DEFAULT_SIDEBAR_ARTICLE_LIMIT = 500;

export async function listArticles(
  db: DbClient,
  options: { limit?: number } = {}
) {
  const limit = options.limit ?? DEFAULT_SIDEBAR_ARTICLE_LIMIT;
  return await db
    .select({
      id: articles.id,
      url: articles.url,
      title: articles.title,
      authorName: articles.authorName,
      publicationName: articles.publicationName,
      readingTimeMinutes: articles.readingTimeMinutes,
      thumbnailUrl: articles.thumbnailUrl,
      isRead: articles.isRead,
      isSaved: articles.isSaved,
    })
    .from(articles)
    .orderBy(desc(articles.ingestedAt))
    .limit(limit)
    .all();
}

export type ListedArticle = Awaited<ReturnType<typeof listArticles>>[number];

export interface SidebarArticle {
  id: number;
  url: string;
  title: string | null;
  authorName?: string | null;
  publicationName?: string | null;
  readingTimeMinutes?: number | null;
  thumbnailUrl?: string | null;
}

export const MAX_SIDEBAR_THUMBNAIL_PREWARMS = 6;

/**
 * Strips unused DB flags (`isRead`, `isSaved` — read/saved state is strictly browser-local)
 * and trims `null` keys + deep `thumbnailUrl`s beyond the top idle-prefetch window so the
 * serialized RSC payload stays compact on every reader page.
 */
export function toSidebarArticles(
  rows: readonly ListedArticle[],
  options: { maxThumbnails?: number } = {}
): SidebarArticle[] {
  const maxThumbnails = options.maxThumbnails ?? MAX_SIDEBAR_THUMBNAIL_PREWARMS;
  return rows.map((row, index) => {
    const item: SidebarArticle = {
      id: row.id,
      url: row.url,
      title: row.title,
    };
    if (row.authorName) {
      item.authorName = row.authorName;
    }
    if (row.publicationName) {
      item.publicationName = row.publicationName;
    }
    if (row.readingTimeMinutes != null) {
      item.readingTimeMinutes = row.readingTimeMinutes;
    }
    if (index < maxThumbnails && row.thumbnailUrl) {
      item.thumbnailUrl = row.thumbnailUrl;
    }
    return item;
  });
}

export async function getArticleById(db: DbClient, id: number) {
  return await db
    .select()
    .from(articles)
    .where(eq(articles.id, id))
    .get();
}

export async function getArticleForReader(db: DbClient, id: number) {
  return await db
    .select({
      id: articles.id,
      title: articles.title,
      subtitle: articles.subtitle,
      snippet: articles.snippet,
      authorName: articles.authorName,
      publicationName: articles.publicationName,
      readingTimeMinutes: articles.readingTimeMinutes,
      url: articles.url,
      contentMarkdown: articles.contentMarkdown,
      isRead: articles.isRead,
    })
    .from(articles)
    .where(eq(articles.id, id))
    .get();
}

export type ReaderArticle = NonNullable<
  Awaited<ReturnType<typeof getArticleForReader>>
>;

export async function setArticleSubtitle(
  db: DbClient,
  id: number,
  subtitle: string
) {
  return await db
    .update(articles)
    .set({ subtitle, updatedAt: new Date().toISOString() })
    .where(eq(articles.id, id))
    .returning()
    .get();
}

export async function updateArticleContent(
  db: DbClient,
  id: number,
  data: {
    contentMarkdown: string;
    wordCount: number;
    readingTimeMinutes: number;
  }
) {
  return await db
    .update(articles)
    .set({
      contentMarkdown: data.contentMarkdown,
      wordCount: data.wordCount,
      readingTimeMinutes: data.readingTimeMinutes,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(articles.id, id))
    .returning()
    .get();
}

export async function listRecentArticlesForBackfill(
  db: DbClient,
  options: { limit?: number; ids?: number[] } = {}
) {
  const baseQuery = db
    .select({
      id: articles.id,
      url: articles.url,
      title: articles.title,
      publicationName: articles.publicationName,
      contentMarkdown: articles.contentMarkdown,
      wordCount: articles.wordCount,
    })
    .from(articles);

  if (options.ids && options.ids.length > 0) {
    return await baseQuery
      .where(inArray(articles.id, options.ids))
      .orderBy(desc(articles.ingestedAt))
      .all();
  }

  return await baseQuery
    .where(eq(articles.fetchStatus, "ok"))
    .orderBy(desc(articles.ingestedAt))
    .limit(options.limit ?? 150)
    .all();
}

export async function listArticlesMissingSubtitle(db: DbClient) {
  return await db
    .select({
      id: articles.id,
      url: articles.url,
      title: articles.title,
      snippet: articles.snippet,
      fetchedVia: articles.fetchedVia,
    })
    .from(articles)
    .where(isNull(articles.subtitle))
    .orderBy(asc(articles.id))
    .all();
}

export async function getExistingOkArticleUrls(
  db: DbClient,
  urls: string[]
): Promise<Set<string>> {
  const result = new Set<string>();
  if (urls.length === 0) {
    return result;
  }

  const CHUNK_SIZE = 200;
  for (let i = 0; i < urls.length; i += CHUNK_SIZE) {
    const chunk = urls.slice(i, i + CHUNK_SIZE);
    const rows = await db
      .select({ url: articles.url })
      .from(articles)
      .where(and(inArray(articles.url, chunk), eq(articles.fetchStatus, "ok")))
      .all();
    for (const row of rows) {
      result.add(row.url);
    }
  }

  return result;
}
