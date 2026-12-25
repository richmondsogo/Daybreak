import { describe, expect, it, vi } from "vitest";
import {
  discoverAlternateFeedUrls,
  evaluateSourceCandidate,
} from "./sourceLab";
import { parseSourceLabArgs } from "../../cli/source-lab";

function makeWords(count: number): string {
  const chunk = "careful independent technical essay exploring first principles";
  return Array.from({ length: Math.ceil(count / 7) }, () => chunk).join(" ");
}

describe("sourceLab", () => {
  it("parses CLI arguments across bench, active, all, and custom --url modes", () => {
    expect(parseSourceLabArgs([])).toEqual({
      mode: "bench",
      urls: [],
      sampleLimit: 2,
      json: false,
    });
    expect(
      parseSourceLabArgs(["--active", "--limit=3", "--json"])
    ).toEqual({
      mode: "active",
      urls: [],
      sampleLimit: 3,
      json: true,
    });
    expect(
      parseSourceLabArgs(["--url=https://jvns.ca/", "--limit", "4"])
    ).toEqual({
      mode: "custom",
      urls: ["https://jvns.ca/"],
      sampleLimit: 4,
      json: false,
    });
  });

  it("auto-discovers alternate RSS/Atom feeds from HTML homepages and recommends inline mode for full-text feeds", async () => {
    const discovered = discoverAlternateFeedUrls(
      `<html><head>
        <link rel="alternate" type="application/atom+xml" href="/atom.xml" title="Blog" />
      </head></html>`,
      "https://writer.example.com/"
    );
    expect(discovered).toEqual(["https://writer.example.com/atom.xml"]);

    const httpFetch = vi.fn(async (url: string) => {
      if (url === "https://writer.example.com/") {
        return {
          httpStatus: 200,
          contentType: "text/html",
          html: `<html><head><link rel="alternate" type="application/atom+xml" href="/atom.xml" /></head><body>Hello</body></html>`,
        };
      }
      if (url === "https://writer.example.com/atom.xml") {
        return {
          httpStatus: 200,
          contentType: "application/atom+xml",
          html: `<feed xmlns="http://www.w3.org/2005/Atom">
            <entry>
              <title>Deep Dive One</title>
              <link rel="alternate" href="https://writer.example.com/one" />
              <updated>2026-12-20T00:00:00Z</updated>
              <content type="html">&lt;p&gt;${makeWords(420)}&lt;/p&gt;</content>
            </entry>
            <entry>
              <title>Deep Dive Two</title>
              <link rel="alternate" href="https://writer.example.com/two" />
              <updated>2026-12-10T00:00:00Z</updated>
              <content type="html">&lt;p&gt;${makeWords(500)}&lt;/p&gt;</content>
            </entry>
          </feed>`,
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const report = await evaluateSourceCandidate(
      { id: "writer", name: "Writer", url: "https://writer.example.com/" },
      { httpFetch, sampleLimit: 2, nowMs: Date.parse("2026-12-25T00:00:00Z") }
    );

    expect(report.verdict).toBe("ready");
    expect(report.recommendedMode).toBe("inline");
    expect(report.resolvedFeedUrl).toBe("https://writer.example.com/atom.xml");
    expect(report.medianWords).toBeGreaterThanOrEqual(400);
    expect(report.suggestedDefinition).toMatchObject({
      id: "writer",
      contentMode: "inline",
      url: "https://writer.example.com/atom.xml",
    });
  });

  it("recommends fetch mode for summary-only feeds and rejects paywalled/blocked sources", async () => {
    const httpFetch = vi.fn(async (url: string) => {
      if (url === "https://summary.example.com/feed") {
        return {
          httpStatus: 200,
          contentType: "application/rss+xml",
          html: `<rss version="2.0"><channel>
            <item>
              <title>Quantum Story</title>
              <link>https://summary.example.com/quantum</link>
              <pubDate>Tue, 22 Dec 2026 12:00:00 GMT</pubDate>
              <description>Short two-sentence summary teaser.</description>
            </item>
          </channel></rss>`,
        };
      }
      if (url === "https://summary.example.com/quantum") {
        return {
          httpStatus: 200,
          contentType: "text/html",
          html: `<html><body><article><h1>Quantum Story</h1><p>${makeWords(600)}</p></article></body></html>`,
        };
      }
      if (url === "https://blocked.example.com/feed") {
        return {
          httpStatus: 200,
          contentType: "application/rss+xml",
          html: `<rss version="2.0"><channel>
            <item>
              <title>Locked Piece</title>
              <link>https://blocked.example.com/locked</link>
              <description>Tiny teaser</description>
            </item>
          </channel></rss>`,
        };
      }
      if (url === "https://blocked.example.com/locked") {
        return {
          httpStatus: 403,
          contentType: "text/html",
          html: "<title>Attention Required! | Cloudflare</title>",
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const fetchReport = await evaluateSourceCandidate(
      { id: "summary", name: "Summary Mag", url: "https://summary.example.com/feed" },
      { httpFetch, sampleLimit: 1, nowMs: Date.parse("2026-12-25T00:00:00Z") }
    );
    expect(fetchReport.verdict).toBe("ready");
    expect(fetchReport.recommendedMode).toBe("fetch");
    expect(fetchReport.medianWords).toBeGreaterThanOrEqual(500);

    const blockedReport = await evaluateSourceCandidate(
      { id: "blocked", name: "Blocked Site", url: "https://blocked.example.com/feed" },
      { httpFetch, sampleLimit: 1, nowMs: Date.parse("2026-12-25T00:00:00Z") }
    );
    expect(blockedReport.verdict).toBe("reject");
    expect(blockedReport.suggestedDefinition).toBeUndefined();
  });
});
