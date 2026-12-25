// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  hapticConfirm,
  hapticHold,
  hapticImpact,
  hapticTick,
} from "./haptics";

describe("haptics (synchronous Android vibrate + iOS switch)", () => {
  const originalMaxTouchPoints = Object.getOwnPropertyDescriptor(
    navigator,
    "maxTouchPoints"
  );
  const originalVibrate = Object.getOwnPropertyDescriptor(
    navigator,
    "vibrate"
  );

  afterEach(() => {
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

  it("fires tuned navigator.vibrate patterns synchronously on touch Android browsers", () => {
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

    expect(hapticHold()).toBe(true);
    expect(vibrateMock).toHaveBeenLastCalledWith(18);

    expect(hapticConfirm()).toBe(true);
    expect(vibrateMock).toHaveBeenLastCalledWith(24);

    expect(hapticImpact()).toBe(true);
    expect(vibrateMock).toHaveBeenLastCalledWith([18, 45, 24]);
  });

  it("synchronously clicks and cleans up a hidden iOS <input switch> label when vibrate is unavailable", () => {
    Object.defineProperty(navigator, "maxTouchPoints", {
      configurable: true,
      value: 5,
    });
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      writable: true,
      value: undefined,
    });

    const clickSpy = vi.spyOn(HTMLLabelElement.prototype, "click");
    expect(hapticConfirm()).toBe(true);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    // Ephemeral switch node is removed immediately after synchronous click
    expect(
      document.querySelector('input[type="checkbox"][switch]')
    ).toBeNull();
  });

  it("no-ops on non-touch desktop environments", () => {
    Object.defineProperty(navigator, "maxTouchPoints", {
      configurable: true,
      value: 0,
    });
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      writable: true,
      value: undefined,
    });

    const clickSpy = vi.spyOn(HTMLLabelElement.prototype, "click");
    expect(hapticTick()).toBe(false);
    expect(clickSpy).not.toHaveBeenCalled();
  });
});
