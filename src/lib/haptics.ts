"use client";

export type HapticStyle = "tick" | "hold" | "confirm" | "impact";

export interface HapticDragHandle {
  trigger: () => void;
  destroy: () => void;
}

const SWITCH_ID = "daybreak-ios-haptic-switch";
const TRIGGER_ATTRIBUTE = "data-haptic-trigger";
const DRAG_ATTRIBUTE = "data-haptic-drag";

const PROXIED_ANCHOR_ATTRIBUTES = [
  "href",
  "target",
  "rel",
  "download",
  "referrerpolicy",
  "hreflang",
  "type",
  "ping",
] as const;

const ANDROID_PATTERNS: Record<HapticStyle, number | number[]> = {
  tick: 14,
  hold: 18,
  confirm: 24,
  impact: [18, 45, 24],
};

interface PendingTap {
  label: HTMLLabelElement;
  prevented: boolean;
}

let pendingTap: PendingTap | undefined;
let triggerListenersAttached = false;
const dragHandles = new WeakMap<HTMLElement, HapticDragHandle>();

function noop(): void {}

const NOOP_DRAG_HANDLE: HapticDragHandle = {
  trigger: noop,
  destroy: noop,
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

function isTriggerLabel(target: EventTarget | null): target is HTMLLabelElement {
  return (
    target instanceof HTMLLabelElement &&
    target.hasAttribute(TRIGGER_ATTRIBUTE)
  );
}

function ensureSharedIosSwitch(): HTMLInputElement | null {
  if (typeof document === "undefined" || !document.body) {
    return null;
  }
  const existing = document.getElementById(SWITCH_ID);
  if (existing instanceof HTMLInputElement) {
    return existing;
  }

  const switchEl = document.createElement("input");
  switchEl.type = "checkbox";
  switchEl.setAttribute("switch", "");
  switchEl.id = SWITCH_ID;
  switchEl.tabIndex = -1;
  switchEl.setAttribute("aria-hidden", "true");

  // Reset Tailwind Preflight first, then position off-hit-test while preserving
  // WebKit's native switch renderer (`visibility: hidden` keeps the renderer
  // alive and prevents focus/keyboard dismissal, unlike `display: none`).
  switchEl.style.all = "initial";
  switchEl.style.appearance = "auto";
  Object.assign(switchEl.style, {
    position: "fixed",
    top: "0",
    left: "0",
    width: "1px",
    height: "1px",
    margin: "0",
    visibility: "hidden",
    pointerEvents: "none",
  });

  document.body.append(switchEl);
  return switchEl;
}

function followEnclosingAnchor(label: HTMLLabelElement): void {
  for (
    let element = label.parentElement;
    element;
    element = element.parentElement
  ) {
    if (
      element instanceof HTMLButtonElement &&
      element.form &&
      (element.type === "submit" || element.type === "reset")
    ) {
      return;
    }
    if (element instanceof HTMLAnchorElement && element.hasAttribute("href")) {
      const proxy = document.createElement("a");
      for (const name of PROXIED_ANCHOR_ATTRIBUTES) {
        const value = element.getAttribute(name);
        if (value !== null) {
          proxy.setAttribute(name, value);
        }
      }
      proxy.click();
      return;
    }
  }
}

function handleWindowClickCapture(event: MouseEvent): void {
  const target = event.target;

  if (target instanceof HTMLInputElement && target.id === SWITCH_ID) {
    // Isolate the label's forwarded switch click from page/click-outside handlers.
    event.stopImmediatePropagation();
    const tap = pendingTap;
    pendingTap = undefined;
    if (tap && !tap.prevented) {
      followEnclosingAnchor(tap.label);
    }
    return;
  }

  if (!isTriggerLabel(target) || !document.getElementById(SWITCH_ID)) {
    return;
  }

  if (target.parentElement?.matches(':disabled, [aria-disabled="true"]')) {
    event.preventDefault();
    return;
  }

  // WebKit skips label -> switch forwarding if any handler calls preventDefault()
  // (which Next.js <Link> always does). Record preventDefault locally so app code
  // still sees defaultPrevented === true while WebKit still fires the native
  // switch Taptic Engine click on iOS 17.4–27+.
  const tap: PendingTap = { label: target, prevented: false };
  pendingTap = tap;

  Object.defineProperties(event, {
    preventDefault: {
      configurable: true,
      value: () => {
        if (event.cancelable) {
          tap.prevented = true;
        }
      },
    },
    defaultPrevented: {
      configurable: true,
      get: () => tap.prevented,
    },
    returnValue: {
      configurable: true,
      get: () => !tap.prevented,
      set: (value: boolean) => {
        if (!value && event.cancelable) {
          tap.prevented = true;
        }
      },
    },
  });
}

function handleWindowDomActivateCapture(event: Event): void {
  const tap = pendingTap;
  if (!tap || event.target !== tap.label) {
    return;
  }
  pendingTap = undefined;
  if (tap.prevented) {
    event.stopImmediatePropagation();
    event.preventDefault();
  }
}

function ensureTriggerListeners(): void {
  if (triggerListenersAttached || typeof window === "undefined") {
    return;
  }
  window.addEventListener("click", handleWindowClickCapture, true);
  window.addEventListener("DOMActivate", handleWindowDomActivateCapture, true);
  triggerListenersAttached = true;
}

/**
 * Attaches an iOS 17.4–27+ trusted tap-haptic `<label for>` overlay to any
 * button or Next.js `<Link>`.
 *
 * Apple patched programmatic `label.click()` in iOS 26.5+, so iOS only fires
 * the Taptic Engine when a real user tap lands directly on a `<label>` wired
 * to an `<input type="checkbox" switch>`. Because the single shared switch
 * lives outside the element on `document.body`, vertical scrolling and
 * horizontal swipes starting on the element remain completely unaffected.
 *
 * Compatible with React 19 callback refs (returns a cleanup function).
 * No-ops cleanly on Android and desktop browsers.
 */
export function attachHapticTrigger(
  element: HTMLElement | null | undefined
): (() => void) | undefined {
  if (!element || typeof window === "undefined" || !isIosDevice()) {
    return undefined;
  }

  if (element.querySelector(`:scope > [${TRIGGER_ATTRIBUTE}]`)) {
    return undefined;
  }

  if (!ensureSharedIosSwitch()) {
    return undefined;
  }
  ensureTriggerListeners();

  const labelEl = document.createElement("label");
  labelEl.htmlFor = SWITCH_ID;
  labelEl.setAttribute(TRIGGER_ATTRIBUTE, "");
  labelEl.setAttribute("aria-hidden", "true");

  const computed = window.getComputedStyle(element);
  const inheritedTouchAction =
    computed.touchAction && computed.touchAction !== "auto"
      ? computed.touchAction
      : "manipulation";

  Object.assign(labelEl.style, {
    position: "absolute",
    inset: "0",
    cursor: "inherit",
    touchAction: inheritedTouchAction,
  });
  labelEl.style.setProperty("-webkit-tap-highlight-color", "transparent");

  const prevInlinePosition = element.style.position;
  const wasStatic = computed.position === "static";
  if (wasStatic) {
    element.style.position = "relative";
  }

  element.insertAdjacentElement("beforeend", labelEl);

  return () => {
    labelEl.remove();
    if (wasStatic && element.style.position === "relative") {
      element.style.position = prevInlinePosition;
    }
  };
}

/**
 * Attaches an iOS 17.4–27+ trusted drag-haptic native switch surface (same
 * mechanism as `ios-haptics` `hapticDrag`) onto a dedicated non-scrolling drag
 * handle (such as the sticky pull-to-search header bar).
 *
 * On Android browsers with `navigator.vibrate`, `trigger()` fires a tuned
 * vibration tick without injecting any overlay DOM.
 */
export function attachHapticDrag(
  element: HTMLElement | null | undefined
): HapticDragHandle {
  if (!element || typeof window === "undefined") {
    return NOOP_DRAG_HANDLE;
  }

  if (!isIosDevice()) {
    return {
      trigger: () => {
        hapticTick();
      },
      destroy: noop,
    };
  }

  const existing = dragHandles.get(element);
  if (existing) {
    return existing;
  }

  const switchEl = document.createElement("input") as HTMLInputElement & {
    switch?: boolean;
  };
  switchEl.type = "checkbox";
  switchEl.setAttribute("switch", "");
  if (!("switch" in switchEl) || switchEl.switch !== true) {
    return NOOP_DRAG_HANDLE;
  }

  switchEl.tabIndex = -1;
  switchEl.setAttribute("aria-hidden", "true");
  switchEl.addEventListener("click", (event) => event.stopPropagation());

  // Reset Tailwind Preflight first, then apply the exact 400%-wide drag switch
  // geometry so shifting left between -14% and -286% flips WebKit's native
  // switch midpoint under the active touch.
  switchEl.style.all = "initial";
  switchEl.style.appearance = "auto";
  Object.assign(switchEl.style, {
    position: "absolute",
    top: "0",
    left: "-14%",
    width: "400%",
    height: "100%",
    margin: "0",
    direction: "ltr",
    pointerEvents: "auto",
    touchAction: "none",
  });

  const wrapper = document.createElement("div");
  wrapper.setAttribute(DRAG_ATTRIBUTE, "");
  wrapper.setAttribute("aria-hidden", "true");
  Object.assign(wrapper.style, {
    position: "absolute",
    inset: "0",
    overflow: "clip",
    pointerEvents: "none",
    opacity: "0.01",
  });
  wrapper.append(switchEl);

  const prevInlinePosition = element.style.position;
  const wasStatic = window.getComputedStyle(element).position === "static";
  if (wasStatic) {
    element.style.position = "relative";
  }
  element.append(wrapper);

  const controller = new AbortController();
  const { signal } = controller;
  let activeTouchController: AbortController | undefined;
  let touchStartAt = 0;
  let flipped = false;
  let didFlipThisTouch = false;
  let delayedFlipTimer: number | undefined;
  let restoreFrameId = 0;

  const setSwitchSide = (nextFlipped: boolean) => {
    flipped = nextFlipped;
    switchEl.style.left = nextFlipped ? "-286%" : "-14%";
  };

  const endActiveTouchTracking = () => {
    activeTouchController?.abort();
    activeTouchController = undefined;
    if (delayedFlipTimer !== undefined) {
      window.clearTimeout(delayedFlipTimer);
      delayedFlipTimer = undefined;
    }
  };

  const handleTouchStart = (event: TouchEvent) => {
    if (!event.isTrusted || event.touches.length !== 1) return;
    endActiveTouchTracking();
    window.cancelAnimationFrame(restoreFrameId);
    switchEl.removeAttribute("switch");
    switchEl.setAttribute("switch", "");
    setSwitchSide(switchEl.checked);
    touchStartAt = performance.now();
    didFlipThisTouch = false;

    activeTouchController = new AbortController();
    const opts = {
      signal: activeTouchController.signal,
      capture: true,
      passive: true,
    };
    document.addEventListener("touchstart", endActiveTouchTracking, opts);
    document.addEventListener("visibilitychange", endActiveTouchTracking, opts);
    window.addEventListener("blur", endActiveTouchTracking, opts);
  };

  const performFlip = () => {
    delayedFlipTimer = undefined;
    if (!activeTouchController) return;
    setSwitchSide(!flipped);
    switchEl.getBoundingClientRect();
    didFlipThisTouch = true;
  };

  const trigger = () => {
    if (!activeTouchController || delayedFlipTimer !== undefined) return;
    const waitMs = 225 - (performance.now() - touchStartAt);
    if (waitMs > 0) {
      delayedFlipTimer = window.setTimeout(performFlip, waitMs);
    } else {
      performFlip();
    }
  };

  const handleTouchEnd = (event: TouchEvent) => {
    if (
      !activeTouchController ||
      !didFlipThisTouch ||
      event.type === "touchcancel" ||
      event.touches.length > 0
    ) {
      if (event.cancelable) {
        event.preventDefault();
      }
      switchEl.removeAttribute("switch");
    }
    endActiveTouchTracking();
    window.cancelAnimationFrame(restoreFrameId);
    restoreFrameId = window.requestAnimationFrame(() => {
      switchEl.setAttribute("switch", "");
      setSwitchSide(switchEl.checked);
    });
  };

  switchEl.addEventListener("touchstart", handleTouchStart, {
    passive: true,
    signal,
  });
  switchEl.addEventListener("touchend", handleTouchEnd, {
    passive: false,
    signal,
  });
  switchEl.addEventListener("touchcancel", handleTouchEnd, {
    passive: false,
    signal,
  });

  const handle: HapticDragHandle = {
    trigger,
    destroy: () => {
      if (signal.aborted) return;
      controller.abort();
      endActiveTouchTracking();
      window.cancelAnimationFrame(restoreFrameId);
      wrapper.remove();
      if (wasStatic && element.style.position === "relative") {
        element.style.position = prevInlinePosition;
      }
      dragHandles.delete(element);
    },
  };

  dragHandles.set(element, handle);
  return handle;
}

/**
 * Triggers native mobile tactile feedback via `navigator.vibrate()` on Android
 * Chrome/Firefox. On iOS 17.4–27+, use `attachHapticTrigger` (for taps) and
 * `attachHapticDrag` (for dedicated drag handles) because WebKit blocks
 * programmatic `.click()` haptics.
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
  pendingTap = undefined;
  if (triggerListenersAttached && typeof window !== "undefined") {
    window.removeEventListener("click", handleWindowClickCapture, true);
    window.removeEventListener(
      "DOMActivate",
      handleWindowDomActivateCapture,
      true
    );
    triggerListenersAttached = false;
  }
  if (typeof document !== "undefined") {
    document.getElementById(SWITCH_ID)?.remove();
  }
}
