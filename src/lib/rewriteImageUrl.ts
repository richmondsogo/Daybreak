/**
 * Normalizes and repairs extracted image URLs before rendering.
 *
 * Handles:
 * - Whitespace trimming
 * - Protocol-relative URLs (//cdn.example.com/img.png -> https://cdn.example.com/img.png)
 * - Freedium & Medium mirror paths (/img/medium/700/<hash>, /img/700/<hash>) -> miro.medium.com CDN
 * - Tiny Medium blur placeholders (resize:fit:60/<hash>) -> resize:fit:1400/<hash>
 */
export function rewriteImageUrl(url: string): string {
  if (!url) {
    return url;
  }

  let normalized = url.trim();
  if (!normalized) {
    return "";
  }

  if (normalized.startsWith("//")) {
    normalized = `https:${normalized}`;
  }

  const mirrorMatch = normalized.match(
    /^https?:\/\/(?:(?:[a-z0-9-]+\.)?medium\.com|freedium-mirror\.cfd|freedium\.cfd)\/img\/(?:medium\/)?\d+\/(.+)$/i
  );
  if (mirrorMatch) {
    return `https://miro.medium.com/v2/resize:fit:1400/${mirrorMatch[1]}`;
  }

  const tinyPlaceholderMatch = normalized.match(
    /^https?:\/\/miro\.medium\.com\/v2\/resize:fit:(\d+)\/(.+)$/i
  );
  if (tinyPlaceholderMatch && parseInt(tinyPlaceholderMatch[1], 10) <= 100) {
    return `https://miro.medium.com/v2/resize:fit:1400/${tinyPlaceholderMatch[2]}`;
  }

  return normalized;
}
