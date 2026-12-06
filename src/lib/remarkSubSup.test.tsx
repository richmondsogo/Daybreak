import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { remarkSubSup } from "./remarkSubSup";

function renderMd(markdown: string): string {
  return renderToStaticMarkup(
    <ReactMarkdown remarkPlugins={[[remarkGfm, { singleTilde: false }], remarkSubSup]}>
      {markdown}
    </ReactMarkdown>
  );
}

describe("remarkSubSup", () => {
  it("renders allowlisted <sup> and <sub> tags including nested links", () => {
    const html = renderMd(
      'Water is H<sub>2</sub>O and citation<sup>[1](https://example.com)</sup> plus x<sup>2</sup>.'
    );
    expect(html).toContain("H<sub>2</sub>O");
    expect(html).toContain('<sup><a href="https://example.com">1</a></sup>');
    expect(html).toContain("x<sup>2</sup>");
  });

  it("renders markdown shorthand ^sup^ and ~sub~ while preserving strikethrough and code", () => {
    const html = renderMd(
      "E = mc^2^ and CO~2~ with ~~deleted~~ and `code^2^` and ~ 50."
    );
    expect(html).toContain("mc<sup>2</sup>");
    expect(html).toContain("CO<sub>2</sub>");
    expect(html).toContain("<del>deleted</del>");
    expect(html).toContain("<code>code^2^</code>");
    expect(html).toContain("and ~ 50.");
  });

  it("does not allow raw HTML attributes or unsafe tags", () => {
    const html = renderMd('<sup onclick="alert(1)">x</sup><script>alert(1)</script>');
    expect(html).not.toContain("<sup");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;sup");
  });
});
