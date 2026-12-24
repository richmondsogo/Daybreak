"use client";

import { useEffect, type RefObject } from "react";
import {
  computeExitDurationMs,
  computeSwipeVelocity,
  detectSwipeDirection,
  hasActiveTextSelection,
  isInsideHorizontalScrollable,
  isInteractiveInputTarget,
  parseTranslateX,
  shouldCommitSwipeBack,
  type SwipeDirectionLock,
  type SwipeSample,
} from "@/lib/swipeBack";

const MOBILE_MEDIA_QUERY = "(max-width: 767px)";
const REDUCED_MOTION_MEDIA_QUERY = "(prefers-reduced-motion: reduce)";
const CANCEL_DURATION_MS = 220;
const EASE_OUT_QUART = "cubic-bezier(0.23, 1, 0.32, 1)";
const MAX_DRAG_OPACITY_DROP = 0.18;

interface UseSwipeBackOptions {
  targetRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  onSwipeStart?: () => void;
  onNavigateBack: () => void;
}

function clearDragStyles(el: HTMLElement | null): void {
  if (!el) return;
  el.style.transform = "";
  el.style.opacity = "";
  el.style.transition = "";
  el.style.willChange = "";
}

function isMobileViewport(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof window.matchMedia === "function") {
    return window.matchMedia(MOBILE_MEDIA_QUERY).matches;
  }
  return window.innerWidth < 768;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_MEDIA_QUERY).matches;
}

export function useSwipeBack({
  targetRef,
  enabled,
  onSwipeStart,
  onNavigateBack,
}: UseSwipeBackOptions): void {
  useEffect(() => {
    const el = targetRef.current;
    if (!enabled || !el) {
      clearDragStyles(el);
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
    let animationTimerId: number | undefined;

    const cancelPendingAnimation = () => {
      if (animationTimerId !== undefined) {
        window.clearTimeout(animationTimerId);
        animationTimerId = undefined;
      }
      isCommitting = false;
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
    };

    const applyDragFrame = (dragX: number, reducedMotion: boolean) => {
      const width = Math.max(window.innerWidth || el.clientWidth || 375, 1);
      const progress = Math.max(0, Math.min(1, dragX / width));
      if (reducedMotion) {
        el.style.transform = "";
        el.style.opacity = String(1 - progress * 0.25);
      } else {
        el.style.transform = `translate3d(${dragX}px, 0, 0)`;
        el.style.opacity = String(1 - progress * MAX_DRAG_OPACITY_DROP);
      }
    };

    const snapBack = (fromDragX = currentDragX) => {
      cancelPendingAnimation();
      const reducedMotion = prefersReducedMotion();
      if (reducedMotion || fromDragX <= 0) {
        clearDragStyles(el);
        return;
      }
      el.style.transition = `transform ${CANCEL_DURATION_MS}ms ${EASE_OUT_QUART}, opacity ${CANCEL_DURATION_MS}ms ${EASE_OUT_QUART}`;
      el.style.transform = "translate3d(0px, 0, 0)";
      el.style.opacity = "1";
      animationTimerId = window.setTimeout(() => {
        animationTimerId = undefined;
        clearDragStyles(el);
      }, CANCEL_DURATION_MS + 20);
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

      const touch = event.touches[0];
      // Support interrupting an in-flight cancel or exit transition cleanly.
      const liveTranslateX = parseTranslateX(window.getComputedStyle(el).transform);
      if (animationTimerId !== undefined || isCommitting) {
        cancelPendingAnimation();
        el.style.transition = "";
      }

      touchId = touch.identifier;
      startX = touch.clientX;
      startY = touch.clientY;
      baseOffsetX = Math.max(0, liveTranslateX);
      lockOffsetX = 0;
      currentDragX = baseOffsetX;
      lock = baseOffsetX > 0 ? "horizontal" : "pending";
      samples = [{ x: touch.clientX, t: performance.now() }];
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (touchId === null) return;

      // Immediately yield on multi-touch (e.g. pinch-to-zoom).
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
        // Horizontal back-swipe committed: offset by initial hysteresis so there is no jump.
        lockOffsetX = dx;
        el.style.transition = "";
        el.style.willChange = "transform, opacity";
        onSwipeStart?.();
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

      const nextDragX = Math.max(0, baseOffsetX + (dx - lockOffsetX));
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

      const viewportWidth = Math.max(
        window.innerWidth || el.clientWidth || 375,
        1
      );
      const shouldCommit = shouldCommitSwipeBack({
        dragX: finalDragX,
        velocityPxPerSec: velocity,
        viewportWidth,
      });

      if (!shouldCommit) {
        snapBack(finalDragX);
        return;
      }

      const reducedMotion = prefersReducedMotion();
      if (reducedMotion) {
        clearDragStyles(el);
        onNavigateBack();
        return;
      }

      isCommitting = true;
      const exitDurationMs = computeExitDurationMs(
        finalDragX,
        velocity,
        viewportWidth
      );
      el.style.transition = `transform ${exitDurationMs}ms ${EASE_OUT_QUART}, opacity ${exitDurationMs}ms ${EASE_OUT_QUART}`;
      el.style.transform = `translate3d(${viewportWidth}px, 0, 0)`;
      el.style.opacity = "0.75";

      animationTimerId = window.setTimeout(() => {
        animationTimerId = undefined;
        isCommitting = false;
        onNavigateBack();
      }, exitDurationMs);
    };

    const handleTouchCancel = () => {
      if (lock === "horizontal") {
        snapBack();
      } else {
        clearDragStyles(el);
      }
      resetGestureState();
    };

    el.addEventListener("touchstart", handleTouchStart, { passive: true });
    el.addEventListener("touchmove", handleTouchMove, { passive: false });
    el.addEventListener("touchend", handleTouchEnd, { passive: true });
    el.addEventListener("touchcancel", handleTouchCancel, { passive: true });

    return () => {
      cancelPendingAnimation();
      clearDragStyles(el);
      el.removeEventListener("touchstart", handleTouchStart);
      el.removeEventListener("touchmove", handleTouchMove);
      el.removeEventListener("touchend", handleTouchEnd);
      el.removeEventListener("touchcancel", handleTouchCancel);
    };
  }, [targetRef, enabled, onSwipeStart, onNavigateBack]);
}
