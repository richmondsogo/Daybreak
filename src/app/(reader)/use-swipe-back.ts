"use client";

import { useEffect, useRef, type RefObject } from "react";
import { animate, type AnimationPlaybackControlsWithThen } from "motion/react";
import { hapticConfirm, hapticTick } from "@/lib/haptics";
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
  shellRef?: RefObject<HTMLElement | null>;
  underlayRef?: RefObject<HTMLElement | null>;
  scrimRef?: RefObject<HTMLElement | null>;
  enabled: boolean;
  onSwipeStart?: () => void;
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
  shellRef,
  underlayRef,
  scrimRef,
  enabled,
  onSwipeStart,
  onNavigateBack,
}: UseSwipeBackOptions): void {
  const callbacksRef = useRef({ onSwipeStart, onNavigateBack });
  useEffect(() => {
    callbacksRef.current = { onSwipeStart, onNavigateBack };
  }, [onSwipeStart, onNavigateBack]);

  useEffect(() => {
    const el = targetRef.current;
    const setShellSwipeAttr = (active: boolean) => {
      if (shellRef?.current) {
        shellRef.current.dataset.swipeBack = active ? "true" : "false";
      }
    };

    if (!enabled || !el) {
      setShellSwipeAttr(false);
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

    setShellSwipeAttr(false);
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
    let activeAnim: AnimationPlaybackControlsWithThen | null = null;

    const measureViewportWidth = () =>
      Math.max(window.innerWidth || el.clientWidth || 375, 1);

    const clearStyles = () => {
      setShellSwipeAttr(false);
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
      setShellSwipeAttr(false);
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
          dragX > 0 ? `translate3d(${dragX.toFixed(2)}px, 0, 0)` : "";
        el.style.opacity = "";
      }

      if (underlayRef?.current && !reducedMotion) {
        const shiftPct = -UNDERLAY_PARALLAX_PERCENT * (1 - progress);
        underlayRef.current.style.transform = `translate3d(${shiftPct.toFixed(2)}%, 0, 0)`;
      }
      if (scrimRef?.current) {
        scrimRef.current.style.opacity = (
          MAX_UNDERLAY_SCRIM_OPACITY *
          (1 - progress)
        ).toFixed(3);
      }
    };

    const cancelAnim = () => {
      if (activeAnim) {
        activeAnim.stop();
        activeAnim = null;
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
      cancelAnim();
      if (prefersReducedMotion() || currentDragX <= 0.5) {
        currentDragX = 0;
        clearStyles();
        return;
      }

      activeAnim = animate(currentDragX, 0, {
        type: "spring",
        visualDuration: 0.27,
        bounce: 0,
        velocity,
        restDelta: 0.5,
        restSpeed: 5,
        onUpdate: paintFrame,
        onComplete: () => {
          activeAnim = null;
          currentDragX = 0;
          clearStyles();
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

      if (activeAnim !== null || isCommitting) {
        cancelAnim();
      }

      const touch = event.touches[0];
      cachedViewportWidth = measureViewportWidth();
      touchId = touch.identifier;
      startX = touch.clientX;
      startY = touch.clientY;
      baseOffsetX = Math.max(0, currentDragX);
      lockOffsetX = 0;
      lock = baseOffsetX > 0 ? "horizontal" : "pending";
      wasArmed =
        baseOffsetX >= cachedViewportWidth * SWIPE_COMMIT_DISTANCE_RATIO;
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
        // Reveal underlay purely via CSS attribute — 0 React re-renders on Sidebar!
        setShellSwipeAttr(true);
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

      samples.push({ x: touch.clientX, t: performance.now() });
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
        activeAnim?.stop();
        activeAnim = null;
        isCommitting = false;
        currentDragX = 0;
        parkOffscreenForExit();
        callbacksRef.current.onNavigateBack();
      };

      activeAnim = animate(finalDragX, width, {
        type: "spring",
        visualDuration: 0.24,
        bounce: 0,
        velocity: Math.min(Math.max(velocity, 520), 2800),
        restDelta: 0.5,
        restSpeed: 5,
        onUpdate: (value) => {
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
      cancelAnim();
      currentDragX = 0;
      el.removeEventListener("touchstart", handleTouchStart);
      el.removeEventListener("touchmove", handleTouchMove);
      el.removeEventListener("touchend", handleTouchEnd);
      el.removeEventListener("touchcancel", handleTouchCancel);
    };
  }, [enabled, scrimRef, shellRef, targetRef, underlayRef]);
}
