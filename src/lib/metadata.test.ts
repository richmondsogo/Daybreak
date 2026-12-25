import { describe, expect, it } from "vitest";
import { APP_DESCRIPTION, DEFAULT_PRODUCTION_URL } from "./brand";
import {
  buildArticleMetaDescription,
  computeOgTitleSizing,
  extractPlainTextExcerpt,
  formatArticleByline,
  resolveSiteUrl,
  truncateAtWordBoundary,
} from "./metadata";

describe("resolveSiteUrl", () => {
  it("uses NEXT_PUBLIC_SITE_URL when set", () => {
    expect(
      resolveSiteUrl({
        NEXT_PUBLIC_SITE_URL: "https://daybreak.press",
        NODE_ENV: "production",
      }).origin
    ).toBe("https://daybreak.press");

    expect(
      resolveSiteUrl({
        NEXT_PUBLIC_SITE_URL: "daybreak.press",
      }).origin
    ).toBe("https://daybreak.press");
  });

  it("resolves localhost in development mode", () => {
    expect(resolveSiteUrl({ NODE_ENV: "development" }).origin).toBe(
      "http://localhost:3000"
    );
    expect(
      resolveSiteUrl({ NODE_ENV: "development", PORT: "4123" }).origin
    ).toBe("http://localhost:4123");
  });

  it("prefers Vercel preview branch URL during preview deployments", () => {
    expect(
      resolveSiteUrl({
        NODE_ENV: "production",
        VERCEL_ENV: "preview",
        VERCEL_BRANCH_URL: "daybreak-git-step-36.vercel.app",
        VERCEL_PROJECT_PRODUCTION_URL: "daybreak-reader.vercel.app",
      }).origin
    ).toBe("https://daybreak-git-step-36.vercel.app");
  });

  it("uses VERCEL_PROJECT_PRODUCTION_URL in production and falls back to canonical URL", () => {
    expect(
      resolveSiteUrl({
        NODE_ENV: "production",
        VERCEL_ENV: "production",
        VERCEL_PROJECT_PRODUCTION_URL: "read.daybreak.dev",
      }).origin
    ).toBe("https://read.daybreak.dev");

    expect(resolveSiteUrl({ NODE_ENV: "production" }).origin).toBe(
      new URL(DEFAULT_PRODUCTION_URL).origin
    );
  });
});

describe("truncateAtWordBoundary", () => {
  it("keeps short strings intact and collapses internal whitespace", () => {
    expect(truncateAtWordBoundary("  Quiet   daily\nreader. ", 50)).toBe(
      "Quiet daily reader."
    );
  });

  it("cuts cleanly at word boundaries without trailing punctuation before ellipsis", () => {
    const text =
      "Essays, engineering, culture, and news — gathered daily into one quiet reader.";
    expect(truncateAtWordBoundary(text, 40)).toBe(
      "Essays, engineering, culture, and news…"
    );
  });
});

describe("formatArticleByline", () => {
  it("combines author, publication, and reading time", () => {
    expect(
      formatArticleByline({
        authorName: "Jason Kottke",
        publicationName: "Kottke.org",
        readingTimeMinutes: 4,
      })
    ).toBe("Jason Kottke in Kottke.org · 4 min read");
  });

  it("avoids repeating identical author and publication names", () => {
    expect(
      formatArticleByline({
        authorName: "Sean Goedecke",
        publicationName: "sean goedecke",
        readingTimeMinutes: 7,
      })
    ).toBe("Sean Goedecke · 7 min read");
  });

  it("handles missing author or missing reading time", () => {
    expect(
      formatArticleByline({
        authorName: null,
        publicationName: "LessWrong",
        readingTimeMinutes: 12,
      })
    ).toBe("LessWrong · 12 min read");

    expect(
      formatArticleByline({
        authorName: "Ada Lovelace",
        publicationName: null,
        readingTimeMinutes: null,
      })
    ).toBe("Ada Lovelace");

    expect(formatArticleByline({})).toBeNull();
  });
});

describe("extractPlainTextExcerpt & buildArticleMetaDescription", () => {
  it("prefers a validated subtitle over markdown body and snippet", () => {
    const desc = buildArticleMetaDescription({
      title: "Why Small Tools Last",
      subtitle: "  Software that respects your attention tends to outlive trends. ",
      snippet: "Should not be preferred when subtitle exists.",
      contentMarkdown: "Body paragraph that should not override subtitle.",
    });
    expect(desc).toBe(
      "Software that respects your attention tends to outlive trends."
    );
  });

  it("extracts the first clean prose paragraph when subtitle is absent", () => {
    const markdown = [
      "# Why Small Tools Last",
      "",
      "Intro Section",
      "=============",
      "",
      '[Demo Talk](https://www.youtube.com/watch?v=W4LvgKvMwTY "daybreak-video")',
      "",
      "![Hero photo](https://example.com/hero.jpg)",
      "",
      "Most modern software tries to be an entire [operating system](https://example.com) instead of doing **one job** well.",
      "",
      "Second paragraph.",
    ].join("\n");

    expect(extractPlainTextExcerpt(markdown, "Why Small Tools Last")).toBe(
      "Most modern software tries to be an entire operating system instead of doing one job well."
    );

    expect(
      buildArticleMetaDescription({
        title: "Why Small Tools Last",
        subtitle: null,
        contentMarkdown: markdown,
      })
    ).toBe(
      "Most modern software tries to be an entire operating system instead of doing one job well."
    );
  });

  it("falls back to non-duplicate snippet, then byline, then Daybreak description", () => {
    expect(
      buildArticleMetaDescription({
        title: "Photo Essay",
        subtitle: null,
        snippet: "A quiet look inside Tokyo bookshops at dawn.",
        contentMarkdown: "![Photo](https://example.com/1.jpg)",
      })
    ).toBe("A quiet look inside Tokyo bookshops at dawn.");

    expect(
      buildArticleMetaDescription({
        title: "Photo Essay",
        subtitle: null,
        snippet: "Photo Essay",
        authorName: "Tunde",
        publicationName: "Arts & Letters Daily",
        readingTimeMinutes: 5,
        contentMarkdown: "![Photo](https://example.com/1.jpg)",
      })
    ).toBe("Tunde in Arts & Letters Daily · 5 min read");

    expect(
      buildArticleMetaDescription({
        title: "Empty Entry",
        subtitle: null,
        snippet: null,
        contentMarkdown: "",
      })
    ).toBe(APP_DESCRIPTION);
  });
});

describe("computeOgTitleSizing", () => {
  it("steps down font size smoothly as titles grow and clamps extreme headlines", () => {
    expect(computeOgTitleSizing("Short Title").fontSize).toBe(60);
    expect(
      computeOgTitleSizing(
        "A Medium-Length Editorial Essay Headline About Quiet Reading Tools"
      ).fontSize
    ).toBe(50);

    const longHeadline =
      "An Unusually Long Headline That Explores How Independent Blogs, Curated Digests, Essays, And Print Traditions Shape Quiet Digital Reading Rooms Across The Open Web";
    const sized = computeOgTitleSizing(longHeadline);
    expect(sized.fontSize).toBe(40);
    expect(sized.text.length).toBeLessThanOrEqual(128);
    expect(sized.text.endsWith("…")).toBe(true);
  });
});
