"use client";

const SWITCH_ID = "daybreak-ios-haptic-switch";
const TRIGGER_ATTRIBUTE = "data-haptic-trigger";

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

interface PendingTap {
  label: HTMLLabelElement;
  prevented: boolean;
}

let pendingTap: PendingTap | undefined;
let triggerListenersAttached = false;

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

  // Reset Tailwind Preflight first, then keep WebKit's native switch renderer
  // alive off-hit-test (`visibility: hidden` keeps the renderer and prevents
  // focus/keyboard dismissal, unlike `display: none`).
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

  // Record preventDefault() locally so Next.js <Link> sees defaultPrevented
  // while WebKit still forwards the trusted tap to #daybreak-ios-haptic-switch.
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
 * Mounts an iOS 17.4–27+ trusted tap-haptic `<label for>` overlay onto a button
 * or Next.js `<Link>`. Returns a React 19 ref cleanup function.
 */
export function mountIosHapticTrigger(
  element: HTMLElement
): (() => void) | undefined {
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

export function resetIosTapHapticsForTests(): void {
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
