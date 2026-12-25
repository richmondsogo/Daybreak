import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArticleTable, computeTableColumnLayout } from "./article-table";

function renderTableMarkdown(md: string): string {
  return renderToStaticMarkup(
    <ReactMarkdown
      remarkPlugins={[[remarkGfm, { singleTilde: false }]]}
      components={{
        table: ({ node, ...props }) => <ArticleTable node={node} {...props} />,
      }}
    >
      {md}
    </ReactMarkdown>
  );
}

describe("ArticleTable", () => {
  it("gives wide multi-column prose matrices comfortable proportional column widths so cells are never crushed", () => {
    const mitosisMd = [
      "| cell phase | subphase | duration | events | chromosome state | connected to | connection strength |",
      "| --- | --- | --- | --- | --- | --- | --- |",
      "| interphase | gap 1 (G1) | ~8 hr | at the beginning, the cell membrane finishes dividing; ordinary cell activity; RNA transcription and normal cellular growth proceed steadily | decondensed & fragile under ex vivo shear forces | in early G1, some surface-to-surface chromosome sticking; nuclear membrane at multiple points; some links at the nucleolus | (the membrane is probably easily destructible; connected to the sister chromatid by cohesins along its length and by topological entanglement across the genome during progression through the cycle) |",
    ].join("\n");

    const html = renderTableMarkdown(mitosisMd);
    expect(html).toContain("<colgroup>");
    expect(html).toContain("article-table-wrap");
    expect(html).not.toContain("article-table-empty-head");

    const colMatches = Array.from(html.matchAll(/<col style="width:(\d+)px"/g)).map(
      (m) => Number(m[1])
    );
    expect(colMatches).toHaveLength(7);
    // Short columns stay compact while dense prose columns get generous widths
    expect(colMatches[2]).toBeLessThan(120); // duration
    expect(colMatches[3]).toBeGreaterThanOrEqual(200); // events
    expect(colMatches[6]).toBeGreaterThanOrEqual(240); // connection strength
    const total = colMatches.reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(1000);
    expect(html).toContain(`min-width:${total}px`);
  });

  it("keeps compact 4-column numeric tables within the reading column with no unnecessary overflow", () => {
    const compactMd = [
      "| Substitutes | correct | switched | another node |",
      "| --- | --- | --- | --- |",
      "| Zeroing every step | 22–34% | 15–24% | 46–59% |",
      "| Noise of matched size | 31–45% | 20–36% | 22–49% |",
    ].join("\n");

    const html = renderTableMarkdown(compactMd);
    const minWidthMatch = html.match(/min-width:(\d+)px/);
    expect(minWidthMatch).not.toBeNull();
    expect(Number(minWidthMatch![1])).toBeLessThan(672);
  });

  it("marks headerless tables (all-empty <th> cells) so stray empty header bars stay hidden", () => {
    const headerlessMd = [
      "|  |  |",
      "| --- | --- |",
      "| Left cell | Right cell |",
    ].join("\n");

    const html = renderTableMarkdown(headerlessMd);
    expect(html).toContain("article-table-empty-head");
  });

  it("handles undefined/empty HAST nodes safely", () => {
    expect(computeTableColumnLayout(undefined)).toEqual({
      colWidths: [],
      totalMinWidth: 0,
      hasEmptyHeader: false,
    });
  });
});
