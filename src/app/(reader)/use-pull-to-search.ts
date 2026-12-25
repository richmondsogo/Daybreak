"use client";

import { useEffect, useRef, type RefObject } from "react";
import { hapticConfirm, hapticTick } from "@/lib/haptics";
import {
  applyPullRubberBand,
  computePullSearchProgress,
  detectPullSearchLock,
  isPullSearchArmed,
  shouldOpenQuickJumpOnPullRelease,
  type PullSearchLock,
} from "@/lib/pullToSearch";
import { animateSpring, type SpringAnimationHandle } from "@/lib/spring";
import {
  computeSwipeVelocity,
  hasActiveTextSelection,
  type SwipeSample,
} from "@/lib/swipeBack";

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

function isAtTopOfFeed(scrollEl: HTMLElement): boolean {
  const elTop = scrollEl.scrollTop <= 2;
  const winTop = typeof window === "undefined" ? true : window.scrollY <= 2;
  return elTop && winTop;
}

export interface UsePullToSearchOptions {
  containerRef: RefObject<HTMLElement | null>;
  listRef: RefObject<HTMLElement | null>;
  indicatorRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  onPullStart?: () => void;
  onOpenSearch: () => void;
}

/**
 * Mobile PWA top pull-down gesture (Spotlight-style): pulling down from the top
 * of the article list smoothly reveals a quiet Search cue, ticks haptically on
 * arming, and opens the Quick Jump dialog on release.
 */
export function usePullToSearch({
  containerRef,
  listRef,
  indicatorRef,
  enabled,
  onPullStart,
  onOpenSearch,
}: UsePullToSearchOptions): void {
  const callbacksRef = useRef({ onPullStart, onOpenSearch });
  useEffect(() => {
    callbacksRef.current = { onPullStart, onOpenSearch };
  }, [onPullStart, onOpenSearch]);

  useEffect(() => {
    const container = containerRef.current;
    const list = listRef.current;
    if (!enabled || !container || !list) {
      return;
    }

    let touchId: number | null = null;
    let startX = 0;
    let startY = 0;
    let lockOffsetY = 0;
    let currentPullY = 0;
    let lock: PullSearchLock = "pending";
    let samples: SwipeSample[] = [];
    let wasArmed = false;
    let activeSpring: SpringAnimationHandle | null = null;

    const paintPull = (pullY: number) => {
      currentPullY = pullY;
      const reducedMotion = prefersReducedMotion();
      const progress = computePullSearchProgress(pullY);
      const armed = isPullSearchArmed(pullY);

      if (pullY <= 0.1) {
        list.style.transform = "";
        list.style.willChange = "";
      } else if (!reducedMotion) {
        list.style.transform = `translate3d(0, ${pullY}px, 0)`;
      }

      const indicator = indicatorRef.current;
      if (indicator) {
        indicator.style.opacity = String(progress);
        indicator.style.transform = reducedMotion
          ? ""
          : `translate3d(0, ${Math.min(0, pullY * 0.35 - 12)}px, 0) scale(${0.92 + progress * 0.08})`;
        indicator.dataset.armed = armed ? "true" : "false";
      }
    };

    const springBack = (velocityY = 0) => {
      activeSpring?.stop();
      activeSpring = null;

      if (prefersReducedMotion() || currentPullY <= 0.5) {
        paintPull(0);
        return;
      }

      activeSpring = animateSpring({
        from: currentPullY,
        to: 0,
        velocity: velocityY,
        config: { dampingRatio: 0.9, response: 0.26 },
        onUpdate: paintPull,
        onComplete: () => {
          activeSpring = null;
          paintPull(0);
        },
      });
    };

    const resetGesture = () => {
      touchId = null;
      startX = 0;
      startY = 0;
      lockOffsetY = 0;
      lock = "pending";
      samples = [];
      wasArmed = false;
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        if (lock === "pull") {
          springBack();
        }
        resetGesture();
        return;
      }

      if (hasActiveTextSelection() || !isAtTopOfFeed(list)) {
        return;
      }

      if (activeSpring) {
        const live = activeSpring.stop();
        activeSpring = null;
        currentPullY = Math.max(0, live.value);
      }

      const touch = event.touches[0];
      touchId = touch.identifier;
      startX = touch.clientX;
      startY = touch.clientY;
      lockOffsetY = 0;
      lock = "pending";
      wasArmed = isPullSearchArmed(currentPullY);
      samples = [{ x: touch.clientY, t: performance.now() }];
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (touchId === null) return;

      if (event.touches.length > 1) {
        if (lock === "pull") {
          springBack();
        }
        resetGesture();
        return;
      }

      const touch = Array.from(event.touches).find(
        (t) => t.identifier === touchId
      );
      if (!touch) return;

      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (lock === "pending") {
        if (!isAtTopOfFeed(list)) {
          resetGesture();
          return;
        }
        const nextLock = detectPullSearchLock(dx, dy);
        if (nextLock === "pending") {
          return;
        }
        lock = nextLock;
        if (lock === "ignored") {
          resetGesture();
          return;
        }
        lockOffsetY = dy;
        list.style.willChange = "transform";
        callbacksRef.current.onPullStart?.();
      }

      if (lock !== "pull") return;

      if (event.cancelable) {
        event.preventDefault();
      }

      const now = performance.now();
      samples.push({ x: touch.clientY, t: now });
      if (samples.length > 8) {
        samples.shift();
      }

      const pullY = applyPullRubberBand(dy - lockOffsetY);
      const armed = isPullSearchArmed(pullY);
      if (armed !== wasArmed) {
        hapticTick();
      }
      wasArmed = armed;
      paintPull(pullY);
    };

    const handleTouchEnd = (event: TouchEvent) => {
      if (touchId === null) return;
      const ended = Array.from(event.changedTouches).find(
        (t) => t.identifier === touchId
      );
      if (!ended) return;

      const wasPulling = lock === "pull";
      const finalPullY = currentPullY;
      const velocityY = computeSwipeVelocity(samples, performance.now());
      resetGesture();

      if (!wasPulling) {
        return;
      }

      const shouldOpen = shouldOpenQuickJumpOnPullRelease({
        pullY: finalPullY,
        velocityY,
      });

      if (shouldOpen) {
        hapticConfirm();
        springBack(velocityY * 0.2);
        callbacksRef.current.onOpenSearch();
        return;
      }

      springBack(velocityY);
    };

    const handleTouchCancel = () => {
      if (lock === "pull") {
        springBack();
      }
      resetGesture();
    };

    container.addEventListener("touchstart", handleTouchStart, { passive: true });
    container.addEventListener("touchmove", handleTouchMove, { passive: false });
    container.addEventListener("touchend", handleTouchEnd, { passive: true });
    container.addEventListener("touchcancel", handleTouchCancel, {
      passive: true,
    });

    return () => {
      activeSpring?.stop();
      activeSpring = null;
      paintPull(0);
      container.removeEventListener("touchstart", handleTouchStart);
      container.removeEventListener("touchmove", handleTouchMove);
      container.removeEventListener("touchend", handleTouchEnd);
      container.removeEventListener("touchcancel", handleTouchCancel);
    };
  }, [containerRef, enabled, indicatorRef, listRef]);
}
