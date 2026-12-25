import { JSDOM } from "jsdom";
import type { HttpFetchFn } from "./httpFetch";
import {
  normalizeDomVideos,
  stripUnresolvedVideoTokens,
  UNRESOLVED_VIDEO_TOKEN_PREFIX,
  UNRESOLVED_VIDEO_TOKEN_RE,
  type UnresolvedVideoWidget,
} from "./normalizeDomVideos";
import {
  sanitizeFps,
  serializeVideoMarkdown,
  type ParsedVideoEmbed,
} from "../lib/videoEmbeds";

const MAX_EXTERNAL_FETCHES_PER_ARTICLE = 2;
const MP4_PROBE_BYTES = 32768;
const MP4_PROBE_TIMEOUT_MS = 4000;
const MP4_EXT_RE = /\.(?:mp4|m4v|mov)(?:\?|$)/i;

const PRIVATE_OR_LOCAL_HOST_RE =
  /^(?:localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|0\.0\.0\.0|\[::1\]|::1)$/i;

function isSafeExternalFetchUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      PRIVATE_OR_LOCAL_HOST_RE.test(host) ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function readUint32BE(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] << 24) |
      (buf[offset + 1] << 16) |
      (buf[offset + 2] << 8) |
      buf[offset + 3]) >>>
    0
  );
}

function readAscii(buf: Uint8Array, start: number, len: number): string {
  let out = "";
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(buf[start + i]);
  }
  return out;
}

/**
 * Parses the video track's nominal frame rate from an ISO BMFF / MP4 buffer
 * when the `moov` box appears in the probed prefix (`faststart` MP4s).
 */
export function parseMp4FpsFromBuffer(buf: Uint8Array): number | undefined {
  if (buf.byteLength < 32) return undefined;

  function findChildBox(
    start: number,
    end: number,
    targetType: string
  ): { contentStart: number; boxEnd: number } | null {
    let offset = start;
    while (offset + 8 <= end) {
      let size = readUint32BE(buf, offset);
      const type = readAscii(buf, offset + 4, 4);
      let headerSize = 8;
      if (size === 1) {
        if (offset + 16 > end) return null;
        const hi = readUint32BE(buf, offset + 8);
        const lo = readUint32BE(buf, offset + 12);
        size = hi * 2 ** 32 + lo;
        headerSize = 16;
      } else if (size === 0) {
        size = end - offset;
      }
      if (size < headerSize) return null;
      const boxEnd = Math.min(end, offset + size);
      if (type === targetType) {
        return { contentStart: offset + headerSize, boxEnd };
      }
      if (offset + size > end) return null;
      offset += size;
    }
    return null;
  }

  const moov = findChildBox(0, buf.byteLength, "moov");
  if (!moov) return undefined;

  let offset = moov.contentStart;
  while (offset + 8 <= moov.boxEnd) {
    let size = readUint32BE(buf, offset);
    const type = readAscii(buf, offset + 4, 4);
    let headerSize = 8;
    if (size === 1) {
      if (offset + 16 > moov.boxEnd) break;
      const hi = readUint32BE(buf, offset + 8);
      const lo = readUint32BE(buf, offset + 12);
      size = hi * 2 ** 32 + lo;
      headerSize = 16;
    } else if (size === 0) {
      size = moov.boxEnd - offset;
    }
    if (size < headerSize) break;
    const trakEnd = Math.min(moov.boxEnd, offset + size);

    if (type === "trak") {
      const mdia = findChildBox(offset + headerSize, trakEnd, "mdia");
      if (mdia) {
        const hdlr = findChildBox(mdia.contentStart, mdia.boxEnd, "hdlr");
        const isVideoTrack =
          hdlr !== null &&
          hdlr.contentStart + 12 <= hdlr.boxEnd &&
          readAscii(buf, hdlr.contentStart + 8, 4) === "vide";

        if (isVideoTrack) {
          const mdhd = findChildBox(mdia.contentStart, mdia.boxEnd, "mdhd");
          const minf = findChildBox(mdia.contentStart, mdia.boxEnd, "minf");
          const stbl = minf
            ? findChildBox(minf.contentStart, minf.boxEnd, "stbl")
            : null;
          const stts = stbl
            ? findChildBox(stbl.contentStart, stbl.boxEnd, "stts")
            : null;

          if (mdhd && stts && stts.contentStart + 16 <= stts.boxEnd) {
            const version = buf[mdhd.contentStart];
            const tsOffset = version === 1 ? 20 : 12;
            if (mdhd.contentStart + tsOffset + 4 <= mdhd.boxEnd) {
              const timescale = readUint32BE(buf, mdhd.contentStart + tsOffset);
              const entryCount = readUint32BE(buf, stts.contentStart + 4);
              const firstDelta =
                entryCount >= 1
                  ? readUint32BE(buf, stts.contentStart + 12)
                  : 0;
              if (timescale > 0 && firstDelta > 0) {
                return sanitizeFps(timescale / firstDelta);
              }
            }
          }
        }
      }
    }

    if (offset + size > moov.boxEnd) break;
    offset += size;
  }

  return undefined;
}

