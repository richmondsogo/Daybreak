"use client";

import { useEffect, useRef, type RefObject } from "react";
import { hapticConfirm, hapticTick } from "@/lib/haptics";
import { animateSpring, type SpringAnimationHandle } from "@/lib/spring";
import {
  computeSwipeVelocity,
  detectSwipeDirection,
  hasActiveTextSelection,
  isInsideHorizontalScrollable,
  isInteractiveInputTarget,
  shouldCommitSwipeBack,
  SWIPE_COMMIT_DISTANCE_RATIO,
  type SwipeDirectionLock,
  type SwipeSample,
} from "@/lib/swipeBack";

const MOBILE_MEDIA_QUERY = "(max-width: 767px)";
const REDUCED_MOTION_MEDIA_QUERY = "(prefers-reduced-motion: reduce)";
const UNDERLAY_PARALLAX_PERCENT = 22;
const MAX_UNDERLAY_SCRIM_OPACITY = 0.26;

export interface UseSwipeBackOptions {
  targetRef: RefObject<HTMLElement | null>;
  underlayRef?: RefObject<HTMLElement | null>;
  scrimRef?: RefObject<HTMLElement | null>;
  enabled: boolean;
  onSwipeStart?: () => void;
  onSwipeEnd?: () => void;
  onNavigateBack: () => void;
}

function isMobileViewport(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof window.matchMedia === "function") {
    return window.matchMedia(MOBILE_MEDIA_QUERY).matches;
  }
  return window.innerWidth < 768;
}

function prefersReducedMotion(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_MEDIA_QUERY).matches;
}

