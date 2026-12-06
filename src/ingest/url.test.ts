import { describe, expect, it } from "vitest";
import { isReadableArticleUrl, normalizeUrl, normalizeWebUrl } from "./url";

describe("normalizeUrl", () => {
  it("strips all query parameters", () => {
    const input = "https://medium.com/@user/story-12345678?source=email-digest&utm_source=test";
    expect(normalizeUrl(input)).toBe("https://medium.com/@user/story-12345678");
  });

  it("forces https scheme from http", () => {
    const input = "http://medium.com/@user/story-12345678";
    expect(normalizeUrl(input)).toBe("https://medium.com/@user/story-12345678");
  });

  it("lowercases the host", () => {
    const input = "https://Medium.COM/@User/Story-12345678";
    expect(normalizeUrl(input)).toBe("https://medium.com/@User/Story-12345678");
  });

  it("strips trailing slash from pathnames", () => {
    const input = "https://medium.com/@user/story-12345678/";
    expect(normalizeUrl(input)).toBe("https://medium.com/@user/story-12345678");
  });

  it("preserves trailing slash for root URL", () => {
    const input = "http://MEDIUM.COM/?ref=home";
    expect(normalizeUrl(input)).toBe("https://medium.com/");
  });

  it("removes URL fragments / hash", () => {
    const input = "https://medium.com/@user/story-12345678?source=email#section-1";
    expect(normalizeUrl(input)).toBe("https://medium.com/@user/story-12345678");
  });
});

describe("normalizeWebUrl", () => {
  it("strips tracking query params while preserving meaningful query params", () => {
    expect(
      normalizeWebUrl(
        "https://Example.COM/post/?id=42&utm_source=rss&fbclid=abc#comments"
      )
    ).toBe("https://example.com/post?id=42");
  });

  it("resolves relative paths against a baseUrl and rejects non-http protocols", () => {
    expect(
      normalizeWebUrl("/2026/12/06/world/story/", "https://lite.cnn.com/")
    ).toBe("https://lite.cnn.com/2026/12/06/world/story");
    expect(normalizeWebUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeWebUrl("mailto:hi@example.com")).toBeNull();
  });
});

describe("isReadableArticleUrl", () => {
  it("rejects video hosts, binaries, and aggregator comment threads", () => {
    expect(isReadableArticleUrl("https://www.youtube.com/watch?v=abc")).toBe(false);
    expect(isReadableArticleUrl("https://example.com/paper.pdf")).toBe(false);
    expect(isReadableArticleUrl("https://news.ycombinator.com/item?id=123")).toBe(false);
    expect(isReadableArticleUrl("https://lobste.rs/s/k23mxz/slug")).toBe(false);
    expect(isReadableArticleUrl("https://seangoedecke.com/ai-math/")).toBe(true);
  });
});
