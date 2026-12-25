export type VideoProvider =
  | "youtube"
  | "vimeo"
  | "dailymotion"
  | "loom"
  | "streamable"
  | "wistia"
  | "cloudflare-stream"
  | "rumble"
  | "native";

export type VideoAspect = "landscape" | "portrait";

export interface ParsedVideoEmbed {
  provider: VideoProvider;
  canonicalUrl: string;
  embedUrl: string;
  title?: string;
  posterUrl?: string;
  aspectRatio?: string;
  aspect: VideoAspect;
  loop?: boolean;
  fps?: number;
}

export const DAYBREAK_VIDEO_MARKER = "daybreak-video";

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID_RE = /^\d{4,15}$/;
const VIMEO_HASH_RE = /^[A-Za-z0-9]{6,24}$/;
const DAILYMOTION_ID_RE = /^[A-Za-z0-9]{4,16}$/;
const LOOM_ID_RE = /^[A-Fa-f0-9]{20,40}$/;
const STREAMABLE_ID_RE = /^[A-Za-z0-9]{4,16}$/;
const WISTIA_ID_RE = /^[A-Za-z0-9]{6,24}$/;
const CLOUDFLARE_ID_RE = /^[A-Za-z0-9._-]{16,128}$/;
const RUMBLE_ID_RE = /^[A-Za-z0-9_-]{4,24}$/;
const NATIVE_VIDEO_EXT_RE = /\.(?:mp4|webm|ogv|m4v|mov)$/i;

const STREAMABLE_RESERVED_PATHS = new Set([
  "about",
  "login",
  "signup",
  "register",
  "pricing",
  "privacy",
  "terms",
  "tools",
  "features",
  "blog",
  "help",
  "support",
]);

const GENERIC_VIDEO_TITLES = new Set([
  "video",
  "youtube",
  "youtube video",
  "youtube video player",
  "vimeo",
  "vimeo video",
  "vimeo video player",
  "embedded video",
  "video player",
  "watch video",
  "dailymotion video",
  "dailymotion video player",
  "loom video",
  "streamable video",
  "wistia video",
  "video embed",
  "untitled",
  "none",
]);

const RATIO_TOKEN_RE = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/;

export function sanitizeFps(raw?: string | number | null): number | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const parsed = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 120) return undefined;
  return Math.round(parsed * 100) / 100;
}

export function sanitizeVideoTitle(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return undefined;
  if (/^https?:\/\//i.test(cleaned)) return undefined;
  if (GENERIC_VIDEO_TITLES.has(cleaned.toLowerCase())) return undefined;
  return cleaned;
}

export function sanitizeAspectRatio(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  const match = trimmed.match(RATIO_TOKEN_RE);
  if (!match) return undefined;
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return undefined;
  }
  const ratio = width / height;
  if (ratio < 0.3 || ratio > 4) {
    return undefined;
  }
  return `${Math.round(width)}/${Math.round(height)}`;
}

export function computeAspectRatioFromDimensions(
  rawWidth?: string | number | null,
  rawHeight?: string | number | null
): { aspectRatio?: string; portrait?: boolean } {
  const w = typeof rawWidth === "number" ? rawWidth : parseFloat(String(rawWidth ?? ""));
  const h = typeof rawHeight === "number" ? rawHeight : parseFloat(String(rawHeight ?? ""));
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 16 || h < 16) {
    return {};
  }
  const aspectRatio = sanitizeAspectRatio(`${w}/${h}`);
  if (!aspectRatio) return {};
  return {
    aspectRatio,
    portrait: h > w * 1.15,
  };
}

function parseTimestampSeconds(raw?: string | null): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (/^\d+$/.test(trimmed)) {
    const secs = parseInt(trimmed, 10);
    return secs > 0 ? secs : undefined;
  }

  const hms = trimmed.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i);
  if (hms && (hms[1] || hms[2] || hms[3])) {
    const total =
      (parseInt(hms[1] ?? "0", 10) || 0) * 3600 +
      (parseInt(hms[2] ?? "0", 10) || 0) * 60 +
      (parseInt(hms[3] ?? "0", 10) || 0);
    return total > 0 ? total : undefined;
  }

  return undefined;
}

