export const PULL_SEARCH_LOCK_PX = 12;
export const PULL_SEARCH_VERTICAL_RATIO = 1.4;
export const PULL_SEARCH_THRESHOLD_PX = 56;
export const PULL_SEARCH_MAX_PX = 96;
export const PULL_SEARCH_REVEAL_START_PX = 10;
export const PULL_SEARCH_PULL_GAIN = 0.62;
export const PULL_SEARCH_MIN_FLICK_PX = 28;
export const PULL_SEARCH_FLICK_VELOCITY_PX_S = 400;

export type PullSearchLock = "pending" | "pull" | "ignored";

/**
 * Locks downward pull-to-search only when vertical downward intent dominates,
 * yielding immediately to horizontal row swipes or upward list scrolling.
 */
export function detectPullSearchLock(dx: number, dy: number): PullSearchLock {
  const distance = Math.hypot(dx, dy);
  if (distance < PULL_SEARCH_LOCK_PX) {
    return "pending";
  }
  if (dy > 0 && dy >= Math.abs(dx) * PULL_SEARCH_VERTICAL_RATIO) {
    return "pull";
  }
  return "ignored";
}

/**
 * Tracks smoothly at 0.62x up to the 56px arming threshold (~90px thumb pull,
 * matching iOS Spotlight), then applies progressive Apple rubber-banding toward 96px.
 */
export function applyPullRubberBand(rawDy: number): number {
  if (!Number.isFinite(rawDy) || rawDy <= 0) {
    return 0;
  }
  const linear = rawDy * PULL_SEARCH_PULL_GAIN;
  if (linear <= PULL_SEARCH_THRESHOLD_PX) {
    return linear;
  }
  const overshoot = linear - PULL_SEARCH_THRESHOLD_PX;
  const span = PULL_SEARCH_MAX_PX - PULL_SEARCH_THRESHOLD_PX;
  const constant = 0.55;
  const damped = (overshoot * span * constant) / (span + constant * overshoot);
  return PULL_SEARCH_THRESHOLD_PX + damped;
}

export function computePullSearchProgress(pullY: number): number {
  if (pullY <= PULL_SEARCH_REVEAL_START_PX) return 0;
  const span = PULL_SEARCH_THRESHOLD_PX - PULL_SEARCH_REVEAL_START_PX;
  return Math.max(0, Math.min(1, (pullY - PULL_SEARCH_REVEAL_START_PX) / span));
}

export function isPullSearchArmed(pullY: number): boolean {
  return pullY >= PULL_SEARCH_THRESHOLD_PX;
}

export function shouldOpenQuickJumpOnPullRelease({
  pullY,
  velocityY,
}: {
  pullY: number;
  velocityY: number;
}): boolean {
  if (!Number.isFinite(pullY) || pullY <= 0) {
    return false;
  }
  if (velocityY <= -220) {
    return false;
  }
  if (pullY >= PULL_SEARCH_THRESHOLD_PX) {
    return true;
  }
  return (
    pullY >= PULL_SEARCH_MIN_FLICK_PX &&
    velocityY >= PULL_SEARCH_FLICK_VELOCITY_PX_S
  );
}
