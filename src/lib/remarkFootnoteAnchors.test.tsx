import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { remarkSubSup } from "./remarkSubSup";
import { remarkFootnoteAnchors } from "./remarkFootnoteAnchors";

describe("remarkFootnoteAnchors", () => {
  it("assigns matching fnref and fn IDs for bidirectional in-article footnote navigation without duplicate IDs", () => {
    const md = [
      "First claim<sup>[\\[1\\]](#fn-abc-1)</sup> and repeated citation<sup>[\\[1\\]](#fn-abc-1)</sup>.",
      "",
      "1. <sup>**[^](#fnref-abc-1)**</sup>",
      "",
      "   Citation body here.",
    ].join("\n");

    const html = renderToStaticMarkup(
      <ReactMarkdown
        remarkPlugins={[
          [remarkGfm, { singleTilde: false }],
          remarkSubSup,
          remarkFootnoteAnchors,
        ]}
      >
        {md}
      </ReactMarkdown>
    );

    expect(html).toContain('id="fnref-abc-1"');
    expect(html).toContain('<li id="fn-abc-1"');
    // Only the first reference gets the fnref ID so DOM IDs remain unique
    expect(html.match(/id="fnref-abc-1"/g)).toHaveLength(1);
  });
});
