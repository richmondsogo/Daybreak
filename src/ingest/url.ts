export function normalizeUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  parsed.protocol = "https:";
  parsed.host = parsed.host.toLowerCase();
  parsed.search = "";
  parsed.hash = "";

  if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  }

  return parsed.toString();
}

const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "mc_cid",
  "mc_eid",
  "ref",
  "source",
  "si",
]);

export function normalizeWebUrl(
  rawUrl: string,
  baseUrl?: string
): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  parsed.host = parsed.host.toLowerCase();
  parsed.hash = "";

  for (const key of Array.from(parsed.searchParams.keys())) {
    if (key.startsWith("utm_") || TRACKING_PARAMS.has(key.toLowerCase())) {
      parsed.searchParams.delete(key);
    }
  }

  if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  }

  return parsed.toString();
}

const NON_ARTICLE_EXT_RE =
  /\.(?:pdf|mp3|mp4|mov|m4a|wav|ogg|webm|zip|gz|tar|tgz|png|jpe?g|gif|webp|svg|ico)$/i;

const NON_ARTICLE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
  "vimeo.com",
  "www.vimeo.com",
  "tiktok.com",
  "www.tiktok.com",
  "twitter.com",
  "www.twitter.com",
  "x.com",
  "www.x.com",
  "instagram.com",
  "www.instagram.com",
]);

export function isReadableArticleUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return false;
  }

  const host = parsed.host.toLowerCase();
  if (NON_ARTICLE_HOSTS.has(host)) {
    return false;
  }

  if (NON_ARTICLE_EXT_RE.test(parsed.pathname)) {
    return false;
  }

  if (host === "news.ycombinator.com" && parsed.pathname.startsWith("/item")) {
    return false;
  }

  if (host === "lobste.rs" && parsed.pathname.startsWith("/s/")) {
    return false;
  }

  if (
    (host === "reddit.com" || host === "www.reddit.com" || host === "old.reddit.com") &&
    parsed.pathname.startsWith("/r/")
  ) {
    return false;
  }

  return true;
}
