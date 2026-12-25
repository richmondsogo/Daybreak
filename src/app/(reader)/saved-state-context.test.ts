// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  getSavedArticleIdsSnapshot,
  MAX_LOCAL_SAVED_IDS,
  resetBrowserSavedStateForTests,
  saveArticleInBrowser,
  SAVED_STATE_STORAGE_KEY,
  toggleArticleSavedInBrowser,
  unsaveArticleInBrowser,
} from "./saved-state-context";

describe("saved-state-context browser storage", () => {
  afterEach(() => {
    resetBrowserSavedStateForTests();
  });

  it("saves, unsaves, and toggles article IDs per browser in localStorage", () => {
    expect(getSavedArticleIdsSnapshot().size).toBe(0);

    saveArticleInBrowser(42);
    saveArticleInBrowser(99);
    saveArticleInBrowser(42); // deduplicated

    expect(Array.from(getSavedArticleIdsSnapshot())).toEqual([42, 99]);
    expect(
      JSON.parse(window.localStorage.getItem(SAVED_STATE_STORAGE_KEY) || "[]")
    ).toEqual([42, 99]);

    unsaveArticleInBrowser(42);
    expect(Array.from(getSavedArticleIdsSnapshot())).toEqual([99]);

    expect(toggleArticleSavedInBrowser(99)).toBe(false);
    expect(getSavedArticleIdsSnapshot().has(99)).toBe(false);

    expect(toggleArticleSavedInBrowser(7)).toBe(true);
    expect(getSavedArticleIdsSnapshot().has(7)).toBe(true);
  });

  it("ignores invalid IDs and malformed localStorage payloads safely", () => {
    window.localStorage.setItem(SAVED_STATE_STORAGE_KEY, "{not-valid-json");
    expect(getSavedArticleIdsSnapshot().size).toBe(0);

    saveArticleInBrowser(0);
    saveArticleInBrowser(-3);
    saveArticleInBrowser(1.5);
    expect(getSavedArticleIdsSnapshot().size).toBe(0);
  });

  it("caps stored IDs to MAX_LOCAL_SAVED_IDS keeping the most recent entries", () => {
    for (let i = 1; i <= MAX_LOCAL_SAVED_IDS + 5; i++) {
      saveArticleInBrowser(i);
    }
    const ids = Array.from(getSavedArticleIdsSnapshot());
    expect(ids).toHaveLength(MAX_LOCAL_SAVED_IDS);
    expect(ids[0]).toBe(6);
    expect(ids[ids.length - 1]).toBe(MAX_LOCAL_SAVED_IDS + 5);
  });
});
