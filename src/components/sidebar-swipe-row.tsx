"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bookmark, Check, Circle } from "lucide-react";
import type { SidebarArticle } from "@/db/articles";
import {
  ListItemTitle,
  ListItemTitleSelected,
  Meta,
  UiLabelSmall,
} from "@/components/ui/typography";
import { hapticConfirm, hapticImpact, hapticTick } from "@/lib/haptics";
import { articlePath } from "@/lib/routes";
import { animateSpring, type SpringAnimationHandle } from "@/lib/spring";
import {
  computeSwipeVelocity,
  hasActiveTextSelection,
  type SwipeSample,
} from "@/lib/swipeBack";
import {
  applyRowRubberBand,
  computeRowRevealProgress,
  detectRowSwipeAxis,
  isRowFullSwipeArmed,
  isRowHoldArmed,
  resolveRowSwipeRelease,
  SWIPE_ROW_HOLD_OFFSET_PX,
  type SwipeRowAxisLock,
  type SwipeRowOpenSide,
} from "@/lib/swipeRow";
import { cn } from "@/lib/utils";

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

export interface SidebarSwipeRowProps {
  article: SidebarArticle;
  isSelected: boolean;
  isRead: boolean;
  isSaved: boolean;
  isOfflineUnavailable: boolean;
  isHeldOpen?: boolean;
  isContextOpen?: boolean;
  onSwipeStart?: (id: number) => void;
  onHeldOpenChange?: (id: number, open: boolean) => void;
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
  isHeldOpen = false,
  isContextOpen = false,
  onSwipeStart,
  onHeldOpenChange,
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
  const leftCueRef = useRef<HTMLButtonElement | null>(null);
  const rightCueRef = useRef<HTMLButtonElement | null>(null);
  const suppressClickUntilRef = useRef(0);

  const springRef = useRef<SpringAnimationHandle | null>(null);
  const currentOffsetRef = useRef(0);
  const openSideRef = useRef<SwipeRowOpenSide>("closed");
  const [openSide, setOpenSide] = useState<SwipeRowOpenSide>("closed");

  const callbacksRef = useRef({
    onToggleRead,
    onToggleSaved,
    onSwipeStart,
    onHeldOpenChange,
  });
  useEffect(() => {
    callbacksRef.current = {
      onToggleRead,
      onToggleSaved,
      onSwipeStart,
      onHeldOpenChange,
    };
  }, [onToggleRead, onToggleSaved, onSwipeStart, onHeldOpenChange]);

  const articleId = article.id;

  const paintOffset = useCallback((offsetX: number, rowWidth = 360) => {
    currentOffsetRef.current = offsetX;
    const foreground = foregroundRef.current;
    if (!foreground) return;

    const reducedMotion = prefersReducedMotion();
    const progress = computeRowRevealProgress(offsetX);
    const holdArmed = isRowHoldArmed(offsetX);
    const fullArmed = isRowFullSwipeArmed(offsetX, rowWidth);

    if (offsetX === 0) {
      foreground.style.transform = "";
      foreground.style.willChange = "";
    } else if (!reducedMotion) {
      foreground.style.transform = `translate3d(${offsetX}px, 0, 0)`;
    }

    if (leftTrayRef.current) {
      leftTrayRef.current.style.opacity = offsetX > 0 ? String(progress) : "0";
      leftTrayRef.current.dataset.fullArmed =
        offsetX > 0 && fullArmed ? "true" : "false";
    }
    if (rightTrayRef.current) {
      rightTrayRef.current.style.opacity = offsetX < 0 ? String(progress) : "0";
      rightTrayRef.current.dataset.fullArmed =
        offsetX < 0 && fullArmed ? "true" : "false";
    }
    if (leftCueRef.current) {
      leftCueRef.current.dataset.armed =
        offsetX > 0 && holdArmed ? "true" : "false";
      leftCueRef.current.dataset.fullArmed =
        offsetX > 0 && fullArmed ? "true" : "false";
    }
    if (rightCueRef.current) {
      rightCueRef.current.dataset.armed =
        offsetX < 0 && holdArmed ? "true" : "false";
      rightCueRef.current.dataset.fullArmed =
        offsetX < 0 && fullArmed ? "true" : "false";
    }
  }, []);

  const springToOffset = useCallback(
    (
      target: number,
      velocity = 0,
      nextSide: SwipeRowOpenSide = target > 0
        ? "left"
        : target < 0
          ? "right"
          : "closed"
    ) => {
      springRef.current?.stop();
      springRef.current = null;

      openSideRef.current = nextSide;
      setOpenSide(nextSide);
      callbacksRef.current.onHeldOpenChange?.(articleId, nextSide !== "closed");

      const rowWidth = containerRef.current?.clientWidth || 360;
      const from = currentOffsetRef.current;

      if (prefersReducedMotion() || Math.abs(from - target) < 0.5) {
        paintOffset(target, rowWidth);
        return;
      }

      if (foregroundRef.current) {
        foregroundRef.current.style.willChange = "transform";
      }

      springRef.current = animateSpring({
        from,
        to: target,
        velocity,
        config: {
          dampingRatio: target === 0 ? 0.92 : 0.84,
          response: 0.27,
        },
        onUpdate: (value) => {
          paintOffset(value, rowWidth);
        },
        onComplete: () => {
          springRef.current = null;
          paintOffset(target, rowWidth);
        },
      });
    },
    [articleId, paintOffset]
  );

