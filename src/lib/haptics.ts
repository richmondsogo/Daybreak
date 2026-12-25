"use client";

export type HapticStyle = "tick" | "confirm" | "impact";

const HAPTIC_SWITCH_ID = "daybreak-haptic-switch";
const HAPTIC_LABEL_ID = "daybreak-haptic-label";

const ANDROID_PATTERNS: Record<HapticStyle, number | number[]> = {
  tick: 14,
  confirm: 22,
  impact: [16, 28, 22],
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

function getOrCreateIosHapticLabel(): HTMLLabelElement | null {
  if (typeof document === "undefined" || !document.body) {
    return null;
  }

  const existing = document.getElementById(HAPTIC_LABEL_ID);
  if (existing instanceof HTMLLabelElement) {
    return existing;
  }

  const input = document.createElement("input");
  input.type = "checkbox";
  input.id = HAPTIC_SWITCH_ID;
  input.setAttribute("switch", "");
  input.tabIndex = -1;
  input.setAttribute("aria-hidden", "true");
  input.style.cssText =
    "position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;margin:0;padding:0;";

  const label = document.createElement("label");
  label.id = HAPTIC_LABEL_ID;
  label.htmlFor = HAPTIC_SWITCH_ID;
  label.setAttribute("aria-hidden", "true");
  label.style.cssText =
    "position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;";

  document.body.appendChild(input);
  document.body.appendChild(label);
  return label;
}

/**
 * Triggers native tactile feedback across mobile browsers and installed PWAs:
 * - Android Chrome/Firefox: uses `navigator.vibrate()` with tuned LRA/ERM durations.
 * - iOS 17.4+ / iOS 18+ Safari & PWAs (where `navigator.vibrate` does not exist):
 *   programmatically clicks a hidden `<label>` wired to `<input type="checkbox" switch>`
 *   synchronously inside the user gesture to invoke the native Taptic Engine.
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
      // Fall through to iOS switch fallback if vibrate is blocked.
    }
  }

  const label = getOrCreateIosHapticLabel();
  if (!label) {
    return false;
  }

  try {
    label.click();
    return true;
  } catch {
    return false;
  }
}

export function hapticTick(): boolean {
  return triggerHaptic("tick");
}

export function hapticConfirm(): boolean {
  return triggerHaptic("confirm");
}

export function hapticImpact(): boolean {
  return triggerHaptic("impact");
}

export function resetHapticsDomForTests(): void {
  if (typeof document === "undefined") return;
  document.getElementById(HAPTIC_SWITCH_ID)?.remove();
  document.getElementById(HAPTIC_LABEL_ID)?.remove();
}
