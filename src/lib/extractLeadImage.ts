import { rewriteImageUrl } from "./rewriteImageUrl";

const MARKDOWN_IMAGE_RE = /!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

/**
 * Extracts up to `limit` unique rewritten HTTP(S) image URLs from article markdown.
 */
export function extractArticleImageUrls(
  markdown: string | null | undefined,
  limit = 2
): string[] {
  if (!markdown || limit <= 0) {
    return [];
  }

  const urls: string[] = [];
  const seen = new Set<string>();

  for (const match of markdown.matchAll(MARKDOWN_IMAGE_RE)) {
    const raw = match[1]?.trim();
    if (!raw) continue;
    const rewritten = rewriteImageUrl(raw);
    if (!rewritten || !/^https?:\/\//i.test(rewritten)) continue;
    if (seen.has(rewritten)) continue;
    seen.add(rewritten);
    urls.push(rewritten);
    if (urls.length >= limit) {
      break;
    }
  }

  return urls;
}

export function extractLeadImageUrl(
  markdown: string | null | undefined
): string | null {
  return extractArticleImageUrls(markdown, 1)[0] ?? null;
}
