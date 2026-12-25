import { JSDOM } from "jsdom";
import {
  computeAspectRatioFromDimensions,
  parseBareVideoLink,
  resolveVideoEmbedFromUrl,
  resolveVimeoEmbed,
  resolveYouTubeEmbed,
  sanitizeFps,
  serializeVideoMarkdown,
  type ParsedVideoEmbed,
} from "../lib/videoEmbeds";

const VIDEO_TOKEN_PREFIX = "DAYBREAKVIDEOEMBED";
const VIDEO_TOKEN_RE = /DAYBREAKVIDEOEMBED(\d+)END\.?/g;

export const UNRESOLVED_VIDEO_TOKEN_PREFIX = "DAYBREAKUNRESOLVEDVIDEO";
export const UNRESOLVED_VIDEO_TOKEN_RE = /DAYBREAKUNRESOLVEDVIDEO(\d+)END\.?/g;

const SRCDOC_VIDEO_HINT_RE =
  /<video\b|youtube(?:-nocookie)?\.com|youtu\.be|player\.vimeo\.com|loom\.com|streamable\.com|dailymotion\.com|wistia\.|cloudflarestream\.com|videodelivery\.net/i;
const SRCDOC_FPS_RE = /\b(?:var|let|const)\s+FPS\s*=\s*(\d+(?:\.\d+)?)\b/i;

export interface UnresolvedVideoWidget {
  token: string;
  candidateUrls: string[];
  fps?: number;
  loop?: boolean;
  title?: string;
}

function isPortraitElementHint(el: Element): boolean {
  if (el.hasAttribute("short") || el.getAttribute("data-short") === "1") {
    return true;
  }
  const cls = (el.getAttribute("class") ?? "").toLowerCase();
  if (/\b(?:short|shorts|vertical|portrait)\b/.test(cls)) {
    return true;
  }
  const dims = computeAspectRatioFromDimensions(
    el.getAttribute("width"),
    el.getAttribute("height")
  );
  return Boolean(dims.portrait);
}

function createVideoPlaceholderParagraph(
  document: Document,
  token: string
): HTMLParagraphElement {
  const p = document.createElement("p");
  // Plain text with zero links ending in a period gives linkDensity === 0 so
  // Readability always retains the placeholder even in sibling/short-section passes.
  p.textContent = `${token}.`;
  return p;
}

function extractFigureCaptionText(wrapper: Element): string | null {
  const captionEl = wrapper.querySelector(
    "figcaption, .caption, [class*='caption']"
  );
  if (!captionEl) return null;
  const text = (captionEl.textContent ?? "").replace(/\s+/g, " ").trim();
  return text || null;
}

function findSingleMediaWrapper(mediaEl: Element): Element {
  let target: Element = mediaEl;
  let ancestor = mediaEl.parentElement;

  for (let depth = 0; depth < 4 && ancestor; depth++) {
    const tag = ancestor.tagName.toLowerCase();
    if (
      tag === "body" ||
      tag === "main" ||
      tag === "article" ||
      tag === "section" ||
      tag === "header"
    ) {
      break;
    }

    const isWrapperTag = tag === "figure" || tag === "div" || tag === "span";
    if (!isWrapperTag) {
      break;
    }

    // Never collapse a wrapper that holds article prose/headings or multiple media items.
    if (
      ancestor.querySelector(
        "p, h1, h2, h3, h4, h5, h6, ul, ol, blockquote, table"
      )
    ) {
      break;
    }

    const otherMediaCount = ancestor.querySelectorAll(
      "iframe, video, img, picture, lite-youtube, lite-vimeo"
    ).length;
    if (otherMediaCount > 1) {
      break;
    }

    const clone = ancestor.cloneNode(true) as Element;
    for (const ignored of Array.from(
      clone.querySelectorAll(
        "iframe, video, figcaption, .caption, [class*='caption'], script, style"
      )
    )) {
      ignored.remove();
    }
    const remainingText = (clone.textContent ?? "").replace(/\s+/g, " ").trim();
    if (remainingText.length > 0) {
      break;
    }

    target = ancestor;
    if (tag === "figure") {
      break;
    }
    ancestor = ancestor.parentElement;
  }

  return target;
}

