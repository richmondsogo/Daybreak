import { projectSwipeDisplacement } from "./swipeBack";

export const SWIPE_ROW_LOCK_DISTANCE_PX = 6;
export const SWIPE_ROW_HORIZONTAL_RATIO = 1.2;

/** Held-open resting width revealing the tappable Read / Save action button. */
export const SWIPE_ROW_HOLD_OFFSET_PX = 88;
/** Drag distance past which releasing from closed snaps and holds open. */
export const SWIPE_ROW_HOLD_THRESHOLD_PX = 36;
/** Drag distance past which releasing triggers an immediate full-swipe commit. */
export const SWIPE_ROW_FULL_COMMIT_PX = 140;
export const SWIPE_ROW_MIN_FULL_COMMIT_PX = 128;
export const SWIPE_ROW_MAX_FULL_COMMIT_PX = 164;
export const SWIPE_ROW_FULL_HYSTERESIS_PX = 14;

export const SWIPE_ROW_REVEAL_START_PX = 6;
export const SWIPE_ROW_FLICK_HOLD_VELOCITY_PX_S = 280;
export const SWIPE_ROW_FLICK_CLOSE_VELOCITY_PX_S = 220;
export const SWIPE_ROW_FLICK_FULL_VELOCITY_PX_S = 820;
export const SWIPE_ROW_REVERSE_CANCEL_VELOCITY_PX_S = 240;

export type SwipeRowAxisLock = "pending" | "horizontal" | "vertical";
export type SwipeRowAction = "read" | "save";
export type SwipeRowOpenSide = "closed" | "left" | "right";

export type SwipeRowReleaseOutcome =
  | { type: "close" }
  | { type: "hold"; side: "left" | "right"; offset: number }
  | { type: "commit"; action: SwipeRowAction };

/**
 * Computes the full-swipe commit threshold scaled comfortably to row width (~38%)
 * so full swipes feel natural and effortless on one-handed phones.
 */
export function getFullSwipeThresholdPx(rowWidth?: number): number {
  if (!rowWidth || !Number.isFinite(rowWidth) || rowWidth <= 0) {
    return SWIPE_ROW_FULL_COMMIT_PX;
  }
  return Math.round(
    Math.max(
      SWIPE_ROW_MIN_FULL_COMMIT_PX,
      Math.min(SWIPE_ROW_MAX_FULL_COMMIT_PX, rowWidth * 0.38)
    )
  );
}

/**
 * Locks bidirectional horizontal row swipes quickly while yielding to vertical
 * list scrolling whenever vertical motion dominates.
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
 * Silky 1:1 tracking all the way through the full-swipe threshold (zero clumsy
 * mid-swipe friction), with soft Apple rubber-banding only past full commit.
 */
export function applyRowRubberBand(rawDx: number, rowWidth = 360): number {
  if (!Number.isFinite(rawDx) || rawDx === 0) {
    return 0;
  }
  const sign = Math.sign(rawDx);
  const abs = Math.abs(rawDx);
  const fullThreshold = getFullSwipeThresholdPx(rowWidth);

  if (abs <= fullThreshold) {
    return rawDx;
  }

  const overshoot = abs - fullThreshold;
  const maxSpan = Math.max(72, rowWidth * 0.3);
  const constant = 0.55;
  const damped =
    (overshoot * maxSpan * constant) / (maxSpan + constant * overshoot);
  return sign * (fullThreshold + damped);
}

/**
 * Normalized 0..1 progress used to continuously fade/lift the revealed tray
 * while opening from closed toward the held-open detent.
 */
export function computeRowRevealProgress(dragX: number): number {
  const abs = Math.abs(dragX);
  if (abs <= SWIPE_ROW_REVEAL_START_PX) return 0;
  const span = SWIPE_ROW_HOLD_OFFSET_PX - SWIPE_ROW_REVEAL_START_PX;
  return Math.max(0, Math.min(1, (abs - SWIPE_ROW_REVEAL_START_PX) / span));
}

export function isRowHoldArmed(dragX: number): boolean {
  return Math.abs(dragX) >= SWIPE_ROW_HOLD_THRESHOLD_PX;
}

