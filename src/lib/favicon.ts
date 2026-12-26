export type FaviconTheme = "light" | "dark";
export type FaviconStatus = "online" | "offline";

export interface FaviconVariant {
  theme: FaviconTheme;
  status: FaviconStatus;
}

const PALETTE = {
  light: {
    bg: "#ffffff",
    border: "#d4d4d4",
    fg: "#141414",
    offlineFg: "#737373",
  },
  dark: {
    bg: "#0a0a0a",
    border: "#2e2e2e",
    fg: "#fafafa",
    offlineFg: "#8a8a8a",
  },
} as const;

/**
 * Generates Daybreak's 32×32 SVG favicon for the active theme and connectivity:
 * - Light + online: white tile with dark ink dawn sun + solid horizon.
 * - Dark + online: black tile with light ink dawn sun + solid horizon.
 * - Offline (light or dark): theme-matched tile with dashed hairline border,
 *   hollow rising-sun outline arc, and split horizon in quiet muted ink.
 */
export function buildFaviconSvg({ theme, status }: FaviconVariant): string {
  const colors = PALETTE[theme];

  if (status === "offline") {
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">`,
      `<rect x="0.625" y="0.625" width="30.75" height="30.75" rx="7.5" fill="${colors.bg}" stroke="${colors.border}" stroke-width="1.25" stroke-dasharray="4 2.5"/>`,
      `<path d="M8.75 18a7.25 7.25 0 0 1 14.5 0" fill="none" stroke="${colors.offlineFg}" stroke-width="2" stroke-linecap="round"/>`,
      `<rect x="6" y="20" width="8" height="2" fill="${colors.offlineFg}"/>`,
      `<rect x="18" y="20" width="8" height="2" fill="${colors.offlineFg}"/>`,
      `</svg>`,
    ].join("");
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">`,
    `<rect x="0.625" y="0.625" width="30.75" height="30.75" rx="7.5" fill="${colors.bg}" stroke="${colors.border}" stroke-width="1.25"/>`,
    `<path d="M8 18a8 8 0 0 1 16 0Z" fill="${colors.fg}"/>`,
    `<rect x="6" y="20" width="20" height="2" fill="${colors.fg}"/>`,
    `</svg>`,
  ].join("");
}

/**
 * Returns a self-contained SVG data URI so favicon updates work instantaneously
 * across OS theme toggles and completely offline with zero network requests.
 */
export function buildFaviconDataUri(variant: FaviconVariant): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    buildFaviconSvg(variant)
  )}`;
}
