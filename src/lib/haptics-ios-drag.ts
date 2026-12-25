"use client";

export interface HapticDragHandle {
  /** Fires a mid-drag threshold tick (or queues until WebKit's 225ms drag window). */
  trigger: () => void;
  /**
   * Marks whether releasing right now should fire a native switch tick on fast
   * pulls (< 225ms) that finish before WebKit enters switch-drag mode.
   */
  setArmed: (armed: boolean) => void;
  /** Fires a completion tick when the gesture finishes/commits cleanly. */
  complete: () => void;
  destroy: () => void;
}

const DRAG_ATTRIBUTE = "data-haptic-drag";
const dragHandles = new WeakMap<HTMLElement, HapticDragHandle>();

function noop(): void {}

export const NOOP_HAPTIC_DRAG_HANDLE: HapticDragHandle = {
  trigger: noop,
  setArmed: noop,
  complete: noop,
  destroy: noop,
};

/**
 * Mounts an iOS 17.4–27+ trusted drag-haptic native `<input switch>` surface
 * onto a dedicated non-scrolling drag handle (e.g. sticky pull-to-search bar).
 *
 * Supports both:
 * 1. Held/slow drags (>= 225ms): flips the 400%-wide switch midpoint under the
 *    active finger (`left: -14% <-> -286%` + forced layout) for a mid-drag tick.
 * 2. Fast pulls (< 225ms) that cross the threshold and release: preserves the
 *    switch attribute through `touchend` when `armed === true` so WebKit fires
 *    a native switch release tick instead of silently cancelling it.
 */
export function mountIosHapticDrag(element: HTMLElement): HapticDragHandle {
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
    return NOOP_HAPTIC_DRAG_HANDLE;
  }

  switchEl.tabIndex = -1;
  switchEl.setAttribute("aria-hidden", "true");
  switchEl.addEventListener("click", (event) => event.stopPropagation());

  // Reset Tailwind Preflight first, then apply the 400%-wide native switch box.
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
  let armedForRelease = false;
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
    armedForRelease = false;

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

  const setArmed = (armed: boolean) => {
    armedForRelease = armed;
  };

  const complete = () => {
    armedForRelease = true;
    if (activeTouchController && didFlipThisTouch) {
      performFlip();
    }
  };

  const handleTouchEnd = (event: TouchEvent) => {
    const isCleanRelease =
      Boolean(activeTouchController) &&
      event.type !== "touchcancel" &&
      event.touches.length === 0;

    // Fire the completion flip BEFORE closing active touch tracking so slow
    // drags (>= 225ms) that already crossed the threshold get a distinct
    // completion tick right on release.
    if (isCleanRelease && didFlipThisTouch && armedForRelease) {
      performFlip();
    }

    const shouldSuppressNativeToggle =
      !isCleanRelease || (!didFlipThisTouch && !armedForRelease);

    if (shouldSuppressNativeToggle) {
      if (event.cancelable) {
        event.preventDefault();
      }
      switchEl.removeAttribute("switch");
    }

    armedForRelease = false;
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
    setArmed,
    complete,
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
