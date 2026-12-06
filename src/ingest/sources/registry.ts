import type { SourceDefinition } from "./types";

export const DEFAULT_SOURCES: readonly SourceDefinition[] = [
  {
    id: "seangoedecke",
    name: "Sean Goedecke",
    url: "https://www.seangoedecke.com/rss.xml",
    kind: "feed",
    contentMode: "inline",
    maxItems: 5,
  },
  {
    id: "lesswrong",
    name: "LessWrong",
    url: "https://www.lesswrong.com/feed.xml",
    kind: "feed",
    contentMode: "inline",
    maxItems: 5,
  },
  {
    id: "3quarksdaily",
    name: "3 Quarks Daily",
    url: "https://3quarksdaily.com/feed/",
    kind: "feed",
    contentMode: "hybrid",
    maxItems: 5,
  },
  {
    id: "kottke",
    name: "Kottke.org",
    url: "https://feeds.kottke.org/main",
    kind: "feed",
    contentMode: "inline",
    maxItems: 5,
  },
  {
    id: "thebrowser",
    name: "The Browser",
    url: "https://thebrowser.com/free/rss/",
    kind: "feed",
    contentMode: "inline",
    maxItems: 3,
  },
  {
    id: "npr",
    name: "NPR",
    url: "https://feeds.npr.org/1001/rss.xml",
    kind: "feed",
    contentMode: "fetch",
    maxItems: 5,
  },
  {
    id: "lobsters",
    name: "Lobsters",
    url: "https://lobste.rs/rss",
    kind: "feed",
    contentMode: "fetch",
    maxItems: 5,
  },
  {
    id: "tildes",
    name: "Tildes",
    url: "https://tildes.net/topics.rss",
    kind: "feed",
    contentMode: "fetch",
    maxItems: 5,
  },
  {
    id: "aldaily",
    name: "Arts & Letters Daily",
    url: "https://www.aldaily.com/feed/",
    kind: "feed",
    contentMode: "fetch",
    maxItems: 5,
  },
  {
    id: "metafilter",
    name: "MetaFilter",
    url: "https://rss.metafilter.com/metafilter.rss",
    kind: "feed",
    contentMode: "fetch",
    linkExtraction: "first-external-in-description",
    maxItems: 5,
  },
  {
    id: "brutalist",
    name: "Brutalist Report",
    url: "https://brutalist.report/",
    kind: "brutalist",
    contentMode: "fetch",
    maxItems: 6,
  },
  {
    id: "lite-cnn",
    name: "Lite CNN",
    url: "https://lite.cnn.com/",
    kind: "lite-cnn",
    contentMode: "fetch",
    maxItems: 5,
  },
  {
    id: "legible-news",
    name: "Legible News",
    url: "https://legiblenews.com/",
    kind: "legible-news",
    contentMode: "inline",
    maxItems: 1,
  },
];

export function selectSources(ids?: string[]): SourceDefinition[] {
  if (!ids || ids.length === 0) {
    return [...DEFAULT_SOURCES];
  }

  const byId = new Map(DEFAULT_SOURCES.map((s) => [s.id, s]));
  const selected: SourceDefinition[] = [];
  const unknown: string[] = [];

  for (const rawId of ids) {
    const id = rawId.trim().toLowerCase();
    if (!id) continue;
    const found = byId.get(id);
    if (!found) {
      unknown.push(rawId);
    } else if (!selected.includes(found)) {
      selected.push(found);
    }
  }

  if (unknown.length > 0) {
    const valid = DEFAULT_SOURCES.map((s) => s.id).join(", ");
    throw new Error(`Unknown source id(s): ${unknown.join(", ")}. Valid sources: ${valid}`);
  }

  return selected;
}
