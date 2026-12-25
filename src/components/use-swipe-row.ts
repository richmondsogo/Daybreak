"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import {
  animate,
  type AnimationPlaybackControlsWithThen,
} from "motion/react";
import {
  attachHapticTrigger,
  hapticConfirm,
  hapticHold,
  hapticImpact,
  hapticTick,
} from "@/lib/haptics";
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
  resolveRowFullSwipeArmed,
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

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const TAP_CONFIRM_BEAT_MS = 320;
const FULL_SWIPE_CONFIRM_BEAT_MS = 220;

export interface ConfirmedSwipeAction {
  action: SwipeRowAction;
  label: string;
}

export interface UseSwipeRowOptions {
  articleId: number;
  isRead: boolean;
  isSaved: boolean;
  onToggleRead: (id: number) => void;
  onToggleSaved: (id: number) => void;
}

function prefersReducedMotion(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

/**
 * Self-contained two-stage swipe controller for Daybreak sidebar rows:
 * - Stage 1 (short swipe): reveals a quiet recessed well and holds at ±88px.
 * - Stage 2 (long swipe past threshold): snaps the well to inverted high-contrast
 *   ink (`bg-foreground text-background`), elastically pulls the action cue to
 *   the row's inner edge, and commits on release with a crisp confirmation beat.
 */
export function useSwipeRow({
  articleId,
  isRead,
  isSaved,
  onToggleRead,
  onToggleSaved,
}: UseSwipeRowOptions) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const foregroundRef = useRef<HTMLDivElement | null>(null);
  const leftTrayRef = useRef<HTMLDivElement | null>(null);
  const rightTrayRef = useRef<HTMLDivElement | null>(null);
  const leftCueRef = useRef<HTMLButtonElement | null>(null);
  const rightCueRef = useRef<HTMLButtonElement | null>(null);
  const leftContentRef = useRef<HTMLSpanElement | null>(null);
  const rightContentRef = useRef<HTMLSpanElement | null>(null);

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
  const fullArmedSideRef = useRef<"left" | "right" | null>(null);
  const activeAnimRef = useRef<AnimationPlaybackControlsWithThen | null>(null);
  const cueAnimsRef = useRef<{
    left: AnimationPlaybackControlsWithThen | null;
    right: AnimationPlaybackControlsWithThen | null;
  }>({ left: null, right: null });
  const cueXRef = useRef({ left: 0, right: 0 });
  const edgeSnappedRef = useRef({ left: false, right: false });
  const activeTraySideRef = useRef<"none" | "left" | "right">("none");
  const displacedRef = useRef(false);
  const confirmTimerRef = useRef<number | undefined>(undefined);
  const suppressClickUntilRef = useRef(0);

  const [openSide, setOpenSide] = useState<SwipeRowOpenSide>("closed");
  const [fullArmedSide, setFullArmedSide] = useState<"left" | "right" | null>(
    null
  );
  const [confirmed, setConfirmed] = useState<ConfirmedSwipeAction | null>(null);

  const callbacksRef = useRef({ onToggleRead, onToggleSaved });
  useEffect(() => {
    callbacksRef.current = { onToggleRead, onToggleSaved };
  }, [onToggleRead, onToggleSaved]);

  const statusRef = useRef({ isRead, isSaved });
  useEffect(() => {
    statusRef.current = { isRead, isSaved };
  }, [isRead, isSaved]);

  const clearConfirmTimer = useCallback(() => {
    if (confirmTimerRef.current !== undefined) {
      window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = undefined;
    }
  }, []);

  const stopAllAnimations = useCallback(() => {
    activeAnimRef.current?.stop();
    activeAnimRef.current = null;
    cueAnimsRef.current.left?.stop();
    cueAnimsRef.current.left = null;
    cueAnimsRef.current.right?.stop();
    cueAnimsRef.current.right = null;
  }, []);

  const setFullArmed = useCallback((next: "left" | "right" | null) => {
    if (fullArmedSideRef.current === next) return;
    fullArmedSideRef.current = next;
    setFullArmedSide(next);
  }, []);

  const resetEdgeCues = useCallback(() => {
    edgeSnappedRef.current = { left: false, right: false };
    cueXRef.current = { left: 0, right: 0 };
    cueAnimsRef.current.left?.stop();
    cueAnimsRef.current.left = null;
    cueAnimsRef.current.right?.stop();
    cueAnimsRef.current.right = null;
    if (leftCueRef.current) leftCueRef.current.style.transform = "";
    if (rightCueRef.current) rightCueRef.current.style.transform = "";
    setFullArmed(null);
  }, [setFullArmed]);

  const paintRow = useCallback((offsetX: number) => {
    currentDragXRef.current = offsetX;
    const fg = foregroundRef.current;
    const leftTray = leftTrayRef.current;
    const rightTray = rightTrayRef.current;
    const leftContent = leftContentRef.current;
    const rightContent = rightContentRef.current;

    const isDisplaced = Math.abs(offsetX) >= 0.25;
    if (displacedRef.current !== isDisplaced) {
      displacedRef.current = isDisplaced;
      if (fg) fg.dataset.displaced = isDisplaced ? "true" : "false";
    }

    if (!isDisplaced) {
      currentDragXRef.current = 0;
      if (fg) fg.style.transform = "";
      if (activeTraySideRef.current !== "none") {
        if (leftTray) leftTray.style.opacity = "0";
        if (rightTray) rightTray.style.opacity = "0";
        activeTraySideRef.current = "none";
      }
      if (leftContent) {
        leftContent.style.opacity = "0";
        leftContent.style.transform = "scale(0.86)";
      }
      if (rightContent) {
        rightContent.style.opacity = "0";
        rightContent.style.transform = "scale(0.86)";
      }
      return;
    }

    if (fg) fg.style.transform = `translate3d(${offsetX.toFixed(2)}px, 0, 0)`;

    const reveal = computeRowRevealProgress(offsetX);
    const trayOpacity = Math.min(1, Math.abs(offsetX) / 36).toFixed(3);
    const contentOpacity = Math.min(1, reveal * 1.25).toFixed(3);
    const contentScale = `scale(${(0.86 + reveal * 0.14).toFixed(3)})`;
    const side: "left" | "right" = offsetX > 0 ? "left" : "right";
    const activeTray = side === "left" ? leftTray : rightTray;
    const otherTray = side === "left" ? rightTray : leftTray;
    const activeContent = side === "left" ? leftContent : rightContent;

    if (activeTraySideRef.current !== side && otherTray) {
      otherTray.style.opacity = "0";
    }
    activeTraySideRef.current = side;
    if (activeTray) activeTray.style.opacity = trayOpacity;
    if (activeContent) {
      activeContent.style.opacity = contentOpacity;
      activeContent.style.transform = contentScale;
    }
  }, []);

  const runRowSpring = useCallback(
    (
      target: number,
      velocity: number,
      visualDuration: number,
      bounce: number,
      onSettled?: () => void
    ) => {
      activeAnimRef.current?.stop();
      activeAnimRef.current = null;
      const startValue = currentDragXRef.current;

      if (prefersReducedMotion() || Math.abs(startValue - target) < 0.5) {
        paintRow(target);
        if (foregroundRef.current && target === 0) {
          foregroundRef.current.style.willChange = "";
        }
        onSettled?.();
        return;
      }

      if (foregroundRef.current) {
        foregroundRef.current.style.willChange = "transform";
      }

      activeAnimRef.current = animate(startValue, target, {
        type: "spring",
        visualDuration,
        bounce,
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
          onSettled?.();
        },
      });
    },
    [paintRow]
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
      options?: {
        visualDuration?: number;
        bounce?: number;
        keepEdgeCue?: boolean;
        onSettled?: () => void;
      }
    ) => {
      const prevSide = openSideRef.current;
      openSideRef.current = nextSide;
      if (prevSide !== nextSide) {
        setOpenSide(nextSide);
      }

      if (nextSide === "closed") {
        releaseOpenSwipeRow(articleId);
        if (!options?.keepEdgeCue) {
          resetEdgeCues();
        }
      } else {
        claimOpenSwipeRow(articleId, () => {
          clearConfirmTimer();
          openSideRef.current = "closed";
          setOpenSide("closed");
          resetEdgeCues();
          runRowSpring(0, 0, 0.26, 0, () => setConfirmed(null));
        });
      }

      runRowSpring(
        target,
        velocity,
        options?.visualDuration ?? (target === 0 ? 0.28 : 0.26),
        options?.bounce ?? (target === 0 ? 0 : 0.08),
        options?.onSettled
      );
    },
    [articleId, clearConfirmTimer, resetEdgeCues, runRowSpring]
  );

  const buildConfirmation = useCallback(
    (action: SwipeRowAction): ConfirmedSwipeAction => {
      const { isRead: read, isSaved: saved } = statusRef.current;
      return action === "read"
        ? { action, label: read ? "Unread" : "Read" }
        : { action, label: saved ? "Unsaved" : "Saved" };
    },
    []
  );

  const scheduleCloseAfterBeat = useCallback(
    (delayMs: number, velocity = 0) => {
      clearConfirmTimer();
      const close = () => {
        confirmTimerRef.current = undefined;
        springToOffset(0, velocity, "closed", {
          visualDuration: 0.3,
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
    if (!container) return;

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
      const targetShift = armed
        ? side === "left"
          ? offsetX - SWIPE_ROW_HOLD_OFFSET_PX
          : offsetX + SWIPE_ROW_HOLD_OFFSET_PX
        : 0;

      if (armed !== edgeSnappedRef.current[side]) {
        edgeSnappedRef.current[side] = armed;
        cueAnimsRef.current[side]?.stop();
        cueAnimsRef.current[side] = null;
        if (prefersReducedMotion()) {
          paintCue(side, targetShift);
        } else {
          cueAnimsRef.current[side] = animate(cueXRef.current[side], targetShift, {
            type: "spring",
            visualDuration: 0.2,
            bounce: armed ? 0.22 : 0,
            restDelta: 0.5,
            restSpeed: 5,
            onUpdate: (v) => paintCue(side, v),
            onComplete: () => {
              cueAnimsRef.current[side] = null;
              paintCue(side, targetShift);
            },
          });
        }
      } else if (armed && cueAnimsRef.current[side] === null) {
        paintCue(side, targetShift);
      }
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (
        (event.target instanceof Element &&
          event.target.closest("button[data-swipe-action]")) ||
        hasActiveTextSelection()
      ) {
        return;
      }
      if (event.touches.length !== 1) {
        resetGestureState();
        return;
      }

      activeAnimRef.current?.stop();
      activeAnimRef.current = null;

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
        if (lock === "horizontal") springToOffset(0, 0, "closed");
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
        if (nextLock === "pending") return;
        lock = nextLock;
        if (lock === "vertical") {
          resetGestureState();
          return;
        }
        lockOffsetX = dx;
        clearConfirmTimer();
        setConfirmed(null);
        if (foregroundRef.current) {
          foregroundRef.current.style.willChange = "transform";
        }
        closeAnyOpenSwipeRow(articleId);
      }

      if (lock !== "horizontal") return;

      event.stopPropagation();
      if (event.cancelable) event.preventDefault();

      samples.push({ x: touch.clientX, t: performance.now() });
      if (samples.length > 8) samples.shift();

      const rowWidth = rowWidthRef.current;
      const nextDragX = applyRowRubberBand(
        baseOffsetX + (dx - lockOffsetX),
        rowWidth
      );
      paintRow(nextDragX);

      const holdArmed = isRowHoldArmed(nextDragX);
      const fullArmed = resolveRowFullSwipeArmed(
        nextDragX,
        wasFullArmed,
        rowWidth
      );

      if (holdArmed && !wasHoldArmed) {
        hapticTick();
        tickedHoldThisGesture = true;
      }
      if (fullArmed !== wasFullArmed) {
        if (fullArmed) hapticConfirm();
        else hapticTick();
      }
      wasHoldArmed = holdArmed;
      wasFullArmed = fullArmed;

      const nextArmedSide: "left" | "right" | null = !fullArmed
        ? null
        : nextDragX > 0
          ? "left"
          : "right";
      setFullArmed(nextArmedSide);
      syncEdgeCue("left", nextDragX, nextArmedSide === "left");
      syncEdgeCue("right", nextDragX, nextArmedSide === "right");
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
      if (!wasHorizontal) return;

      suppressClickUntilRef.current = Date.now() + 400;

      const outcome = resolveRowSwipeRelease({
        dragX: finalDragX,
        velocityPxPerSec: velocity,
        startedOpenSide: priorOpenSide,
        rowWidth: rowWidthRef.current,
      });

      if (outcome.type === "commit") {
        hapticImpact();
        const side: "left" | "right" =
          outcome.action === "read" ? "left" : "right";
        setFullArmed(side);
        setConfirmed(buildConfirmation(outcome.action));
        if (outcome.action === "read") {
          callbacksRef.current.onToggleRead(articleId);
        } else {
          callbacksRef.current.onToggleSaved(articleId);
        }
        syncEdgeCue("left", 0, false);
        syncEdgeCue("right", 0, false);
        springToOffset(
          side === "left" ? SWIPE_ROW_HOLD_OFFSET_PX : -SWIPE_ROW_HOLD_OFFSET_PX,
          velocity * 0.15,
          side,
          { visualDuration: 0.18, bounce: 0, keepEdgeCue: true }
        );
        scheduleCloseAfterBeat(FULL_SWIPE_CONFIRM_BEAT_MS, 0);
        return;
      }

      if (outcome.type === "hold") {
        if (priorOpenSide !== outcome.side) {
          if (alreadyTicked) hapticHold();
          else hapticTick();
        }
        setFullArmed(null);
        syncEdgeCue("left", outcome.offset, false);
        syncEdgeCue("right", outcome.offset, false);
        springToOffset(outcome.offset, velocity, outcome.side);
        return;
      }

      springToOffset(0, velocity, "closed");
    };

    const handleTouchCancel = () => {
      if (lock === "horizontal") springToOffset(0, 0, "closed");
      resetGestureState();
    };

    container.addEventListener("touchstart", handleTouchStart, { passive: true });
    container.addEventListener("touchmove", handleTouchMove, { passive: false });
    container.addEventListener("touchend", handleTouchEnd, { passive: true });
    container.addEventListener("touchcancel", handleTouchCancel, { passive: true });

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
    paintRow,
    scheduleCloseAfterBeat,
    setFullArmed,
    springToOffset,
  ]);

  const triggerAction = useCallback(
    (action: SwipeRowAction) => {
      if (confirmed) return;
      hapticConfirm();
      setConfirmed(buildConfirmation(action));
      if (action === "read") onToggleRead(articleId);
      else onToggleSaved(articleId);
      scheduleCloseAfterBeat(TAP_CONFIRM_BEAT_MS);
    },
    [
      articleId,
      buildConfirmation,
      confirmed,
      onToggleRead,
      onToggleSaved,
      scheduleCloseAfterBeat,
    ]
  );

  const handleLinkClickCapture = useCallback(
    (event: MouseEvent<HTMLAnchorElement>): boolean => {
      if (Date.now() < suppressClickUntilRef.current) {
        event.preventDefault();
        event.stopPropagation();
        return true;
      }
      if (openSideRef.current !== "closed") {
        event.preventDefault();
        event.stopPropagation();
        clearConfirmTimer();
        springToOffset(0, 0, "closed");
        return true;
      }
      return false;
    },
    [clearConfirmTimer, springToOffset]
  );

  return {
    containerRef,
    foregroundRef,
    leftTrayRef,
    rightTrayRef,
    setLeftCueRef,
    setRightCueRef,
    leftContentRef,
    rightContentRef,
    openSide,
    fullArmedSide,
    confirmed,
    triggerAction,
    handleLinkClickCapture,
  };
}
