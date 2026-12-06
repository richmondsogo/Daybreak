import { describe, expect, it } from "vitest";
import { parseFeed } from "./parseFeed";
import type { SourceDefinition } from "./types";

describe("sources/parseFeed", () => {
  it("parses RSS 2.0 inline content:encoded and cleans Lobsters author format", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
        <channel>
          <item>
            <title>AI mathematics</title>
            <link>https://seangoedecke.com/ai-math/?utm_source=rss</link>
            <author>carette.xyz by LucidLynx</author>
            <pubDate>Fri, 04 Dec 2026 00:00:00 GMT</pubDate>
            <description><![CDATA[<p>Short summary</p>]]></description>
            <content:encoded><![CDATA[<p>Full essay body with details.</p>]]></content:encoded>
          </item>
        </channel>
      </rss>`;

    const source: SourceDefinition = {
      id: "seangoedecke",
      name: "Sean Goedecke",
      url: "https://www.seangoedecke.com/rss.xml",
      kind: "feed",
      contentMode: "inline",
      maxItems: 5,
    };

    const items = parseFeed(xml, source);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      url: "https://seangoedecke.com/ai-math",
      title: "AI mathematics",
      authorName: "LucidLynx",
      sourceName: "Sean Goedecke",
      inlineHtml: "<p>Full essay body with details.</p>",
      contentMode: "inline",
    });
  });

  it("extracts the first external readable link from MetaFilter descriptions", () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
        <channel>
          <item>
            <title>Key Players</title>
            <description><![CDATA[New film scores [<a href="https://www.metafilter.com/tags/music">tag</a>] [<a href="https://www.theguardian.com/culture/2026/dec/06/behemoth">Guardian</a>]]]></description>
            <link>https://www.metafilter.com/215419/Key-Players</link>
            <dc:creator>ellieBOA</dc:creator>
          </item>
        </channel>
      </rss>`;

    const source: SourceDefinition = {
      id: "metafilter",
      name: "MetaFilter",
      url: "https://rss.metafilter.com/metafilter.rss",
      kind: "feed",
      contentMode: "fetch",
      linkExtraction: "first-external-in-description",
      maxItems: 5,
    };

    const items = parseFeed(xml, source);
    expect(items).toHaveLength(1);
    expect(items[0].url).toBe("https://www.theguardian.com/culture/2026/dec/06/behemoth");
    expect(items[0].authorName).toBe("ellieBOA");
  });

  it("parses Atom entries and filters non-article links like YouTube", () => {
    const atom = `<?xml version="1.0" encoding="utf-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <title type="html"><![CDATA[<em>Turning</em> It Off]]></title>
          <link rel="alternate" type="text/html" href="https://kottke.org/26/12/turning-it-off" />
          <published>2026-12-04T22:30:00Z</published>
          <author><name>Jason Kottke</name></author>
          <content type="html"><![CDATA[<p>Essay content here.</p>]]></content>
        </entry>
        <entry>
          <title>Animation video</title>
          <link rel="alternate" type="text/html" href="https://www.youtube.com/watch?v=3gFmiFbF_M8" />
          <content type="html"><![CDATA[<p>Watch video.</p>]]></content>
        </entry>
      </feed>`;

    const source: SourceDefinition = {
      id: "kottke",
      name: "Kottke.org",
      url: "https://feeds.kottke.org/main",
      kind: "feed",
      contentMode: "inline",
      maxItems: 5,
    };

    const items = parseFeed(atom, source);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      url: "https://kottke.org/26/12/turning-it-off",
      title: "Turning It Off",
      authorName: "Jason Kottke",
    });
  });
});
