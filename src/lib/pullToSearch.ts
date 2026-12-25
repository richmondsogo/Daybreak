export const PULL_SEARCH_LOCK_PX = 8;
export const PULL_SEARCH_VERTICAL_RATIO = 1.15;
export const PULL_SEARCH_THRESHOLD_PX = 66;
export const PULL_SEARCH_MAX_PX = 160;
export const PULL_SEARCH_REVEAL_START_PX = 10;
export const PULL_SEARCH_PULL_GAIN = 0.78;
export const PULL_SEARCH_MIN_FLICK_PX = 28;
export const PULL_SEARCH_FLICK_VELOCITY_PX_S = 360;

export type PullSearchLock = "pending" | "pull" | "ignored";

/**
 * Locks downward pull-to-search when vertical downward intent dominates
 * (forgiving of one-handed thumb arcs), yielding to horizontal row swipes
 * and upward list scrolling.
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
 * Smooth 0.78x follow up to the 66px arming threshold (~85px thumb drag),
 * then generous Apple rubber-banding all the way to 160px so pulling down
 * has ample physical allowance and never feels cramped.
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
  const constant = 0.6;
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
