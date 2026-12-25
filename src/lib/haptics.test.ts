// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  hapticConfirm,
  hapticImpact,
  hapticTick,
  resetHapticsDomForTests,
} from "./haptics";

describe("haptics", () => {
  const originalVibrate = navigator.vibrate;
  const originalMaxTouchPoints = Object.getOwnPropertyDescriptor(
    navigator,
    "maxTouchPoints"
  );

  afterEach(() => {
    resetHapticsDomForTests();
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      writable: true,
      value: originalVibrate,
    });
    if (originalMaxTouchPoints) {
      Object.defineProperty(navigator, "maxTouchPoints", originalMaxTouchPoints);
    } else {
      Object.defineProperty(navigator, "maxTouchPoints", {
        configurable: true,
        value: 0,
      });
    }
    vi.restoreAllMocks();
  });

  it("uses navigator.vibrate with tuned patterns on touch-capable Android browsers", () => {
    Object.defineProperty(navigator, "maxTouchPoints", {
      configurable: true,
      value: 5,
    });
    const vibrateMock = vi.fn(() => true);
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      writable: true,
      value: vibrateMock,
    });

    expect(hapticTick()).toBe(true);
    expect(vibrateMock).toHaveBeenLastCalledWith(14);

    expect(hapticConfirm()).toBe(true);
    expect(vibrateMock).toHaveBeenLastCalledWith(22);

    expect(hapticImpact()).toBe(true);
    expect(vibrateMock).toHaveBeenLastCalledWith([16, 28, 22]);
  });

  it("falls back to hidden iOS <input type='checkbox' switch> label toggle when vibrate is unavailable", () => {
    Object.defineProperty(navigator, "maxTouchPoints", {
      configurable: true,
      value: 5,
    });
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      writable: true,
      value: undefined,
    });

    expect(hapticTick()).toBe(true);

    const input = document.getElementById(
      "daybreak-haptic-switch"
    ) as HTMLInputElement | null;
    const label = document.getElementById("daybreak-haptic-label");
    expect(input).not.toBeNull();
    expect(input?.hasAttribute("switch")).toBe(true);
    expect(input?.checked).toBe(true);
    expect(label).not.toBeNull();

    expect(hapticConfirm()).toBe(true);
    expect(input?.checked).toBe(false);
  });

  it("no-ops on non-touch desktop environments without injecting DOM nodes", () => {
    Object.defineProperty(navigator, "maxTouchPoints", {
      configurable: true,
      value: 0,
    });
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      writable: true,
      value: undefined,
    });

    expect(hapticTick()).toBe(false);
    expect(document.getElementById("daybreak-haptic-switch")).toBeNull();
  });
});