function replaceElementWithTokenPlaceholder(
  document: Document,
  targetEl: Element,
  token: string,
  embedTitle?: string
): void {
  if (!targetEl.isConnected) return;

  const wrapper = findSingleMediaWrapper(targetEl);
  const captionText =
    wrapper !== targetEl ? extractFigureCaptionText(wrapper) : null;
  const placeholder = createVideoPlaceholderParagraph(document, token);

  // Readability unconditionally strips `<header>` elements during `_clean`.
  // If a hero video sits inside an article `<header>` (e.g. Euronews), hoist the
  // placeholder right before the opening article paragraph so it survives extraction.
  const enclosingHeader = wrapper.closest("header");
  if (enclosingHeader && enclosingHeader.parentNode) {
    wrapper.remove();
    const scope =
      enclosingHeader.closest("article, main") ?? enclosingHeader.parentElement;
    const firstBodyP = scope
      ? Array.from(scope.querySelectorAll("p")).find(
          (p) =>
            !enclosingHeader.contains(p) &&
            (p.textContent ?? "").trim().length >= 40
        )
      : null;

    if (firstBodyP && firstBodyP.parentNode) {
      firstBodyP.parentNode.insertBefore(placeholder, firstBodyP);
    } else {
      enclosingHeader.parentNode.insertBefore(
        placeholder,
        enclosingHeader.nextSibling
      );
    }

    if (captionText && captionText !== embedTitle) {
      const captionP = document.createElement("p");
      captionP.textContent = captionText;
      placeholder.parentNode?.insertBefore(captionP, placeholder.nextSibling);
    }
    return;
  }

  const parent = wrapper.parentNode;
  if (!parent) return;

  // If the placeholder would sit inside a `<p>`, insert a text token (post-processing
  // wraps every substituted token in blank lines so it always becomes its own block).
  if ((parent as Element).tagName?.toLowerCase() === "p") {
    parent.replaceChild(document.createTextNode(`\n\n${token}.\n\n`), wrapper);
    return;
  }

  parent.replaceChild(placeholder, wrapper);

  if (captionText && captionText !== embedTitle) {
    const captionP = document.createElement("p");
    captionP.textContent = captionText;
    placeholder.parentNode?.insertBefore(captionP, placeholder.nextSibling);
  }
}

