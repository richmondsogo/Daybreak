"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import {
  animate,
  type AnimationPlaybackControlsWithThen,
} from "motion/react";
import {
  attachHapticDrag,
  attachHapticTrigger,
  hapticConfirm,
  hapticHold,
  hapticImpact,
  hapticTick,
  type HapticDragHandle,
} from "@/lib/haptics";
import {
  computeSwipeVelocity,
  hasActiveTextSelection,
  type SwipeSample,
} from "@/lib/swipeBack";
import {
  applyRowRubberBand,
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
import {
  paintSwipeRowFrame,
  type SwipeRowPaintState,
} from "./swipe-row-painter";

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
 * Two-stage swipe controller for Daybreak sidebar rows:
 * - Stage 1 (short swipe): reveals a recessed monochrome well and holds at ±88px.
 * - Stage 2 (long swipe): centers Read/Save in the middle of the revealed strip,
 *   lifts the well to crisp tonal charcoal (`bg-muted` + inset hairline), morphs
 *   the icon with a spring pop, and commits on release with a confirmation beat.
 * - Attaches iOS 27 `attachHapticDrag` dynamically while a row is held open so
 *   continuing into a long swipe fires real Taptic ticks on threshold + completion
 *   without ever blocking native vertical scrolling on closed rows.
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
  const rowDragHandleRef = useRef<HapticDragHandle | null>(null);
  const paintStateRef = useRef<SwipeRowPaintState>({
    activeTraySide: "none",
    displaced: false,
  });
  const confirmTimerRef = useRef<number | undefined>(undefined);
  const suppressClickUntilRef = useRef(0);

  const [openSide, setOpenSide] = useState<SwipeRowOpenSide>("closed");
  const [fullArmedSide, setFullArmedSide] = useState<"left" | "right" | null>(
    null
  );
  const [confirmed, setConfirmed] = useState<ConfirmedSwipeAction | null>(null);
  const traysMountedRef = useRef(false);
  const [traysMounted, setTraysMounted] = useState(false);

  const callbacksRef = useRef({ onToggleRead, onToggleSaved });
  useEffect(() => {
    callbacksRef.current = { onToggleRead, onToggleSaved };
  }, [onToggleRead, onToggleSaved]);

  const statusRef = useRef({ isRead, isSaved });
  useEffect(() => {
    statusRef.current = { isRead, isSaved };
  }, [isRead, isSaved]);

  // Dynamically attach iOS drag haptics ONLY while this row is held open so
  // vertical feed scrolling on closed rows stays 100% native ProMotion.
  useEffect(() => {
    if (openSide === "closed") {
      rowDragHandleRef.current?.destroy();
      rowDragHandleRef.current = null;
      return;
    }
    const fg = foregroundRef.current;
    if (!fg) return;
    const handle = attachHapticDrag(fg);
    rowDragHandleRef.current = handle;
    return () => {
      handle.destroy();
      rowDragHandleRef.current = null;
    };
  }, [openSide]);

  const clearConfirmTimer = useCallback(() => {
    if (confirmTimerRef.current !== undefined) {
      window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = undefined;
    }
  }, []);

  const setFullArmed = useCallback((next: "left" | "right" | null) => {
    if (fullArmedSideRef.current === next) return;
    fullArmedSideRef.current = next;
    setFullArmedSide(next);
  }, []);

  const paintRow = useCallback((offsetX: number) => {
    currentDragXRef.current = paintSwipeRowFrame(
      offsetX,
      {
        foreground: foregroundRef.current,
        leftTray: leftTrayRef.current,
        rightTray: rightTrayRef.current,
        leftCue: leftCueRef.current,
        rightCue: rightCueRef.current,
        leftContent: leftContentRef.current,
        rightContent: rightContentRef.current,
      },
      paintStateRef.current
    );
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
        keepArmedVisual?: boolean;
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
        if (!options?.keepArmedVisual) {
          setFullArmed(null);
        }
      } else {
        claimOpenSwipeRow(articleId, () => {
          clearConfirmTimer();
          openSideRef.current = "closed";
          setOpenSide("closed");
          setFullArmed(null);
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
    [articleId, clearConfirmTimer, runRowSpring, setFullArmed]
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
      activeAnimRef.current?.stop();
      activeAnimRef.current = null;
      rowDragHandleRef.current?.destroy();
      rowDragHandleRef.current = null;
    };
  }, [articleId, clearConfirmTimer]);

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
        if (!traysMountedRef.current) {
          traysMountedRef.current = true;
          flushSync(() => {
            setTraysMounted(true);
          });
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
        rowDragHandleRef.current?.setArmed(fullArmed);
        if (fullArmed) {
          rowDragHandleRef.current?.trigger();
          hapticConfirm();
        } else {
          rowDragHandleRef.current?.trigger();
          hapticTick();
        }
      }
      wasHoldArmed = holdArmed;
      wasFullArmed = fullArmed;

      setFullArmed(
        !fullArmed ? null : nextDragX > 0 ? "left" : "right"
      );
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
        if (priorOpenSide !== "closed") {
          suppressClickUntilRef.current = Date.now() + 400;
          clearConfirmTimer();
          springToOffset(0, 0, "closed");
        }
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
        rowDragHandleRef.current?.complete();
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
        springToOffset(
          side === "left" ? SWIPE_ROW_HOLD_OFFSET_PX : -SWIPE_ROW_HOLD_OFFSET_PX,
          velocity * 0.15,
          side,
          { visualDuration: 0.18, bounce: 0, keepArmedVisual: true }
        );
        scheduleCloseAfterBeat(FULL_SWIPE_CONFIRM_BEAT_MS, 0);
        return;
      }

      rowDragHandleRef.current?.setArmed(false);

      if (outcome.type === "hold") {
        if (priorOpenSide !== outcome.side) {
          if (alreadyTicked) hapticHold();
          else hapticTick();
        }
        setFullArmed(null);
        springToOffset(outcome.offset, velocity, outcome.side);
        return;
      }

      springToOffset(0, velocity, "closed");
    };

    const handleTouchCancel = () => {
      rowDragHandleRef.current?.setArmed(false);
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
    traysMounted,
    triggerAction,
    handleLinkClickCapture,
  };
}
