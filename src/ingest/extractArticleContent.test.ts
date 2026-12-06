import { describe, expect, it } from "vitest";
import { extractArticleContent } from "./extractArticleContent";
import { readFileSync } from "fs";
import { join } from "path";

describe("extractArticleContent", () => {
  it("extracts content from free-direct.html", () => {
    const html = readFileSync(join(process.cwd(), "fixtures/html/free-direct.html"), "utf-8");
    const result = extractArticleContent(html, "https://medium.com/test");

    expect(result.contentMarkdown).toBeTruthy();
    expect(result.contentMarkdown.length).toBeGreaterThan(100);
    // free-direct is ~1500 words or so. 800-3000 is safe.
    expect(result.wordCount).toBeGreaterThan(800);
    expect(result.wordCount).toBeLessThan(3000);
    expect(result.title).toBeTruthy();
    expect(result.title).not.toMatch(/Sign in|Get started/i);
  });

  it("extracts content and strips chrome from member-freedium-mirror.html", () => {
    const html = readFileSync(join(process.cwd(), "fixtures/html/member-freedium-mirror.html"), "utf-8");
    const result = extractArticleContent(html, "https://freedium-mirror.cfd/test");

    expect(result.contentMarkdown).toBeTruthy();
    // fetch-behavior.md noted ~1200 words. Let's assert a range 1000 - 1500.
    expect(result.wordCount).toBeGreaterThan(1000);
    expect(result.wordCount).toBeLessThan(1500);

    expect(result.contentMarkdown).not.toMatch(/Freedium beta/i);
    expect(result.contentMarkdown).not.toMatch(/remixContext/i);
  });

  it("does not crash on member-direct.html (locked)", () => {
    const html = readFileSync(join(process.cwd(), "fixtures/html/member-direct.html"), "utf-8");
    expect(() => {
      extractArticleContent(html, "https://medium.com/test");
    }).not.toThrow();
  });

  it("removes innermost Freedium beta banners across nested and split spans without removing article body", () => {
    const html = `<!doctype html><html><body>
      <header><a class="brand"><span>Freedium</span> <span><sup>beta</sup></span></a></header>
      <article><h1>Test Story</h1><p>This is the real article body with enough words to parse cleanly.</p></article>
    </body></html>`;
    const result = extractArticleContent(html, "https://freedium-mirror.cfd/test-story");
    expect(result.contentMarkdown).toContain("This is the real article body");
    expect(result.contentMarkdown).not.toMatch(/Freedium/i);
  });

  it("promotes <picture>/<source srcset> and data-src lazy images and preserves <sup>/<sub>", () => {
    const html = `<!doctype html><html><body>
      <article>
        <h1>Science &amp; Images</h1>
        <img data-testid="authorPhoto" src="https://miro.medium.com/v2/resize:fill:64:64/avatar.png" alt="Author" />
        <p>Water is H<sub>2</sub>O and energy is mc<sup>2</sup> with enough surrounding prose to pass readability heuristics cleanly across multiple sentences.</p>
        <picture>
          <source srcset="https://miro.medium.com/v2/resize:fit:640/format:webp/1*hero.png 640w, https://miro.medium.com/v2/resize:fit:1400/format:webp/1*hero.png 1400w" type="image/webp" />
          <source data-testid="og" srcset="https://miro.medium.com/v2/resize:fit:640/1*hero.png 640w, https://miro.medium.com/v2/resize:fit:1400/1*hero.png 1400w" />
          <img alt="Hero" width="700" height="400" />
        </picture>
        <p>Another paragraph explaining the architecture diagram shown below in full detail so Readability keeps all figures.</p>
        <img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" data-src="/assets/diagram.png" alt="Diagram" />
      </article>
    </body></html>`;

    const result = extractArticleContent(html, "https://example.com/posts/science");
    expect(result.contentMarkdown).toContain("H<sub>2</sub>O");
    expect(result.contentMarkdown).toContain("mc<sup>2</sup>");
    expect(result.contentMarkdown).toContain("https://miro.medium.com/v2/resize:fit:1400/1*hero.png");
    expect(result.contentMarkdown).toContain("https://example.com/assets/diagram.png");
    expect(result.contentMarkdown).not.toContain("avatar.png");
    expect(result.contentMarkdown).not.toContain("data:image/gif");
  });
});
