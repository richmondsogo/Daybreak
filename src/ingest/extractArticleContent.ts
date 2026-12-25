import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";
import TurndownService from "turndown";
import {
  countWordsWithoutVideoTokens,
  hydrateVideoTokensInMarkdown,
  normalizeDomVideos,
  type UnresolvedVideoWidget,
} from "./normalizeDomVideos";
import { parseInlineLatexNodes } from "../lib/remarkInlineMath";

export { normalizeDomVideos, type UnresolvedVideoWidget };

export interface ExtractContentOptions {
  preserveUnresolvedVideoWidgets?: boolean;
}

function createBaseTurndownService(): TurndownService {
  const turndownService = new TurndownService({ headingStyle: "atx" });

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

function getAlignmentMarker(cell: Element): string {
  const align = (cell.getAttribute("align") ?? "").trim().toLowerCase();
  const style = cell.getAttribute("style") ?? "";
  const styleMatch = style.match(/text-align\s*:\s*(left|center|right)/i);
  const resolved = align || styleMatch?.[1]?.toLowerCase() || "";

  if (resolved === "center") return ":---:";
  if (resolved === "right") return "---:";
  if (resolved === "left") return ":---";
  return "---";
}

function createTurndownService(): TurndownService {
  const turndownService = createBaseTurndownService();
  const cellTurndown = createBaseTurndownService();

  turndownService.addRule("gfmTable", {
    filter: "table",
    replacement(_content, node) {
      const tableEl = node as unknown as Element;
      const directRows = Array.from(tableEl.querySelectorAll("tr")).filter(
        (tr) => tr.closest("table") === tableEl
      );

      if (directRows.length === 0) {
        return "";
      }

      const occupied = new Map<string, { text: string; alignment: string }>();
      const parsedRows = directRows.map((tr, rowIdx) => {
        const cellEls = Array.from(tr.children).filter((child) => {
          const tag = child.tagName.toLowerCase();
          return tag === "th" || tag === "td";
        });
        const cells: string[] = [];
        const alignments: string[] = [];
        const hasHeaderCell = cellEls.some(
          (cell) => cell.tagName.toLowerCase() === "th"
        );

        let colIdx = 0;
        const flushOccupied = () => {
          while (occupied.has(`${rowIdx}:${colIdx}`)) {
            const carried = occupied.get(`${rowIdx}:${colIdx}`)!;
            occupied.delete(`${rowIdx}:${colIdx}`);
            cells.push(carried.text);
            alignments.push(carried.alignment);
            colIdx++;
          }
        };

        for (const cell of cellEls) {
          flushOccupied();

          const rawMd = cellTurndown.turndown(cell.innerHTML || "");
          const cleanedCell = rawMd
            .replace(/\s*\r?\n\s*/g, " ")
            .replace(/(?<!\\)\|/g, "\\|")
            .replace(/^\\-(\d)/, "-$1")
            .trim();
          const colSpanRaw = parseInt(cell.getAttribute("colspan") ?? "1", 10);
          const colSpan =
            Number.isFinite(colSpanRaw) && colSpanRaw > 1
              ? Math.min(colSpanRaw, 10)
              : 1;
          const rowSpanRaw = parseInt(cell.getAttribute("rowspan") ?? "1", 10);
          const rowSpan =
            Number.isFinite(rowSpanRaw) && rowSpanRaw > 1
              ? Math.min(rowSpanRaw, 50)
              : 1;
          const alignment = getAlignmentMarker(cell);

          for (let dc = 0; dc < colSpan; dc++) {
            const cellText = dc === 0 ? cleanedCell : "";
            cells.push(cellText);
            alignments.push(alignment);
            for (let dr = 1; dr < rowSpan; dr++) {
              occupied.set(`${rowIdx + dr}:${colIdx}`, {
                text: cellText,
                alignment,
              });
            }
            colIdx++;
          }
        }

        flushOccupied();
        return { cells, alignments, hasHeaderCell };
      });

      const nonEmptyRows = parsedRows.filter((r) => r.cells.length > 0);
      if (nonEmptyRows.length === 0) {
        return "";
      }

      if (nonEmptyRows.length === 1 && nonEmptyRows[0].cells.length <= 1) {
        return nonEmptyRows[0].cells[0] ? `\n\n${nonEmptyRows[0].cells[0]}\n\n` : "";
      }

      const colCount = Math.max(...nonEmptyRows.map((r) => r.cells.length));
      if (colCount === 0) {
        return "";
      }

      const padRow = (cells: string[]) => {
        const padded = [...cells];
        while (padded.length < colCount) padded.push("");
        return `| ${padded.join(" | ")} |`;
      };

      const firstRow = nonEmptyRows[0];
      const separatorCells = Array.from(
        { length: colCount },
        (_, i) => firstRow.alignments[i] ?? "---"
      );
      const separatorLine = `| ${separatorCells.join(" | ")} |`;

      if (nonEmptyRows.length === 1 && !firstRow.hasHeaderCell) {
        const emptyHeader = `| ${Array.from({ length: colCount }, () => "").join(" | ")} |`;
        return `\n\n${emptyHeader}\n${separatorLine}\n${padRow(firstRow.cells)}\n\n`;
      }

      const headerLine = padRow(firstRow.cells);
      const bodyLines = nonEmptyRows.slice(1).map((r) => padRow(r.cells));

      return `\n\n${[headerLine, separatorLine, ...bodyLines].join("\n")}\n\n`;
    },
  });

  return turndownService;
}

function pickBestSrcsetCandidate(
  srcset: string
): { url: string; score: number } | null {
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

  return bestUrl ? { url: bestUrl, score: bestScore } : null;
}

export function pickBestSrcsetUrl(srcset: string): string | null {
  return pickBestSrcsetCandidate(srcset)?.url ?? null;
}

const PLACEHOLDER_SRC_RE = /(?:blank|spacer|placeholder|pixel)\.(?:gif|png|svg)/i;
const STRAY_SRCSET_DESCRIPTOR_RE = /\s+\d+(?:\.\d+)?[wx]$/i;

function stripSrcsetDescriptor(src: string): string {
  return src.trim().replace(STRAY_SRCSET_DESCRIPTOR_RE, "").trim();
}

function isPlaceholderOrMissingSrc(src: string | null): boolean {
  if (!src) return true;
  const trimmed = stripSrcsetDescriptor(src);
  if (!trimmed) return true;
  if (trimmed.startsWith("data:")) return true;
  return PLACEHOLDER_SRC_RE.test(trimmed);
}

function findBestPictureSrc(img: Element): { url: string; score: number } | null {
  const parent = img.parentElement;
  if (!parent || parent.tagName.toLowerCase() !== "picture") {
    return null;
  }

  const sources = Array.from(parent.querySelectorAll("source[srcset]"));
  if (sources.length === 0) return null;

  const ogSources = sources.filter((s) => s.getAttribute("data-testid") === "og");
  const nonWebpAvifSources = sources.filter((s) => {
    const type = (s.getAttribute("type") ?? "").toLowerCase();
    const srcset = s.getAttribute("srcset") ?? "";
    return (
      type !== "image/webp" &&
      type !== "image/avif" &&
      !srcset.includes("format:webp") &&
      !srcset.includes("format:avif")
    );
  });

  const pool =
    ogSources.length > 0
      ? ogSources
      : nonWebpAvifSources.length > 0
        ? nonWebpAvifSources
        : sources;

  let best: { url: string; score: number } | null = null;
  for (const source of pool) {
    const srcset = source.getAttribute("srcset");
    if (!srcset) continue;
    const candidate = pickBestSrcsetCandidate(srcset);
    if (!candidate) continue;
    if (best === null || candidate.score > best.score) {
      best = candidate;
    }
  }

  return best;
}

function unwrapElement(el: Element): void {
  const parent = el.parentNode;
  if (!parent) return;
  while (el.firstChild) {
    parent.insertBefore(el.firstChild, el);
  }
  parent.removeChild(el);
}

function isUnwrappableImageAnchor(anchor: Element): boolean {
  const hasImage = Boolean(anchor.querySelector("img, picture"));
  if (!hasImage) return false;
  if ((anchor.textContent ?? "").trim().length > 0) return false;

  const urlRef = (anchor.getAttribute("data-url-ref") ?? "").toLowerCase();
  const rel = (anchor.getAttribute("rel") ?? "").toLowerCase();
  const href = (anchor.getAttribute("href") ?? "").toLowerCase();

  return (
    urlRef === "affiliate" ||
    rel.split(/\s+/).includes("sponsored") ||
    href.startsWith("https://cna.st/") ||
    href.startsWith("http://cna.st/") ||
    href.includes("substackcdn.com/image/") ||
    /\.(?:jpe?g|png|webp|gif|avif)(?:\?.*)?$/i.test(href)
  );
}

function cleanBylineText(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^By\s+/i, "")
    .replace(/,\s*CNN\s*$/i, "")
    .trim();
  return cleaned || undefined;
}

