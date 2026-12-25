"use client";

import * as React from "react";
import {
  ArrowUpRight,
  Film,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Meta, MonoMeta } from "./ui/typography";
import { cn } from "../lib/utils";
import {
  getVideoProviderLabel,
  sanitizeAspectRatio,
  sanitizeFps,
  sanitizeVideoTitle,
  type VideoAspect,
  type VideoProvider,
} from "../lib/videoEmbeds";

const MIN_SPEED = 0.1;
const MAX_SPEED = 3;
const LOG2_MIN_SPEED = Math.log2(MIN_SPEED);
const LOG2_MAX_SPEED = Math.log2(MAX_SPEED);
const DEFAULT_STEP_FPS = 30;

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
  loop?: boolean | string;
  fps?: number | string;
  "data-provider"?: string;
  "data-canonical-url"?: string;
  "data-embed-url"?: string;
  "data-title"?: string;
  "data-poster-url"?: string;
  "data-aspect-ratio"?: string;
  "data-aspect"?: string;
  "data-loop"?: string;
  "data-fps"?: string;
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

export function formatPlaybackRate(rate: number): string {
  const rounded = Math.round(rate * 100) / 100;
  return `${rounded}×`;
}

export function formatMediaTime(seconds: number, showTenths = false): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = seconds - mins * 60;
  if (showTenths) {
    const whole = Math.floor(secs);
    const tenth = Math.floor((secs - whole) * 10);
    return `${mins}:${String(whole).padStart(2, "0")}.${tenth}`;
  }
  const whole = Math.floor(secs);
  return `${mins}:${String(whole).padStart(2, "0")}`;
}