function parseSafeHttpUrl(raw: string, baseUrl?: string): URL | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = trimmed.startsWith("//") ? `https:${trimmed}` : trimmed;
  try {
    const parsed = baseUrl ? new URL(normalized, baseUrl) : new URL(normalized);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function resolveYouTubeEmbed(
  videoId: string,
  options?: {
    startSeconds?: number;
    portrait?: boolean;
    title?: string;
  }
): ParsedVideoEmbed | null {
  if (!YOUTUBE_ID_RE.test(videoId)) return null;
  const start =
    options?.startSeconds && options.startSeconds > 0
      ? Math.floor(options.startSeconds)
      : undefined;
  const aspect: VideoAspect = options?.portrait ? "portrait" : "landscape";
  const canonicalUrl = options?.portrait
    ? `https://www.youtube.com/shorts/${videoId}`
    : `https://www.youtube.com/watch?v=${videoId}${start ? `&t=${start}s` : ""}`;
  const embedParams = new URLSearchParams({ rel: "0", playsinline: "1" });
  if (start) {
    embedParams.set("start", String(start));
  }

  return {
    provider: "youtube",
    canonicalUrl,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?${embedParams.toString()}`,
    title: sanitizeVideoTitle(options?.title),
    aspect,
  };
}

export function resolveVimeoEmbed(
  videoId: string,
  options?: {
    hash?: string;
    portrait?: boolean;
    title?: string;
  }
): ParsedVideoEmbed | null {
  if (!VIMEO_ID_RE.test(videoId)) return null;
  const hash =
    options?.hash && VIMEO_HASH_RE.test(options.hash) ? options.hash : undefined;
  const params = new URLSearchParams({
    dnt: "1",
    title: "0",
    byline: "0",
    portrait: "0",
  });
  if (hash) {
    params.set("h", hash);
  }

  return {
    provider: "vimeo",
    canonicalUrl: hash
      ? `https://vimeo.com/${videoId}/${hash}`
      : `https://vimeo.com/${videoId}`,
    embedUrl: `https://player.vimeo.com/video/${videoId}?${params.toString()}`,
    title: sanitizeVideoTitle(options?.title),
    aspect: options?.portrait ? "portrait" : "landscape",
  };
}

export interface ResolveVideoOptions {
  baseUrl?: string;
  title?: string;
  posterUrl?: string;
  aspectRatio?: string;
  portrait?: boolean;
  forceNative?: boolean;
  loop?: boolean;
  fps?: number;
  /** Internal recursion guard for Embedly unwrapping. */
  _depth?: number;
}

export function resolveVideoEmbedFromUrl(
  rawUrl: string,
  options: ResolveVideoOptions = {}
): ParsedVideoEmbed | null {
  const parsed = parseSafeHttpUrl(rawUrl, options.baseUrl);
  if (!parsed) return null;

  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname.split("/").filter(Boolean);
  const depth = options._depth ?? 0;

  // Unwrap Embedly proxy iframes (commonly used by Medium)
  if (
    depth < 1 &&
    host === "cdn.embedly.com" &&
    parsed.pathname.startsWith("/widgets/media.html")
  ) {
    const innerUrl = parsed.searchParams.get("src") || parsed.searchParams.get("url");
    if (innerUrl) {
      return resolveVideoEmbedFromUrl(innerUrl, {
        ...options,
        baseUrl: undefined,
        _depth: depth + 1,
      });
    }
    return null;
  }

  // YouTube
  if (
    host === "youtube.com" ||
    host === "www.youtube.com" ||
    host === "m.youtube.com" ||
    host === "youtube-nocookie.com" ||
    host === "www.youtube-nocookie.com" ||
    host === "youtu.be"
  ) {
    let id: string | null = null;
    let isShort = Boolean(options.portrait);

    if (host === "youtu.be") {
      id = segments[0] ?? null;
    } else if (segments[0] === "watch") {
      id = parsed.searchParams.get("v");
    } else if (segments[0] === "embed" || segments[0] === "v" || segments[0] === "live") {
      id = segments[1] ?? null;
    } else if (segments[0] === "shorts") {
      id = segments[1] ?? null;
      isShort = true;
    }

    if (id && YOUTUBE_ID_RE.test(id)) {
      const startSeconds =
        parseTimestampSeconds(parsed.searchParams.get("start")) ??
        parseTimestampSeconds(parsed.searchParams.get("t"));
      return resolveYouTubeEmbed(id, {
        startSeconds,
        portrait: isShort,
        title: options.title,
      });
    }
    return null;
  }

  // Vimeo
  if (host === "vimeo.com" || host === "www.vimeo.com" || host === "player.vimeo.com") {
    let id: string | null = null;
    let hash: string | undefined = parsed.searchParams.get("h") ?? undefined;

    if (host === "player.vimeo.com" && segments[0] === "video") {
      id = segments[1] ?? null;
    } else if (segments[0] && VIMEO_ID_RE.test(segments[0])) {
      id = segments[0];
      if (!hash && segments[1] && VIMEO_HASH_RE.test(segments[1])) {
        hash = segments[1];
      }
    } else if (segments[0] === "channels" && segments[2] && VIMEO_ID_RE.test(segments[2])) {
      id = segments[2];
    }

    if (id) {
      return resolveVimeoEmbed(id, {
        hash,
        portrait: options.portrait,
        title: options.title,
      });
    }
    return null;
  }

  // Dailymotion
  if (
    host === "dailymotion.com" ||
    host === "www.dailymotion.com" ||
    host === "dai.ly" ||
    host === "geo.dailymotion.com"
  ) {
    let id: string | null = null;
    if (host === "dai.ly") {
      id = segments[0] ?? null;
    } else if (host === "geo.dailymotion.com") {
      id = parsed.searchParams.get("video");
    } else if (segments[0] === "embed" && segments[1] === "video") {
      id = segments[2] ?? null;
    } else if (segments[0] === "video") {
      id = segments[1]?.split("_")[0] ?? null;
    }

    if (id && DAILYMOTION_ID_RE.test(id)) {
      return {
        provider: "dailymotion",
        canonicalUrl: `https://www.dailymotion.com/video/${id}`,
        embedUrl: `https://geo.dailymotion.com/player.html?video=${encodeURIComponent(id)}`,
        title: sanitizeVideoTitle(options.title),
        aspect: options.portrait ? "portrait" : "landscape",
      };
    }
    return null;
  }

  // Loom
  if (host === "loom.com" || host === "www.loom.com") {
    if ((segments[0] === "embed" || segments[0] === "share") && segments[1] && LOOM_ID_RE.test(segments[1])) {
      const id = segments[1];
      return {
        provider: "loom",
        canonicalUrl: `https://www.loom.com/share/${id}`,
        embedUrl: `https://www.loom.com/embed/${id}`,
        title: sanitizeVideoTitle(options.title),
        aspect: options.portrait ? "portrait" : "landscape",
      };
    }
    return null;
  }

  // Streamable
  if (host === "streamable.com" || host === "www.streamable.com") {
    const id = segments[0] === "e" ? segments[1] : segments[0];
    if (
      id &&
      STREAMABLE_ID_RE.test(id) &&
      !STREAMABLE_RESERVED_PATHS.has(id.toLowerCase()) &&
      segments.length <= 2
    ) {
      return {
        provider: "streamable",
        canonicalUrl: `https://streamable.com/${id}`,
        embedUrl: `https://streamable.com/e/${id}`,
        title: sanitizeVideoTitle(options.title),
        aspect: options.portrait ? "portrait" : "landscape",
      };
    }
    return null;
  }

  // Wistia
  if (host === "fast.wistia.net" || host === "fast.wistia.com") {
    if (segments[0] === "embed" && segments[1] === "iframe" && segments[2] && WISTIA_ID_RE.test(segments[2])) {
      const id = segments[2];
      return {
        provider: "wistia",
        canonicalUrl: `https://fast.wistia.net/embed/iframe/${id}`,
        embedUrl: `https://fast.wistia.net/embed/iframe/${id}`,
        title: sanitizeVideoTitle(options.title),
        aspect: options.portrait ? "portrait" : "landscape",
      };
    }
    return null;
  }

  // Cloudflare Stream
  if (
    host === "iframe.videodelivery.net" ||
    host === "iframe.cloudflarestream.com" ||
    /^customer-[a-z0-9]+\.cloudflarestream\.com$/.test(host)
  ) {
    const id = segments[0];
    if (id && CLOUDFLARE_ID_RE.test(id)) {
      const embedUrl = host.startsWith("customer-")
        ? `https://${host}/${id}/iframe`
        : `https://${host}/${id}`;
      return {
        provider: "cloudflare-stream",
        canonicalUrl: embedUrl,
        embedUrl,
        title: sanitizeVideoTitle(options.title),
        aspect: options.portrait ? "portrait" : "landscape",
      };
    }
    return null;
  }

  // Rumble (explicit embed URLs only)
  if (host === "rumble.com" || host === "www.rumble.com") {
    if (segments[0] === "embed" && segments[1] && RUMBLE_ID_RE.test(segments[1])) {
      const id = segments[1];
      return {
        provider: "rumble",
        canonicalUrl: `https://rumble.com/embed/${id}/`,
        embedUrl: `https://rumble.com/embed/${id}/`,
        title: sanitizeVideoTitle(options.title),
        aspect: options.portrait ? "portrait" : "landscape",
      };
    }
    return null;
  }

  // Native HTML5 video files
  if (options.forceNative || NATIVE_VIDEO_EXT_RE.test(parsed.pathname)) {
    const poster = options.posterUrl
      ? parseSafeHttpUrl(options.posterUrl, options.baseUrl)?.toString()
      : undefined;
    const aspectRatio = sanitizeAspectRatio(options.aspectRatio);
    let aspect: VideoAspect = options.portrait ? "portrait" : "landscape";
    if (!options.portrait && aspectRatio) {
      const [w, h] = aspectRatio.split("/").map(Number);
      if (h > w * 1.15) {
        aspect = "portrait";
      }
    }

    return {
      provider: "native",
      canonicalUrl: parsed.toString(),
      embedUrl: parsed.toString(),
      title: sanitizeVideoTitle(options.title),
      posterUrl: poster,
      aspectRatio,
      aspect,
      ...(options.loop ? { loop: true } : {}),
      ...(sanitizeFps(options.fps) ? { fps: sanitizeFps(options.fps) } : {}),
    };
  }

  return null;
}

export function buildVideoMetaTitle(embed: ParsedVideoEmbed): string {
  const tokens: string[] = [DAYBREAK_VIDEO_MARKER];
  if (embed.provider === "native") {
    tokens.push("type=native");
  }
  if (embed.aspect === "portrait") {
    tokens.push("aspect=portrait");
  }
  if (embed.aspectRatio) {
    tokens.push(`ratio=${embed.aspectRatio}`);
  }
  if (embed.loop) {
    tokens.push("loop=1");
  }
  if (embed.fps) {
    tokens.push(`fps=${embed.fps}`);
  }
  if (embed.posterUrl) {
    tokens.push(`poster=${encodeURIComponent(embed.posterUrl)}`);
  }
  return tokens.join(" ");
}

export function serializeVideoMarkdown(embed: ParsedVideoEmbed): string {
  const safeLabel = (embed.title || "Video")
    .replace(/[\r\n]+/g, " ")
    .replace(/[[\]]/g, "")
    .trim() || "Video";
  const safeUrl = embed.canonicalUrl
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29");
  const metaTitle = buildVideoMetaTitle(embed).replace(/"/g, "%22");
  return `[${safeLabel}](${safeUrl} "${metaTitle}")`;
}

export function isDaybreakVideoMetaTitle(title?: string | null): boolean {
  if (!title) return false;
  const trimmed = title.trim();
  return (
    trimmed === DAYBREAK_VIDEO_MARKER ||
    trimmed.startsWith(`${DAYBREAK_VIDEO_MARKER} `)
  );
}

export function parseVideoMarkdownLink(
  url: string,
  metaTitle?: string | null,
  linkText?: string | null
): ParsedVideoEmbed | null {
  if (!isDaybreakVideoMetaTitle(metaTitle)) {
    return null;
  }

  const tokens = (metaTitle ?? "").trim().split(/\s+/).slice(1);
  let forceNative = false;
  let portrait = false;
  let loop = false;
  let fps: number | undefined;
  let aspectRatio: string | undefined;
  let posterUrl: string | undefined;

  for (const token of tokens) {
    const eqIdx = token.indexOf("=");
    if (eqIdx === -1) continue;
    const key = token.slice(0, eqIdx);
    const val = token.slice(eqIdx + 1);
    if (key === "type" && val === "native") {
      forceNative = true;
    } else if (key === "aspect" && val === "portrait") {
      portrait = true;
    } else if (key === "loop" && (val === "1" || val === "true")) {
      loop = true;
    } else if (key === "fps") {
      fps = sanitizeFps(val);
    } else if (key === "ratio") {
      aspectRatio = sanitizeAspectRatio(val);
    } else if (key === "poster") {
      try {
        posterUrl = decodeURIComponent(val);
      } catch {
        // Ignore malformed percent encoding
      }
    }
  }

  return resolveVideoEmbedFromUrl(url, {
    title: linkText ?? undefined,
    posterUrl,
    aspectRatio,
    portrait,
    forceNative,
    loop,
    fps,
  });
}

function normalizeComparableUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "").toLowerCase();
}

