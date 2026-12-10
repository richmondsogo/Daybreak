import type { Completeness } from "./types";

const BLOCKED_TITLE_RE =
  /^(?:attention required!\s*\|\s*cloudflare|just a moment(?:\.{3})?|access denied|403 forbidden|404 not found|502 bad gateway|503 service(?: temporarily)? unavailable|504 gateway time-?out|ddos-guard|verify you are human|security check)$/i;

const CLOUDFLARE_CHALLENGE_MARKERS = [
  "cf-error-details",
  "cf-browser-verification",
  "enable javascript and cookies to continue",
  "checking if the site connection is secure",
];

const PARKED_DOMAIN_MARKERS = [
  "this domain may be for sale",
  "assets.abovedomains.com/javascript/forsale",
];

export function isBlockedOrErrorPage(html: string): boolean {
  if (!html || !html.trim()) {
    return true;
  }

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? titleMatch[1].replace(/\s+/g, " ").trim()
    : "";

  if (title && BLOCKED_TITLE_RE.test(title)) {
    return true;
  }

  const lower = html.toLowerCase();

  if (lower.includes("why have i been blocked?") && lower.includes("cloudflare")) {
    return true;
  }

  if (CLOUDFLARE_CHALLENGE_MARKERS.some((marker) => lower.includes(marker))) {
    return true;
  }

  if (PARKED_DOMAIN_MARKERS.some((marker) => lower.includes(marker))) {
    return true;
  }

  return false;
}

export function assessCompleteness(html: string): Completeness {
  if (html.includes('"isLockedPreviewOnly":true')) {
    return "locked";
  }

  const memberOnlyRegex = /<p[^>]*>\s*Member-only story\s*<\/p>/i;
  if (memberOnlyRegex.test(html)) {
    return "locked";
  }

  return "complete";
}
