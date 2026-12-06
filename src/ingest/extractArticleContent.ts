import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";
import TurndownService from "turndown";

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

  // 3. Run Readability
  const reader = new Readability(document);
  const article = reader.parse();

  if (!article) {
    // If readability fails completely (e.g. empty document)
    return {
      contentMarkdown: "",
      wordCount: 0,
    };
  }

  // 4. Convert to markdown
  const turndownService = new TurndownService();
  const contentMarkdown = turndownService.turndown(article.content || "");

  // 5. Word count (split by whitespace on plain text content)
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

  for (const img of document.querySelectorAll("img[src]")) {
    const src = img.getAttribute("src");
    if (!src) continue;
    try {
      img.setAttribute("src", new URL(src, baseUrl).toString());
    } catch {
      // Leave invalid src untouched.
    }
  }

  const turndownService = new TurndownService();
  const contentMarkdown = turndownService.turndown(document.body.innerHTML);
  const wordCount = (document.body.textContent || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  return { contentMarkdown, wordCount };
}