export function useSwipeBack({
  targetRef,
  underlayRef,
  scrimRef,
  enabled,
  onSwipeStart,
  onSwipeEnd,
  onNavigateBack,
}: UseSwipeBackOptions): void {
  const callbacksRef = useRef({ onSwipeStart, onSwipeEnd, onNavigateBack });
  useEffect(() => {
    callbacksRef.current = { onSwipeStart, onSwipeEnd, onNavigateBack };
  }, [onSwipeStart, onSwipeEnd, onNavigateBack]);

  useEffect(() => {
    const el = targetRef.current;
    if (!enabled || !el) {
      // Safe to clear parked styles once the article pane is actually hidden.
      if (el) {
        el.style.transform = "";
        el.style.opacity = "";
        el.style.visibility = "";
        el.style.willChange = "";
      }
      if (underlayRef?.current) {
        underlayRef.current.style.transform = "";
        underlayRef.current.style.willChange = "";
      }
      if (scrimRef?.current) {
        scrimRef.current.style.opacity = "";
      }
      return;
    }

    // Ensure freshly mounted/shown article pane is clean and visible.
    el.style.visibility = "";
    el.style.transform = "";
    el.style.opacity = "";

    let touchId: number | null = null;
    let startX = 0;
    let startY = 0;
    let baseOffsetX = 0;
    let lockOffsetX = 0;
    let currentDragX = 0;
    let cachedViewportWidth = 375;
    let lock: SwipeDirectionLock = "pending";
    let samples: SwipeSample[] = [];
    let isCommitting = false;
    let wasArmed = false;
    let activeSpring: SpringAnimationHandle | null = null;

    const measureViewportWidth = () =>
      Math.max(window.innerWidth || el.clientWidth || 375, 1);

    const clearStyles = () => {
      el.style.transform = "";
      el.style.opacity = "";
      el.style.visibility = "";
      el.style.willChange = "";
      if (underlayRef?.current) {
        underlayRef.current.style.transform = "";
        underlayRef.current.style.willChange = "";
      }
      if (scrimRef?.current) {
        scrimRef.current.style.opacity = "";
      }
    };

    const parkOffscreenForExit = () => {
      // Keep the article pane parked offscreen & hidden until React finishes
      // switching showArticlePane -> false so it never snaps back or flashes a skeleton.
      el.style.transform = "translate3d(100%, 0, 0)";
      el.style.visibility = "hidden";
      el.style.willChange = "";
      if (underlayRef?.current) {
        underlayRef.current.style.transform = "";
        underlayRef.current.style.willChange = "";
      }
      if (scrimRef?.current) {
        scrimRef.current.style.opacity = "0";
      }
    };

    const paintFrame = (dragX: number) => {
      currentDragX = dragX;
      const width = cachedViewportWidth;
      const progress = Math.max(0, Math.min(1, dragX / width));
      const reducedMotion = prefersReducedMotion();

      if (reducedMotion) {
        el.style.transform = "";
        el.style.opacity = String(1 - progress * 0.35);
      } else {
        el.style.transform =
          dragX > 0 ? `translate3d(${dragX}px, 0, 0)` : "";
        el.style.opacity = "";
      }

      if (underlayRef?.current && !reducedMotion) {
        const shiftPct = -UNDERLAY_PARALLAX_PERCENT * (1 - progress);
        underlayRef.current.style.transform = `translate3d(${shiftPct}%, 0, 0)`;
      }
      if (scrimRef?.current) {
        scrimRef.current.style.opacity = String(
          MAX_UNDERLAY_SCRIM_OPACITY * (1 - progress)
        );
      }
    };

    const cancelSpring = () => {
      if (activeSpring) {
        const state = activeSpring.stop();
        activeSpring = null;
        currentDragX = Math.max(0, state.value);
      }
      isCommitting = false;
    };

    const resetGestureState = () => {
      touchId = null;
      startX = 0;
      startY = 0;
      baseOffsetX = 0;
      lockOffsetX = 0;
      lock = "pending";
      samples = [];
      wasArmed = false;
    };

    const snapBack = (velocity = 0) => {
      cancelSpring();
      if (prefersReducedMotion() || currentDragX <= 0.5) {
        currentDragX = 0;
        clearStyles();
        callbacksRef.current.onSwipeEnd?.();
        return;
      }

      activeSpring = animateSpring({
        from: currentDragX,
        to: 0,
        velocity,
        config: { dampingRatio: 0.94, response: 0.28 },
        onUpdate: paintFrame,
        onComplete: () => {
          activeSpring = null;
          currentDragX = 0;
          clearStyles();
          callbacksRef.current.onSwipeEnd?.();
        },
      });
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (!isMobileViewport()) {
        return;
      }
      if (event.touches.length !== 1) {
        if (lock === "horizontal") {
          snapBack();
        }
        resetGestureState();
        return;
      }

      if (
        isInteractiveInputTarget(event.target) ||
        isInsideHorizontalScrollable(event.target, el) ||
        hasActiveTextSelection()
      ) {
        return;
      }

      const wasRunning = activeSpring !== null || isCommitting;
      if (wasRunning) {
        cancelSpring();
      }

      const touch = event.touches[0];
      cachedViewportWidth = measureViewportWidth();
      touchId = touch.identifier;
      startX = touch.clientX;
      startY = touch.clientY;
      baseOffsetX = Math.max(0, currentDragX);
      lockOffsetX = 0;
      lock = baseOffsetX > 0 ? "horizontal" : "pending";
      wasArmed = baseOffsetX >= cachedViewportWidth * SWIPE_COMMIT_DISTANCE_RATIO;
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
        const nextLock = detectSwipeDirection(dx, dy);
        if (nextLock === "pending") {
          return;
        }
        lock = nextLock;
        if (lock === "vertical") {
          resetGestureState();
          return;
        }
        lockOffsetX = dx;
        el.style.willChange = "transform";
        if (underlayRef?.current) {
          underlayRef.current.style.willChange = "transform";
        }
        callbacksRef.current.onSwipeStart?.();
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

      const nextDragX = Math.max(
        0,
        Math.min(cachedViewportWidth, baseOffsetX + (dx - lockOffsetX))
      );
      const armed =
        nextDragX >= cachedViewportWidth * SWIPE_COMMIT_DISTANCE_RATIO;
      if (armed !== wasArmed) {
        hapticTick();
      }
      wasArmed = armed;
      paintFrame(nextDragX);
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

      const width = cachedViewportWidth;
      const shouldCommit = shouldCommitSwipeBack({
        dragX: finalDragX,
        velocityPxPerSec: velocity,
        viewportWidth: width,
      });

      if (!shouldCommit) {
        snapBack(velocity);
        return;
      }

      hapticConfirm();

      if (prefersReducedMotion()) {
        currentDragX = 0;
        parkOffscreenForExit();
        callbacksRef.current.onNavigateBack();
        return;
      }

      isCommitting = true;
      let didCompleteExit = false;
      const finishExit = () => {
        if (didCompleteExit) return;
        didCompleteExit = true;
        activeSpring?.stop();
        activeSpring = null;
        isCommitting = false;
        currentDragX = 0;
        parkOffscreenForExit();
        callbacksRef.current.onNavigateBack();
      };

      activeSpring = animateSpring({
        from: finalDragX,
        to: width,
        velocity: Math.min(Math.max(velocity, 520), 2800),
        config: {
          dampingRatio: 1.0,
          response: 0.24,
          restDelta: 1.5,
          restSpeed: 20,
        },
        onUpdate: (value) => {
          // As soon as the article sheet clears the right viewport edge, complete
          // immediately rather than letting high-velocity momentum overshoot offscreen.
          if (value >= width - 1) {
            paintFrame(width);
            finishExit();
            return;
          }
          paintFrame(value);
        },
        onComplete: finishExit,
      });
    };

    const handleTouchCancel = () => {
      if (lock === "horizontal") {
        snapBack();
      } else {
        currentDragX = 0;
        clearStyles();
      }
      resetGestureState();
    };

    el.addEventListener("touchstart", handleTouchStart, { passive: true });
    el.addEventListener("touchmove", handleTouchMove, { passive: false });
    el.addEventListener("touchend", handleTouchEnd, { passive: true });
    el.addEventListener("touchcancel", handleTouchCancel, { passive: true });

    return () => {
      cancelSpring();
      currentDragX = 0;
      // Do NOT un-park if we are exiting; the !enabled branch cleans styles once hidden.
      el.removeEventListener("touchstart", handleTouchStart);
      el.removeEventListener("touchmove", handleTouchMove);
      el.removeEventListener("touchend", handleTouchEnd);
      el.removeEventListener("touchcancel", handleTouchCancel);
    };
  }, [enabled, scrimRef, targetRef, underlayRef]);
}
