import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";
import TurndownService from "turndown";

function createTurndownService(): TurndownService {
  const turndownService = new TurndownService();

  turndownService.addRule("superscript", {
    filter: ["sup"],
    replacement(content) {
      const trimmed = content.trim();
      return trimmed ? `<sup>${trimmed}</sup>` : "";
    },
  });

  turndownService.addRule("subscript", {
    filter: ["sub"],
    replacement(content) {
      const trimmed = content.trim();
      return trimmed ? `<sub>${trimmed}</sub>` : "";
    },
  });

  return turndownService;
}

export function pickBestSrcsetUrl(srcset: string): string | null {
  const trimmed = srcset.trim();
  if (!trimmed) return null;

  // Split on commas followed by a URL start so CDN URLs with embedded commas (e.g. f_auto,q_auto) stay intact.
  const entries = trimmed
    .split(/,\s+(?=(?:https?:)?\/\/|\/|\S+\s+\d+(?:\.\d+)?[wx]\b)/i)
    .map((entry) => entry.trim())
    .filter(Boolean);

  let bestUrl: string | null = null;
  let bestScore = -1;

  for (const entry of entries) {
    const parts = entry.split(/\s+/);
    const candidateUrl = parts[0];
    if (!candidateUrl) continue;

    const descriptor = parts[1] ?? "";
    let score = 0;
    const widthMatch = descriptor.match(/^(\d+)w$/i);
    const densityMatch = descriptor.match(/^(\d+(?:\.\d+)?)x$/i);
    if (widthMatch) {
      score = parseInt(widthMatch[1], 10);
    } else if (densityMatch) {
      score = Math.round(parseFloat(densityMatch[1]) * 1000);
    }

    if (bestUrl === null || score > bestScore) {
      bestUrl = candidateUrl;
      bestScore = score;
    }
  }

  return bestUrl;
}

const PLACEHOLDER_SRC_RE = /(?:blank|spacer|placeholder|pixel)\.(?:gif|png|svg)/i;

function isPlaceholderOrMissingSrc(src: string | null): boolean {
  if (!src) return true;
  const trimmed = src.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("data:")) return true;
  return PLACEHOLDER_SRC_RE.test(trimmed);
}

function findPictureFallbackSrc(img: Element): string | null {
  const parent = img.parentElement;
  if (!parent || parent.tagName.toLowerCase() !== "picture") {
    return null;
  }

  const sources = Array.from(parent.querySelectorAll("source[srcset]"));
  if (sources.length === 0) return null;

  const preferred =
    sources.find((s) => s.getAttribute("data-testid") === "og") ??
    sources.find((s) => {
      const type = (s.getAttribute("type") ?? "").toLowerCase();
      const srcset = s.getAttribute("srcset") ?? "";
      return (
        type !== "image/webp" &&
        type !== "image/avif" &&
        !srcset.includes("format:webp")
      );
    }) ??
    sources[0];

  const srcset = preferred?.getAttribute("srcset");
  return srcset ? pickBestSrcsetUrl(srcset) : null;
}

export function normalizeDomImages(document: Document, sourceUrl: string): void {
  for (const avatar of document.querySelectorAll('img[data-testid="authorPhoto"]')) {
    avatar.remove();
  }

  for (const img of Array.from(document.querySelectorAll("img"))) {
    const width = img.getAttribute("width")?.trim();
    const height = img.getAttribute("height")?.trim();
    if (width === "1" && height === "1") {
      img.remove();
      continue;
    }

    let resolvedSrc = img.getAttribute("src");
    if (isPlaceholderOrMissingSrc(resolvedSrc)) {
      const lazyCandidate =
        img.getAttribute("data-src") ||
        img.getAttribute("data-lazy-src") ||
        img.getAttribute("data-original") ||
        img.getAttribute("data-actualsrc");

      if (lazyCandidate && !isPlaceholderOrMissingSrc(lazyCandidate)) {
        resolvedSrc = lazyCandidate;
      } else {
        const imgSrcset = img.getAttribute("srcset");
        const fromSrcset = imgSrcset ? pickBestSrcsetUrl(imgSrcset) : null;
        resolvedSrc = fromSrcset ?? findPictureFallbackSrc(img);
      }
    }

    if (resolvedSrc && resolvedSrc.trim()) {
      try {
        img.setAttribute("src", new URL(resolvedSrc.trim(), sourceUrl).toString());
      } catch {
        // Leave invalid src as-is.
      }
    }
  }
}