function decodeMathJaxGlyph(glyph: Element): string {
  const cls = glyph.getAttribute("class") ?? "";
  const hexMatch = cls.match(/\bmjx-c([0-9A-Fa-f]{2,6})\b/);
  if (!hexMatch) return "";
  const codePoint = parseInt(hexMatch[1], 16);
  if (!Number.isFinite(codePoint)) return "";
  if (codePoint === 0x2212) return "-";
  return String.fromCodePoint(codePoint);
}

function appendMathNodesToFragment(
  document: Document,
  nodes: ReturnType<typeof parseInlineLatexNodes>,
  target: Node
): void {
  for (const node of nodes) {
    if (node.type === "text" && node.value) {
      target.appendChild(document.createTextNode(node.value));
    } else if (
      (node.data?.hName === "sup" || node.data?.hName === "sub") &&
      node.children
    ) {
      const el = document.createElement(node.data.hName);
      appendMathNodesToFragment(document, node.children, el);
      target.appendChild(el);
    }
  }
}

function decodeMathJaxChtmlToNode(
  document: Document,
  container: Element
): Node | null {
  const aria = container.getAttribute("aria-label")?.replace(/\s+/g, " ").trim();
  if (aria) {
    if (aria.includes("\\")) {
      const parsed = parseInlineLatexNodes(aria);
      if (parsed.length > 0) {
        const frag = document.createDocumentFragment();
        appendMathNodesToFragment(document, parsed, frag);
        if ((frag.textContent ?? "").trim()) {
          return frag;
        }
      }
    } else {
      return document.createTextNode(aria);
    }
  }

  const assistive = container
    .querySelector("mjx-assistive-mml")
    ?.textContent?.replace(/\s+/g, " ")
    .trim();
  if (assistive) {
    return document.createTextNode(assistive);
  }

  const chars: string[] = [];
  for (const glyph of Array.from(container.querySelectorAll("mjx-c"))) {
    const ch = decodeMathJaxGlyph(glyph);
    if (ch) chars.push(ch);
  }
  const joined = chars.join("").trim();
  return joined ? document.createTextNode(joined) : null;
}

