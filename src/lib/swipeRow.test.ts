import { describe, expect, it } from "vitest";
import {
  applyRowRubberBand,
  computeRowRevealProgress,
  detectRowSwipeAxis,
  getFullSwipeThresholdPx,
  isRowFullSwipeArmed,
  isRowHoldArmed,
  resolveRowSwipeRelease,
  SWIPE_ROW_HOLD_OFFSET_PX,
} from "./swipeRow";

describe("swipeRow two-stage gesture math", () => {
  it("locks bidirectional horizontal swipes and yields to vertical scrolling", () => {
    expect(detectRowSwipeAxis(4, 2)).toBe("pending");
    expect(detectRowSwipeAxis(18, 4)).toBe("horizontal");
    expect(detectRowSwipeAxis(-18, -5)).toBe("horizontal");
    expect(detectRowSwipeAxis(8, 16)).toBe("vertical");
    expect(detectRowSwipeAxis(-10, 12)).toBe("vertical");
  });

  it("tracks 1:1 to hold offset, adds subtle weight toward full swipe, and rubber-bands past commit", () => {
    expect(applyRowRubberBand(0)).toBe(0);
    expect(applyRowRubberBand(60)).toBe(60);
    expect(applyRowRubberBand(-SWIPE_ROW_HOLD_OFFSET_PX)).toBe(
      -SWIPE_ROW_HOLD_OFFSET_PX
    );

    const fullThreshold = getFullSwipeThresholdPx(360);
    const overRight = applyRowRubberBand(320, 360);
    expect(overRight).toBeGreaterThan(fullThreshold);
    expect(overRight).toBeLessThan(320);

    const overLeft = applyRowRubberBand(-320, 360);
    expect(overLeft).toBeLessThan(-fullThreshold);
    expect(overLeft).toBeGreaterThan(-320);
  });

  it("computes reveal progress, hold arming, and full-swipe arming monotonically", () => {
    expect(computeRowRevealProgress(0)).toBe(0);
    expect(computeRowRevealProgress(8)).toBe(0);
    expect(computeRowRevealProgress(48)).toBeCloseTo(0.5, 2);
    expect(computeRowRevealProgress(88)).toBe(1);

    expect(isRowHoldArmed(43)).toBe(false);
    expect(isRowHoldArmed(44)).toBe(true);

    const fullThreshold = getFullSwipeThresholdPx(360);
    expect(isRowFullSwipeArmed(fullThreshold - 1, 360)).toBe(false);
    expect(isRowFullSwipeArmed(fullThreshold, 360)).toBe(true);
    expect(isRowFullSwipeArmed(-fullThreshold, 360)).toBe(true);
  });

  it("holds open on partial swipe, commits on full swipe, and closes cleanly on pull-back or reversal", () => {
    // Stage 1: partial swipe holds open at ±88px
    expect(
      resolveRowSwipeRelease({ dragX: 72, velocityPxPerSec: 0, rowWidth: 360 })
    ).toEqual({ type: "hold", side: "left", offset: 88 });
    expect(
      resolveRowSwipeRelease({ dragX: -72, velocityPxPerSec: 0, rowWidth: 360 })
    ).toEqual({ type: "hold", side: "right", offset: -88 });

    // Light opening flick from closed holds open
    expect(
      resolveRowSwipeRelease({ dragX: 28, velocityPxPerSec: 420, rowWidth: 360 })
    ).toEqual({ type: "hold", side: "left", offset: 88 });

    // Stage 2: full swipe commits immediately
    expect(
      resolveRowSwipeRelease({ dragX: 175, velocityPxPerSec: 0, rowWidth: 360 })
    ).toEqual({ type: "commit", action: "read" });
    expect(
      resolveRowSwipeRelease({ dragX: -175, velocityPxPerSec: 0, rowWidth: 360 })
    ).toEqual({ type: "commit", action: "save" });

    // Hard flick past hold offset also full-commits
    expect(
      resolveRowSwipeRelease({
        dragX: 115,
        velocityPxPerSec: 1100,
        rowWidth: 360,
      })
    ).toEqual({ type: "commit", action: "read" });

    // Already held open + pulled back closes smoothly
    expect(
      resolveRowSwipeRelease({
        dragX: 50,
        velocityPxPerSec: -100,
        startedOpenSide: "left",
        rowWidth: 360,
      })
    ).toEqual({ type: "close" });

    // Strong reversal flick cancels
    expect(
      resolveRowSwipeRelease({
        dragX: 80,
        velocityPxPerSec: -320,
        rowWidth: 360,
      })
    ).toEqual({ type: "close" });
  });
});
