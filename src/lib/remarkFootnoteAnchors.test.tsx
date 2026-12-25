import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { remarkSubSup } from "./remarkSubSup";
import { remarkFootnoteAnchors } from "./remarkFootnoteAnchors";

describe("remarkFootnoteAnchors", () => {
  it("assigns matching fnref and fn IDs and lifts LessWrong standalone ^ carets into clean inline return links", () => {
    const md = [
      "First claim<sup>[\\[1\\]](#fn-abc-1)</sup> and repeated citation<sup>[\\[1\\]](#fn-abc-1)</sup>.",
      "",
      "1. <sup>**[^](#fnref-abc-1)**</sup>",
      "",
      "   Citation body here.",
      "",
      "2. <sup>**[^](https://www.lesswrong.com/posts/xyz/example#fnref-abc-2)**</sup>",
      "",
      "   Second note from absolute URL.",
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
    expect(html).toContain('<li id="fn-abc-2"');
    // Only the first reference gets the fnref ID so DOM IDs remain unique
    expect(html.match(/id="fnref-abc-1"/g)).toHaveLength(1);
    // Standalone `^` carets are replaced with clean inline `↩` return links
    expect(html).not.toContain(">^<");
    expect(html).toContain('href="#fnref-abc-1"');
    expect(html).toContain('href="#fnref-abc-2"');
    expect(html).toContain(">↩<");
  });

  it("supports Dan Luu (#fn:N) and Substack / Astral Codex Ten (#footnote-1) anchor pairs", () => {
    const md = [
      "Dan claim<sup>[1](#fn:N)</sup> and Scott claim[1](#footnote-1).",
      "",
      "1. Dan note body.",
      "",
      "   [<sup>\\[return\\]</sup>](#fnref:N)",
      "",
      "[1](#footnote-anchor-1)",
      "",
      "Scott note body.",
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

    expect(html).toContain('id="fnref:N"');
    expect(html).toContain('<li id="fn:N"');
    expect(html).toContain('id="footnote-anchor-1"');
    expect(html).toContain('id="footnote-1"');
  });
});
