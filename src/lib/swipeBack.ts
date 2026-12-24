export const SWIPE_LOCK_DISTANCE_PX = 12;
export const SWIPE_HORIZONTAL_RATIO = 1.5;
export const SWIPE_COMMIT_DISTANCE_RATIO = 0.32;
export const SWIPE_MIN_FLICK_DISTANCE_PX = 28;
export const SWIPE_FLICK_VELOCITY_PX_S = 420;
export const SWIPE_REVERSE_CANCEL_VELOCITY_PX_S = -250;
export const SWIPE_VELOCITY_WINDOW_MS = 100;
export const SWIPE_DECELERATION_RATE = 0.996;
export const SWIPE_MIN_EXIT_MS = 130;
export const SWIPE_MAX_EXIT_MS = 220;

export type SwipeDirectionLock = "pending" | "horizontal" | "vertical";

export interface SwipeSample {
  x: number;
  t: number;
}

/**
 * Decides whether touch movement past the hysteresis threshold should lock as
 * a rightward back-swipe ("horizontal") or yield to normal scrolling ("vertical").
 */
export function detectSwipeDirection(
  dx: number,
  dy: number
): SwipeDirectionLock {
  const distance = Math.hypot(dx, dy);
  if (distance < SWIPE_LOCK_DISTANCE_PX) {
    return "pending";
  }
  if (dx > 0 && Math.abs(dx) >= Math.abs(dy) * SWIPE_HORIZONTAL_RATIO) {
    return "horizontal";
  }
  return "vertical";
}

/**
 * Computes recent horizontal velocity (px/s) over the trailing time window.
 * Returns 0 if the pointer paused for longer than the velocity window before release.
 */
export function computeSwipeVelocity(
  samples: readonly SwipeSample[],
  now?: number
): number {
  if (samples.length < 2) {
    return 0;
  }
  const latest = samples[samples.length - 1];
  if (now !== undefined && now - latest.t > SWIPE_VELOCITY_WINDOW_MS) {
    return 0;
  }
  let anchor = samples[0];
  for (let i = samples.length - 2; i >= 0; i--) {
    anchor = samples[i];
    if (latest.t - anchor.t >= SWIPE_VELOCITY_WINDOW_MS) {
      break;
    }
  }
  const dt = latest.t - anchor.t;
  if (dt <= 0) {
    return 0;
  }
  return ((latest.x - anchor.x) / dt) * 1000;
}

/**
 * Projects momentum displacement using Apple's exponential-decay scroll model
 * (WWDC Designing Fluid Interfaces).
 */
export function projectSwipeDisplacement(
  velocityPxPerSec: number,
  decelerationRate = SWIPE_DECELERATION_RATE
): number {
  if (!Number.isFinite(velocityPxPerSec) || velocityPxPerSec === 0) {
    return 0;
  }
  return (
    ((velocityPxPerSec / 1000) * decelerationRate) / (1 - decelerationRate)
  );
}

/**
 * Decides whether releasing a rightward swipe commits back-navigation or snaps back.
 */
export function shouldCommitSwipeBack({
  dragX,
  velocityPxPerSec,
  viewportWidth,
}: {
  dragX: number;
  velocityPxPerSec: number;
  viewportWidth: number;
}): boolean {
  if (!Number.isFinite(dragX) || dragX <= 0 || viewportWidth <= 0) {
    return false;
  }

  // Respect an explicit reversal flick back to the left even past the midpoint.
  if (velocityPxPerSec <= SWIPE_REVERSE_CANCEL_VELOCITY_PX_S) {
    return false;
  }

  if (dragX >= viewportWidth * SWIPE_COMMIT_DISTANCE_RATIO) {
    return true;
  }

  if (
    dragX >= SWIPE_MIN_FLICK_DISTANCE_PX &&
    velocityPxPerSec >= SWIPE_FLICK_VELOCITY_PX_S
  ) {
    const projected = dragX + projectSwipeDisplacement(velocityPxPerSec);
    return projected >= viewportWidth * SWIPE_COMMIT_DISTANCE_RATIO;
  }

  return false;
}

/**
 * Scales exit slide duration to remaining travel distance and release velocity.
 */
export function computeExitDurationMs(
  dragX: number,
  velocityPxPerSec: number,
  viewportWidth: number
): number {
  const remaining = Math.max(0, viewportWidth - dragX);
  if (remaining === 0) {
    return SWIPE_MIN_EXIT_MS;
  }
  const speed = Math.max(velocityPxPerSec, 900);
  const idealMs = (remaining / speed) * 1000;
  return Math.round(
    Math.max(SWIPE_MIN_EXIT_MS, Math.min(SWIPE_MAX_EXIT_MS, idealMs))
  );
}

/**
 * Extracts the horizontal translateX pixel value from a computed CSS matrix.
 */
export function parseTranslateX(transform: string | null | undefined): number {
  if (!transform || transform === "none") {
    return 0;
  }
  const m2d = /^matrix\(([^)]+)\)$/.exec(transform);
  if (m2d) {
    const tx = Number.parseFloat(m2d[1].split(",")[4] ?? "0");
    return Number.isFinite(tx) ? tx : 0;
  }
  const m3d = /^matrix3d\(([^)]+)\)$/.exec(transform);
  if (m3d) {
    const tx = Number.parseFloat(m3d[1].split(",")[12] ?? "0");
    return Number.isFinite(tx) ? tx : 0;
  }
  return 0;
}

const INTERACTIVE_INPUT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export function isInteractiveInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  if (INTERACTIVE_INPUT_TAGS.has(target.tagName)) {
    return true;
  }
  return target.closest("input, textarea, select, [contenteditable='true']") !== null;
}

/**
 * Returns true if the touch started inside an element that scrolls horizontally
 * (such as wide code blocks or article tables) so the swipe gesture yields to it.
 */
export function isInsideHorizontalScrollable(
  target: EventTarget | null,
  boundary: HTMLElement | null
): boolean {
  let node: HTMLElement | null =
    target instanceof HTMLElement
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;

  while (node && node !== boundary && node !== document.body) {
    if (node.scrollWidth > node.clientWidth + 1) {
      const overflowX = window.getComputedStyle(node).overflowX;
      if (overflowX === "auto" || overflowX === "scroll") {
        return true;
      }
    }
    node = node.parentElement;
  }

  return false;
}

export function hasActiveTextSelection(): boolean {
  if (typeof window === "undefined" || typeof window.getSelection !== "function") {
    return false;
  }
  const selection = window.getSelection();
  return Boolean(selection && !selection.isCollapsed && selection.toString().length > 0);
}