export function extractArticleContent(
  html: string,
  sourceUrl: string
): { title?: string; byline?: string; contentMarkdown: string; wordCount: number } {
  const dom = new JSDOM(html, { url: sourceUrl });
  const document = dom.window.document;

  // 1. Strip inline scripts containing __remixContext or __MIDDLEWARE_STATE__
  const scripts = document.querySelectorAll("script:not([src])");
  for (const script of scripts) {
    const text = script.textContent || "";
    if (text.includes("__remixContext") || text.includes("__MIDDLEWARE_STATE__")) {
      script.remove();
    }
  }

  // 2. Strip innermost elements whose text content matches /Freedium beta/i
  // Single-pass TreeWalker over leaf text nodes avoids O(N * depth) subtree textContent reads.
  const freediumPattern = /Freedium beta/i;
  const candidatesToRemove = new Set<Element>();
  const root = document.body ?? document.documentElement;
  if (root) {
    const walker = document.createTreeWalker(root, dom.window.NodeFilter.SHOW_TEXT);
    let currentNode = walker.nextNode();
    while (currentNode) {
      if (/freedium/i.test(currentNode.nodeValue || "")) {
        let el: Element | null = currentNode.parentElement;
        while (el && el !== document.body && el !== document.documentElement) {
          if (freediumPattern.test(el.textContent || "")) {
            const childMatches = Array.from(el.children).some((child) =>
              freediumPattern.test(child.textContent || "")
            );
            if (!childMatches) {
              candidatesToRemove.add(el);
            }
            break;
          }
          el = el.parentElement;
        }
      }
      currentNode = walker.nextNode();
    }
  }
  for (const el of candidatesToRemove) {
    el.remove();
  }

  // 3. Promote lazy / <picture> / srcset images before Readability runs
  normalizeDomImages(document, sourceUrl);

  // 4. Run Readability
  const reader = new Readability(document);
  const article = reader.parse();

  if (!article) {
    return {
      contentMarkdown: "",
      wordCount: 0,
    };
  }

  // 5. Convert to markdown
  const turndownService = createTurndownService();
  const contentMarkdown = turndownService.turndown(article.content || "");

  // 6. Word count (split by whitespace on plain text content)
  const wordCount = (article.textContent || "").trim().split(/\s+/).filter(Boolean).length;

  return {
    title: article.title || undefined,
    byline: article.byline || undefined,
    contentMarkdown,
    wordCount,
  };
}

export function htmlFragmentToMarkdown(
  html: string,
  baseUrl: string
): { contentMarkdown: string; wordCount: number } {
  if (!html || !html.trim()) {
    return { contentMarkdown: "", wordCount: 0 };
  }

  const dom = new JSDOM(`<body>${html}</body>`, { url: baseUrl });
  const document = dom.window.document;

  for (const el of document.querySelectorAll("script, style, iframe, noscript")) {
    el.remove();
  }

  for (const anchor of document.querySelectorAll("a[href]")) {
    const href = anchor.getAttribute("href");
    if (!href) continue;
    try {
      anchor.setAttribute("href", new URL(href, baseUrl).toString());
    } catch {
      // Leave invalid href untouched.
    }
  }

  normalizeDomImages(document, baseUrl);

  const turndownService = createTurndownService();
  const contentMarkdown = turndownService.turndown(document.body.innerHTML);
  const wordCount = (document.body.textContent || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  return { contentMarkdown, wordCount };
}
