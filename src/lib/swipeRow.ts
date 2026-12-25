import { projectSwipeDisplacement } from "./swipeBack";

export const SWIPE_ROW_LOCK_DISTANCE_PX = 10;
export const SWIPE_ROW_HORIZONTAL_RATIO = 1.4;

/** Held-open resting width revealing the tappable Read / Save action button. */
export const SWIPE_ROW_HOLD_OFFSET_PX = 88;
/** Drag distance past which releasing from closed snaps and holds open. */
export const SWIPE_ROW_HOLD_THRESHOLD_PX = 44;
/** Drag distance past which releasing triggers an immediate full-swipe commit. */
export const SWIPE_ROW_FULL_COMMIT_PX = 168;
export const SWIPE_ROW_MIN_FULL_COMMIT_PX = 148;
export const SWIPE_ROW_MAX_FULL_COMMIT_PX = 192;

export const SWIPE_ROW_REVEAL_START_PX = 8;
export const SWIPE_ROW_FLICK_HOLD_VELOCITY_PX_S = 340;
export const SWIPE_ROW_FLICK_CLOSE_VELOCITY_PX_S = 260;
export const SWIPE_ROW_FLICK_FULL_VELOCITY_PX_S = 950;
export const SWIPE_ROW_REVERSE_CANCEL_VELOCITY_PX_S = 240;

export type SwipeRowAxisLock = "pending" | "horizontal" | "vertical";
export type SwipeRowAction = "read" | "save";
export type SwipeRowOpenSide = "closed" | "left" | "right";

export type SwipeRowReleaseOutcome =
  | { type: "close" }
  | { type: "hold"; side: "left" | "right"; offset: number }
  | { type: "commit"; action: SwipeRowAction };

/**
 * Computes the full-swipe commit threshold scaled to row width so small and
 * large phones both feel comfortable without over-reaching the thumb.
 */
export function getFullSwipeThresholdPx(rowWidth?: number): number {
  if (!rowWidth || !Number.isFinite(rowWidth) || rowWidth <= 0) {
    return SWIPE_ROW_FULL_COMMIT_PX;
  }
  return Math.round(
    Math.max(
      SWIPE_ROW_MIN_FULL_COMMIT_PX,
      Math.min(SWIPE_ROW_MAX_FULL_COMMIT_PX, rowWidth * 0.46)
    )
  );
}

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
 * Two-stage tactile resistance curve:
 * - 0 → holdOffset (88px): 1:1 glued to the thumb.
 * - holdOffset → fullThreshold (~168px): slight tactile resistance (0.88x) so the
 *   user feels the reveal detent before deliberately pulling into full-swipe commit.
 * - past fullThreshold: progressive Apple rubber-banding toward the row edge.
 */
export function applyRowRubberBand(rawDx: number, rowWidth = 360): number {
  if (!Number.isFinite(rawDx) || rawDx === 0) {
    return 0;
  }
  const sign = Math.sign(rawDx);
  const abs = Math.abs(rawDx);
  const fullThreshold = getFullSwipeThresholdPx(rowWidth);

  if (abs <= SWIPE_ROW_HOLD_OFFSET_PX) {
    return rawDx;
  }

  const rawToFull =
    SWIPE_ROW_HOLD_OFFSET_PX + (fullThreshold - SWIPE_ROW_HOLD_OFFSET_PX) / 0.88;
  if (abs <= rawToFull) {
    const mapped =
      SWIPE_ROW_HOLD_OFFSET_PX + (abs - SWIPE_ROW_HOLD_OFFSET_PX) * 0.88;
    return sign * mapped;
  }

  const overshoot = abs - rawToFull;
  const maxSpan = Math.max(64, rowWidth * 0.28);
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
 * Resolves two-stage release outcome:
 * 1. Past full-swipe threshold (or hard full-commit flick) → immediate `commit`
 *    (`"read"` rightward, `"save"` leftward) and snap home.
 * 2. Past hold threshold (or opening flick) → `hold` open at `±88px` so the user
 *    can inspect and tap the revealed action button deliberately.
 * 3. Reversal flick or pull back toward rest → `close` smoothly to `0px`.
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

  // Explicit reversal back toward rest cancels commit/hold cleanly.
  if (signedVelocity <= -SWIPE_ROW_REVERSE_CANCEL_VELOCITY_PX_S) {
    // If dragged back from full-swipe zone while still comfortably past hold offset, settle cleanly on hold
    // only when not already flicking strongly closed.
    if (
      startedOpenSide === "closed" &&
      absDrag >= SWIPE_ROW_HOLD_OFFSET_PX + 24 &&
      signedVelocity > -500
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
    absDrag >= SWIPE_ROW_HOLD_OFFSET_PX + 12 &&
    signedVelocity >= SWIPE_ROW_FLICK_FULL_VELOCITY_PX_S &&
    absDrag + projectSwipeDisplacement(signedVelocity) >= fullThreshold;

  if (fullByDistance || fullByHardFlick) {
    return { type: "commit", action };
  }

  // If the row started already open on this side and user nudged it back below hold threshold, close it.
  if (startedOpenSide === side) {
    if (
      absDrag < SWIPE_ROW_HOLD_OFFSET_PX - 22 ||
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

  // Stage 1: Hold open to expose the tappable action button
  const holdByDistance = absDrag >= SWIPE_ROW_HOLD_THRESHOLD_PX;
  const holdByFlick =
    absDrag >= 20 && signedVelocity >= SWIPE_ROW_FLICK_HOLD_VELOCITY_PX_S;

  if (holdByDistance || holdByFlick) {
    return {
      type: "hold",
      side,
      offset: direction * SWIPE_ROW_HOLD_OFFSET_PX,
    };
  }

  return { type: "close" };
}