export function normalizeDomMath(document: Document): void {
  // Strip inline MathJax stylesheet blocks inside `.math-tex` wrappers so CSS rules never leak into text.
  for (const styleEl of Array.from(document.querySelectorAll(".math-tex style"))) {
    styleEl.remove();
  }

  // MathJax 3 CHTML renders glyphs via CSS ::before on empty <mjx-c> elements,
  // so Readability/Turndown otherwise drops every formula/number to "".
  for (const container of Array.from(document.querySelectorAll("mjx-container"))) {
    const decoded = decodeMathJaxChtmlToNode(document, container);
    if (decoded) {
      container.parentNode?.replaceChild(decoded, container);
    }
  }

  // KaTeX ships both accessible MathML (.katex-mathml) and visual HTML (.katex-html),
  // which causes Turndown to duplicate formulas (e.g. "QfuelQ_{\rm fuel}").
  for (const katex of Array.from(document.querySelectorAll(".katex"))) {
    if (katex.querySelector(".katex-html")) {
      for (const mathml of Array.from(katex.querySelectorAll(".katex-mathml"))) {
        mathml.remove();
      }
    }
  }
}

function stripPageChrome(document: Document): void {
  // Remove site-wide navigation headers while preserving in-article title/hero headers.
  for (const header of Array.from(document.querySelectorAll("header"))) {
    if (header.closest("article")) continue;
    const testId = (header.getAttribute("data-testid") ?? "").toLowerCase();
    const cls = (header.getAttribute("class") ?? "").toLowerCase();
    if (
      header.querySelector("nav") ||
      testId.includes("nav") ||
      cls.includes("onenav") ||
      cls.includes("site-header") ||
      cls.includes("global-header") ||
      cls.includes("header--lite")
    ) {
      header.remove();
    }
  }

  const chromeSelectors = [
    'a[href="#main-content"]',
    'a[href="#content"]',
    'a[href="#main"]',
    '[data-testid="BasePageSkipLink"]',
    ".skip-link",
    ".skip-to-content",
    "nav",
    '[role="navigation"]',
    '[role="banner"]',
    '[role="contentinfo"]',
    "footer",
    '[data-testid="Contributors"]',
    '[data-testid="contributor-bio-wrapper"]',
    '[data-testid="ContentFooterBottom"]',
    '[class*="CouponsWrapper"]',
    '[class*="CouponGrid"]',
    '[data-testid*="recirc"]',
    // Lite CNN redundant metadata & footer chrome
    ".header--lite",
    ".byline--lite",
    ".timestamp--lite",
    ".source--lite",
    ".footer--lite",
    // Substack subscribe/share chrome
    '[class*="subscribe-widget"]',
    'a[href*="action=share"]',
    // Blog comment sections that can outscore short link posts in Readability
    "#comments",
    ".comments-contain",
    ".comment-contain",
    ".comment-reply-contain",
  ];

  for (const el of Array.from(document.querySelectorAll(chromeSelectors.join(", ")))) {
    el.remove();
  }

  // Strip Lite CNN newsletter promos and trailing "See Full Web Article" links,
  // plus stray registration/login notices.
  for (const note of Array.from(document.querySelectorAll(".editor-note--lite"))) {
    const text = (note.textContent ?? "").replace(/\s+/g, " ").trim();
    if (/sign up for|newsletter|subscribe/i.test(text)) {
      note.remove();
    }
  }

  for (const p of Array.from(document.querySelectorAll("p, div"))) {
    if (p.children.length > 2) continue;
    const text = (p.textContent ?? "").replace(/\s+/g, " ").trim();
    if (
      /^See Full Web Article$/i.test(text) ||
      /^Please refresh (?:the page|your browser)/i.test(text) ||
      /^Thank you for registering$/i.test(text)
    ) {
      p.remove();
    }
  }

  // Strip standalone category/tag badge anchors (e.g. The Register's top "offbeat" tag pill).
  for (const tagLink of Array.from(document.querySelectorAll('a[href*="/tag/"]'))) {
    const parent = tagLink.parentElement;
    if (!parent) continue;
    const linkText = (tagLink.textContent ?? "").replace(/\s+/g, " ").trim();
    const parentText = (parent.textContent ?? "").replace(/\s+/g, " ").trim();
    if (linkText && linkText === parentText && linkText.split(/\s+/).length <= 3) {
      tagLink.remove();
    }
  }

  // LessWrong uses React Streaming SSR (`<div hidden id="S:...">` wrapping `#postBody`)
  // and `.commentOnSelection`, which trip Readability's hidden / `unlikelyCandidates` filters.
  const lwPostBody = document.querySelector("#postBody");
  if (lwPostBody) {
    let ancestor: Element | null = lwPostBody;
    while (ancestor) {
      if (
        ancestor.hasAttribute("hidden") &&
        /^S:\d+$/.test(ancestor.getAttribute("id") ?? "")
      ) {
        ancestor.removeAttribute("hidden");
      }
      ancestor = ancestor.parentElement;
    }
    for (const el of Array.from(document.querySelectorAll(".commentOnSelection"))) {
      el.classList.remove("commentOnSelection");
    }
  }

  // Some publishers (e.g. Ars Technica) split a single article across multiple
  // `.post-content` wrapper blocks to inject full-bleed ads between them.
  // Consolidate them inside the same `<article>` so Readability keeps all sections and videos.
  for (const articleEl of Array.from(document.querySelectorAll("article"))) {
    const contentChunks = Array.from(articleEl.querySelectorAll(".post-content"));
    if (contentChunks.length > 1) {
      const primary = contentChunks[0];
      for (const extra of contentChunks.slice(1)) {
        if (primary.contains(extra)) continue;
        while (extra.firstChild) {
          primary.appendChild(extra.firstChild);
        }
        extra.remove();
      }
    }
  }

  // Collapse multi-slide product image carousels (e.g. Wired galleries) to the primary hero slide
  // so duplicate angles and repeated "Photograph: ..." credits don't clutter the article.
  for (const carousel of Array.from(document.querySelectorAll('ul[data-testid="carousel-list"]'))) {
    const firstSlide = carousel.querySelector("li");
    if (!firstSlide) {
      carousel.remove();
      continue;
    }
    const wrapper = document.createElement("div");
    while (firstSlide.firstChild) {
      wrapper.appendChild(firstSlide.firstChild);
    }
    carousel.parentNode?.replaceChild(wrapper, carousel);
  }
}

