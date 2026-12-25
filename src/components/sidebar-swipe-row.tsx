"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bookmark, Check, Circle } from "lucide-react";
import {
  animate,
  type AnimationPlaybackControlsWithThen,
} from "motion/react";
import type { SidebarArticle } from "@/db/articles";
import {
  ListItemTitle,
  ListItemTitleSelected,
  Meta,
  UiLabelSmall,
} from "@/components/ui/typography";
import {
  attachHapticTrigger,
  hapticConfirm,
  hapticHold,
  hapticImpact,
  hapticTick,
} from "@/lib/haptics";
import { articlePath } from "@/lib/routes";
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
import {
  claimOpenSwipeRow,
  closeAnyOpenSwipeRow,
  releaseOpenSwipeRow,
} from "@/lib/swipeRowRegistry";
import { cn } from "@/lib/utils";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** Brief confirmation beat when tapping Read/Save before gliding shut. */
const CONFIRM_BEAT_MS = 380;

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
  isContextOpen?: boolean;
  onPrefetchIntent: (href: string, thumbnailUrl?: string | null) => void;
  onSelectArticle?: (article: SidebarArticle) => void;
  onOfflineUnavailableSelect?: (article: SidebarArticle) => void;
  onToggleRead: (id: number) => void;
  onToggleSaved: (id: number) => void;
}

