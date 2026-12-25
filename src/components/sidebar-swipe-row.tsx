"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Bookmark, Check, Circle } from "lucide-react";
import type { SidebarArticle } from "@/db/articles";
import {
  ListItemTitle,
  ListItemTitleSelected,
  Meta,
  UiLabelSmall,
} from "@/components/ui/typography";
import { articlePath } from "@/lib/routes";
import {
  computeSwipeVelocity,
  hasActiveTextSelection,
  parseTranslateX,
  type SwipeSample,
} from "@/lib/swipeBack";
import {
  applyRowRubberBand,
  computeRowRevealProgress,
  detectRowSwipeAxis,
  isRowSwipeArmed,
  resolveRowSwipeCommit,
  SWIPE_ROW_SNAP_BACK_MS,
  type SwipeRowAxisLock,
} from "@/lib/swipeRow";
import { cn } from "@/lib/utils";

const EASE_OUT_QUART = "cubic-bezier(0.23, 1, 0.32, 1)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function prefersReducedMotion(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function triggerSubtleHaptic(): void {
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.vibrate === "function"
  ) {
    try {
      navigator.vibrate(8);
    } catch {
      // Ignore vibration errors on restricted contexts.
    }
  }
}

export interface SidebarSwipeRowProps {
  article: SidebarArticle;
  isSelected: boolean;
  isRead: boolean;
  isSaved: boolean;
  isOfflineUnavailable: boolean;
  onPrefetchIntent: (href: string, thumbnailUrl?: string | null) => void;
  onSelectArticle?: (article: SidebarArticle) => void;
  onOfflineUnavailableSelect?: (article: SidebarArticle) => void;
  onToggleRead: (id: number) => void;
  onToggleSaved: (id: number) => void;
}