export async function defaultProbeMp4Fps(
  url: string
): Promise<number | undefined> {
  if (!isSafeExternalFetchUrl(url) || !MP4_EXT_RE.test(url)) {
    return undefined;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), MP4_PROBE_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Range: `bytes=0-${MP4_PROBE_BYTES - 1}`,
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      },
    });
    if (!res.ok && res.status !== 206) {
      return undefined;
    }

    if (!res.body) {
      const buf = new Uint8Array(await res.arrayBuffer());
      return parseMp4FpsFromBuffer(buf.subarray(0, MP4_PROBE_BYTES));
    }

    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (total < MP4_PROBE_BYTES) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          const remaining = MP4_PROBE_BYTES - total;
          const slice =
            value.byteLength > remaining ? value.subarray(0, remaining) : value;
          chunks.push(slice);
          total += slice.byteLength;
        }
      }
    } finally {
      reader.cancel().catch(() => {});
    }

    return parseMp4FpsFromBuffer(Buffer.concat(chunks));
  } catch {
    return undefined;
  } finally {
    clearTimeout(timeoutId);
  }
}

function extractFirstVideoFromHtml(
  html: string,
  pageUrl: string
): ParsedVideoEmbed | null {
  try {
    const dom = new JSDOM(html, { url: pageUrl });
    const videos = normalizeDomVideos(dom.window.document, pageUrl);
    if (videos.size === 0) return null;

    const all = Array.from(videos.values());
    return all.find((v) => v.provider === "native") ?? all[0] ?? null;
  } catch {
    return null;
  }
}

export interface ResolveExternalVideosDeps {
  httpFetch: HttpFetchFn;
  probeMp4Fps?: (url: string) => Promise<number | undefined>;
}

/**
 * Resolves unhydrated / inline-data video widgets (e.g. LessWrong iframe widgets
 * pointing to a higher-resolution video on an external source article) and removes
 * any remaining unresolved tokens so raw tokens never leak into stored Markdown.
 */
export async function resolveExternalVideoWidgets(
  markdown: string,
  unresolvedWidgets: UnresolvedVideoWidget[] | undefined,
  deps: ResolveExternalVideosDeps
): Promise<string> {
  if (!markdown) return markdown;
  if (!unresolvedWidgets || unresolvedWidgets.length === 0) {
    return stripUnresolvedVideoTokens(markdown);
  }

  const probeFps = deps.probeMp4Fps ?? defaultProbeMp4Fps;
  const fetchedPageCache = new Map<string, ParsedVideoEmbed | null>();
  let fetchesUsed = 0;

  const resolvedByToken = new Map<string, ParsedVideoEmbed>();

  for (const widget of unresolvedWidgets) {
    if (!markdown.includes(widget.token)) continue;

    let matched: ParsedVideoEmbed | null = null;

    for (const candidateUrl of widget.candidateUrls) {
      if (!isSafeExternalFetchUrl(candidateUrl)) continue;

      if (fetchedPageCache.has(candidateUrl)) {
        matched = fetchedPageCache.get(candidateUrl) ?? null;
      } else if (fetchesUsed < MAX_EXTERNAL_FETCHES_PER_ARTICLE) {
        fetchesUsed++;
        try {
          const res = await deps.httpFetch(candidateUrl, { timeoutMs: 12000 });
          if (
            res.httpStatus >= 200 &&
            res.httpStatus < 300 &&
            (!res.contentType ||
              /text\/html|application\/xhtml\+xml/i.test(res.contentType))
          ) {
            matched = extractFirstVideoFromHtml(
              res.html,
              res.finalUrl || candidateUrl
            );
          }
        } catch {
          matched = null;
        }
        fetchedPageCache.set(candidateUrl, matched);
      }

      if (matched) break;
    }

    if (!matched) continue;

    let fps = widget.fps ?? matched.fps;
    if (
      !fps &&
      matched.provider === "native" &&
      MP4_EXT_RE.test(matched.canonicalUrl)
    ) {
      fps = await probeFps(matched.canonicalUrl);
    }

    const merged: ParsedVideoEmbed = {
      ...matched,
      ...(widget.loop || matched.loop ? { loop: true } : {}),
      ...(fps ? { fps } : {}),
      ...(matched.title || widget.title
        ? { title: matched.title ?? widget.title }
        : {}),
    };
    resolvedByToken.set(widget.token, merged);
  }

  const replaced = markdown.replace(
    UNRESOLVED_VIDEO_TOKEN_RE,
    (_match, idxStr: string) => {
      const token = `${UNRESOLVED_VIDEO_TOKEN_PREFIX}${idxStr}END`;
      const embed = resolvedByToken.get(token);
      if (!embed) return "";
      return `\n\n${serializeVideoMarkdown(embed)}\n\n`;
    }
  );

  return replaced.replace(/\n{3,}/g, "\n\n").trim();
}