export function logSliderToRate(sliderVal: number): number {
  const snapped = Math.abs(sliderVal) < 0.06 ? 0 : sliderVal;
  if (snapped >= LOG2_MAX_SPEED - 0.02) return MAX_SPEED;
  if (snapped <= LOG2_MIN_SPEED + 0.02) return MIN_SPEED;
  return Math.min(MAX_SPEED, Math.max(MIN_SPEED, Number(Math.pow(2, snapped).toFixed(2))));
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
          className="group !no-underline inline-flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground rounded-sm"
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

interface DaybreakNativeVideoPlayerProps {
  src: string;
  canonicalUrl?: string;
  posterUrl?: string;
  aspectRatio?: string;
  title?: string;
  loop?: boolean;
  fps?: number;
  onError: () => void;
}

function DaybreakNativeVideoPlayer({
  src,
  canonicalUrl,
  posterUrl,
  aspectRatio,
  title,
  loop = false,
  fps,
  onError,
}: DaybreakNativeVideoPlayerProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const isScrubbingRef = React.useRef(false);

  const [isPlaying, setIsPlaying] = React.useState(false);
  const [isMuted, setIsMuted] = React.useState(false);
  const [isFullscreen, setIsFullscreen] = React.useState(false);
  const [duration, setDuration] = React.useState(0);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [playbackRate, setPlaybackRate] = React.useState(1);
  const [steppedMode, setSteppedMode] = React.useState(Boolean(fps));

  const effectiveFps = fps ?? DEFAULT_STEP_FPS;
  const totalFrames =
    fps && duration > 0 ? Math.max(1, Math.round(duration * fps)) : null;
  const currentFrame =
    fps && totalFrames
      ? Math.max(1, Math.min(totalFrames, Math.floor(currentTime * fps + 0.001) + 1))
      : null;

  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const speedSliderVal = Math.log2(
    Math.min(MAX_SPEED, Math.max(MIN_SPEED, playbackRate))
  );
  const speedPct =
    ((speedSliderVal - LOG2_MIN_SPEED) / (LOG2_MAX_SPEED - LOG2_MIN_SPEED)) * 100;
  const isNormalSpeed = Math.abs(playbackRate - 1) < 1e-4;

  const syncFromVideo = React.useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (Number.isFinite(v.duration) && v.duration > 0) {
      setDuration(v.duration);
    }
    if (!isScrubbingRef.current) {
      setCurrentTime(v.currentTime || 0);
    }
    setIsPlaying(!v.paused && !v.ended);
    setIsMuted(v.muted);
    if (Number.isFinite(v.playbackRate) && v.playbackRate > 0) {
      setPlaybackRate(v.playbackRate);
    }
  }, []);

  React.useEffect(() => {
    syncFromVideo();
  }, [syncFromVideo, src]);

  React.useEffect(() => {
    const handleFsChange = () => {
      const container = containerRef.current;
      setIsFullscreen(Boolean(container && document.fullscreenElement === container));
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  const togglePlay = React.useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused || v.ended) {
      if (!fps) setSteppedMode(false);
      const promise = v.play();
      if (promise && typeof promise.catch === "function") {
        promise.catch(() => {});
      }
    } else {
      v.pause();
    }
  }, [fps]);

  const seekTo = React.useCallback((nextTime: number) => {
    const v = videoRef.current;
    if (!v) return;
    const maxTime = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
    const clamped = Math.max(0, maxTime > 0 ? Math.min(maxTime, nextTime) : nextTime);
    v.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  const stepFrame = React.useCallback(
    (delta: -1 | 1) => {
      const v = videoRef.current;
      if (!v) return;
      v.pause();
      setSteppedMode(true);
      if (fps && totalFrames) {
        const cur = Math.max(
          1,
          Math.min(totalFrames, Math.floor((v.currentTime || 0) * fps + 0.001) + 1)
        );
        const nextFrame = Math.max(1, Math.min(totalFrames, cur + delta));
        seekTo((nextFrame - 0.5) / fps);
      } else {
        seekTo((v.currentTime || 0) + delta / effectiveFps);
      }
    },
    [effectiveFps, fps, seekTo, totalFrames]
  );

  const applyRate = React.useCallback((desired: number) => {
    const v = videoRef.current;
    const clamped = Math.min(MAX_SPEED, Math.max(MIN_SPEED, desired));
    if (!v) {
      setPlaybackRate(clamped);
      return;
    }
    const candidates = [clamped, 0.0625, 0.1, 0.125, 0.25, 0.5, 1].filter(
      (candidate, index) => index === 0 || candidate > clamped
    );
    for (const candidate of candidates) {
      try {
        v.playbackRate = candidate;
        v.defaultPlaybackRate = candidate;
        setPlaybackRate(candidate);
        return;
      } catch {
        // Browser rejected ultra-slow rate; try next supported fallback.
      }
    }
  }, []);

  const toggleMute = React.useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setIsMuted(v.muted);
  }, []);

  const toggleFullscreen = React.useCallback(() => {
    const container = containerRef.current;
    const v = videoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null;
    if (!container) return;

    if (document.fullscreenElement === container) {
      document.exitFullscreen?.().catch?.(() => {});
      return;
    }

    if (typeof container.requestFullscreen === "function") {
      container.requestFullscreen().catch(() => {
        v?.webkitEnterFullscreen?.();
      });
    } else {
      v?.webkitEnterFullscreen?.();
    }
  }, []);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target instanceof HTMLInputElement) return;
    if (event.key === " " || event.key === "k" || event.key === "K") {
      event.preventDefault();
      togglePlay();
    } else if (event.key === "ArrowLeft" || event.key === ",") {
      event.preventDefault();
      if (event.shiftKey) {
        seekTo((videoRef.current?.currentTime ?? 0) - 5);
      } else {
        stepFrame(-1);
      }
    } else if (event.key === "ArrowRight" || event.key === ".") {
      event.preventDefault();
      if (event.shiftKey) {
        seekTo((videoRef.current?.currentTime ?? 0) + 5);
      } else {
        stepFrame(1);
      }
    } else if (event.key === "m" || event.key === "M") {
      event.preventDefault();
      toggleMute();
    } else if (event.key === "f" || event.key === "F") {
      event.preventDefault();
      toggleFullscreen();
    } else if (event.key === "1") {
      event.preventDefault();
      applyRate(1);
    }
  };

  const statusLabel = React.useMemo(() => {
    if (duration <= 0) return "0:00";
    if (currentFrame !== null && totalFrames !== null) {
      return `frame ${currentFrame} of ${totalFrames}`;
    }
    return `${formatMediaTime(currentTime, steppedMode)} / ${formatMediaTime(duration)}`;
  }, [currentFrame, currentTime, duration, steppedMode, totalFrames]);

  const controlButtonClass =
    "inline-flex items-center justify-center gap-1 rounded-sm border border-border/60 bg-muted/40 px-2.5 py-1 text-foreground transition-[background-color,border-color,color,transform] duration-150 hover:bg-muted/80 active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground cursor-pointer";

  const iconButtonClass =
    "inline-flex h-7 w-7 items-center justify-center rounded-sm text-muted-foreground transition-[background-color,color,transform] duration-150 hover:bg-muted/60 hover:text-foreground active:scale-[0.95] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground cursor-pointer";

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      role="region"
      aria-label={title ? `Video player: ${title}` : "Video player"}
      className={cn(
        "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground/60 rounded-md",
        isFullscreen && "flex flex-col justify-center bg-background p-4"
      )}
    >
      <div
        className="group/stage relative w-full overflow-hidden rounded-md border border-border/50 bg-muted/20"
        style={aspectRatio && !isFullscreen ? { aspectRatio } : undefined}
      >
        <video
          ref={videoRef}
          src={src}
          poster={posterUrl}
          loop={loop}
          playsInline
          preload="metadata"
          aria-label={title ?? "Embedded video"}
          onClick={togglePlay}
          onLoadedMetadata={syncFromVideo}
          onLoadedData={syncFromVideo}
          onDurationChange={syncFromVideo}
          onTimeUpdate={syncFromVideo}
          onSeeked={syncFromVideo}
          onPlay={syncFromVideo}
          onPause={syncFromVideo}
          onEnded={syncFromVideo}
          onVolumeChange={syncFromVideo}
          onRateChange={syncFromVideo}
          onError={onError}
          className={cn(
            "block w-full cursor-pointer",
            aspectRatio && !isFullscreen
              ? "h-full object-contain"
              : isFullscreen
                ? "max-h-[82dvh] object-contain"
                : "h-auto max-h-[560px]"
          )}
        />

        {!isPlaying ? (
          <button
            type="button"
            onClick={togglePlay}
            aria-label="Play video"
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 inline-flex h-12 w-12 items-center justify-center rounded-full border border-border/70 bg-background/80 text-foreground backdrop-blur-sm transition-[background-color,transform,opacity] duration-150 hover:bg-background/95 hover:scale-105 active:scale-95 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground cursor-pointer"
          >
            <Play className="h-5 w-5 translate-x-[1px] fill-current" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* Daybreak playback control deck (inspired by LessWrong's frame-step + speed player) */}
      <div className="mt-2.5 space-y-2">
        <input
          type="range"
          min={0}
          max={duration > 0 ? duration : 1}
          step={fps ? 1 / fps : 0.01}
          value={duration > 0 ? Math.min(currentTime, duration) : 0}
          disabled={duration <= 0}
          aria-label="Seek video"
          style={
            { "--range-progress": `${progressPct}%` } as React.CSSProperties
          }
          onPointerDown={() => {
            isScrubbingRef.current = true;
          }}
          onPointerUp={() => {
            isScrubbingRef.current = false;
          }}
          onInput={(event) => {
            const v = videoRef.current;
            if (v && !v.paused) v.pause();
            seekTo(Number(event.currentTarget.value));
          }}
          onChange={(event) => {
            seekTo(Number(event.currentTarget.value));
          }}
          className="daybreak-video-range block w-full disabled:opacity-40"
        />

        {/* Transport + frame-step + readout + utility actions */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? "Pause video" : "Play video"}
              className={controlButtonClass}
            >
              {isPlaying ? (
                <Pause className="h-3 w-3 shrink-0" aria-hidden="true" />
              ) : (
                <Play className="h-3 w-3 shrink-0 fill-current" aria-hidden="true" />
              )}
              <MonoMeta as="span" className="text-inherit">
                {isPlaying ? "pause" : "play"}
              </MonoMeta>
            </button>

            <button
              type="button"
              onClick={() => stepFrame(-1)}
              aria-label="Step one frame back"
              title="One frame back (,)"
              className={controlButtonClass}
            >
              <MonoMeta as="span" className="text-inherit">
                ‹ frame
              </MonoMeta>
            </button>

            <button
              type="button"
              onClick={() => stepFrame(1)}
              aria-label="Step one frame forward"
              title="One frame forward (.)"
              className={controlButtonClass}
            >
              <MonoMeta as="span" className="text-inherit">
                frame ›
              </MonoMeta>
            </button>

            <MonoMeta as="span" className="ml-1.5 tabular-nums">
              {statusLabel}
            </MonoMeta>
          </div>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? "Unmute video" : "Mute video"}
              title={isMuted ? "Unmute (m)" : "Mute (m)"}
              className={iconButtonClass}
            >
              {isMuted ? (
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              title={isFullscreen ? "Exit fullscreen (f)" : "Fullscreen (f)"}
              className={iconButtonClass}
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            {isSafeHttpUrl(canonicalUrl) ? (
              <a
                href={canonicalUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Open video in new tab"
                aria-label="Open video in new tab"
                className={cn(iconButtonClass, "group !no-underline")}
              >
                <ArrowUpRight
                  className="h-3.5 w-3.5 icon-nudge-up-right"
                  aria-hidden="true"
                />
              </a>
            ) : null}
          </div>
        </div>

        {/* Speed control row (log2 slider 0.1x–3x with 1x magnetic detent & reset) */}
        <div className="flex items-center gap-2.5">
          <MonoMeta as="span" className="shrink-0">
            speed
          </MonoMeta>

          <input
            type="range"
            min={LOG2_MIN_SPEED}
            max={LOG2_MAX_SPEED}
            step={0.01}
            value={speedSliderVal}
            aria-label="Playback speed"
            style={
              { "--range-progress": `${speedPct}%` } as React.CSSProperties
            }
            onInput={(event) => {
              applyRate(logSliderToRate(Number(event.currentTarget.value)));
            }}
            onChange={(event) => {
              applyRate(logSliderToRate(Number(event.currentTarget.value)));
            }}
            className="daybreak-video-range flex-1 max-w-[260px]"
          />

          <MonoMeta
            as="output"
            title="Double-click for normal speed"
            onDoubleClick={() => applyRate(1)}
            className="min-w-[3.25rem] text-right tabular-nums select-none"
          >
            {formatPlaybackRate(playbackRate)}
          </MonoMeta>

          <button
            type="button"
            onClick={() => applyRate(1)}
            aria-label="Reset playback speed to 1x"
            aria-pressed={isNormalSpeed}
            className={cn(
              "inline-flex items-center justify-center rounded-sm border px-2 py-0.5 transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground cursor-pointer",
              isNormalSpeed
                ? "border-[var(--selection)]/60 bg-[var(--selection)]/15 text-foreground"
                : "border-border/60 bg-muted/40 text-muted-foreground hover:bg-muted/80 hover:text-foreground"
            )}
          >
            <MonoMeta as="span" className="text-inherit">
              1×
            </MonoMeta>
          </button>
        </div>
      </div>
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
  const loopRaw = props.loop ?? props["data-loop"];
  const loop = loopRaw === true || loopRaw === "1" || loopRaw === "true";
  const fps = sanitizeFps(props.fps ?? props["data-fps"]);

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
          <DaybreakNativeVideoPlayer
            src={safeEmbedUrl}
            canonicalUrl={safeCanonicalUrl}
            posterUrl={safePosterUrl}
            aspectRatio={safeAspectRatio}
            title={cleanTitle}
            loop={loop}
            fps={fps}
            onError={() => setHasNativeError(true)}
          />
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
          {resolvedProvider !== "native" && safeCanonicalUrl ? (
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