export function SidebarSwipeRow({
  article,
  isSelected,
  isRead,
  isSaved,
  isOfflineUnavailable,
  onPrefetchIntent,
  onSelectArticle,
  onOfflineUnavailableSelect,
  onToggleRead,
  onToggleSaved,
}: SidebarSwipeRowProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const foregroundRef = useRef<HTMLDivElement | null>(null);
  const leftTrayRef = useRef<HTMLDivElement | null>(null);
  const rightTrayRef = useRef<HTMLDivElement | null>(null);
  const leftCueRef = useRef<HTMLSpanElement | null>(null);
  const rightCueRef = useRef<HTMLSpanElement | null>(null);
  const suppressClickUntilRef = useRef(0);

  const callbacksRef = useRef({ onToggleRead, onToggleSaved });
  useEffect(() => {
    callbacksRef.current = { onToggleRead, onToggleSaved };
  }, [onToggleRead, onToggleSaved]);

  const articleId = article.id;

  useEffect(() => {
    const container = containerRef.current;
    const foreground = foregroundRef.current;
    if (!container || !foreground) {
      return;
    }

    let touchId: number | null = null;
    let startX = 0;
    let startY = 0;
    let baseOffsetX = 0;
    let lockOffsetX = 0;
    let currentDragX = 0;
    let lock: SwipeRowAxisLock = "pending";
    let samples: SwipeSample[] = [];
    let wasArmed = false;
    let snapTimerId: number | undefined;

    const cancelSnapTimer = () => {
      if (snapTimerId !== undefined) {
        window.clearTimeout(snapTimerId);
        snapTimerId = undefined;
      }
    };

    const setCueArmed = (el: HTMLSpanElement | null, armed: boolean) => {
      if (!el) return;
      el.dataset.armed = armed ? "true" : "false";
    };

    const clearVisualState = () => {
      foreground.style.transform = "";
      foreground.style.transition = "";
      foreground.style.willChange = "";
      if (leftTrayRef.current) {
        leftTrayRef.current.style.opacity = "0";
        leftTrayRef.current.style.transition = "";
      }
      if (rightTrayRef.current) {
        rightTrayRef.current.style.opacity = "0";
        rightTrayRef.current.style.transition = "";
      }
      setCueArmed(leftCueRef.current, false);
      setCueArmed(rightCueRef.current, false);
    };

    const resetGestureState = () => {
      touchId = null;
      startX = 0;
      startY = 0;
      baseOffsetX = 0;
      lockOffsetX = 0;
      currentDragX = 0;
      lock = "pending";
      samples = [];
      wasArmed = false;
    };

    const applyDragFrame = (dragX: number, reducedMotion: boolean) => {
      const progress = computeRowRevealProgress(dragX);
      const armed = isRowSwipeArmed(dragX);

      if (armed && !wasArmed) {
        triggerSubtleHaptic();
      }
      wasArmed = armed;

      if (reducedMotion) {
        foreground.style.transform = "";
      } else {
        foreground.style.transform = `translate3d(${dragX}px, 0, 0)`;
      }

      if (leftTrayRef.current) {
        leftTrayRef.current.style.transition = "";
        leftTrayRef.current.style.opacity = dragX > 0 ? String(progress) : "0";
      }
      if (rightTrayRef.current) {
        rightTrayRef.current.style.transition = "";
        rightTrayRef.current.style.opacity = dragX < 0 ? String(progress) : "0";
      }

      setCueArmed(leftCueRef.current, dragX > 0 && armed);
      setCueArmed(rightCueRef.current, dragX < 0 && armed);
    };

    const snapBack = (fromDragX = currentDragX) => {
      cancelSnapTimer();
      const reducedMotion = prefersReducedMotion();
      if (reducedMotion || fromDragX === 0) {
        clearVisualState();
        return;
      }

      foreground.style.transition = `transform ${SWIPE_ROW_SNAP_BACK_MS}ms ${EASE_OUT_QUART}`;
      foreground.style.transform = "translate3d(0px, 0, 0)";
      if (leftTrayRef.current) {
        leftTrayRef.current.style.transition = `opacity ${SWIPE_ROW_SNAP_BACK_MS}ms ${EASE_OUT_QUART}`;
        leftTrayRef.current.style.opacity = "0";
      }
      if (rightTrayRef.current) {
        rightTrayRef.current.style.transition = `opacity ${SWIPE_ROW_SNAP_BACK_MS}ms ${EASE_OUT_QUART}`;
        rightTrayRef.current.style.opacity = "0";
      }
      setCueArmed(leftCueRef.current, false);
      setCueArmed(rightCueRef.current, false);

      snapTimerId = window.setTimeout(() => {
        snapTimerId = undefined;
        clearVisualState();
      }, SWIPE_ROW_SNAP_BACK_MS + 20);
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        if (lock === "horizontal") {
          snapBack();
        }
        resetGestureState();
        return;
      }

      if (hasActiveTextSelection()) {
        return;
      }

      const touch = event.touches[0];
      const liveTranslateX = parseTranslateX(
        window.getComputedStyle(foreground).transform
      );
      if (snapTimerId !== undefined) {
        cancelSnapTimer();
        foreground.style.transition = "";
      }

      touchId = touch.identifier;
      startX = touch.clientX;
      startY = touch.clientY;
      baseOffsetX = liveTranslateX;
      lockOffsetX = 0;
      currentDragX = baseOffsetX;
      lock = baseOffsetX !== 0 ? "horizontal" : "pending";
      wasArmed = isRowSwipeArmed(baseOffsetX);
      samples = [{ x: touch.clientX, t: performance.now() }];
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (touchId === null) return;

      if (event.touches.length > 1) {
        if (lock === "horizontal") {
          snapBack();
        }
        resetGestureState();
        return;
      }

      const touch = Array.from(event.touches).find(
        (t) => t.identifier === touchId
      );
      if (!touch) return;

      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (lock === "pending") {
        const nextLock = detectRowSwipeAxis(dx, dy);
        if (nextLock === "pending") {
          return;
        }
        lock = nextLock;
        if (lock === "vertical") {
          resetGestureState();
          return;
        }
        lockOffsetX = dx;
        foreground.style.transition = "";
        foreground.style.willChange = "transform";
      }

      if (lock !== "horizontal") return;

      if (event.cancelable) {
        event.preventDefault();
      }

      const now = performance.now();
      samples.push({ x: touch.clientX, t: now });
      if (samples.length > 8) {
        samples.shift();
      }

      const rawDragX = baseOffsetX + (dx - lockOffsetX);
      const nextDragX = applyRowRubberBand(rawDragX);
      currentDragX = nextDragX;
      applyDragFrame(nextDragX, prefersReducedMotion());
    };

    const handleTouchEnd = (event: TouchEvent) => {
      if (touchId === null) return;
      const ended = Array.from(event.changedTouches).find(
        (t) => t.identifier === touchId
      );
      if (!ended) return;

      const wasHorizontal = lock === "horizontal";
      const finalDragX = currentDragX;
      const velocity = computeSwipeVelocity(samples, performance.now());
      resetGestureState();

      if (!wasHorizontal) {
        return;
      }

      suppressClickUntilRef.current = Date.now() + 400;

      const committedAction = resolveRowSwipeCommit({
        dragX: finalDragX,
        velocityPxPerSec: velocity,
      });

      if (committedAction === "read") {
        callbacksRef.current.onToggleRead(articleId);
      } else if (committedAction === "save") {
        callbacksRef.current.onToggleSaved(articleId);
      }

      snapBack(finalDragX);
    };

    const handleTouchCancel = () => {
      if (lock === "horizontal") {
        snapBack();
      } else {
        clearVisualState();
      }
      resetGestureState();
    };

    container.addEventListener("touchstart", handleTouchStart, {
      passive: true,
    });
    container.addEventListener("touchmove", handleTouchMove, {
      passive: false,
    });
    container.addEventListener("touchend", handleTouchEnd, { passive: true });
    container.addEventListener("touchcancel", handleTouchCancel, {
      passive: true,
    });

    return () => {
      cancelSnapTimer();
      clearVisualState();
      container.removeEventListener("touchstart", handleTouchStart);
      container.removeEventListener("touchmove", handleTouchMove);
      container.removeEventListener("touchend", handleTouchEnd);
      container.removeEventListener("touchcancel", handleTouchCancel);
    };
  }, [articleId]);

  const href = articlePath(article.id);
  const TitleComponent = isSelected ? ListItemTitleSelected : ListItemTitle;
  const byline = article.publicationName || article.authorName;

  return (
    <li
      data-article-id={article.id}
      data-saved={isSaved ? "true" : undefined}
      data-offline-unavailable={isOfflineUnavailable ? "true" : undefined}
      className="m-0 p-0 scroll-my-3 [content-visibility:auto] [contain-intrinsic-size:auto_68px]"
    >
      <div
        ref={containerRef}
        className="relative mx-2 overflow-hidden rounded-lg touch-pan-y"
      >
        {/* Left action tray (swipe right → toggle Read / Unread) */}
        <div
          ref={leftTrayRef}
          aria-hidden="true"
          style={{ opacity: 0 }}
          className="pointer-events-none absolute inset-0 flex items-center justify-start rounded-lg bg-muted/40 px-3.5 select-none"
        >
          <span
            ref={leftCueRef}
            data-armed="false"
            className="inline-flex items-center gap-1.5 text-muted-foreground transition-[color,transform] duration-120 ease-[cubic-bezier(0.23,1,0.32,1)] data-[armed=true]:scale-105 data-[armed=true]:text-foreground motion-reduce:data-[armed=true]:scale-100"
          >
            {isRead ? (
              <Circle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
            ) : (
              <Check className="h-4 w-4 shrink-0" strokeWidth={2} />
            )}
            <UiLabelSmall className="text-current">
              {isRead ? "Unread" : "Read"}
            </UiLabelSmall>
          </span>
        </div>

        {/* Right action tray (swipe left → toggle Save + Offline cache) */}
        <div
          ref={rightTrayRef}
          aria-hidden="true"
          style={{ opacity: 0 }}
          className="pointer-events-none absolute inset-0 flex items-center justify-end rounded-lg bg-muted/40 px-3.5 select-none"
        >
          <span
            ref={rightCueRef}
            data-armed="false"
            className="inline-flex items-center gap-1.5 text-muted-foreground transition-[color,transform] duration-120 ease-[cubic-bezier(0.23,1,0.32,1)] data-[armed=true]:scale-105 data-[armed=true]:text-foreground motion-reduce:data-[armed=true]:scale-100"
          >
            <UiLabelSmall className="text-current">
              {isSaved ? "Unsave" : "Save"}
            </UiLabelSmall>
            <Bookmark
              className={cn("h-4 w-4 shrink-0", isSaved && "fill-current")}
              strokeWidth={2}
            />
          </span>
        </div>

        {/* Sliding foreground row surface */}
        <div ref={foregroundRef} className="relative z-10 rounded-lg bg-background">
          <Link
            href={href}
            prefetch={false}
            aria-current={isSelected ? "page" : undefined}
            onClickCapture={(event) => {
              if (Date.now() < suppressClickUntilRef.current) {
                event.preventDefault();
                event.stopPropagation();
                return;
              }
              if (isOfflineUnavailable && onOfflineUnavailableSelect) {
                event.preventDefault();
                onOfflineUnavailableSelect(article);
              }
            }}
            onMouseEnter={() => onPrefetchIntent(href, article.thumbnailUrl)}
            onFocus={() => onPrefetchIntent(href, article.thumbnailUrl)}
            onPointerDown={() => onPrefetchIntent(href, article.thumbnailUrl)}
            onTouchStart={() => onPrefetchIntent(href, article.thumbnailUrl)}
            onNavigate={() => onSelectArticle?.(article)}
            className={cn(
              "block rounded-lg px-4 py-3 transition-[background-color,color,box-shadow,transform,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.985] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground",
              isSelected
                ? "bg-muted/60 shadow-elevated"
                : "hover:bg-muted/40 hover:shadow-elevated",
              isOfflineUnavailable && !isSelected && "opacity-50"
            )}
          >
            <TitleComponent
              isRead={isRead}
              className="block line-clamp-2 mb-2.5 transition-colors duration-200"
            >
              {article.title}
            </TitleComponent>
            <Meta className="flex min-w-0 items-center gap-1.5">
              {byline ? <span className="truncate min-w-0">{byline}</span> : null}
              {byline && article.readingTimeMinutes != null ? (
                <span className="shrink-0">&middot;</span>
              ) : null}
              {article.readingTimeMinutes != null ? (
                <span className="shrink-0">
                  {article.readingTimeMinutes} min
                </span>
              ) : null}
              {isSaved ? (
                <>
                  {(byline || article.readingTimeMinutes != null) && (
                    <span className="shrink-0">&middot;</span>
                  )}
                  <span className="shrink-0 text-foreground">Saved</span>
                </>
              ) : null}
            </Meta>
          </Link>
        </div>
      </div>
    </li>
  );
}
