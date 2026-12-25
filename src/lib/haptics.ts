"use client";

import { WebHaptics, type HapticInput } from "web-haptics";

export type HapticStyle = "tick" | "hold" | "confirm" | "impact";

/**
 * Explicit full-intensity patterns. Android ERM/LRA motors need roughly 15ms+
 * of continuous drive to be felt, so we avoid web-haptics' PWM-dimmed presets
 * (e.g. "light" becomes a 6ms pulse that most phones swallow). On iOS each
 * pulse maps to one native switch toggle, i.e. one Taptic Engine tick.
 */
const PATTERN_BY_STYLE: Record<HapticStyle, HapticInput> = {
  tick: [{ duration: 16, intensity: 1 }],
  hold: [{ duration: 20, intensity: 1 }],
  confirm: [{ duration: 28, intensity: 1 }],
  impact: [
    { duration: 22, intensity: 1 },
    { delay: 55, duration: 30, intensity: 1 },
  ],
};

let sharedHaptics: WebHaptics | null = null;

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

function getHapticsInstance(): WebHaptics | null {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return null;
  }
  if (!sharedHaptics) {
    sharedHaptics = new WebHaptics();
  }
  return sharedHaptics;
}

/**
 * Cross-platform mobile haptics via `web-haptics`:
 * - Android: `navigator.vibrate()` (works once the page has had any tap).
 * - iOS 17.4+ Safari & PWAs: native `<label><input type="checkbox" switch>`
 *   toggled synchronously inside the gesture so WebKit fires the Taptic Engine.
 * No-ops on non-touch desktops and during SSR.
 */
export function triggerHaptic(style: HapticStyle = "tick"): boolean {
  if (!isTouchCapableEnvironment()) {
    return false;
  }

  const instance = getHapticsInstance();
  if (!instance) {
    return false;
  }

  try {
    void instance.trigger(PATTERN_BY_STYLE[style], { intensity: 1 });
    return true;
  } catch {
    return false;
  }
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

export function resetHapticsDomForTests(): void {
  if (sharedHaptics) {
    sharedHaptics.destroy();
    sharedHaptics = null;
  }
}
