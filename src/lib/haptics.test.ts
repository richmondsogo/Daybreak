// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  attachHapticDrag,
  attachHapticTrigger,
  hapticConfirm,
  hapticHold,
  hapticImpact,
  hapticTick,
  resetHapticsForTests,
} from "./haptics";

describe("haptics (Android vibrate + iOS 27 trusted tap/drag overlays)", () => {
  const originalMaxTouchPoints = Object.getOwnPropertyDescriptor(
    navigator,
    "maxTouchPoints"
  );
  const originalVibrate = Object.getOwnPropertyDescriptor(
    navigator,
    "vibrate"
  );
  const originalUserAgent = Object.getOwnPropertyDescriptor(
    navigator,
    "userAgent"
  );
  const originalPlatform = Object.getOwnPropertyDescriptor(
    navigator,
    "platform"
  );

  afterEach(() => {
    resetHapticsForTests();
    document.body.innerHTML = "";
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
      Object.defineProperty(
        navigator,
        "maxTouchPoints",
        originalMaxTouchPoints
      );
    } else {
      Object.defineProperty(navigator, "maxTouchPoints", {
        configurable: true,
        value: 0,
      });
    }
    if (originalUserAgent) {
      Object.defineProperty(navigator, "userAgent", originalUserAgent);
    } else {
      Reflect.deleteProperty(navigator, "userAgent");
    }
    if (originalPlatform) {
      Object.defineProperty(navigator, "platform", originalPlatform);
    } else {
      Reflect.deleteProperty(navigator, "platform");
    }
    vi.restoreAllMocks();
  });

  function mockIosUserAgent() {
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1",
    });
    Object.defineProperty(navigator, "maxTouchPoints", {
      configurable: true,
      value: 5,
    });
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      writable: true,
      value: undefined,
    });
  }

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

  it("attaches a shared iOS <input switch> and trusted <label for> overlay on iOS 27 and cleans up cleanly", () => {
    mockIosUserAgent();

    const button = document.createElement("button");
    button.textContent = "Read";
    document.body.appendChild(button);

    const cleanup = attachHapticTrigger(button);
    expect(typeof cleanup).toBe("function");

    const sharedSwitch = document.getElementById("daybreak-ios-haptic-switch");
    expect(sharedSwitch).not.toBeNull();
    expect(sharedSwitch?.getAttribute("switch")).toBe("");
    expect((sharedSwitch as HTMLInputElement).style.visibility).toBe("hidden");

    const label = button.querySelector<HTMLLabelElement>(
      ":scope > label[data-haptic-trigger]"
    );
    expect(label).not.toBeNull();
    expect(label?.htmlFor).toBe("daybreak-ios-haptic-switch");
    expect(button.style.position).toBe("relative");

    // Router link calling preventDefault() still sees defaultPrevented === true
    // without suppressing WebKit's native label-to-switch forwarding.
    const link = document.createElement("a");
    link.href = "/read/42";
    let sawDefaultPrevented = false;
    link.addEventListener("click", (e) => {
      e.preventDefault();
      sawDefaultPrevented = e.defaultPrevented;
    });
    document.body.appendChild(link);
    const cleanupLink = attachHapticTrigger(link);
    const linkLabel = link.querySelector<HTMLLabelElement>(
      "label[data-haptic-trigger]"
    )!;
    linkLabel.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
    expect(sawDefaultPrevented).toBe(true);

    cleanup?.();
    cleanupLink?.();
    expect(button.querySelector("label[data-haptic-trigger]")).toBeNull();
    expect(button.style.position).toBe("");
  });

  it("attaches an iOS drag switch overlay and preserves switch on armed fast release", () => {
    mockIosUserAgent();

    Object.defineProperty(HTMLInputElement.prototype, "switch", {
      configurable: true,
      get() {
        return this.hasAttribute("switch");
      },
    });

    try {
      const handleEl = document.createElement("div");
      document.body.appendChild(handleEl);

      const drag = attachHapticDrag(handleEl);
      const overlay = handleEl.querySelector("[data-haptic-drag]");
      const input = overlay?.querySelector<HTMLInputElement>(
        'input[type="checkbox"][switch]'
      );
      expect(overlay).not.toBeNull();
      expect(input).not.toBeNull();
      expect(input?.style.width).toBe("400%");
      expect(input?.style.touchAction).toBe("none");

      // Unarmed fast release suppresses switch toggle cleanly.
      drag.setArmed(false);
      const unarmedEnd = new Event("touchend", {
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(unarmedEnd, "touches", { value: [] });
      input!.dispatchEvent(unarmedEnd);
      expect(unarmedEnd.defaultPrevented).toBe(true);

      // Complete marks handle ready for completion feedback cleanly.
      expect(() => drag.complete()).not.toThrow();

      drag.destroy();
      expect(handleEl.querySelector("[data-haptic-drag]")).toBeNull();
    } finally {
      Reflect.deleteProperty(HTMLInputElement.prototype, "switch");
    }
  });

  it("no-ops on non-touch desktop environments without injecting iOS overlays", () => {
    Object.defineProperty(navigator, "maxTouchPoints", {
      configurable: true,
      value: 0,
    });
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      writable: true,
      value: undefined,
    });

    const button = document.createElement("button");
    document.body.appendChild(button);
    expect(attachHapticTrigger(button)).toBeUndefined();
    expect(button.querySelector("[data-haptic-trigger]")).toBeNull();
    expect(hapticTick()).toBe(false);
  });
});