export function normalizeDomImages(document: Document, sourceUrl: string): void {
  for (const avatar of document.querySelectorAll('img[data-testid="authorPhoto"]')) {
    avatar.remove();
  }

  // Remove hidden duplicate responsive <img> fallbacks (e.g. Tailwind `hidden` class) when another img is present.
  for (const img of Array.from(document.querySelectorAll("img"))) {
    const classes = (img.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
    if (classes.includes("hidden")) {
      const siblingImgs = img.parentElement
        ? Array.from(img.parentElement.querySelectorAll("img"))
        : [];
      if (siblingImgs.length > 1) {
        img.remove();
      }
    }
  }

  // Unwrap affiliate/sponsored click-tracking and plain zoom anchors that wrap only an image.
  for (const anchor of Array.from(document.querySelectorAll("a"))) {
    if (isUnwrappableImageAnchor(anchor)) {
      unwrapElement(anchor);
    }
  }

  for (const img of Array.from(document.querySelectorAll("img"))) {
    const width = img.getAttribute("width")?.trim();
    const height = img.getAttribute("height")?.trim();
    if (width === "1" && height === "1") {
      img.remove();
      continue;
    }

    // Readability strips elements with aria-hidden="true"; clear it on immediate image wrappers
    // (e.g. Wired gallery cards) so real editorial photos survive extraction.
    let ancestor: Element | null = img.parentElement;
    for (let depth = 0; depth < 4 && ancestor; depth++) {
      const tag = ancestor.tagName.toLowerCase();
      if (
        (tag === "a" || tag === "span" || tag === "div" || tag === "picture" || tag === "figure") &&
        ancestor.getAttribute("aria-hidden") === "true"
      ) {
        ancestor.removeAttribute("aria-hidden");
      }
      ancestor = ancestor.parentElement;
    }

    const rawSrc = img.getAttribute("src");
    let resolvedSrc = rawSrc ? stripSrcsetDescriptor(rawSrc) : null;

    if (isPlaceholderOrMissingSrc(resolvedSrc)) {
      const lazyCandidate =
        img.getAttribute("data-src") ||
        img.getAttribute("data-lazy-src") ||
        img.getAttribute("data-original") ||
        img.getAttribute("data-actualsrc");

      if (lazyCandidate && !isPlaceholderOrMissingSrc(lazyCandidate)) {
        resolvedSrc = stripSrcsetDescriptor(lazyCandidate);
      } else {
        const imgSrcset = img.getAttribute("srcset");
        const fromSrcset = imgSrcset ? pickBestSrcsetUrl(imgSrcset) : null;
        resolvedSrc = fromSrcset ?? findBestPictureSrc(img)?.url ?? null;
      }
    } else {
      // Upgrade low-res fallback src (e.g. Wired w_640 img inside <picture> with 1280w <source>)
      const fromPicture = findBestPictureSrc(img);
      const imgSrcset = img.getAttribute("srcset");
      const fromSrcset = imgSrcset ? pickBestSrcsetCandidate(imgSrcset) : null;
      const bestResponsive =
        fromPicture && (!fromSrcset || fromPicture.score >= fromSrcset.score)
          ? fromPicture
          : fromSrcset;
      if (bestResponsive && bestResponsive.score >= 800 && !isPlaceholderOrMissingSrc(bestResponsive.url)) {
        resolvedSrc = stripSrcsetDescriptor(bestResponsive.url);
      }
    }

    if (resolvedSrc && resolvedSrc.trim()) {
      try {
        const normalizedUrl = new URL(resolvedSrc.trim(), sourceUrl)
          .toString()
          .replace(/\(/g, "%28")
          .replace(/\)/g, "%29");
        img.setAttribute("src", normalizedUrl);
      } catch {
        // Leave invalid src as-is.
      }
    }

    // Flatten <picture> down to the promoted <img> so <source> whitespace doesn't turn
    // markdown images into 4-space indented code blocks in Turndown.
    const parentPicture = img.parentElement;
    if (parentPicture && parentPicture.tagName.toLowerCase() === "picture") {
      parentPicture.parentNode?.replaceChild(img, parentPicture);
    }
  }

  // Unwrap lightbox containers around images inside <figure> (e.g. Ars Technica)
  // so Readability doesn't discard them for high link density.
  for (const lightbox of Array.from(document.querySelectorAll('figure [class*="lightbox"]'))) {
    const img = lightbox.querySelector("img");
    if (!img) continue;
    const text = (lightbox.textContent ?? "").trim();
    if (text.length === 0) {
      lightbox.parentNode?.replaceChild(img, lightbox);
    }
  }
}

function extractKottkeWebPost(
  document: Document,
  sourceUrl: string,
  options?: ExtractContentOptions
): {
  title?: string;
  byline?: string;
  contentMarkdown: string;
  wordCount: number;
  unresolvedVideoWidgets?: UnresolvedVideoWidget[];
} | null {
  let host = "";
  try {
    host = new URL(sourceUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (host !== "kottke.org" && host !== "www.kottke.org") {
    return null;
  }

  const post = document.querySelector("div.post");
  if (!post) return null;

  const clone = post.cloneNode(true) as Element;
  for (const chrome of Array.from(
    clone.querySelectorAll(
      ".post-meta, .post-actions, .share-menu, script, style, noscript"
    )
  )) {
    chrome.remove();
  }

  // Strip duplicate aria-hidden preview cards underneath embedded video players
  for (const card of Array.from(clone.querySelectorAll(".url-card"))) {
    if (card.querySelector("lite-youtube, lite-vimeo, iframe, video")) {
      for (const preview of Array.from(
        card.querySelectorAll('a[aria-hidden="true"], .url-card-content')
      )) {
        preview.remove();
      }
    }
  }

  const rawTitle =
    document.querySelector('meta[property="og:title"]')?.getAttribute("content") ||
    document.title ||
    "";
  const cleanedTitle =
    rawTitle.replace(/\s*[|\-–—]\s*kottke\.org\s*$/i, "").trim() || undefined;

  const fragment = htmlFragmentToMarkdown(clone.innerHTML, sourceUrl, options);
  return {
    title: cleanedTitle,
    byline: "Jason Kottke",
    contentMarkdown: fragment.contentMarkdown,
    wordCount: fragment.wordCount,
    ...(fragment.unresolvedVideoWidgets
      ? { unresolvedVideoWidgets: fragment.unresolvedVideoWidgets }
      : {}),
  };
}

function extractLessWrongWebPost(
  document: Document,
  sourceUrl: string,
  options?: ExtractContentOptions
): {
  title?: string;
  byline?: string;
  contentMarkdown: string;
  wordCount: number;
  unresolvedVideoWidgets?: UnresolvedVideoWidget[];
} | null {
  let host = "";
  try {
    host = new URL(sourceUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (host !== "lesswrong.com" && host !== "www.lesswrong.com") {
    return null;
  }

  const postContent = document.querySelector("#postContent");
  if (!postContent) return null;

  const clone = postContent.cloneNode(true) as Element;
  for (const el of Array.from(clone.querySelectorAll(".commentOnSelection"))) {
    el.classList.remove("commentOnSelection");
  }

  const rawTitle =
    document.querySelector("h1.PostsPageTitle-root")?.textContent ||
    document.querySelector('meta[property="og:title"]')?.getAttribute("content") ||
    document.title ||
    "";
  const cleanedTitle =
    rawTitle.replace(/\s*[|\-–—]\s*LessWrong\s*$/i, "").trim() || undefined;

  const fragment = htmlFragmentToMarkdown(clone.innerHTML, sourceUrl, options);
  return {
    title: cleanedTitle,
    contentMarkdown: fragment.contentMarkdown,
    wordCount: fragment.wordCount,
    ...(fragment.unresolvedVideoWidgets
      ? { unresolvedVideoWidgets: fragment.unresolvedVideoWidgets }
      : {}),
  };
}

export function extractArticleContent(
  html: string,
  sourceUrl: string,
  options?: ExtractContentOptions
): {
  title?: string;
  byline?: string;
  contentMarkdown: string;
  wordCount: number;
  unresolvedVideoWidgets?: UnresolvedVideoWidget[];
} {
  const dom = new JSDOM(html, { url: sourceUrl });
  const document = dom.window.document;

  // Kottke.org web pages wrap short link-blog posts + <lite-youtube> cards inside `div.post`,
  // which site comments/menus can outscore in Readability.
  const kottkePost = extractKottkeWebPost(document, sourceUrl, options);
  if (kottkePost && kottkePost.wordCount > 0) {
    return kottkePost;
  }

  // LessWrong SSR pages isolate the exact essay body inside `#postContent`; extracting it directly
  // avoids Readability stripping in-body section headings that match the post title.
  const lessWrongPost = extractLessWrongWebPost(document, sourceUrl, options);
  if (lessWrongPost && lessWrongPost.wordCount > 0) {
    return lessWrongPost;
  }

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

  // Capture Lite CNN byline before stripPageChrome removes .byline--lite.
  const fallbackByline = cleanBylineText(
    document.querySelector(".byline--lite")?.textContent
  );

  // 3. Strip non-article navigation, skip links, author bios, and footer widgets before Readability
  stripPageChrome(document);

  // 4. Decode MathJax CHTML and deduplicate KaTeX before Readability/Turndown
  normalizeDomMath(document);

  // 5. Promote lazy / <picture> / srcset images, normalize video embeds, and un-hide gallery photos before Readability runs
  normalizeDomImages(document, sourceUrl);
  const unresolvedWidgets: UnresolvedVideoWidget[] | undefined =
    options?.preserveUnresolvedVideoWidgets ? [] : undefined;
  const videoMap = normalizeDomVideos(document, sourceUrl, unresolvedWidgets);

  // 6. Run Readability
  const reader = new Readability(document);
  const article = reader.parse();

  if (!article) {
    return {
      contentMarkdown: "",
      wordCount: 0,
    };
  }

  // 7. Convert to markdown
  const turndownService = createTurndownService();
  const contentMarkdown = hydrateVideoTokensInMarkdown(
    turndownService.turndown(article.content || ""),
    videoMap
  );

  // 8. Word count (split by whitespace on plain text content)
  const wordCount = countWordsWithoutVideoTokens(article.textContent || "");

  return {
    title: article.title || undefined,
    byline: cleanBylineText(article.byline) || fallbackByline,
    contentMarkdown,
    wordCount,
    ...(unresolvedWidgets && unresolvedWidgets.length > 0
      ? { unresolvedVideoWidgets: unresolvedWidgets }
      : {}),
  };
}

export function htmlFragmentToMarkdown(
  html: string,
  baseUrl: string,
  options?: ExtractContentOptions
): {
  contentMarkdown: string;
  wordCount: number;
  unresolvedVideoWidgets?: UnresolvedVideoWidget[];
} {
  if (!html || !html.trim()) {
    return { contentMarkdown: "", wordCount: 0 };
  }

  const dom = new JSDOM(`<body>${html}</body>`, { url: baseUrl });
  const document = dom.window.document;

  // Extract allowlisted video embeds before stripping remaining untrusted iframes/scripts.
  const unresolvedWidgets: UnresolvedVideoWidget[] | undefined =
    options?.preserveUnresolvedVideoWidgets ? [] : undefined;
  const videoMap = normalizeDomVideos(document, baseUrl, unresolvedWidgets);

  for (const el of document.querySelectorAll("script, style, iframe, noscript")) {
    el.remove();
  }

  for (const anchor of document.querySelectorAll("a[href]")) {
    const href = anchor.getAttribute("href");
    if (!href || href.startsWith("#")) continue;
    try {
      anchor.setAttribute("href", new URL(href, baseUrl).toString());
    } catch {
      // Leave invalid href untouched.
    }
  }

  normalizeDomMath(document);
  normalizeDomImages(document, baseUrl);

  const turndownService = createTurndownService();
  const contentMarkdown = hydrateVideoTokensInMarkdown(
    turndownService.turndown(document.body.innerHTML),
    videoMap
  );
  const wordCount = countWordsWithoutVideoTokens(document.body.textContent || "");

  return {
    contentMarkdown,
    wordCount,
    ...(unresolvedWidgets && unresolvedWidgets.length > 0
      ? { unresolvedVideoWidgets: unresolvedWidgets }
      : {}),
  };
}
