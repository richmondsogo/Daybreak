"use client";

import * as React from "react";
import { ArrowUpRight, Film } from "lucide-react";
import { Meta } from "./ui/typography";
import { cn } from "../lib/utils";
import {
  getVideoProviderLabel,
  sanitizeAspectRatio,
  sanitizeVideoTitle,
  type VideoAspect,
  type VideoProvider,
} from "../lib/videoEmbeds";

export interface ArticleVideoProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  node?: any;
  provider?: string;
  canonicalUrl?: string;
  embedUrl?: string;
  title?: string;
  posterUrl?: string;
  aspectRatio?: string;
  aspect?: string;
  "data-provider"?: string;
  "data-canonical-url"?: string;
  "data-embed-url"?: string;
  "data-title"?: string;
  "data-poster-url"?: string;
  "data-aspect-ratio"?: string;
  "data-aspect"?: string;
}

function isSafeHttpUrl(url?: string): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function VideoFallback({
  canonicalUrl,
  title,
}: {
  canonicalUrl?: string;
  title?: string;
}) {
  const cleanTitle = sanitizeVideoTitle(title);

  return (
    <div
      role="group"
      aria-label={cleanTitle ? `Video unavailable: ${cleanTitle}` : "Video unavailable"}
      className="flex flex-col items-center justify-center gap-2 rounded-md border border-border/60 bg-muted/20 px-4 py-10 text-center"
    >
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <Film className="h-4 w-4 shrink-0" aria-hidden="true" />
        <Meta as="span">Video unavailable</Meta>
      </span>
      {cleanTitle ? (
        <Meta as="span" className="max-w-[480px] text-muted-foreground/75 line-clamp-2">
          {cleanTitle}
        </Meta>
      ) : null}
      {isSafeHttpUrl(canonicalUrl) ? (
        <a
          href={canonicalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="group inline-flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground rounded-sm"
        >
          <Meta as="span" className="text-inherit">
            Open original video
          </Meta>
          <ArrowUpRight className="h-3.5 w-3.5 icon-nudge-up-right" aria-hidden="true" />
        </a>
      ) : null}
    </div>
  );
}

export function ArticleVideo(props: ArticleVideoProps) {
  const [hasNativeError, setHasNativeError] = React.useState(false);

  const provider = props.provider ?? props["data-provider"] ?? "native";
  const canonicalUrl = props.canonicalUrl ?? props["data-canonical-url"];
  const embedUrl = props.embedUrl ?? props["data-embed-url"];
  const title = props.title ?? props["data-title"];
  const posterUrl = props.posterUrl ?? props["data-poster-url"];
  const aspectRatio = props.aspectRatio ?? props["data-aspect-ratio"];
  const aspect = props.aspect ?? props["data-aspect"] ?? "landscape";

  const safeEmbedUrl = isSafeHttpUrl(embedUrl) ? embedUrl : undefined;
  const safeCanonicalUrl = isSafeHttpUrl(canonicalUrl) ? canonicalUrl : safeEmbedUrl;
  const safePosterUrl = isSafeHttpUrl(posterUrl) ? posterUrl : undefined;
  const safeAspectRatio = sanitizeAspectRatio(aspectRatio);
  const cleanTitle = sanitizeVideoTitle(title);
  const resolvedAspect: VideoAspect = aspect === "portrait" ? "portrait" : "landscape";
  const resolvedProvider = provider as VideoProvider;
  const providerLabel = getVideoProviderLabel(resolvedProvider);

  if (!safeEmbedUrl) {
    return (
      <figure className="my-8 w-full">
        <VideoFallback canonicalUrl={safeCanonicalUrl} title={cleanTitle} />
      </figure>
    );
  }

  const isPortrait = resolvedAspect === "portrait";

  return (
    <figure
      className={cn(
        "my-8 w-full",
        isPortrait && "mx-auto max-w-[360px]"
      )}
    >
      {resolvedProvider === "native" ? (
        hasNativeError ? (
          <VideoFallback canonicalUrl={safeCanonicalUrl} title={cleanTitle} />
        ) : (
          <div
            className="relative w-full overflow-hidden rounded-md border border-border/50 bg-muted/20"
            style={safeAspectRatio ? { aspectRatio: safeAspectRatio } : undefined}
          >
            <video
              src={safeEmbedUrl}
              poster={safePosterUrl}
              controls
              playsInline
              preload="metadata"
              aria-label={cleanTitle ?? "Embedded video"}
              onError={() => setHasNativeError(true)}
              className={cn(
                "block w-full",
                safeAspectRatio ? "h-full object-contain" : "h-auto max-h-[560px]"
              )}
            >
              {safeCanonicalUrl ? (
                <a href={safeCanonicalUrl} target="_blank" rel="noopener noreferrer">
                  Open video
                </a>
              ) : null}
            </video>
          </div>
        )
      ) : (
        <div
          className={cn(
            "relative w-full overflow-hidden rounded-md border border-border/50 bg-muted/20",
            isPortrait ? "aspect-[9/16]" : "aspect-video"
          )}
        >
          <iframe
            src={safeEmbedUrl}
            title={cleanTitle ?? `${providerLabel} video`}
            loading="lazy"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 h-full w-full border-0"
          />
        </div>
      )}

      {cleanTitle ? (
        <figcaption className="mt-2.5 flex items-center justify-between gap-3">
          <Meta as="span" className="min-w-0 truncate">
            {cleanTitle}
          </Meta>
          {safeCanonicalUrl ? (
            <a
              href={safeCanonicalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group !no-underline inline-flex shrink-0 items-center gap-0.5 text-muted-foreground hover:text-foreground transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground rounded-sm"
              title="Open video in new tab"
              aria-label={`Open ${cleanTitle} in new tab`}
            >
              <Meta as="span" className="text-inherit">
                Open
              </Meta>
              <ArrowUpRight className="h-3.5 w-3.5 icon-nudge-up-right" aria-hidden="true" />
            </a>
          ) : null}
        </figcaption>
      ) : null}
    </figure>
  );
}
