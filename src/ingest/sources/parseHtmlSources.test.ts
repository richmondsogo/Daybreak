import { describe, expect, it } from "vitest";
import {
  parseBrutalistReport,
  parseLiteCnn,
} from "./parseHtmlSources";
import type { SourceDefinition } from "./types";

describe("sources/parseHtmlSources", () => {
  it("parses Brutalist Report round-robin across sections while skipping comments, hiring, Ask HN, and bare GitHub repos", () => {
    const html = `
      <html><body>
        <h3>Hacker News</h3>
        <ul>
          <li><a href="https://example.com/bears">Robotic Dog Scares Off Bears</a> <a href="https://news.ycombinator.com/item?id=1">[hn]</a></li>
          <li><a href="https://artie.com/careers">Artie (YC S23) Is Hiring Senior Engineers</a> <a href="https://news.ycombinator.com/item?id=2">[hn]</a></li>
          <li><a href="https://github.com/apple/ml-simplefold">Simplefold2 Repo</a> <a href="https://news.ycombinator.com/item?id=3">[hn]</a></li>
          <li><a href="https://example.com/ask">Ask HN: Where is AI productivity?</a></li>
          <li><a href="https://example.com/second-hn">Second HN Story Worth Reading</a></li>
        </ul>
        <h3>ArsTechnica</h3>
        <ul>
          <li><a href="https://arstechnica.com/space/mars-odyssey">NASA Mars Odyssey Ends Mission</a></li>
        </ul>
        <h3>The Register</h3>
        <ul>
          <li><a href="https://www.theregister.com/offbeat/aptio">Famous Dutch Town of Aptio Setup Utility</a></li>
        </ul>
      </body></html>`;

    const source: SourceDefinition = {
      id: "brutalist",
      name: "Brutalist Report",
      url: "https://brutalist.report/",
      kind: "brutalist",
      contentMode: "fetch",
      maxItems: 4,
    };

    const items = parseBrutalistReport(html, source);
    expect(items.map((i) => i.url)).toEqual([
      "https://example.com/bears",
      "https://arstechnica.com/space/mars-odyssey",
      "https://www.theregister.com/offbeat/aptio",
      "https://example.com/second-hn",
    ]);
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
});
