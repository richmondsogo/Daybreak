import { APP_DESCRIPTION, DEFAULT_PRODUCTION_URL } from "./brand";
import { cleanArticleMarkdown } from "./cleanArticleMarkdown";
import { getDisplaySubtitle } from "./getDisplaySubtitle";

export interface SiteUrlEnv {
  NEXT_PUBLIC_SITE_URL?: string;
  NODE_ENV?: string;
  PORT?: string;
  VERCEL_ENV?: string;
  VERCEL_BRANCH_URL?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
  VERCEL_URL?: string;
}

function parseOrigin(raw: string | undefined): URL | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }
  const normalized = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    return new URL(normalized);
  } catch {
    return null;
  }
}

/**
 * Resolves the canonical origin used for Next.js `metadataBase` so Open Graph
 * and Twitter Card image URLs always serialize as absolute URLs across dev,
 * Vercel preview deployments, and production.
 */
export function resolveSiteUrl(env: SiteUrlEnv = process.env): URL {
  const explicit = parseOrigin(env.NEXT_PUBLIC_SITE_URL);
  if (explicit) {
    return explicit;
  }

  if (env.NODE_ENV === "development") {
    const port = env.PORT?.trim() || "3000";
    return parseOrigin(`http://localhost:${port}`) ?? new URL("http://localhost:3000");
  }

  if (env.VERCEL_ENV === "preview") {
    const preview =
      parseOrigin(env.VERCEL_BRANCH_URL) ?? parseOrigin(env.VERCEL_URL);
    if (preview) {
      return preview;
    }
  }

  return (
    parseOrigin(env.VERCEL_PROJECT_PRODUCTION_URL) ??
    parseOrigin(env.VERCEL_URL) ??
    new URL(DEFAULT_PRODUCTION_URL)
  );
}

export function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function truncateAtWordBoundary(value: string, maxLength: number): string {
  const cleaned = collapseWhitespace(value);
  if (cleaned.length <= maxLength) {
    return cleaned;
  }

  const budget = Math.max(1, maxLength - 1);
  const sliced = cleaned.slice(0, budget);
  const lastSpace = sliced.lastIndexOf(" ");
  const cut =
    lastSpace >= Math.floor(budget * 0.6) ? sliced.slice(0, lastSpace) : sliced;

  return `${cut.replace(/[\s,;:.\-–—]+$/, "")}…`;
}

export interface ArticleMetadataInput {
  title?: string | null;
  subtitle?: string | null;
  snippet?: string | null;
  authorName?: string | null;
  publicationName?: string | null;
  readingTimeMinutes?: number | null;
  contentMarkdown?: string | null;
}

export function formatArticleByline(
  article: Pick<
    ArticleMetadataInput,
    "authorName" | "publicationName" | "readingTimeMinutes"
  >
): string | null {
  const author = article.authorName?.trim() || "";
  const publication = article.publicationName?.trim() || "";

  let attribution = "";
  if (author && publication) {
    attribution =
      author.toLowerCase() === publication.toLowerCase()
        ? author
        : `${author} in ${publication}`;
  } else {
    attribution = author || publication;
  }

  const parts: string[] = [];
  if (attribution) {
    parts.push(attribution);
  }
  if (
    typeof article.readingTimeMinutes === "number" &&
    article.readingTimeMinutes > 0
  ) {
    parts.push(`${article.readingTimeMinutes} min read`);
  }

  return parts.length > 0 ? parts.join(" · ") : null;
}

