"use client";

export type HapticStyle = "tick" | "hold" | "confirm" | "impact";

const ANDROID_PATTERNS: Record<HapticStyle, number | number[]> = {
  tick: 14,
  hold: 18,
  confirm: 24,
  impact: [18, 45, 24],
};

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
 * Triggers native mobile tactile feedback synchronously inside a user gesture:
 * - Android Chrome/Firefox: `navigator.vibrate()` with tuned pulse durations.
 * - iOS 17.4+ Safari & standalone PWAs: synchronously appends a hidden
 *   `<label><input type="checkbox" switch /></label>` with native appearance
 *   restored (`all: initial; appearance: auto`), clicks the label on the exact
 *   user-gesture call stack, and removes it immediately.
 * Safely no-ops on non-touch desktop environments and during SSR.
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
      const fired = navigator.vibrate(ANDROID_PATTERNS[style]);
      if (fired !== false) {
        return true;
      }
    } catch {
      // Fall through to iOS switch fallback if vibrate throws.
    }
  }

  if (typeof document === "undefined" || !document.body) {
    return false;
  }

  const label = document.createElement("label");
  label.style.display = "none";
  label.setAttribute("aria-hidden", "true");

  const input = document.createElement("input");
  input.type = "checkbox";
  input.setAttribute("switch", "");
  input.tabIndex = -1;
  input.setAttribute("aria-hidden", "true");
  input.style.all = "initial";
  input.style.appearance = "auto";

  label.appendChild(input);
  document.body.appendChild(label);

  try {
    label.click();
    return true;
  } catch {
    return false;
  } finally {
    label.remove();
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