  // When the parent sidebar closes this row (another row opened or list scrolled),
  // smoothly spring back to closed.
  useEffect(() => {
    if (!isHeldOpen && openSideRef.current !== "closed") {
      springToOffset(0, 0, "closed");
    }
  }, [isHeldOpen, springToOffset]);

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
    let startedOpenSide: SwipeRowOpenSide = "closed";
    let lock: SwipeRowAxisLock = "pending";
    let samples: SwipeSample[] = [];
    let wasHoldArmed = false;
    let wasFullArmed = false;

    const resetGestureState = () => {
      touchId = null;
      startX = 0;
      startY = 0;
      baseOffsetX = 0;
      lockOffsetX = 0;
      lock = "pending";
      samples = [];
      wasHoldArmed = false;
      wasFullArmed = false;
    };

    const handleTouchStart = (event: TouchEvent) => {
      // Allow direct taps on the revealed action buttons when held open.
      if (
        event.target instanceof Element &&
        event.target.closest("button[data-swipe-action]")
      ) {
        return;
      }

      if (event.touches.length !== 1) {
        if (lock === "horizontal") {
          const target =
            openSideRef.current === "left"
              ? SWIPE_ROW_HOLD_OFFSET_PX
              : openSideRef.current === "right"
                ? -SWIPE_ROW_HOLD_OFFSET_PX
                : 0;
          springToOffset(target, 0, openSideRef.current);
        }
        resetGestureState();
        return;
      }

      if (hasActiveTextSelection()) {
        return;
      }

      // Interrupt any running spring cleanly at its exact live on-screen offset.
      if (springRef.current) {
        const live = springRef.current.stop();
        springRef.current = null;
        currentOffsetRef.current = live.value;
      }

      const touch = event.touches[0];
      const rowWidth = container.clientWidth || 360;
      touchId = touch.identifier;
      startX = touch.clientX;
      startY = touch.clientY;
      baseOffsetX = currentOffsetRef.current;
      startedOpenSide = openSideRef.current;
      lockOffsetX = 0;
      lock = "pending";
      wasHoldArmed = isRowHoldArmed(baseOffsetX);
      wasFullArmed = isRowFullSwipeArmed(baseOffsetX, rowWidth);
      samples = [{ x: touch.clientX, t: performance.now() }];
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (touchId === null) return;

      if (event.touches.length > 1) {
        if (lock === "horizontal") {
          springToOffset(0, 0, "closed");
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
        foreground.style.willChange = "transform";
        callbacksRef.current.onSwipeStart?.(articleId);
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

      const rowWidth = container.clientWidth || 360;
      const rawDragX = baseOffsetX + (dx - lockOffsetX);
      const nextDragX = applyRowRubberBand(rawDragX, rowWidth);

      const holdArmed = isRowHoldArmed(nextDragX);
      const fullArmed = isRowFullSwipeArmed(nextDragX, rowWidth);

      // Fire crisp tactile detent ticks when crossing hold or full-swipe thresholds.
      if (holdArmed && !wasHoldArmed) {
        hapticTick();
      }
      if (fullArmed !== wasFullArmed) {
        hapticTick();
      }
      wasHoldArmed = holdArmed;
      wasFullArmed = fullArmed;

      paintOffset(nextDragX, rowWidth);
    };

    const handleTouchEnd = (event: TouchEvent) => {
      if (touchId === null) return;
      const ended = Array.from(event.changedTouches).find(
        (t) => t.identifier === touchId
      );
      if (!ended) return;

      const wasHorizontal = lock === "horizontal";
      const finalDragX = currentOffsetRef.current;
      const velocity = computeSwipeVelocity(samples, performance.now());
      const rowWidth = container.clientWidth || 360;
      const priorOpenSide = startedOpenSide;
      resetGestureState();

      if (!wasHorizontal) {
        return;
      }

      suppressClickUntilRef.current = Date.now() + 400;

      const outcome = resolveRowSwipeRelease({
        dragX: finalDragX,
        velocityPxPerSec: velocity,
        startedOpenSide: priorOpenSide,
        rowWidth,
      });

      if (outcome.type === "commit") {
        hapticImpact();
        if (outcome.action === "read") {
          callbacksRef.current.onToggleRead(articleId);
        } else {
          callbacksRef.current.onToggleSaved(articleId);
        }
        springToOffset(0, velocity * 0.25, "closed");
        return;
      }

      if (outcome.type === "hold") {
        if (priorOpenSide !== outcome.side) {
          hapticTick();
        }
        springToOffset(outcome.offset, velocity, outcome.side);
        return;
      }

      springToOffset(0, velocity, "closed");
    };

    const handleTouchCancel = () => {
      if (lock === "horizontal") {
        springToOffset(0, 0, "closed");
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
      springRef.current?.stop();
      springRef.current = null;
      container.removeEventListener("touchstart", handleTouchStart);
      container.removeEventListener("touchmove", handleTouchMove);
      container.removeEventListener("touchend", handleTouchEnd);
      container.removeEventListener("touchcancel", handleTouchCancel);
    };
  }, [articleId, paintOffset, springToOffset]);

  const handleActionClick = (action: "read" | "save") => {
    hapticConfirm();
    if (action === "read") {
      onToggleRead(article.id);
    } else {
      onToggleSaved(article.id);
    }
    springToOffset(0, 0, "closed");
  };

  const href = articlePath(article.id);
  const TitleComponent = isSelected ? ListItemTitleSelected : ListItemTitle;
  const byline = article.publicationName || article.authorName;

  return (
    <li
      data-article-id={article.id}
      data-saved={isSaved ? "true" : undefined}
      data-open-side={openSide !== "closed" ? openSide : undefined}
      data-offline-unavailable={isOfflineUnavailable ? "true" : undefined}
      className="m-0 p-0 scroll-my-3 [content-visibility:auto] [contain-intrinsic-size:auto_68px]"
    >
      <div
        ref={containerRef}
        className="relative mx-2 overflow-hidden rounded-lg touch-pan-y"
      >
        {/* Left action tray (swipe right → hold to tap Read/Unread, or full-swipe to commit) */}
        <div
          ref={leftTrayRef}
          aria-hidden={openSide !== "left"}
          data-full-armed="false"
          style={{ opacity: 0 }}
          className={cn(
            "absolute inset-0 flex items-center justify-start rounded-lg bg-muted/40 transition-colors duration-120 data-[full-armed=true]:bg-muted/75 select-none",
            openSide === "left" ? "pointer-events-auto" : "pointer-events-none"
          )}
        >
          <button
            ref={leftCueRef}
            type="button"
            tabIndex={openSide === "left" ? 0 : -1}
            data-swipe-action="read"
            data-armed="false"
            data-full-armed="false"
            aria-label={isRead ? "Mark as unread" : "Mark as read"}
            onClick={() => handleActionClick("read")}
            className="flex h-full w-[88px] cursor-pointer flex-col items-center justify-center gap-1 rounded-lg text-muted-foreground transition-[color,transform] duration-120 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.94] data-[armed=true]:text-foreground data-[full-armed=true]:scale-105 motion-reduce:active:scale-100 motion-reduce:data-[full-armed=true]:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isRead ? (
              <Circle className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            ) : (
              <Check className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            )}
            <UiLabelSmall className="text-current">
              {isRead ? "Unread" : "Read"}
            </UiLabelSmall>
          </button>
        </div>