function SidebarSwipeRowInner({
  article,
  isSelected,
  isRead,
  isSaved,
  isOfflineUnavailable,
  isContextOpen = false,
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

  const setLeftCueRef = useCallback((node: HTMLButtonElement | null) => {
    leftCueRef.current = node;
    return attachHapticTrigger(node);
  }, []);

  const setRightCueRef = useCallback((node: HTMLButtonElement | null) => {
    rightCueRef.current = node;
    return attachHapticTrigger(node);
  }, []);

  const rowWidthRef = useRef(360);
  const currentDragXRef = useRef(0);
  const openSideRef = useRef<SwipeRowOpenSide>("closed");
  const activeAnimRef = useRef<AnimationPlaybackControlsWithThen | null>(null);
  const leftCueAnimRef = useRef<AnimationPlaybackControlsWithThen | null>(null);
  const rightCueAnimRef = useRef<AnimationPlaybackControlsWithThen | null>(
    null
  );
  const cueXRef = useRef({ left: 0, right: 0 });
  const edgeSnappedRef = useRef({ left: false, right: false });
  const activeTraySideRef = useRef<"none" | "left" | "right">("none");
  const confirmTimerRef = useRef<number | undefined>(undefined);

  const [openSide, setOpenSide] = useState<SwipeRowOpenSide>("closed");
  const [confirmed, setConfirmed] = useState<ConfirmedAction | null>(null);

  const callbacksRef = useRef({ onToggleRead, onToggleSaved });
  useEffect(() => {
    callbacksRef.current = { onToggleRead, onToggleSaved };
  }, [onToggleRead, onToggleSaved]);

  const statusRef = useRef({ isRead, isSaved });
  useEffect(() => {
    statusRef.current = { isRead, isSaved };
  }, [isRead, isSaved]);

  const articleId = article.id;

  const clearConfirmTimer = useCallback(() => {
    if (confirmTimerRef.current !== undefined) {
      window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = undefined;
    }
  }, []);

  const stopAllAnimations = useCallback(() => {
    if (activeAnimRef.current) {
      activeAnimRef.current.stop();
      activeAnimRef.current = null;
    }
    if (leftCueAnimRef.current) {
      leftCueAnimRef.current.stop();
      leftCueAnimRef.current = null;
    }
    if (rightCueAnimRef.current) {
      rightCueAnimRef.current.stop();
      rightCueAnimRef.current = null;
    }
  }, []);

  const resetEdgeCues = useCallback(() => {
    edgeSnappedRef.current.left = false;
    edgeSnappedRef.current.right = false;
    cueXRef.current.left = 0;
    cueXRef.current.right = 0;
    if (leftCueAnimRef.current) {
      leftCueAnimRef.current.stop();
      leftCueAnimRef.current = null;
    }
    if (rightCueAnimRef.current) {
      rightCueAnimRef.current.stop();
      rightCueAnimRef.current = null;
    }
    if (leftCueRef.current) leftCueRef.current.style.transform = "";
    if (rightCueRef.current) rightCueRef.current.style.transform = "";
    if (leftTrayRef.current) leftTrayRef.current.dataset.fullArmed = "false";
    if (rightTrayRef.current) rightTrayRef.current.dataset.fullArmed = "false";
  }, []);

  // Pure composite-only frame painter: touches only transform and opacity on
  // the active row (zero React renders, zero inherited CSS variables, zero
  // per-frame dataset writes).
  const paintRow = useCallback((offsetX: number) => {
    currentDragXRef.current = offsetX;
    const fg = foregroundRef.current;
    const leftTray = leftTrayRef.current;
    const rightTray = rightTrayRef.current;
    const leftContent = leftContentRef.current;
    const rightContent = rightContentRef.current;

    if (Math.abs(offsetX) < 0.25) {
      currentDragXRef.current = 0;
      if (fg) fg.style.transform = "";
      if (leftTray && activeTraySideRef.current !== "none") {
        leftTray.style.opacity = "0";
      }
      if (rightTray && activeTraySideRef.current !== "none") {
        rightTray.style.opacity = "0";
      }
      if (leftContent) {
        leftContent.style.opacity = "0";
        leftContent.style.transform = "scale(0.78)";
      }
      if (rightContent) {
        rightContent.style.opacity = "0";
        rightContent.style.transform = "scale(0.78)";
      }
      activeTraySideRef.current = "none";
      return;
    }

    if (fg) {
      fg.style.transform = `translate3d(${offsetX.toFixed(2)}px, 0, 0)`;
    }

    const reveal = computeRowRevealProgress(offsetX);
    const trayOpacity = Math.min(1, Math.abs(offsetX) / 44);
    const contentOpacity = Math.min(1, reveal * 1.3);
    const contentScale = 0.78 + reveal * 0.22;

    if (offsetX > 0) {
      if (activeTraySideRef.current === "right" && rightTray) {
        rightTray.style.opacity = "0";
      }
      activeTraySideRef.current = "left";
      if (leftTray) {
        leftTray.style.opacity = trayOpacity.toFixed(3);
      }
      if (leftContent) {
        leftContent.style.opacity = contentOpacity.toFixed(3);
        leftContent.style.transform = `scale(${contentScale.toFixed(3)})`;
      }
    } else {
      if (activeTraySideRef.current === "left" && leftTray) {
        leftTray.style.opacity = "0";
      }
      activeTraySideRef.current = "right";
      if (rightTray) {
        rightTray.style.opacity = trayOpacity.toFixed(3);
      }
      if (rightContent) {
        rightContent.style.opacity = contentOpacity.toFixed(3);
        rightContent.style.transform = `scale(${contentScale.toFixed(3)})`;
      }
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
          : "closed",
      options?: {
        visualDuration?: number;
        bounce?: number;
        onSettled?: () => void;
      }
    ) => {
      if (activeAnimRef.current) {
        activeAnimRef.current.stop();
        activeAnimRef.current = null;
      }

      const prevSide = openSideRef.current;
      openSideRef.current = nextSide;
      if (prevSide !== nextSide) {
        setOpenSide(nextSide);
      }

      if (nextSide === "closed") {
        releaseOpenSwipeRow(articleId);
        resetEdgeCues();
      } else {
        claimOpenSwipeRow(articleId, () => {
          clearConfirmTimer();
          if (activeAnimRef.current) {
            activeAnimRef.current.stop();
            activeAnimRef.current = null;
          }
          openSideRef.current = "closed";
          setOpenSide("closed");
          resetEdgeCues();
          if (
            prefersReducedMotion() ||
            Math.abs(currentDragXRef.current) < 0.5
          ) {
            paintRow(0);
            if (foregroundRef.current) {
              foregroundRef.current.style.willChange = "";
            }
            setConfirmed(null);
            return;
          }
          activeAnimRef.current = animate(currentDragXRef.current, 0, {
            type: "spring",
            visualDuration: 0.28,
            bounce: 0,
            restDelta: 0.5,
            restSpeed: 5,
            onUpdate: paintRow,
            onComplete: () => {
              activeAnimRef.current = null;
              paintRow(0);
              if (foregroundRef.current) {
                foregroundRef.current.style.willChange = "";
              }
              setConfirmed(null);
            },
          });
        });
      }

      const startValue = currentDragXRef.current;
      if (prefersReducedMotion() || Math.abs(startValue - target) < 0.5) {
        paintRow(target);
        if (foregroundRef.current && target === 0) {
          foregroundRef.current.style.willChange = "";
        }
        options?.onSettled?.();
        return;
      }

      if (foregroundRef.current) {
        foregroundRef.current.style.willChange = "transform";
      }

      activeAnimRef.current = animate(startValue, target, {
        type: "spring",
        visualDuration: options?.visualDuration ?? (target === 0 ? 0.28 : 0.27),
        bounce: options?.bounce ?? (target === 0 ? 0 : 0.12),
        velocity,
        restDelta: 0.5,
        restSpeed: 5,
        onUpdate: paintRow,
        onComplete: () => {
          activeAnimRef.current = null;
          paintRow(target);
          if (foregroundRef.current && target === 0) {
            foregroundRef.current.style.willChange = "";
          }
          options?.onSettled?.();
        },
      });
    },
    [articleId, clearConfirmTimer, paintRow, resetEdgeCues]
  );

  const buildConfirmation = useCallback((action: SwipeRowAction) => {
    const { isRead: read, isSaved: saved } = statusRef.current;
    if (action === "read") {
      return { action, label: read ? "Unread" : "Read" };
    }
    return { action, label: saved ? "Unsaved" : "Saved" };
  }, []);

  const closeAfterConfirmation = useCallback(
    (velocity = 0, delayMs = 0) => {
      clearConfirmTimer();
      const close = () => {
        confirmTimerRef.current = undefined;
        springToOffset(0, velocity, "closed", {
          visualDuration: 0.34,
          bounce: 0,
          onSettled: () => setConfirmed(null),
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

  useEffect(() => {
    return () => {
      clearConfirmTimer();
      releaseOpenSwipeRow(articleId);
      stopAllAnimations();
    };
  }, [articleId, clearConfirmTimer, stopAllAnimations]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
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

    const paintCue = (side: "left" | "right", shiftPx: number) => {
      cueXRef.current[side] = shiftPx;
      const cueEl = side === "left" ? leftCueRef.current : rightCueRef.current;
      if (!cueEl) return;
      cueEl.style.transform =
        Math.abs(shiftPx) < 0.25
          ? ""
          : `translate3d(${shiftPx.toFixed(2)}px, 0, 0)`;
    };

    const syncEdgeCue = (
      side: "left" | "right",
      offsetX: number,
      armed: boolean
    ) => {
      const trayEl =
        side === "left" ? leftTrayRef.current : rightTrayRef.current;
      const cueAnimRef = side === "left" ? leftCueAnimRef : rightCueAnimRef;
      const targetShift = armed
        ? side === "left"
          ? offsetX - SWIPE_ROW_HOLD_OFFSET_PX
          : offsetX + SWIPE_ROW_HOLD_OFFSET_PX
        : 0;

      if (armed !== edgeSnappedRef.current[side]) {
        edgeSnappedRef.current[side] = armed;
        if (trayEl) {
          trayEl.dataset.fullArmed = armed ? "true" : "false";
        }
        cueAnimRef.current?.stop();
        cueAnimRef.current = null;
        if (prefersReducedMotion()) {
          paintCue(side, targetShift);
        } else {
          cueAnimRef.current = animate(cueXRef.current[side], targetShift, {
            type: "spring",
            visualDuration: 0.2,
            bounce: armed ? 0.14 : 0,
            restDelta: 0.5,
            restSpeed: 5,
            onUpdate: (v) => paintCue(side, v),
            onComplete: () => {
              cueAnimRef.current = null;
              paintCue(side, targetShift);
            },
          });
        }
      } else if (armed && cueAnimRef.current === null) {
        paintCue(side, targetShift);
      }
    };

    const handleTouchStart = (event: TouchEvent) => {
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

      // Interrupt any running settle spring cleanly at its exact pixel position.
      if (activeAnimRef.current) {
        activeAnimRef.current.stop();
        activeAnimRef.current = null;
      }

      const touch = event.touches[0];
      rowWidthRef.current = container.clientWidth || 360;
      touchId = touch.identifier;
      startX = touch.clientX;
      startY = touch.clientY;
      baseOffsetX = currentDragXRef.current;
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
        if (foregroundRef.current) {
          foregroundRef.current.style.willChange = "transform";
        }
        // Imperatively close any other open row with 0 Sidebar re-renders.
        closeAnyOpenSwipeRow(articleId);
      }

      if (lock !== "horizontal") return;

      event.stopPropagation();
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

      // Track 1:1 with the finger even under Reduced Motion (only release
      // springs snap instantly when prefers-reduced-motion is active).
      paintRow(nextDragX);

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

      syncEdgeCue("left", nextDragX, nextDragX > 0 && fullArmed);
      syncEdgeCue("right", nextDragX, nextDragX < 0 && fullArmed);
    };

    const handleTouchEnd = (event: TouchEvent) => {
      if (touchId === null) return;
      const ended = Array.from(event.changedTouches).find(
        (t) => t.identifier === touchId
      );
      if (!ended) return;

      const wasHorizontal = lock === "horizontal";
      const finalDragX = currentDragXRef.current;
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
        // Fire synchronous release haptic on touchend so iOS PWAs register it cleanly.
        if (priorOpenSide !== outcome.side) {
          if (alreadyTicked) {
            hapticHold();
          } else {
            hapticTick();
          }
        }
        syncEdgeCue("left", outcome.offset, false);
        syncEdgeCue("right", outcome.offset, false);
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
    paintRow,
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
            ref={setLeftCueRef}
            type="button"
            tabIndex={openSide === "left" ? 0 : -1}
            data-swipe-action="read"
            data-confirmed={readConfirmed ? "true" : "false"}
            aria-label={isRead ? "Mark as unread" : "Mark as read"}
            onClick={() => handleActionClick("read")}
            className="group relative flex h-full w-[88px] shrink-0 cursor-pointer items-center justify-center rounded-lg text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              ref={leftContentRef}
              style={{ opacity: 0, transform: "scale(0.78)" }}
              className="flex flex-col items-center gap-1"
            >
              <span className="flex h-4 w-4 items-center justify-center transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-active:scale-90 group-data-[confirmed=true]:scale-[1.2] motion-reduce:transition-none">
                {readShowsCheck ? (
                  <Check
                    className="h-4 w-4 shrink-0"
                    strokeWidth={2.25}
                    aria-hidden="true"
                  />
                ) : (
                  <Circle
                    className="h-4 w-4 shrink-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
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
            ref={setRightCueRef}
            type="button"
            tabIndex={openSide === "right" ? 0 : -1}
            data-swipe-action="save"
            data-confirmed={saveConfirmed ? "true" : "false"}
            aria-label={isSaved ? "Remove saved article" : "Save article offline"}
            onClick={() => handleActionClick("save")}
            className="group relative flex h-full w-[88px] shrink-0 cursor-pointer items-center justify-center rounded-lg text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              ref={rightContentRef}
              style={{ opacity: 0, transform: "scale(0.78)" }}
              className="flex flex-col items-center gap-1"
            >
              <span className="flex h-4 w-4 items-center justify-center transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-active:scale-90 group-data-[confirmed=true]:scale-[1.2] motion-reduce:transition-none">
                <Bookmark
                  className={cn(
                    "h-4 w-4 shrink-0",
                    saveShowsFilled && "fill-current"
                  )}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </span>
              <UiLabelSmall className="text-current">{saveLabel}</UiLabelSmall>
            </span>
          </button>
        </div>

        {/* Sliding foreground row surface */}
        <div
          ref={foregroundRef}
          className="relative z-10 rounded-lg bg-background"
        >
          <Link
            ref={attachHapticTrigger}
            href={href}
            prefetch={false}
            aria-current={isSelected ? "page" : undefined}
            onClickCapture={(event) => {
              if (Date.now() < suppressClickUntilRef.current) {
                event.preventDefault();
                event.stopPropagation();
                return;
              }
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
              if (event.pointerType === "mouse") {
                onPrefetchIntent(href, article.thumbnailUrl);
              }
            }}
            onNavigate={() => onSelectArticle?.(article)}
            className={cn(
              "relative block touch-pan-y select-none [-webkit-touch-callout:none] rounded-lg px-4 py-3 transition-[background-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] [@media(pointer:fine)]:active:scale-[0.985] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground",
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
              {byline ? (
                <span className="truncate min-w-0">{byline}</span>
              ) : null}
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

export const SidebarSwipeRow = memo(SidebarSwipeRowInner);
