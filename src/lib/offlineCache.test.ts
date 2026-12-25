import { describe, expect, it } from "vitest";
import {
  buildOfflineWarmUrls,
  extractCachedArticleIdsFromUrls,
} from "./offlineCache";

describe("offlineCache", () => {
  it("prioritizes saved articles ahead of recent feed articles without duplicates", () => {
    const urls = buildOfflineWarmUrls({
      articleIds: [10, 9, 8, 7, 6],
      savedArticleIds: new Set([42, 9]),
      maxRecent: 3,
    });

    expect(urls).toEqual([
      "/read/42",
      "/read/9",
      "/read/10",
      "/read/8",
      "/read/7",
    ]);
  });

  it("respects saveData and slow connections when scheduling background offline warming", () => {
    expect(
      buildOfflineWarmUrls({
        articleIds: [1, 2, 3],
        savedArticleIds: new Set([42]),
        connection: { saveData: true, effectiveType: "4g" },
      })
    ).toEqual([]);

    expect(
      buildOfflineWarmUrls({
        articleIds: [1, 2, 3],
        savedArticleIds: new Set([42]),
        connection: { effectiveType: "2g" },
      })
    ).toEqual([]);

    expect(
      buildOfflineWarmUrls({
        articleIds: [1, 2, 3, 4, 5, 6],
        savedArticleIds: new Set([42]),
        connection: { effectiveType: "3g" },
        maxRecent: 12,
      })
    ).toEqual(["/read/42", "/read/1", "/read/2", "/read/3", "/read/4"]);
  });

  it("extracts deduplicated article IDs from cached full URLs and relative paths", () => {
    const ids = extractCachedArticleIdsFromUrls([
      "https://daybreak-reader.vercel.app/",
      "https://daybreak-reader.vercel.app/read/1709",
      "https://daybreak-reader.vercel.app/read/1709?_rsc=abc123",
      "/read/1711",
      "https://daybreak-reader.vercel.app/offline",
      "https://daybreak-reader.vercel.app/read/not-a-number",
    ]);

    expect(ids.sort((a, b) => a - b)).toEqual([1709, 1711]);
  });
});
