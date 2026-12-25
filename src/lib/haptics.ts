"use client";

import {
  mountIosHapticDrag,
  NOOP_HAPTIC_DRAG_HANDLE,
  type HapticDragHandle,
} from "./haptics-ios-drag";
import {
  mountIosHapticTrigger,
  resetIosTapHapticsForTests,
} from "./haptics-ios-tap";

export type { HapticDragHandle } from "./haptics-ios-drag";

export type HapticStyle = "tick" | "hold" | "confirm" | "impact";

const ANDROID_PATTERNS: Record<HapticStyle, number | number[]> = {
  tick: 14,
  hold: 18,
  confirm: 24,
  impact: [18, 45, 24],
};

export function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function isTouchCapableEnvironment(): boolean {
  if (typeof window === "undefined") return false;
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.maxTouchPoints === "number"
  ) {
    if (navigator.maxTouchPoints > 0) {
      return true;
    }
    if (typeof window.matchMedia === "function") {
      return window.matchMedia("(pointer: coarse)").matches;
    }
    return false;
  }
  if (typeof window.matchMedia === "function") {
    return window.matchMedia("(pointer: coarse)").matches;
  }
  return "ontouchstart" in window;
}

/**
 * Attaches an iOS 17.4–27+ trusted tap-haptic `<label for>` overlay onto a
 * button or Next.js `<Link>`. Compatible with React 19 callback refs.
 * No-ops cleanly on Android and desktop browsers.
 */
export function attachHapticTrigger(
  element: HTMLElement | null | undefined
): (() => void) | undefined {
  if (!element || typeof window === "undefined" || !isIosDevice()) {
    return undefined;
  }
  return mountIosHapticTrigger(element);
}

/**
 * Attaches an iOS 17.4–27+ trusted drag-haptic switch overlay onto a dedicated
 * non-scrolling drag handle. On Android, `trigger()` fires `navigator.vibrate`.
 */
export function attachHapticDrag(
  element: HTMLElement | null | undefined
): HapticDragHandle {
  if (!element || typeof window === "undefined") {
    return NOOP_HAPTIC_DRAG_HANDLE;
  }
  if (!isIosDevice()) {
    return {
      trigger: () => {
        hapticTick();
      },
      setArmed: () => {},
      complete: () => {
        hapticConfirm();
      },
      destroy: () => {},
    };
  }
  return mountIosHapticDrag(element);
}

/**
 * Fires tuned `navigator.vibrate()` patterns on Android touch browsers.
 * On iOS 17.4–27+, use `attachHapticTrigger` (taps) and `attachHapticDrag`
 * (dedicated drag handles) because WebKit blocks programmatic `.click()` haptics.
 */
export function triggerHaptic(style: HapticStyle = "tick"): boolean {
  if (typeof window === "undefined" || !isTouchCapableEnvironment()) {
    return false;
  }
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.vibrate === "function"
  ) {
    try {
      return navigator.vibrate(ANDROID_PATTERNS[style]) !== false;
    } catch {
      return false;
    }
  }
  return false;
}

export function hapticTick(): boolean {
  return triggerHaptic("tick");
}

export function hapticHold(): boolean {
  return triggerHaptic("hold");
}

export function hapticConfirm(): boolean {
  return triggerHaptic("confirm");
}

export function hapticImpact(): boolean {
  return triggerHaptic("impact");
}

export function resetHapticsForTests(): void {
  resetIosTapHapticsForTests();
}
