import { describe, expect, it } from "vitest";
import {
  parseBrutalistReport,
  parseLegibleNews,
  parseLiteCnn,
} from "./parseHtmlSources";
import type { SourceDefinition } from "./types";

describe("sources/parseHtmlSources", () => {
  it("parses Brutalist Report while skipping comment links and hiring posts", () => {
    const html = `
      <html><body>
        <h3>Hacker News</h3>
        <ul>
          <li><a href="https://example.com/bears">Robotic Dog Scares Off Bears</a> <a href="https://news.ycombinator.com/item?id=1">[hn]</a></li>
          <li><a href="https://artie.com/careers">Artie (YC S23) Is Hiring Senior Engineers</a> <a href="https://news.ycombinator.com/item?id=2">[hn]</a></li>
          <li><a href="https://www.youtube.com/watch?v=xyz">Video Demo</a></li>
        </ul>
      </body></html>`;

    const source: SourceDefinition = {
      id: "brutalist",
      name: "Brutalist Report",
      url: "https://brutalist.report/",
      kind: "brutalist",
      contentMode: "fetch",
      maxItems: 6,
    };

    const items = parseBrutalistReport(html, source);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      url: "https://example.com/bears",
      title: "Robotic Dog Scares Off Bears",
      sourceName: "Brutalist Report",
    });
  });

  it("parses Lite CNN and resolves relative article links", () => {
    const html = `
      <ul>
        <li class="card--lite"><a href="/2026/12/06/politics/senator-retires">Senator announces retirement</a></li>
        <li class="card--lite"><a href="/2026/12/06/weather/storm">Storm update</a></li>
      </ul>`;

    const source: SourceDefinition = {
      id: "lite-cnn",
      name: "Lite CNN",
      url: "https://lite.cnn.com/",
      kind: "lite-cnn",
      contentMode: "fetch",
      maxItems: 5,
    };

    const items = parseLiteCnn(html, source);
    expect(items.map((i) => i.url)).toEqual([
      "https://lite.cnn.com/2026/12/06/politics/senator-retires",
      "https://lite.cnn.com/2026/12/06/weather/storm",
    ]);
  });

  it("parses Legible News into a single date-keyed inline digest", () => {
    const html = `
      <html>
        <head><title>December 5, 2026 • Legible News</title></head>
        <body>
          <h2>December 5, 2026</h2>
          <article>
            <h3>Science</h3>
            <p>Researchers reported new findings today across multiple observatories.</p>
          </article>
        </body>
      </html>`;

    const source: SourceDefinition = {
      id: "legible-news",
      name: "Legible News",
      url: "https://legiblenews.com/",
      kind: "legible-news",
      contentMode: "inline",
      maxItems: 1,
    };

    const items = parseLegibleNews(html, source);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      url: "https://legiblenews.com/daily/2026-12-05",
      title: "Legible News — December 5, 2026",
      contentMode: "inline",
    });
    expect(items[0].inlineHtml).toContain("Researchers reported new findings");
  });
});
