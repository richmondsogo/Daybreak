import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ArticleSkeleton } from "./article-skeleton";

describe("ArticleSkeleton", () => {
  it("renders real title, metadata, and shimmer body bars when given optimistic article metadata", () => {
    const html = renderToStaticMarkup(
      <ArticleSkeleton
        article={{
          title: "Slow networks deserve instant feedback",
          authorName: "Ada Lovelace",
          publicationName: "Daybreak Notes",
          readingTimeMinutes: 6,
        }}
        onBack={() => {}}
      />
    );

    expect(html).toContain("Slow networks deserve instant feedback");
    expect(html).toContain("Ada Lovelace in Daybreak Notes · 6 min read");
    expect(html).toContain("skeleton-bar");
    expect(html).toContain("<button");
    expect(html).toContain('aria-busy="true"');
  });

  it("renders full title, meta, and body shimmer bars when no optimistic article is passed", () => {
    const html = renderToStaticMarkup(<ArticleSkeleton />);

    expect(html).toContain('aria-label="Loading article"');
    expect(html).toContain("skeleton-bar");
    expect(html).toContain('href="/"');
  });
});
