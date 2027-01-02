import type { SourceDefinition } from "./types";

/**
 * Curated high-signal source roster for Daybreak.
 * Every source is vetted through `pnpm source-lab` for clean extraction,
 * editorial depth, and zero wire-blurb / clickbait noise.
 */
export const DEFAULT_SOURCES: readonly SourceDefinition[] = [
  // Deep essays, science, and progress
  {
    id: "lesswrong",
    name: "LessWrong",
    url: "https://www.lesswrong.com/feed.xml",
    kind: "feed",
    contentMode: "inline",
    maxItems: 4,
  },
  {
    id: "astralcodexten",
    name: "Astral Codex Ten",
    url: "https://www.astralcodexten.com/feed",
    kind: "feed",
    contentMode: "inline",
    maxItems: 3,
  },
  {
    id: "worksinprogress",
    name: "Works in Progress",
    url: "https://www.worksinprogress.news/feed",
    kind: "feed",
    contentMode: "inline",
    maxItems: 3,
  },
  {
    id: "asimov",
    name: "Asimov Press",
    url: "https://www.asimov.press/feed",
    kind: "feed",
    contentMode: "inline",
    maxItems: 3,
  },
  {
    id: "quanta",
    name: "Quanta Magazine",
    url: "https://www.quantamagazine.org/feed/",
    kind: "feed",
    contentMode: "fetch",
    maxItems: 4,
  },
  {
    id: "asteriskmag",
    name: "Asterisk Magazine",
    url: "https://asteriskmag.com/feed",
    kind: "feed",
    contentMode: "fetch",
    maxItems: 2,
  },
  {
    id: "dynomight",
    name: "Dynomight",
    url: "https://dynomight.net/feed.xml",
    kind: "feed",
    contentMode: "inline",
    maxItems: 2,
  },
  {
    id: "constructionphysics",
    name: "Construction Physics",
    url: "https://www.construction-physics.com/feed",
    kind: "feed",
    contentMode: "inline",
    maxItems: 2,
  },
  {
    id: "experimentalhistory",
    name: "Experimental History",
    url: "https://www.experimental-history.com/feed",
    kind: "feed",
    contentMode: "inline",
    maxItems: 2,
  },

  // Independent essayists, craft, and culture
  {
    id: "escapingflatland",
    name: "Escaping Flatland",
    url: "https://www.henrikkarlsson.xyz/feed",
    kind: "feed",
    contentMode: "inline",
    maxItems: 2,
  },
  {
    id: "benkuhn",
    name: "Ben Kuhn",
    url: "https://www.benkuhn.net/index.xml",
    kind: "feed",
    contentMode: "inline",
    maxItems: 2,
  },
  {
    id: "jsomers",
    name: "James Somers",
    url: "https://jsomers.net/blog/feed",
    kind: "feed",
    contentMode: "inline",
    maxItems: 2,
  },
  {
    id: "nabeelqu",
    name: "Nabeel Qureshi",
    url: "https://nabeelqu.substack.com/feed",
    kind: "feed",
    contentMode: "inline",
    maxItems: 2,
  },
  {
    id: "samkriss",
    name: "Sam Kriss",
    url: "https://samkriss.substack.com/feed",
    kind: "feed",
    contentMode: "inline",
    maxItems: 2,
  },
  {
    id: "personalcanon",
    name: "Personal Canon",
    url: "https://www.personalcanon.com/feed",
    kind: "feed",
    contentMode: "inline",
    maxItems: 2,
  },

  // Indie engineering, AI, and systems craft
  {
    id: "simonwillison",
    name: "Simon Willison",
    url: "https://simonwillison.net/atom/entries/",
    kind: "feed",
    contentMode: "inline",
    maxItems: 4,
  },
  {
    id: "danluu",
    name: "Dan Luu",
    url: "https://danluu.com/atom.xml",
    kind: "feed",
    contentMode: "inline",
    maxItems: 3,
  },
  {
    id: "jvns",
    name: "Julia Evans",
    url: "https://jvns.ca/atom.xml",
    kind: "feed",
    contentMode: "inline",
    maxItems: 3,
  },
  {
    id: "seangoedecke",
    name: "Sean Goedecke",
    url: "https://www.seangoedecke.com/rss.xml",
    kind: "feed",
    contentMode: "inline",
    maxItems: 3,
  },
  {
    id: "thesephist",
    name: "Linus Lee",
    url: "https://thesephist.com/index.xml",
    kind: "feed",
    contentMode: "inline",
    maxItems: 2,
  },
  {
    id: "lilianweng",
    name: "Lilian Weng",
    url: "https://lilianweng.github.io/index.xml",
    kind: "feed",
    contentMode: "fetch",
    maxItems: 2,
  },
  {
    id: "maggieappleton",
    name: "Maggie Appleton",
    url: "https://maggieappleton.com/rss.xml",
    kind: "feed",
    contentMode: "fetch",
    maxItems: 2,
  },
  {
    id: "karpathy",
    name: "Andrej Karpathy",
    url: "https://karpathy.bearblog.dev/feed/",
    kind: "feed",
    contentMode: "inline",
    maxItems: 2,
  },
  {
    id: "ludic",
    name: "Ludic",
    url: "https://ludic.mataroa.blog/rss/",
    kind: "feed",
    contentMode: "inline",
    maxItems: 2,
  },
  {
    id: "lobsters",
    name: "Lobsters",
    url: "https://lobste.rs/rss",
    kind: "feed",
    contentMode: "fetch",
    maxItems: 4,
  },

  // Curated links, culture, and thoughtful discussion
  {
    id: "restofworld",
    name: "Rest of World",
    url: "https://restofworld.org/feed/latest/",
    kind: "feed",
    contentMode: "fetch",
    maxItems: 2,
  },
  {
    id: "tildes",
    name: "Tildes",
    url: "https://tildes.net/topics.rss",
    kind: "feed",
    contentMode: "fetch",
    maxItems: 4,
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
    throw new Error(
      `Unknown source id(s): ${unknown.join(", ")}. Valid sources: ${valid}`
    );
  }

  return selected;
}
