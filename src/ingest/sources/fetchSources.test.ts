import { describe, expect, it, vi } from "vitest";
import { createMigratedDb } from "../../db/client";
import { listArticles } from "../../db/articles";
import { fetchSources } from "./fetchSources";
import type { SourceDefinition } from "./types";

function makeLongBody(words = 80): string {
  const chunk = "thoughtful essay reading carefully across many paragraphs";
  const repeated = Array.from({ length: Math.ceil(words / 7) }, () => chunk).join(" ");
  return `<p>${repeated}</p>`;
}

describe("sources/fetchSources", () => {
  it("ingests inline and fetched sources, skips duplicates on rerun, and enforces quality floors", async () => {
    const db = await createMigratedDb(":memory:");

    const sources: SourceDefinition[] = [
      {
        id: "inline-blog",
        name: "Inline Blog",
        url: "https://inline.example.com/rss.xml",
        kind: "feed",
        contentMode: "inline",
        maxItems: 5,
      },
      {
        id: "link-feed",
        name: "Link Feed",
        url: "https://links.example.com/rss.xml",
        kind: "feed",
        contentMode: "fetch",
        maxItems: 5,
      },
      {
        id: "broken-feed",
        name: "Broken Feed",
        url: "https://broken.example.com/rss.xml",
        kind: "feed",
        contentMode: "fetch",
        maxItems: 5,
      },
    ];

    const httpFetch = vi.fn(async (url: string) => {
      if (url === "https://inline.example.com/rss.xml") {
        return {
          httpStatus: 200,
          contentType: "application/xml",
          html: `<rss version="2.0"><channel><item>
            <title>Inline Essay</title>
            <link>https://inline.example.com/essay-1</link>
            <description><![CDATA[${makeLongBody(45)}]]></description>
          </item></channel></rss>`,
        };
      }
      if (url === "https://links.example.com/rss.xml") {
        return {
          httpStatus: 200,
          contentType: "application/xml",
          html: `<rss version="2.0"><channel>
            <item>
              <title>Good External Article</title>
              <link>https://external.example.com/good</link>
            </item>
            <item>
              <title>Tiny Stub</title>
              <link>https://external.example.com/stub</link>
            </item>
          </channel></rss>`,
        };
      }
      if (url === "https://external.example.com/good") {
        return {
          httpStatus: 200,
          contentType: "text/html; charset=utf-8",
          html: `<html><head><title>Good External Article | Link Feed</title></head><body><article><h1>Good External Article</h1>${makeLongBody(90)}</article></body></html>`,
        };
      }
      if (url === "https://external.example.com/stub") {
        return {
          httpStatus: 200,
          contentType: "text/html",
          html: `<html><body><article><p>Enable JavaScript to read.</p></article></body></html>`,
        };
      }
      if (url === "https://broken.example.com/rss.xml") {
        return { httpStatus: 503, contentType: "text/html", html: "Unavailable" };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const firstRun = await fetchSources({
      db,
      sources,
      httpFetch,
      sleep: async () => {},
      articleFetchDelayMs: 0,
      concurrency: 2,
    });

    expect(firstRun.status).toBe("partial");
    expect(firstRun.sourcesFailed).toBe(1);
    expect(firstRun.articlesUpserted).toBe(2);
    expect(firstRun.articlesSkippedQuality).toBe(1);

    const stored = await listArticles(db);
    expect(stored).toHaveLength(2);
    expect(stored.map((a) => a.publicationName).sort()).toEqual([
      "Inline Blog",
      "Link Feed",
    ]);
    expect(
      stored.find((a) => a.publicationName === "Link Feed")?.title
    ).toBe("Good External Article");

    // Second run should skip the two stored "ok" articles without re-fetching external.example.com/good.
    httpFetch.mockClear();
    const secondRun = await fetchSources({
      db,
      sources: sources.slice(0, 2),
      httpFetch,
      sleep: async () => {},
      articleFetchDelayMs: 0,
      concurrency: 2,
    });

    expect(secondRun.status).toBe("success");
    expect(secondRun.skippedExisting).toBe(2);
    expect(secondRun.articlesUpserted).toBe(0);
    expect(httpFetch).not.toHaveBeenCalledWith("https://external.example.com/good");
  });

  it("backfills fetch sources past 403 and soft-200 Cloudflare pages until maxItems readable articles are collected", async () => {
    const db = await createMigratedDb(":memory:");
    const sources: SourceDefinition[] = [
      {
        id: "aldaily",
        name: "Arts & Letters Daily",
        url: "https://www.aldaily.com/feed/",
        kind: "feed",
        contentMode: "fetch",
        maxItems: 2,
      },
    ];

    const httpFetch = vi.fn(async (url: string) => {
      if (url === "https://www.aldaily.com/feed/") {
        return {
          httpStatus: 200,
          contentType: "application/xml",
          html: `<rss version="2.0"><channel>
            <item><title>Blocked 403</title><link>https://blocked.example.com/1</link></item>
            <item><title>Soft Cloudflare 200</title><link>https://challenge.example.com/2</link></item>
            <item><title>Readable Essay One</title><link>https://good.example.com/3</link></item>
            <item><title>Readable Essay Two</title><link>https://good.example.com/4</link></item>
            <item><title>Extra Essay Three</title><link>https://good.example.com/5</link></item>
          </channel></rss>`,
        };
      }
      if (url === "https://blocked.example.com/1") {
        return { httpStatus: 403, contentType: "text/html", html: "<title>Attention Required! | Cloudflare</title>" };
      }
      if (url === "https://challenge.example.com/2") {
        return {
          httpStatus: 200,
          contentType: "text/html",
          html: `<html><head><title>Just a moment...</title></head><body><p>Enable JavaScript and cookies to continue</p>${makeLongBody(90)}</body></html>`,
        };
      }
      if (url.startsWith("https://good.example.com/")) {
        const suffix = url.endsWith("/3") ? "One" : url.endsWith("/4") ? "Two" : "Three";
        return {
          httpStatus: 200,
          contentType: "text/html",
          html: `<html><head><title>Readable Essay ${suffix}</title></head><body><article><h1>Readable Essay ${suffix}</h1>${makeLongBody(90)}</article></body></html>`,
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const summary = await fetchSources({
      db,
      sources,
      httpFetch,
      sleep: async () => {},
      articleFetchDelayMs: 0,
      concurrency: 1,
    });

    expect(summary.articlesUpserted).toBe(2);
    expect(summary.articlesSkippedQuality).toBe(1);
    expect(summary.articlesFailed).toBe(1);

    const stored = await listArticles(db);
    expect(stored.map((a) => a.title).sort()).toEqual([
      "Readable Essay One",
      "Readable Essay Two",
    ]);
    expect(httpFetch).not.toHaveBeenCalledWith("https://good.example.com/5");
  });
});
