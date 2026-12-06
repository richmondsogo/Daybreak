import { beforeEach, describe, expect, it } from "vitest";
import type { ReaderArticle } from "./articles";
import {
  clearArticleCache,
  getCachedArticle,
  markCachedArticleRead,
  setCachedArticle,
} from "./articleCache";

function makeArticle(id: number, isRead = false): ReaderArticle {
  return {
    id,
    title: `Article ${id}`,
    subtitle: null,
    snippet: null,
    authorName: "Author",
    publicationName: null,
    readingTimeMinutes: 4,
    url: `https://example.com/${id}`,
    contentMarkdown: `Body ${id}`,
    isRead,
  };
}

describe("db/articleCache", () => {
  beforeEach(() => {
    clearArticleCache();
  });

  it("evicts the least recently used entry when exceeding capacity", () => {
    const t0 = 1_000;
    for (let i = 1; i <= 50; i++) {
      setCachedArticle(i, makeArticle(i), t0);
    }

    // Touch article 1 so article 2 becomes the oldest entry.
    expect(getCachedArticle(1, t0 + 10)?.id).toBe(1);

    setCachedArticle(51, makeArticle(51), t0 + 20);

    expect(getCachedArticle(2, t0 + 30)).toBeUndefined();
    expect(getCachedArticle(1, t0 + 30)?.id).toBe(1);
    expect(getCachedArticle(51, t0 + 30)?.id).toBe(51);
  });

  it("expires cached entries after TTL", () => {
    const t0 = 10_000;
    setCachedArticle(7, makeArticle(7), t0);

    expect(getCachedArticle(7, t0 + 5 * 60 * 1000 - 1)?.id).toBe(7);
    expect(getCachedArticle(7, t0 + 5 * 60 * 1000)).toBeUndefined();
  });

  it("updates cached isRead in place via markCachedArticleRead", () => {
    const t0 = 20_000;
    setCachedArticle(12, makeArticle(12, false), t0);
    markCachedArticleRead(12);

    expect(getCachedArticle(12, t0 + 100)?.isRead).toBe(true);
  });
});