function replaceMediaElementWithPlaceholder(
  document: Document,
  mediaEl: Element,
  embed: ParsedVideoEmbed,
  videoMap: Map<string, ParsedVideoEmbed>
): void {
  if (!mediaEl.isConnected) return;

  const token = `${VIDEO_TOKEN_PREFIX}${videoMap.size}END`;
  videoMap.set(token, embed);

  // Handle inline fallback link pattern (e.g. LessWrong `<p><iframe ...></iframe><i><a href="...youtube...">youtube</a></i></p>`).
  const parentP = mediaEl.parentElement;
  if (parentP && parentP.tagName.toLowerCase() === "p") {
    for (const anchor of Array.from(parentP.querySelectorAll("a[href]"))) {
      const linkText = (anchor.textContent ?? "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
      if (linkText === "youtube" || linkText === "vimeo" || linkText === "video") {
        const linked = resolveVideoEmbedFromUrl(anchor.getAttribute("href") ?? "");
        if (linked && linked.embedUrl === embed.embedUrl) {
          const removable = anchor.closest("i, em, span") ?? anchor;
          if (parentP.contains(removable)) {
            removable.remove();
          }
        }
      }
    }
  }

  replaceElementWithTokenPlaceholder(document, mediaEl, token, embed.title);
}

function pickBestVideoElementSource(video: Element): string | null {
  const directSrc =
    video.getAttribute("src") ||
    video.getAttribute("data-src") ||
    video.getAttribute("data-lazy-src");
  if (
    directSrc &&
    !/^(?:blob|data):/i.test(directSrc.trim()) &&
    !/\.m3u8(?:\?|$)/i.test(directSrc.trim())
  ) {
    return directSrc.trim();
  }

  let bestSrc: string | null = null;
  let bestScore = -1;

  for (const source of Array.from(video.querySelectorAll("source"))) {
    const src = (
      source.getAttribute("src") ||
      source.getAttribute("data-src") ||
      ""
    ).trim();
    if (!src || /^(?:blob|data):/i.test(src)) continue;

    const type = (source.getAttribute("type") ?? "").toLowerCase();
    if (
      type.includes("mpegurl") ||
      type.includes("dash+xml") ||
      /\.(?:m3u8|mpd)(?:\?|$)/i.test(src)
    ) {
      continue;
    }

    let score = 0;
    if (type.includes("mp4") || /\.mp4(?:\?|$)/i.test(src)) {
      score = 3;
    } else if (type.includes("webm") || /\.webm(?:\?|$)/i.test(src)) {
      score = 2;
    } else if (type.includes("ogg") || /\.(?:ogv|m4v|mov)(?:\?|$)/i.test(src)) {
      score = 1;
    }

    if (score > bestScore) {
      bestScore = score;
      bestSrc = src;
    }
  }

  return bestSrc;
}

function hasInlineDataVideoSource(video: Element): boolean {
  const direct = (video.getAttribute("src") ?? "").trim();
  if (/^(?:data:video\/|blob:)/i.test(direct)) return true;
  for (const source of Array.from(video.querySelectorAll("source"))) {
    const src = (source.getAttribute("src") ?? "").trim();
    if (/^(?:data:video\/|blob:)/i.test(src)) return true;
  }
  return false;
}

function getHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function extractExternalUrlsFromElement(
  el: Element,
  sourceUrl: string
): string[] {
  const sourceHost = getHostname(sourceUrl);
  const seen = new Set<string>();
  const urls: string[] = [];

  for (const anchor of Array.from(el.querySelectorAll("a[href]"))) {
    const rawHref = (anchor.getAttribute("href") ?? "").trim();
    if (!rawHref) continue;
    try {
      const resolved = new URL(rawHref, sourceUrl);
      if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
        continue;
      }
      const host = resolved.hostname.toLowerCase();
      if (sourceHost && host === sourceHost) {
        continue;
      }
      // Skip social status links (x.com / twitter.com) as video-source pages
      if (
        host === "x.com" ||
        host === "www.x.com" ||
        host === "twitter.com" ||
        host === "www.twitter.com"
      ) {
        continue;
      }
      const normalized = resolved.toString();
      if (!seen.has(normalized)) {
        seen.add(normalized);
        urls.push(normalized);
      }
    } catch {
      // Ignore invalid URLs
    }
  }

  return urls;
}

function collectPrecedingExternalVideoUrls(
  widgetEl: Element,
  sourceUrl: string,
  requireVideoKeyword: boolean
): string[] {
  const wrapper = findSingleMediaWrapper(widgetEl);
  let sibling = wrapper.previousElementSibling;
  const collected: string[] = [];
  const seen = new Set<string>();
  let sawVideoContext = !requireVideoKeyword;

  for (let steps = 0; steps < 2 && sibling; steps++) {
    const text = (sibling.textContent ?? "").replace(/\s+/g, " ").trim();
    const mentionsVideo = /\bvideo\b/i.test(text);
    if (requireVideoKeyword && steps === 0 && !mentionsVideo) {
      // For empty widgets, only an immediately preceding paragraph mentioning "video"
      // qualifies — never bleed across a previous figure's caption into a non-video widget.
      return [];
    }
    if (mentionsVideo) sawVideoContext = true;
    if (!requireVideoKeyword || mentionsVideo) {
      for (const url of extractExternalUrlsFromElement(sibling, sourceUrl)) {
        if (!seen.has(url)) {
          seen.add(url);
          collected.push(url);
        }
      }
    }
    if (collected.length > 0) break;
    sibling = sibling.previousElementSibling;
  }

  // Fallback for crossposted essays (e.g. LessWrong) where the canonical external source link
  // appears at the top of the post rather than immediately above the video widget.
  if (collected.length === 0 && sawVideoContext) {
    const postRoot =
      widgetEl.closest("#postBody, article, main") ??
      widgetEl.ownerDocument?.body;
    if (postRoot) {
      const openingParagraphs = Array.from(postRoot.querySelectorAll("p")).slice(
        0,
        2
      );
      for (const p of openingParagraphs) {
        for (const url of extractExternalUrlsFromElement(p, sourceUrl)) {
          if (!seen.has(url)) {
            seen.add(url);
            collected.push(url);
          }
        }
        if (collected.length > 0) break;
      }
    }
  }

  return collected;
}

