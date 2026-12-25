// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MAX_LOCAL_READ_IDS,
  READ_STATE_STORAGE_KEY,
  getReadArticleIdsSnapshot,
  markArticleReadInBrowser,
  markArticleUnreadInBrowser,
  resetBrowserReadStateForTests,
  subscribeToReadState,
  toggleArticleReadInBrowser,
} from "./read-state-context";

afterEach(() => {
  resetBrowserReadStateForTests();
});

describe("browser localStorage read state", () => {
  it("persists marked IDs in localStorage, notifies subscribers, and enforces the 2000-ID cap", () => {
    const onStoreChange = vi.fn();
    const unsubscribe = subscribeToReadState(onStoreChange);

    expect(getReadArticleIdsSnapshot().size).toBe(0);

    markArticleReadInBrowser(42);
    expect(getReadArticleIdsSnapshot().has(42)).toBe(true);
    expect(onStoreChange).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(READ_STATE_STORAGE_KEY)).toBe("[42]");

    // Idempotent for already-read articles: does not re-emit or duplicate.
    markArticleReadInBrowser(42);
    expect(onStoreChange).toHaveBeenCalledTimes(1);

    const seed = Array.from({ length: MAX_LOCAL_READ_IDS }, (_, idx) => idx + 100);
    window.localStorage.setItem(READ_STATE_STORAGE_KEY, JSON.stringify(seed));
    markArticleReadInBrowser(9999);

    const snapshot = getReadArticleIdsSnapshot();
    expect(snapshot.size).toBe(MAX_LOCAL_READ_IDS);
    expect(snapshot.has(100)).toBe(false);
    expect(snapshot.has(9999)).toBe(true);

    unsubscribe();
  });

  it("ignores malformed localStorage payloads without throwing", () => {
    window.localStorage.setItem(READ_STATE_STORAGE_KEY, "{not-valid-json");
    expect(getReadArticleIdsSnapshot().size).toBe(0);

    window.localStorage.setItem(
      READ_STATE_STORAGE_KEY,
      JSON.stringify(["bad", -5, 0, 12.5, 17, 17, 23])
    );
    const snapshot = getReadArticleIdsSnapshot();
    expect([...snapshot]).toEqual([17, 23]);
  });

  it("marks articles unread and toggles local read state cleanly", () => {
    const onStoreChange = vi.fn();
    const unsubscribe = subscribeToReadState(onStoreChange);

    expect(toggleArticleReadInBrowser(7)).toBe(true);
    expect(getReadArticleIdsSnapshot().has(7)).toBe(true);
    expect(onStoreChange).toHaveBeenCalledTimes(1);

    expect(toggleArticleReadInBrowser(7)).toBe(false);
    expect(getReadArticleIdsSnapshot().has(7)).toBe(false);
    expect(onStoreChange).toHaveBeenCalledTimes(2);

    // Unmarking an already-unread ID is a no-op
    markArticleUnreadInBrowser(7);
    expect(onStoreChange).toHaveBeenCalledTimes(2);

    unsubscribe();
  });
});
