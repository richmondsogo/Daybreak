// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  clampRatio,
  clearArticleProgress,
  clearLastActiveArticleId,
  computeScrollTarget,
  getArticleProgress,
  getLastActiveArticleId,
  LAST_ACTIVE_ARTICLE_STORAGE_KEY,
  MAX_SAVED_PROGRESS_ENTRIES,
  MIN_SAVE_SCROLL_PX,
  READING_PROGRESS_STORAGE_KEY,
  saveArticleProgress,
  setLastActiveArticleId,
} from "./readingProgress";

describe("readingProgress", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("clamps ratios to [0, 1] and computes scroll targets cleanly", () => {
    expect(clampRatio(-0.5)).toBe(0);
    expect(clampRatio(0.45)).toBe(0.45);
    expect(clampRatio(1.4)).toBe(1);
    expect(clampRatio(Number.NaN)).toBe(0);

    expect(
      computeScrollTarget({ ratio: 0.5, scrollTop: 500, updatedAt: 1 }, 1200)
    ).toBe(600);
    expect(
      computeScrollTarget({ ratio: 0.5, scrollTop: 500, updatedAt: 1 }, 0)
    ).toBe(0);
  });

  it("persists and restores per-article reading progress", () => {
    saveArticleProgress(42, 600, 1200, 1000);
    expect(getArticleProgress(42)).toEqual({
      ratio: 0.5,
      scrollTop: 600,
      updatedAt: 1000,
    });

    // Scrolling back near the top clears the saved entry.
    saveArticleProgress(42, MIN_SAVE_SCROLL_PX - 1, 1200, 2000);
    expect(getArticleProgress(42)).toBeNull();
  });

  it("evicts oldest entries when exceeding MAX_SAVED_PROGRESS_ENTRIES", () => {
    for (let i = 1; i <= MAX_SAVED_PROGRESS_ENTRIES + 5; i++) {
      saveArticleProgress(i, 400, 1000, i * 10);
    }

    expect(getArticleProgress(1)).toBeNull();
    expect(getArticleProgress(5)).toBeNull();
    expect(getArticleProgress(6)).not.toBeNull();
    expect(getArticleProgress(MAX_SAVED_PROGRESS_ENTRIES + 5)).not.toBeNull();
  });

  it("recovers safely from corrupted localStorage payloads", () => {
    window.localStorage.setItem(READING_PROGRESS_STORAGE_KEY, "{bad-json");
    expect(getArticleProgress(1)).toBeNull();

    window.localStorage.setItem(
      READING_PROGRESS_STORAGE_KEY,
      JSON.stringify({
        "10": { ratio: 0.3, scrollTop: 300, updatedAt: 500 },
        badKey: { ratio: 0.5, scrollTop: 100, updatedAt: 1 },
        "11": { ratio: "nope", scrollTop: 100, updatedAt: 1 },
      })
    );
    expect(getArticleProgress(10)).toEqual({
      ratio: 0.3,
      scrollTop: 300,
      updatedAt: 500,
    });
    expect(getArticleProgress(11)).toBeNull();

    clearArticleProgress(10);
    expect(getArticleProgress(10)).toBeNull();
  });

  it("tracks and clears the last active article id", () => {
    expect(getLastActiveArticleId()).toBeNull();

    setLastActiveArticleId(7);
    expect(getLastActiveArticleId()).toBe(7);

    clearLastActiveArticleId();
    expect(getLastActiveArticleId()).toBeNull();

    window.localStorage.setItem(LAST_ACTIVE_ARTICLE_STORAGE_KEY, "invalid");
    expect(getLastActiveArticleId()).toBeNull();
  });
});
