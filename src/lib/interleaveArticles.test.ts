import { describe, expect, it } from "vitest";
import { interleaveArticles } from "./interleaveArticles";

function providerOf(item: { publicationName?: string | null; authorName?: string | null }) {
  return (item.publicationName?.trim() || item.authorName?.trim() || "").toLowerCase();
}

describe("interleaveArticles", () => {
  it("spreads clumped providers without adjacent duplicates while keeping old items below the fresh batch", () => {
    const fresh = [
      ...Array.from({ length: 5 }, (_, i) => ({ id: i + 1, publicationName: "Lite CNN", authorName: null })),
      ...Array.from({ length: 4 }, (_, i) => ({ id: i + 6, publicationName: "Brutalist Report", authorName: null })),
      ...Array.from({ length: 3 }, (_, i) => ({ id: i + 10, publicationName: "MetaFilter", authorName: null })),
      ...Array.from({ length: 3 }, (_, i) => ({ id: i + 13, publicationName: "Lobsters", authorName: null })),
    ];
    const older = Array.from({ length: 12 }, (_, i) => ({
      id: 100 + i,
      publicationName: `Older Pub ${i}`,
      authorName: null,
    }));

    const out = interleaveArticles([...fresh, ...older], 24);
    expect(out).toHaveLength(fresh.length + older.length);

    // No adjacent items from the same provider across the entire list
    for (let i = 1; i < out.length; i++) {
      expect(providerOf(out[i])).not.toBe(providerOf(out[i - 1]));
    }

    // All 4 fresh providers appear within the first 4 rows instead of ping-ponging 2 providers
    expect(new Set(out.slice(0, 4).map(providerOf))).toEqual(
      new Set(["lite cnn", "brutalist report", "metafilter", "lobsters"])
    );

    // Fresh batch stays in the top half above the older tail
    const firstOlderIndex = out.findIndex((item) => item.id >= 100);
    expect(firstOlderIndex).toBeGreaterThanOrEqual(4);
  });

  it("falls back to authorName when publicationName is missing", () => {
    const input = [
      { id: 1, publicationName: null, authorName: "Alice" },
      { id: 2, publicationName: "", authorName: "Alice" },
      { id: 3, publicationName: null, authorName: "Bob" },
    ];

    const out = interleaveArticles(input);
    expect(out.map((x) => x.id)).toEqual([1, 3, 2]);
  });

  it("handles empty arrays and single-provider tails cleanly", () => {
    expect(interleaveArticles([])).toEqual([]);

    const singleProvider = [
      { id: 1, publicationName: "Kottke.org", authorName: null },
      { id: 2, publicationName: "Kottke.org", authorName: null },
    ];
    expect(interleaveArticles(singleProvider).map((x) => x.id)).toEqual([1, 2]);
  });
});
