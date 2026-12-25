// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  hapticConfirm,
  hapticHold,
  hapticImpact,
  hapticTick,
  resetHapticsDomForTests,
} from "./haptics";

describe("haptics (web-haptics integration)", () => {
  const originalMaxTouchPoints = Object.getOwnPropertyDescriptor(
    navigator,
    "maxTouchPoints"
  );
  const originalVibrate = Object.getOwnPropertyDescriptor(
    navigator,
    "vibrate"
  );

  afterEach(() => {
    resetHapticsDomForTests();
    if (originalVibrate) {
      Object.defineProperty(navigator, "vibrate", originalVibrate);
    } else {
      Object.defineProperty(navigator, "vibrate", {
        configurable: true,
        writable: true,
        value: undefined,
      });
    }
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

  it("initializes web-haptics native switch control with appearance:auto on touch devices without vibrate", () => {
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
    expect(hapticHold()).toBe(true);
    expect(hapticConfirm()).toBe(true);
    expect(hapticImpact()).toBe(true);

    const switchInput = document.querySelector<HTMLInputElement>(
      'label input[type="checkbox"][switch]'
    );
    expect(switchInput).not.toBeNull();
    expect(switchInput?.closest("label")).not.toBeNull();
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
    expect(
      document.querySelector('label input[type="checkbox"][switch]')
    ).toBeNull();
  });
});