        {/* Right action tray (swipe left → hold to tap Save/Unsave, or full-swipe to commit) */}
        <div
          ref={rightTrayRef}
          aria-hidden={openSide !== "right"}
          data-full-armed="false"
          style={{ opacity: 0 }}
          className={cn(
            "absolute inset-0 flex items-center justify-end rounded-lg bg-muted/40 transition-colors duration-120 data-[full-armed=true]:bg-muted/75 select-none",
            openSide === "right" ? "pointer-events-auto" : "pointer-events-none"
          )}
        >
          <button
            ref={rightCueRef}
            type="button"
            tabIndex={openSide === "right" ? 0 : -1}
            data-swipe-action="save"
            data-armed="false"
            data-full-armed="false"
            aria-label={isSaved ? "Remove saved article" : "Save article offline"}
            onClick={() => handleActionClick("save")}
            className="flex h-full w-[88px] cursor-pointer flex-col items-center justify-center gap-1 rounded-lg text-muted-foreground transition-[color,transform] duration-120 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.94] data-[armed=true]:text-foreground data-[full-armed=true]:scale-105 motion-reduce:active:scale-100 motion-reduce:data-[full-armed=true]:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Bookmark
              className={cn("h-4 w-4 shrink-0", isSaved && "fill-current")}
              strokeWidth={2}
              aria-hidden="true"
            />
            <UiLabelSmall className="text-current">
              {isSaved ? "Unsave" : "Save"}
            </UiLabelSmall>
          </button>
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
              // Tapping a held-open row closes it cleanly instead of navigating.
              if (openSideRef.current !== "closed") {
                event.preventDefault();
                event.stopPropagation();
                springToOffset(0, 0, "closed");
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
                : isContextOpen
                  ? "bg-muted/40 shadow-elevated"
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
