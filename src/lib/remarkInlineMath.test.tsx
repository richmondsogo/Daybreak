import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { remarkInlineMath } from "./remarkInlineMath";

function renderMd(markdown: string): string {
  return renderToStaticMarkup(
    <ReactMarkdown
      remarkPlugins={[[remarkGfm, { singleTilde: false }], remarkInlineMath]}
    >
      {markdown}
    </ReactMarkdown>
  );
}

describe("remarkInlineMath", () => {
  it("converts leaked MathJax/LaTeX text commands, Greek letters, accents, and scripts cleanly", () => {
    expect(renderMd("more \\\\mathrm{Mg^{2+}} ions")).toBe(
      "<p>more Mg<sup>2+</sup> ions</p>"
    );
    expect(renderMd("maps into \\\\mathbb{R}^{d \\\\times 2} space")).toBe(
      "<p>maps into ℝ<sup>d × 2</sup> space</p>"
    );
    expect(renderMd("parameters \\\\beta, \\\\bar{F}, and \\\\hat{h} at 3 \\\\times10^{12}")).toBe(
      "<p>parameters β, F\u0304, and h\u0302 at 3 ×10<sup>12</sup></p>"
    );
    expect(renderMd("complexity O(\\\\sqrt{n}) and \\\\textsf{coNP}")).toBe(
      "<p>complexity O(√n) and coNP</p>"
    );
  });

  it("leaves code blocks, inline code, and ordinary prose backslashes untouched", () => {
    const codeHtml = renderMd("`\\mathrm{Mg^{2+}}` and `\\beta`");
    expect(codeHtml).toContain("<code>\\mathrm{Mg^{2+}}</code>");
    expect(codeHtml).toContain("<code>\\beta</code>");

    const plainHtml = renderMd("ordinary prose with a^b and snake_case_var stays intact");
    expect(plainHtml).toContain("a^b and snake_case_var");
    expect(plainHtml).not.toContain("<sup>");
    expect(plainHtml).not.toContain("<sub>");
  });
});
