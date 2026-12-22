/**
 * Application route helpers.
 */

export function articlePath(id: number | string): string {
  return `/read/${id}`;
}

const ARTICLE_PATH_PATTERN = /^\/read\/([^/]+)\/?$/;

export function isArticlePath(pathname: string): boolean {
  return ARTICLE_PATH_PATTERN.test(pathname);
}

const POSITIVE_INTEGER_PATTERN = /^\d+$/;

export function parseArticleId(rawId: string): number | null {
  if (!POSITIVE_INTEGER_PATTERN.test(rawId)) {
    return null;
  }
  const parsed = Number.parseInt(rawId, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function parseArticleIdFromPath(pathname: string): number | null {
  const match = ARTICLE_PATH_PATTERN.exec(pathname);
  if (!match) {
    return null;
  }
  return parseArticleId(match[1]);
}