function extractNativeEmbedFromVideoElement(
  video: Element,
  sourceUrl: string,
  extra?: { fps?: number; loop?: boolean; title?: string }
): ParsedVideoEmbed | null {
  const src = pickBestVideoElementSource(video);
  if (!src) return null;

  const dims = computeAspectRatioFromDimensions(
    video.getAttribute("width"),
    video.getAttribute("height")
  );
  const posterUrl =
    video.getAttribute("poster") ||
    video.getAttribute("data-poster") ||
    undefined;
  const title =
    video.getAttribute("title") ||
    video.getAttribute("aria-label") ||
    extra?.title ||
    undefined;
  const loop = video.hasAttribute("loop") || Boolean(extra?.loop);
  const fps = sanitizeFps(video.getAttribute("data-fps")) ?? extra?.fps;

  return resolveVideoEmbedFromUrl(src, {
    baseUrl: sourceUrl,
    title,
    posterUrl,
    aspectRatio: dims.aspectRatio,
    portrait: dims.portrait || isPortraitElementHint(video),
    forceNative: true,
    loop,
    fps,
  });
}

export function normalizeDomVideos(
  document: Document,
  sourceUrl: string,
  unresolvedWidgets?: UnresolvedVideoWidget[]
): Map<string, ParsedVideoEmbed> {
  const videoMap = new Map<string, ParsedVideoEmbed>();

  // 1. Custom web components: <lite-youtube> and <lite-vimeo> (e.g. Kottke.org web pages)
  for (const liteYt of Array.from(document.querySelectorAll("lite-youtube"))) {
    if (!liteYt.isConnected) continue;
    const videoId = liteYt.getAttribute("videoid")?.trim();
    if (!videoId) continue;
    const params = new URLSearchParams(liteYt.getAttribute("params") ?? "");
    const startRaw = params.get("start") ?? params.get("t");
    const startSeconds = startRaw ? parseInt(startRaw, 10) : undefined;
    const embed = resolveYouTubeEmbed(videoId, {
      startSeconds: Number.isFinite(startSeconds) ? startSeconds : undefined,
      portrait: isPortraitElementHint(liteYt),
      title:
        liteYt.getAttribute("title") ||
        liteYt.getAttribute("videotitle") ||
        undefined,
    });
    if (embed) {
      replaceMediaElementWithPlaceholder(document, liteYt, embed, videoMap);
    }
  }

  for (const liteVimeo of Array.from(document.querySelectorAll("lite-vimeo"))) {
    if (!liteVimeo.isConnected) continue;
    const videoId = liteVimeo.getAttribute("videoid")?.trim();
    if (!videoId) continue;
    const embed = resolveVimeoEmbed(videoId, {
      portrait: isPortraitElementHint(liteVimeo),
      title: liteVimeo.getAttribute("title") || undefined,
    });
    if (embed) {
      replaceMediaElementWithPlaceholder(document, liteVimeo, embed, videoMap);
    }
  }

  // 1b. Lazy YouTube facades (Future PLC: TechRadar/Tom's Hardware, WP-Rocket/Lyte, Substack)
  for (const facade of Array.from(
    document.querySelectorAll(
      "[data-yt-video-token], [data-youtube-id], .rll-youtube-player[data-id], .yt-lite[data-id], .youtube-wrap[data-attrs]"
    )
  )) {
    if (!facade.isConnected) continue;
    let videoId =
      facade.getAttribute("data-yt-video-token")?.trim() ||
      facade.getAttribute("data-youtube-id")?.trim() ||
      facade.getAttribute("data-id")?.trim() ||
      "";
    let startSeconds: number | undefined;

    if (!videoId && facade.hasAttribute("data-attrs")) {
      try {
        const attrs = JSON.parse(facade.getAttribute("data-attrs") ?? "{}") as {
          videoId?: unknown;
          startTime?: unknown;
        };
        if (typeof attrs.videoId === "string") {
          videoId = attrs.videoId.trim();
        }
        if (typeof attrs.startTime === "number" && attrs.startTime > 0) {
          startSeconds = Math.floor(attrs.startTime);
        }
      } catch {
        // Ignore malformed JSON data-attrs
      }
    }

    if (!videoId) continue;
    const rawTitle = (
      facade.getAttribute("title") ||
      facade.getAttribute("data-alt") ||
      ""
    )
      .replace(/\s*[-–—|]\s*YouTube\s*$/i, "")
      .trim();
    const embed = resolveYouTubeEmbed(videoId, {
      startSeconds,
      portrait: isPortraitElementHint(facade),
      title: rawTitle || undefined,
    });
    if (embed) {
      const outerFacade =
        facade.closest(".youtube-facade, .youtube-video, .youtube-wrap") ??
        facade;
      replaceMediaElementWithPlaceholder(document, outerFacade, embed, videoMap);
    }
  }

  // 2. oEmbed containers (e.g. LessWrong `<figure class="media"><div data-oembed-url="...">...`)
  for (const oembedEl of Array.from(
    document.querySelectorAll("oembed[url], [data-oembed-url]")
  )) {
    if (!oembedEl.isConnected) continue;
    const innerIframe = oembedEl.querySelector("iframe");
    const rawUrl =
      innerIframe?.getAttribute("src") ||
      innerIframe?.getAttribute("data-src") ||
      oembedEl.getAttribute("url") ||
      oembedEl.getAttribute("data-oembed-url") ||
      "";
    const title =
      innerIframe?.getAttribute("title") ||
      oembedEl.getAttribute("title") ||
      undefined;
    const portrait =
      isPortraitElementHint(oembedEl) ||
      (innerIframe ? isPortraitElementHint(innerIframe) : false);
    const embed = resolveVideoEmbedFromUrl(rawUrl, {
      baseUrl: sourceUrl,
      title,
      portrait,
    });
    if (embed) {
      replaceMediaElementWithPlaceholder(document, oembedEl, embed, videoMap);
    }
  }

  // 3. Embedded video <iframe> elements (YouTube, youtube-nocookie, Vimeo, Loom, Streamable, Embedly, and video srcdoc widgets)
  for (const iframe of Array.from(document.querySelectorAll("iframe"))) {
    if (!iframe.isConnected) continue;
    const rawSrc =
      iframe.getAttribute("src") ||
      iframe.getAttribute("data-src") ||
      iframe.getAttribute("data-lazy-src") ||
      iframe.getAttribute("data-orig-src") ||
      "";

    const title =
      iframe.getAttribute("title") ||
      iframe.getAttribute("aria-label") ||
      undefined;

    if (rawSrc.trim()) {
      const portrait = isPortraitElementHint(iframe);
      const embed = resolveVideoEmbedFromUrl(rawSrc, {
        baseUrl: sourceUrl,
        title,
        portrait,
      });
      if (embed) {
        replaceMediaElementWithPlaceholder(document, iframe, embed, videoMap);
      }
      continue;
    }

    // Inspect inline srcdoc video widgets (e.g. LessWrong hydrated video widgets)
    const srcdoc = iframe.getAttribute("srcdoc") ?? "";
    if (!srcdoc || !SRCDOC_VIDEO_HINT_RE.test(srcdoc)) continue;

    try {
      const innerDom = new JSDOM(srcdoc, { url: sourceUrl });
      const innerDoc = innerDom.window.document;
      const fpsMatch = srcdoc.match(SRCDOC_FPS_RE);
      const srcdocFps = sanitizeFps(fpsMatch?.[1]);

      // 3a. Direct allowlisted video iframe inside srcdoc
      let resolvedInner: ParsedVideoEmbed | null = null;
      for (const innerFrame of Array.from(innerDoc.querySelectorAll("iframe"))) {
        const innerSrc = innerFrame.getAttribute("src") ?? "";
        const candidate = resolveVideoEmbedFromUrl(innerSrc, {
          baseUrl: sourceUrl,
          title: innerFrame.getAttribute("title") || title,
          portrait: isPortraitElementHint(innerFrame),
        });
        if (candidate) {
          resolvedInner = candidate;
          break;
        }
      }

      // 3b. Native <video> inside srcdoc (direct HTTP(S) URL or inline base64 data URI)
      const innerVideo = innerDoc.querySelector("video");
      if (!resolvedInner && innerVideo) {
        resolvedInner = extractNativeEmbedFromVideoElement(
          innerVideo,
          sourceUrl,
          { fps: srcdocFps, title }
        );
      }

      if (resolvedInner) {
        replaceMediaElementWithPlaceholder(
          document,
          iframe,
          resolvedInner,
          videoMap
        );
      } else if (
        innerVideo &&
        hasInlineDataVideoSource(innerVideo) &&
        unresolvedWidgets
      ) {
        const candidateUrls = collectPrecedingExternalVideoUrls(
          iframe,
          sourceUrl,
          false
        );
        if (candidateUrls.length > 0) {
          const token = `${UNRESOLVED_VIDEO_TOKEN_PREFIX}${unresolvedWidgets.length}END`;
          unresolvedWidgets.push({
            token,
            candidateUrls,
            fps: srcdocFps,
            loop: innerVideo.hasAttribute("loop"),
            title,
          });
          replaceElementWithTokenPlaceholder(document, iframe, token, title);
        }
      }
    } catch {
      // Ignore malformed srcdoc payloads
    }
  }

  // 3c. Unhydrated LessWrong iframe widgets (RSS inline HTML or Streaming SSR shell before Suspense resolves)
  if (unresolvedWidgets) {
    for (const widget of Array.from(
      document.querySelectorAll(".iframe-widget, [data-iframe-widget-id]")
    )) {
      if (!widget.isConnected) continue;
      if (widget.querySelector("iframe, video")) continue;
      const visibleText = (widget.textContent ?? "").replace(/\s+/g, " ").trim();
      if (visibleText.length > 0) continue;

      const candidateUrls = collectPrecedingExternalVideoUrls(
        widget,
        sourceUrl,
        true
      );
      if (candidateUrls.length === 0) continue;

      const token = `${UNRESOLVED_VIDEO_TOKEN_PREFIX}${unresolvedWidgets.length}END`;
      unresolvedWidgets.push({
        token,
        candidateUrls,
      });
      replaceElementWithTokenPlaceholder(document, widget, token);
    }
  }

  // 4. Native HTML5 <video> elements (Ars Technica MP4, Lobsters demos, Euronews, Substack, etc.)
  for (const video of Array.from(document.querySelectorAll("video"))) {
    if (!video.isConnected) continue;
    const embed = extractNativeEmbedFromVideoElement(video, sourceUrl);
    if (embed) {
      replaceMediaElementWithPlaceholder(document, video, embed, videoMap);
    }
  }

  // 5. Standalone bare video URL or "Watch On" embed-fallback links (e.g. TechRadar)
  for (const p of Array.from(document.querySelectorAll("p"))) {
    if (!p.isConnected) continue;
    if (p.querySelector("img, picture, iframe, video, lite-youtube, lite-vimeo")) {
      continue;
    }
    const anchors = Array.from(p.querySelectorAll("a[href]"));
    if (anchors.length !== 1) continue;
    const anchor = anchors[0];
    const pText = (p.textContent ?? "").replace(/\s+/g, " ").trim();
    const aText = (anchor.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!pText || pText !== aText) continue;

    const href = anchor.getAttribute("href") ?? "";
    const resolvedHref = (() => {
      try {
        return new URL(href, sourceUrl).toString();
      } catch {
        return href;
      }
    })();

    const embed = parseBareVideoLink(resolvedHref, aText);
    if (embed) {
      const token = `${VIDEO_TOKEN_PREFIX}${videoMap.size}END`;
      videoMap.set(token, embed);
      p.textContent = `${token}.`;
    }
  }

  return videoMap;
}

export function hydrateVideoTokensInMarkdown(
  markdown: string,
  videoMap: Map<string, ParsedVideoEmbed>
): string {
  if (videoMap.size === 0 || !markdown) {
    return markdown;
  }

  const hydrated = markdown.replace(VIDEO_TOKEN_RE, (_match, idxStr: string) => {
    const token = `${VIDEO_TOKEN_PREFIX}${idxStr}END`;
    const embed = videoMap.get(token);
    if (!embed) return "";
    return `\n\n${serializeVideoMarkdown(embed)}\n\n`;
  });

  return hydrated.replace(/\n{3,}/g, "\n\n").trim();
}

export function stripUnresolvedVideoTokens(markdown: string): string {
  if (!markdown || !markdown.includes(UNRESOLVED_VIDEO_TOKEN_PREFIX)) {
    return markdown;
  }
  return markdown
    .replace(UNRESOLVED_VIDEO_TOKEN_RE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function countWordsWithoutVideoTokens(text: string): number {
  return text
    .replace(VIDEO_TOKEN_RE, " ")
    .replace(UNRESOLVED_VIDEO_TOKEN_RE, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}
