import { projectSwipeDisplacement } from "./swipeBack";

export const SWIPE_ROW_LOCK_DISTANCE_PX = 10;
export const SWIPE_ROW_HORIZONTAL_RATIO = 1.4;
export const SWIPE_ROW_COMMIT_DISTANCE_PX = 84;
export const SWIPE_ROW_MAX_DRAG_PX = 132;
export const SWIPE_ROW_REVEAL_START_PX = 12;
export const SWIPE_ROW_MIN_FLICK_DISTANCE_PX = 34;
export const SWIPE_ROW_FLICK_VELOCITY_PX_S = 440;
export const SWIPE_ROW_REVERSE_CANCEL_VELOCITY_PX_S = 240;
export const SWIPE_ROW_SNAP_BACK_MS = 220;

export type SwipeRowAxisLock = "pending" | "horizontal" | "vertical";
export type SwipeRowAction = "read" | "save";

/**
 * Locks bidirectional horizontal row swipes past hysteresis while yielding
 * immediately to vertical list scrolling whenever vertical motion dominates.
 */
export function detectRowSwipeAxis(dx: number, dy: number): SwipeRowAxisLock {
  const distance = Math.hypot(dx, dy);
  if (distance < SWIPE_ROW_LOCK_DISTANCE_PX) {
    return "pending";
  }
  if (Math.abs(dx) >= Math.abs(dy) * SWIPE_ROW_HORIZONTAL_RATIO) {
    return "horizontal";
  }
  return "vertical";
}

/**
 * Tracks 1:1 up to the commit threshold, then applies progressive Apple-style
 * rubber-band resistance so the row feels physical rather than hitting a hard stop.
 */
export function applyRowRubberBand(rawDx: number): number {
  if (!Number.isFinite(rawDx) || rawDx === 0) {
    return 0;
  }
  const sign = Math.sign(rawDx);
  const abs = Math.abs(rawDx);
  if (abs <= SWIPE_ROW_COMMIT_DISTANCE_PX) {
    return rawDx;
  }
  const overshoot = abs - SWIPE_ROW_COMMIT_DISTANCE_PX;
  const span = SWIPE_ROW_MAX_DRAG_PX - SWIPE_ROW_COMMIT_DISTANCE_PX;
  const constant = 0.55;
  const damped = (overshoot * span * constant) / (span + constant * overshoot);
  return sign * (SWIPE_ROW_COMMIT_DISTANCE_PX + damped);
}

/**
 * Normalized 0..1 progress used to continuously fade/lift the revealed tray
 * while the finger moves.
 */
export function computeRowRevealProgress(dragX: number): number {
  const abs = Math.abs(dragX);
  if (abs <= SWIPE_ROW_REVEAL_START_PX) return 0;
  const span = SWIPE_ROW_COMMIT_DISTANCE_PX - SWIPE_ROW_REVEAL_START_PX;
  return Math.max(0, Math.min(1, (abs - SWIPE_ROW_REVEAL_START_PX) / span));
}

export function isRowSwipeArmed(dragX: number): boolean {
  return Math.abs(dragX) >= SWIPE_ROW_COMMIT_DISTANCE_PX;
}

/**
 * Resolves whether releasing a horizontal row swipe commits an action:
 * - Rightward (`dragX > 0`) → `"read"` (toggle local read/unread)
 * - Leftward (`dragX < 0`) → `"save"` (toggle local save + offline cache)
 * Respects reversal flicks so users can cancel mid-gesture without misfiring.
 */
export function resolveRowSwipeCommit({
  dragX,
  velocityPxPerSec,
}: {
  dragX: number;
  velocityPxPerSec: number;
}): SwipeRowAction | null {
  if (!Number.isFinite(dragX) || dragX === 0) {
    return null;
  }

  const direction = Math.sign(dragX);
  const signedVelocity = velocityPxPerSec * direction;

  // Explicit reversal back toward rest always cancels.
  if (signedVelocity <= -SWIPE_ROW_REVERSE_CANCEL_VELOCITY_PX_S) {
    return null;
  }

  const absDrag = Math.abs(dragX);
  const committedByDistance = absDrag >= SWIPE_ROW_COMMIT_DISTANCE_PX;
  const committedByFlick =
    absDrag >= SWIPE_ROW_MIN_FLICK_DISTANCE_PX &&
    signedVelocity >= SWIPE_ROW_FLICK_VELOCITY_PX_S &&
    absDrag + projectSwipeDisplacement(signedVelocity) >=
      SWIPE_ROW_COMMIT_DISTANCE_PX;

  if (!committedByDistance && !committedByFlick) {
    return null;
  }

  return direction > 0 ? "read" : "save";
}