const STANDALONE_WATCH_LINK_RE =
  /^(?:watch\s+on(?:\s+(?:youtube|vimeo))?|watch\s+(?:the\s+)?video|play\s+video|view\s+video)$/i;

/**
 * Resolves a standalone bare video URL (or explicit standalone "Watch On" embed
 * fallback link, e.g. TechRadar) into a video embed without converting inline prose links.
 */
export function parseBareVideoLink(
  url: string,
  linkText?: string | null
): ParsedVideoEmbed | null {
  if (!url) return null;
  const trimmedText = (linkText ?? "").trim();
  const isBare =
    !trimmedText ||
    normalizeComparableUrl(trimmedText) === normalizeComparableUrl(url);
  const isWatchPlaceholder = STANDALONE_WATCH_LINK_RE.test(trimmedText);
  if (!isBare && !isWatchPlaceholder) {
    return null;
  }
  return resolveVideoEmbedFromUrl(url);
}

export function getVideoProviderLabel(provider: VideoProvider): string {
  switch (provider) {
    case "youtube":
      return "YouTube";
    case "vimeo":
      return "Vimeo";
    case "dailymotion":
      return "Dailymotion";
    case "loom":
      return "Loom";
    case "streamable":
      return "Streamable";
    case "wistia":
      return "Wistia";
    case "cloudflare-stream":
      return "Video";
    case "rumble":
      return "Rumble";
    case "native":
      return "Video";
  }
}

export function extractVideoEmbedSignatures(markdown: string): string[] {
  if (!markdown) return [];
  const matches = markdown.match(/\]\([^)]+\s+"daybreak-video(?:\s[^"]*)?"\)/g);
  return matches ?? [];
}

export function countVideoEmbedsInMarkdown(markdown: string): number {
  return extractVideoEmbedSignatures(markdown).length;
}
