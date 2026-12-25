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
import {
  hapticConfirm,
  hapticImpact,
  hapticTick,
} from "@/lib/haptics";
import { articlePath } from "@/lib/routes";
import {
  animateSpring,
  type SpringAnimationHandle,
  type SpringConfig,
} from "@/lib/spring";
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
  type SwipeRowAction,
  type SwipeRowAxisLock,
  type SwipeRowOpenSide,
} from "@/lib/swipeRow";
import { cn } from "@/lib/utils";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
/** Snap the action button to the row edge when a full swipe arms (iOS Mail feel). */
const EDGE_SNAP_TRANSITION = "transform 220ms cubic-bezier(0.23, 1, 0.32, 1)";
/** How long a tapped action stays visible before the row glides shut. */
const CONFIRM_BEAT_MS = 460;

const OPEN_SPRING: SpringConfig = { dampingRatio: 0.86, response: 0.3 };
const CLOSE_SPRING: SpringConfig = { dampingRatio: 0.95, response: 0.3 };
const GENTLE_CLOSE_SPRING: SpringConfig = { dampingRatio: 1, response: 0.38 };

function prefersReducedMotion(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

interface ConfirmedAction {
  action: SwipeRowAction;
  label: string;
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
  const leftContentRef = useRef<HTMLSpanElement | null>(null);
  const rightContentRef = useRef<HTMLSpanElement | null>(null);
  const suppressClickUntilRef = useRef(0);

  const springRef = useRef<SpringAnimationHandle | null>(null);
  const currentOffsetRef = useRef(0);
  const rowWidthRef = useRef(360);
  const openSideRef = useRef<SwipeRowOpenSide>("closed");
  const edgeSnappedRef = useRef({ left: false, right: false });
  const edgeTimersRef = useRef<{ left?: number; right?: number }>({});
  const confirmTimerRef = useRef<number | undefined>(undefined);

  const [openSide, setOpenSide] = useState<SwipeRowOpenSide>("closed");
  const [confirmed, setConfirmed] = useState<ConfirmedAction | null>(null);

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

  // Freshest read/saved state for building confirmation labels inside native handlers.
  const statusRef = useRef({ isRead, isSaved });
  useEffect(() => {
    statusRef.current = { isRead, isSaved };
  }, [isRead, isSaved]);

  const articleId = article.id;

  const paintSide = useCallback(
    (
      side: "left" | "right",
      active: boolean,
      offsetX: number,
      progress: number,
      holdArmed: boolean,
      fullArmed: boolean
    ) => {
      const tray = side === "left" ? leftTrayRef.current : rightTrayRef.current;
      const cue = side === "left" ? leftCueRef.current : rightCueRef.current;
      const content =
        side === "left" ? leftContentRef.current : rightContentRef.current;

      if (tray) {
        tray.style.opacity = active ? "1" : "0";
        tray.dataset.fullArmed = active && fullArmed ? "true" : "false";
      }

      if (content) {
        const p = active ? progress : 0;
        content.style.opacity = p.toFixed(3);
        content.style.transform = `scale(${(0.72 + 0.28 * p).toFixed(3)})`;
      }

      if (cue) {
        cue.dataset.armed = active && holdArmed ? "true" : "false";
        const snapped = active && fullArmed;
        if (snapped !== edgeSnappedRef.current[side]) {
          edgeSnappedRef.current[side] = snapped;
          cue.style.transition = EDGE_SNAP_TRANSITION;
          const prevTimer = edgeTimersRef.current[side];
          if (prevTimer !== undefined) window.clearTimeout(prevTimer);
          edgeTimersRef.current[side] = window.setTimeout(() => {
            cue.style.transition = "";
            edgeTimersRef.current[side] = undefined;
          }, 240);
        }
        const shift = snapped
          ? side === "left"
            ? offsetX - SWIPE_ROW_HOLD_OFFSET_PX
            : offsetX + SWIPE_ROW_HOLD_OFFSET_PX
          : 0;
        cue.style.transform =
          shift !== 0 ? `translate3d(${shift.toFixed(2)}px, 0, 0)` : "";
      }
    },
    []
  );

  const paintOffset = useCallback(
    (offsetX: number) => {
      currentOffsetRef.current = offsetX;
      const foreground = foregroundRef.current;
      if (!foreground) return;

      const rowWidth = rowWidthRef.current;
      const progress = computeRowRevealProgress(offsetX);
      const holdArmed = isRowHoldArmed(offsetX);
      const fullArmed = isRowFullSwipeArmed(offsetX, rowWidth);

      if (Math.abs(offsetX) < 0.5) {
        foreground.style.transform = "";
        foreground.style.willChange = "";
      } else if (!prefersReducedMotion()) {
        foreground.style.transform = `translate3d(${offsetX.toFixed(2)}px, 0, 0)`;
      }

      paintSide("left", offsetX > 0.5, offsetX, progress, holdArmed, fullArmed);
      paintSide(
        "right",
        offsetX < -0.5,
        offsetX,
        progress,
        holdArmed,
        fullArmed
      );
    },
    [paintSide]
  );

  const springToOffset = useCallback(
    (
      target: number,
      velocity = 0,
      nextSide: SwipeRowOpenSide = target > 0
        ? "left"
        : target < 0
          ? "right"
          : "closed",
      config?: SpringConfig,
      onSettled?: () => void
    ) => {
      springRef.current?.stop();
      springRef.current = null;

      openSideRef.current = nextSide;
      setOpenSide(nextSide);
      callbacksRef.current.onHeldOpenChange?.(articleId, nextSide !== "closed");

      const from = currentOffsetRef.current;

      if (prefersReducedMotion() || Math.abs(from - target) < 0.5) {
        paintOffset(target);
        onSettled?.();
        return;
      }

      if (foregroundRef.current) {
        foregroundRef.current.style.willChange = "transform";
      }

      springRef.current = animateSpring({
        from,
        to: target,
        velocity,
        config: config ?? (target === 0 ? CLOSE_SPRING : OPEN_SPRING),
        onUpdate: paintOffset,
        onComplete: () => {
          springRef.current = null;
          paintOffset(target);
          onSettled?.();
        },
      });
    },
    [articleId, paintOffset]
  );

  const clearConfirmTimer = useCallback(() => {
    if (confirmTimerRef.current !== undefined) {
      window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = undefined;
    }
  }, []);

  const closeAfterConfirmation = useCallback(
    (velocity = 0, delayMs = 0) => {
      clearConfirmTimer();
      const close = () => {
        confirmTimerRef.current = undefined;
        springToOffset(0, velocity, "closed", GENTLE_CLOSE_SPRING, () => {
          setConfirmed(null);
        });
      };
      if (delayMs > 0) {
        confirmTimerRef.current = window.setTimeout(close, delayMs);
      } else {
        close();
      }
    },
    [clearConfirmTimer, springToOffset]
  );

  const buildConfirmation = useCallback((action: SwipeRowAction) => {
    const { isRead: read, isSaved: saved } = statusRef.current;
    if (action === "read") {
      return { action, label: read ? "Unread" : "Read" };
    }
    return { action, label: saved ? "Unsaved" : "Saved" };
  }, []);

  // When the parent closes this row (another row opened, list scrolled), glide shut.
  useEffect(() => {
    if (!isHeldOpen && openSideRef.current !== "closed") {
      clearConfirmTimer();
      springToOffset(0, 0, "closed");
    }
  }, [clearConfirmTimer, isHeldOpen, springToOffset]);

  useEffect(() => {
    const timers = edgeTimersRef.current;
    return () => {
      clearConfirmTimer();
      if (timers.left !== undefined) window.clearTimeout(timers.left);
      if (timers.right !== undefined) window.clearTimeout(timers.right);
    };
  }, [clearConfirmTimer]);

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
    let tickedHoldThisGesture = false;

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
      tickedHoldThisGesture = false;
    };

    const handleTouchStart = (event: TouchEvent) => {
      // Taps on the revealed action buttons are plain clicks.
      if (
        event.target instanceof Element &&
        event.target.closest("button[data-swipe-action]")
      ) {
        return;
      }

      if (event.touches.length !== 1) {
        resetGestureState();
        return;
      }

      if (hasActiveTextSelection()) {
        return;
      }

      // Grab a moving row exactly where it is on screen.
      if (springRef.current) {
        const live = springRef.current.stop();
        springRef.current = null;
        currentOffsetRef.current = live.value;
      }

      const touch = event.touches[0];
      // Measure once per gesture; never read layout inside touchmove.
      rowWidthRef.current = container.clientWidth || 360;
      touchId = touch.identifier;
      startX = touch.clientX;
      startY = touch.clientY;
      baseOffsetX = currentOffsetRef.current;
      startedOpenSide = openSideRef.current;
      lockOffsetX = 0;
      lock = "pending";
      wasHoldArmed = isRowHoldArmed(baseOffsetX);
      wasFullArmed = isRowFullSwipeArmed(baseOffsetX, rowWidthRef.current);
      tickedHoldThisGesture = wasHoldArmed;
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
        clearConfirmTimer();
        foreground.style.willChange = "transform";
        callbacksRef.current.onSwipeStart?.(articleId);
      }

      if (lock !== "horizontal") return;

      if (event.cancelable) {
        event.preventDefault();
      }

      samples.push({ x: touch.clientX, t: performance.now() });
      if (samples.length > 8) {
        samples.shift();
      }

      const rowWidth = rowWidthRef.current;
      const nextDragX = applyRowRubberBand(
        baseOffsetX + (dx - lockOffsetX),
        rowWidth
      );

      const holdArmed = isRowHoldArmed(nextDragX);
      const fullArmed = isRowFullSwipeArmed(nextDragX, rowWidth);

      if (holdArmed && !wasHoldArmed) {
        hapticTick();
        tickedHoldThisGesture = true;
      }
      if (fullArmed !== wasFullArmed) {
        if (fullArmed) {
          hapticConfirm();
        } else {
          hapticTick();
        }
      }
      wasHoldArmed = holdArmed;
      wasFullArmed = fullArmed;

      paintOffset(nextDragX);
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
      const priorOpenSide = startedOpenSide;
      const alreadyTicked = tickedHoldThisGesture;
      resetGestureState();

      if (!wasHorizontal) {
        return;
      }

      suppressClickUntilRef.current = Date.now() + 400;

      const outcome = resolveRowSwipeRelease({
        dragX: finalDragX,
        velocityPxPerSec: velocity,
        startedOpenSide: priorOpenSide,
        rowWidth: rowWidthRef.current,
      });

      if (outcome.type === "commit") {
        hapticImpact();
        setConfirmed(buildConfirmation(outcome.action));
        if (outcome.action === "read") {
          callbacksRef.current.onToggleRead(articleId);
        } else {
          callbacksRef.current.onToggleSaved(articleId);
        }
        closeAfterConfirmation(velocity * 0.2);
        return;
      }

      if (outcome.type === "hold") {
        if (!alreadyTicked && priorOpenSide !== outcome.side) {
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
  }, [
    articleId,
    buildConfirmation,
    clearConfirmTimer,
    closeAfterConfirmation,
    paintOffset,
    springToOffset,
  ]);

  const handleActionClick = (action: SwipeRowAction) => {
    if (confirmed) return;
    hapticConfirm();
    setConfirmed(buildConfirmation(action));
    if (action === "read") {
      onToggleRead(article.id);
    } else {
      onToggleSaved(article.id);
    }
    // Let the confirmed state land before the row glides shut.
    closeAfterConfirmation(0, CONFIRM_BEAT_MS);
  };

  const href = articlePath(article.id);
  const TitleComponent = isSelected ? ListItemTitleSelected : ListItemTitle;
  const byline = article.publicationName || article.authorName;

  const readConfirmed = confirmed?.action === "read";
  const saveConfirmed = confirmed?.action === "save";
  const readLabel = readConfirmed ? confirmed.label : isRead ? "Unread" : "Read";
  const saveLabel = saveConfirmed
    ? confirmed.label
    : isSaved
      ? "Unsave"
      : "Save";
  const readShowsCheck = readLabel === "Read";
  const saveShowsFilled = saveConfirmed
    ? confirmed.label === "Saved"
    : isSaved;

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
        {/* Left tray: swipe right → Read / Unread */}
        <div
          ref={leftTrayRef}
          aria-hidden={openSide !== "left"}
          data-full-armed="false"
          style={{ opacity: 0 }}
          className={cn(
            "absolute inset-0 flex items-center justify-start rounded-lg bg-muted/45 transition-colors duration-150 data-[full-armed=true]:bg-muted select-none",
            openSide === "left" ? "pointer-events-auto" : "pointer-events-none"
          )}
        >
          <button
            ref={leftCueRef}
            type="button"
            tabIndex={openSide === "left" ? 0 : -1}
            data-swipe-action="read"
            data-armed="false"
            data-confirmed={readConfirmed ? "true" : "false"}
            aria-label={isRead ? "Mark as unread" : "Mark as read"}
            onClick={() => handleActionClick("read")}
            className="group flex h-full w-[88px] shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 data-[armed=true]:text-foreground data-[confirmed=true]:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              ref={leftContentRef}
              style={{ opacity: 0 }}
              className="flex flex-col items-center gap-1"
            >
              <span className="flex h-4 w-4 items-center justify-center transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-active:scale-90 group-data-[confirmed=true]:scale-[1.2] motion-reduce:transition-none">
                {readShowsCheck ? (
                  <Check className="h-4 w-4 shrink-0" strokeWidth={2.25} aria-hidden="true" />
                ) : (
                  <Circle className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                )}
              </span>
              <UiLabelSmall className="text-current">{readLabel}</UiLabelSmall>
            </span>
          </button>
        </div>

        {/* Right tray: swipe left → Save / Unsave (cached offline) */}
        <div
          ref={rightTrayRef}
          aria-hidden={openSide !== "right"}
          data-full-armed="false"
          style={{ opacity: 0 }}
          className={cn(
            "absolute inset-0 flex items-center justify-end rounded-lg bg-muted/45 transition-colors duration-150 data-[full-armed=true]:bg-muted select-none",
            openSide === "right" ? "pointer-events-auto" : "pointer-events-none"
          )}
        >
          <button
            ref={rightCueRef}
            type="button"
            tabIndex={openSide === "right" ? 0 : -1}
            data-swipe-action="save"
            data-armed="false"
            data-confirmed={saveConfirmed ? "true" : "false"}
            aria-label={isSaved ? "Remove saved article" : "Save article offline"}
            onClick={() => handleActionClick("save")}
            className="group flex h-full w-[88px] shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 data-[armed=true]:text-foreground data-[confirmed=true]:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              ref={rightContentRef}
              style={{ opacity: 0 }}
              className="flex flex-col items-center gap-1"
            >
              <span className="flex h-4 w-4 items-center justify-center transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-active:scale-90 group-data-[confirmed=true]:scale-[1.2] motion-reduce:transition-none">
                <Bookmark
                  className={cn("h-4 w-4 shrink-0", saveShowsFilled && "fill-current")}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </span>
              <UiLabelSmall className="text-current">{saveLabel}</UiLabelSmall>
            </span>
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
              // Tapping a held-open row closes it instead of navigating.
              if (openSideRef.current !== "closed") {
                event.preventDefault();
                event.stopPropagation();
                clearConfirmTimer();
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
            onPointerDown={(event) => {
              // Touch prefetch at gesture start competes with the swipe for the main thread.
              if (event.pointerType === "mouse") {
                onPrefetchIntent(href, article.thumbnailUrl);
              }
            }}
            onNavigate={() => onSelectArticle?.(article)}
            className={cn(
              "block rounded-lg px-4 py-3 transition-[background-color,color,box-shadow,transform,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] [@media(pointer:fine)]:active:scale-[0.985] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground",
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