export function isRowFullSwipeArmed(dragX: number, rowWidth = 360): boolean {
  return Math.abs(dragX) >= getFullSwipeThresholdPx(rowWidth);
}

/**
 * Evaluates full-swipe arming with hysteresis so thumb tremor right on the
 * boundary never flickers the inverted state back and forth.
 */
export function resolveRowFullSwipeArmed(
  dragX: number,
  wasFullArmed: boolean,
  rowWidth = 360
): boolean {
  const fullThreshold = getFullSwipeThresholdPx(rowWidth);
  const abs = Math.abs(dragX);
  if (wasFullArmed) {
    return abs >= Math.max(SWIPE_ROW_HOLD_OFFSET_PX, fullThreshold - SWIPE_ROW_FULL_HYSTERESIS_PX);
  }
  return abs >= fullThreshold;
}

/**
 * Resolves two-stage release outcome:
 * 1. Past full-swipe threshold (or hard full-commit flick) → immediate `commit`
 *    (`"read"` rightward, `"save"` leftward) and snap home.
 * 2. Past hold threshold (or light opening flick) → `hold` open at `±88px` so
 *    the user can deliberately tap Read or Save.
 * 3. Pull back or reversal flick → `close` smoothly to `0px`.
 */
export function resolveRowSwipeRelease({
  dragX,
  velocityPxPerSec,
  startedOpenSide = "closed",
  rowWidth = 360,
}: {
  dragX: number;
  velocityPxPerSec: number;
  startedOpenSide?: SwipeRowOpenSide;
  rowWidth?: number;
}): SwipeRowReleaseOutcome {
  if (!Number.isFinite(dragX) || dragX === 0) {
    return { type: "close" };
  }

  const direction = Math.sign(dragX);
  const absDrag = Math.abs(dragX);
  const signedVelocity = velocityPxPerSec * direction;
  const side: "left" | "right" = direction > 0 ? "left" : "right";
  const action: SwipeRowAction = direction > 0 ? "read" : "save";
  const fullThreshold = getFullSwipeThresholdPx(rowWidth);

  if (signedVelocity <= -SWIPE_ROW_REVERSE_CANCEL_VELOCITY_PX_S) {
    if (
      startedOpenSide === "closed" &&
      absDrag >= SWIPE_ROW_HOLD_OFFSET_PX + 20 &&
      signedVelocity > -480
    ) {
      return {
        type: "hold",
        side,
        offset: direction * SWIPE_ROW_HOLD_OFFSET_PX,
      };
    }
    return { type: "close" };
  }

  // Stage 2: Full-swipe immediate commit
  const fullByDistance = absDrag >= fullThreshold;
  const fullByHardFlick =
    absDrag >= SWIPE_ROW_HOLD_OFFSET_PX + 8 &&
    signedVelocity >= SWIPE_ROW_FLICK_FULL_VELOCITY_PX_S &&
    absDrag + projectSwipeDisplacement(signedVelocity) >= fullThreshold;

  if (fullByDistance || fullByHardFlick) {
    return { type: "commit", action };
  }

  // If the row started already held open and the user nudged it back, close cleanly.
  if (startedOpenSide === side) {
    if (
      absDrag < SWIPE_ROW_HOLD_OFFSET_PX - 20 ||
      signedVelocity <= -SWIPE_ROW_FLICK_CLOSE_VELOCITY_PX_S
    ) {
      return { type: "close" };
    }
    return {
      type: "hold",
      side,
      offset: direction * SWIPE_ROW_HOLD_OFFSET_PX,
    };
  }

  // Stage 1: Hold open at ±88px
  const holdByDistance = absDrag >= SWIPE_ROW_HOLD_THRESHOLD_PX;
  const holdByFlick =
    absDrag >= 16 && signedVelocity >= SWIPE_ROW_FLICK_HOLD_VELOCITY_PX_S;

  if (holdByDistance || holdByFlick) {
    return {
      type: "hold",
      side,
      offset: direction * SWIPE_ROW_HOLD_OFFSET_PX,
    };
  }

  return { type: "close" };
}
