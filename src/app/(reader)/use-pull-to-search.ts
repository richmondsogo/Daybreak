"use client";

import { useEffect, useRef, type RefObject } from "react";
import { animate, type AnimationPlaybackControlsWithThen } from "motion/react";
import { hapticConfirm, hapticTick } from "@/lib/haptics";
import {
  applyPullRubberBand,
  computePullSearchProgress,
  detectPullSearchLock,
  isPullSearchArmed,
  PULL_SEARCH_FLICK_VELOCITY_PX_S,
  PULL_SEARCH_MIN_FLICK_PX,
  shouldOpenQuickJumpOnPullRelease,
  type PullSearchLock,
} from "@/lib/pullToSearch";
import {
  computeSwipeVelocity,
  hasActiveTextSelection,
  type SwipeSample,
} from "@/lib/swipeBack";
import { closeAnyOpenSwipeRow } from "@/lib/swipeRowRegistry";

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
  const elTop = scrollEl.scrollTop <= 8;
  const winTop = typeof window === "undefined" ? true : window.scrollY <= 8;
  return elTop && winTop;
}

function isInteractiveControlTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("[data-haptic-drag], [data-haptic-trigger]")) {
    return false;
  }
  return target.closest("button, input, textarea, select") !== null;
}

export interface UsePullToSearchOptions {
  containerRef: RefObject<HTMLElement | null>;
  listRef: RefObject<HTMLElement | null>;
  indicatorRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  onArmedChange?: (armed: boolean) => void;
  onThresholdCross?: () => void;
  onCommit?: () => void;
  onOpenSearch: () => void;
}

/**
 * Mobile PWA top pull-down gesture (Spotlight-style): pulling down from the
 * sticky header or top of the article list smoothly reveals a quiet Search cue,
 * ticks haptically on arming, and opens the Quick Jump dialog on release.
 */
export function usePullToSearch({
  containerRef,
  listRef,
  indicatorRef,
  enabled,
  onArmedChange,
  onThresholdCross,
  onCommit,
  onOpenSearch,
}: UsePullToSearchOptions): void {
  const callbacksRef = useRef({
    onOpenSearch,
    onThresholdCross,
    onArmedChange,
    onCommit,
  });
  useEffect(() => {
    callbacksRef.current = {
      onOpenSearch,
      onThresholdCross,
      onArmedChange,
      onCommit,
    };
  }, [onOpenSearch, onThresholdCross, onArmedChange, onCommit]);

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
    let wasReleaseArmed = false;
    let activeAnim: AnimationPlaybackControlsWithThen | null = null;

    const paintPull = (pullY: number) => {
      currentPullY = pullY;
      const reducedMotion = prefersReducedMotion();
      const progress = computePullSearchProgress(pullY);
      const armed = isPullSearchArmed(pullY);

      if (pullY <= 0.2) {
        list.style.transform = "";
        list.style.willChange = "";
      } else if (!reducedMotion) {
        list.style.transform = `translate3d(0, ${pullY.toFixed(2)}px, 0)`;
      }

      const indicator = indicatorRef.current;
      if (indicator) {
        indicator.style.opacity = progress.toFixed(3);
        const shiftY = Math.min(36, pullY * 0.42 - 14);
        const scale = armed ? 1.06 : 0.9 + progress * 0.1;
        indicator.style.transform = reducedMotion
          ? ""
          : `translate3d(0, ${shiftY.toFixed(2)}px, 0) scale(${scale.toFixed(3)})`;
        if (indicator.dataset.armed !== (armed ? "true" : "false")) {
          indicator.dataset.armed = armed ? "true" : "false";
        }
      }
    };

    const springBack = (velocityY = 0) => {
      activeAnim?.stop();
      activeAnim = null;

      if (prefersReducedMotion() || currentPullY <= 0.5) {
        paintPull(0);
        return;
      }

      activeAnim = animate(currentPullY, 0, {
        type: "spring",
        visualDuration: 0.28,
        bounce: 0.06,
        velocity: velocityY,
        restDelta: 0.5,
        restSpeed: 5,
        onUpdate: paintPull,
        onComplete: () => {
          activeAnim = null;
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
      wasReleaseArmed = false;
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        if (lock === "pull") {
          springBack();
        }
        resetGesture();
        return;
      }

      if (
        hasActiveTextSelection() ||
        isInteractiveControlTarget(event.target) ||
        !isAtTopOfFeed(list)
      ) {
        return;
      }

      if (activeAnim) {
        activeAnim.stop();
        activeAnim = null;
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
        closeAnyOpenSwipeRow();
      }

      if (lock !== "pull") return;

      if (event.cancelable) {
        event.preventDefault();
      }

      samples.push({ x: touch.clientY, t: performance.now() });
      if (samples.length > 8) {
        samples.shift();
      }

      const pullY = applyPullRubberBand(dy - lockOffsetY);
      const armed = isPullSearchArmed(pullY);
      const flickArmed =
        pullY >= PULL_SEARCH_MIN_FLICK_PX &&
        computeSwipeVelocity(samples, performance.now()) >=
          PULL_SEARCH_FLICK_VELOCITY_PX_S;
      const releaseArmed = armed || flickArmed;

      if (releaseArmed !== wasReleaseArmed) {
        wasReleaseArmed = releaseArmed;
        callbacksRef.current.onArmedChange?.(releaseArmed);
      }
      if (armed !== wasArmed) {
        if (callbacksRef.current.onThresholdCross) {
          callbacksRef.current.onThresholdCross();
        } else {
          hapticTick();
        }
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
      callbacksRef.current.onArmedChange?.(false);

      if (!wasPulling) {
        return;
      }

      const shouldOpen = shouldOpenQuickJumpOnPullRelease({
        pullY: finalPullY,
        velocityY,
      });

      if (shouldOpen) {
        if (callbacksRef.current.onCommit) {
          callbacksRef.current.onCommit();
        } else {
          hapticConfirm();
        }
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
      callbacksRef.current.onArmedChange?.(false);
    };

    container.addEventListener("touchstart", handleTouchStart, { passive: true });
    container.addEventListener("touchmove", handleTouchMove, { passive: false });
    container.addEventListener("touchend", handleTouchEnd, { passive: true });
    container.addEventListener("touchcancel", handleTouchCancel, {
      passive: true,
    });

    return () => {
      activeAnim?.stop();
      activeAnim = null;
      paintPull(0);
      container.removeEventListener("touchstart", handleTouchStart);
      container.removeEventListener("touchmove", handleTouchMove);
      container.removeEventListener("touchend", handleTouchEnd);
      container.removeEventListener("touchcancel", handleTouchCancel);
    };
  }, [containerRef, enabled, indicatorRef, listRef]);
}