function stripInlineMarkdown(block: string): string {
  return collapseWhitespace(
    block
      // Replace markdown images with empty string
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      // Unwrap markdown links [label](url) -> label
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      // Remove inline code fences while keeping content
      .replace(/`([^`]+)`/g, "$1")
      // Remove bold/italic/strikethrough markers
      .replace(/(\*\*|__|\*|_|~~)(.*?)\1/g, "$2")
      // Strip leading blockquote markers
      .replace(/(^|\n)\s*>\s?/g, " ")
      // Remove residual emphasis asterisks or underscores
      .replace(/[*_~]+/g, "")
  );
}

function isSkippableMarkdownBlock(block: string): boolean {
  const trimmed = block.trim();
  if (!trimmed) return true;
  if (/^#{1,6}\s/.test(trimmed)) return true;
  if (/^[^\r\n]+\r?\n[=-]{3,}\s*$/.test(trimmed)) return true;
  if (/^```/.test(trimmed)) return true;
  if (/^(!\[[^\]]*\]\([^)]*\)\s*)+$/.test(trimmed)) return true;
  if (/^\[[^\]]*\]\([^)\s]+\s+"daybreak-video(?:\s[^"]*)?"\)$/.test(trimmed)) return true;
  if (/^([-*_])\1{2,}$/.test(trimmed)) return true;
  if (/^https?:\/\/\S+$/.test(trimmed)) return true;
  if (/^\|.*\|$/.test(trimmed)) return true;
  return false;
}

function matchesTitle(candidate: string, title?: string | null): boolean {
  if (!title) return false;
  const norm = (s: string) =>
    collapseWhitespace(s)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const a = norm(candidate);
  const b = norm(title);
  return a.length > 0 && a === b;
}

/**
 * Extracts a clean plain-text opening excerpt from cleaned article markdown.
 */
export function extractPlainTextExcerpt(
  markdown: string | null | undefined,
  title?: string | null,
  maxLength = 160
): string | null {
  if (!markdown || !markdown.trim()) {
    return null;
  }

  const cleaned = cleanArticleMarkdown(markdown, title);
  const blocks = cleaned.split(/\n{2,}/);

  for (const rawBlock of blocks) {
    if (isSkippableMarkdownBlock(rawBlock)) {
      continue;
    }

    const plain = stripInlineMarkdown(rawBlock);
    if (plain.length < 24) {
      continue;
    }
    if (matchesTitle(plain, title)) {
      continue;
    }
    if (/^https?:\/\/\S+$/.test(plain)) {
      continue;
    }

    return truncateAtWordBoundary(plain, maxLength);
  }

  return null;
}

/**
 * Builds the description for `<meta name="description">`, `og:description`, and
 * `twitter:description` on `/read/[id]`.
 *
 * Priority:
 * 1. Validated article subtitle (`getDisplaySubtitle`)
 * 2. Clean opening prose excerpt from article markdown
 * 3. Stored non-duplicate snippet
 * 4. Formatted article byline (author / publication / reading time)
 * 5. Daybreak's default description
 */
export function buildArticleMetaDescription(
  article: ArticleMetadataInput,
  maxLength = 160
): string {
  const subtitle = getDisplaySubtitle(article);
  if (subtitle && !matchesTitle(subtitle, article.title)) {
    return truncateAtWordBoundary(subtitle, maxLength);
  }

  const excerpt = extractPlainTextExcerpt(
    article.contentMarkdown,
    article.title,
    maxLength
  );
  if (excerpt) {
    return excerpt;
  }

  const snippet = article.snippet ? collapseWhitespace(article.snippet) : "";
  if (snippet.length >= 16 && !matchesTitle(snippet, article.title)) {
    return truncateAtWordBoundary(snippet, maxLength);
  }

  const byline = formatArticleByline(article);
  if (byline) {
    return byline;
  }

  return APP_DESCRIPTION;
}

export interface OgTitleSizing {
  text: string;
  fontSize: number;
  lineHeight: number;
}

/**
 * Scales dynamic article OG card headlines smoothly by length so both short
 * titles and long editorial headlines stay balanced within 1200×630.
 */
export function computeOgTitleSizing(rawTitle: string): OgTitleSizing {
  const cleaned = collapseWhitespace(rawTitle) || "Untitled";
  if (cleaned.length <= 44) {
    return { text: cleaned, fontSize: 60, lineHeight: 1.12 };
  }
  if (cleaned.length <= 76) {
    return { text: cleaned, fontSize: 50, lineHeight: 1.16 };
  }
  if (cleaned.length <= 108) {
    return { text: cleaned, fontSize: 44, lineHeight: 1.2 };
  }
  return {
    text: truncateAtWordBoundary(cleaned, 128),
    fontSize: 40,
    lineHeight: 1.22,
  };
}
