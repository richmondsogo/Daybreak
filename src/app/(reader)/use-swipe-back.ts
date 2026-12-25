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
const UNDERLAY_PARALLAX_PERCENT = 24;
const MAX_UNDERLAY_SCRIM_OPACITY = 0.28;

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
      if (el) {
        el.style.transform = "";
        el.style.willChange = "";
      }
      return;
    }

    let touchId: number | null = null;
    let startX = 0;
    let startY = 0;
    let baseOffsetX = 0;
    let lockOffsetX = 0;
    let currentDragX = 0;
    let lock: SwipeDirectionLock = "pending";
    let samples: SwipeSample[] = [];
    let isCommitting = false;
    let wasArmed = false;
    let activeSpring: SpringAnimationHandle | null = null;

    const getViewportWidth = () =>
      Math.max(window.innerWidth || el.clientWidth || 375, 1);

    const clearStyles = () => {
      el.style.transform = "";
      el.style.opacity = "";
      el.style.willChange = "";
      if (underlayRef?.current) {
        underlayRef.current.style.transform = "";
        underlayRef.current.style.willChange = "";
      }
      if (scrimRef?.current) {
        scrimRef.current.style.opacity = "";
      }
    };

    const paintFrame = (dragX: number) => {
      currentDragX = dragX;
      const width = getViewportWidth();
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
        config: { dampingRatio: 0.92, response: 0.27 },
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
      const width = getViewportWidth();
      touchId = touch.identifier;
      startX = touch.clientX;
      startY = touch.clientY;
      baseOffsetX = Math.max(0, currentDragX);
      lockOffsetX = 0;
      lock = baseOffsetX > 0 ? "horizontal" : "pending";
      wasArmed = baseOffsetX >= width * SWIPE_COMMIT_DISTANCE_RATIO;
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

      const width = getViewportWidth();
      const nextDragX = Math.max(0, Math.min(width, baseOffsetX + (dx - lockOffsetX)));
      const armed = nextDragX >= width * SWIPE_COMMIT_DISTANCE_RATIO;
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

      const width = getViewportWidth();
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
        clearStyles();
        callbacksRef.current.onNavigateBack();
        return;
      }

      isCommitting = true;
      activeSpring = animateSpring({
        from: finalDragX,
        to: width,
        velocity: Math.max(velocity, 450),
        config: {
          dampingRatio: 1.0,
          response: 0.24,
          restDelta: 1.5,
          restSpeed: 20,
        },
        onUpdate: paintFrame,
        onComplete: () => {
          activeSpring = null;
          isCommitting = false;
          currentDragX = 0;
          clearStyles();
          callbacksRef.current.onNavigateBack();
        },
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
      clearStyles();
      el.removeEventListener("touchstart", handleTouchStart);
      el.removeEventListener("touchmove", handleTouchMove);
      el.removeEventListener("touchend", handleTouchEnd);
      el.removeEventListener("touchcancel", handleTouchCancel);
    };
  }, [enabled, scrimRef, targetRef, underlayRef]);
}
