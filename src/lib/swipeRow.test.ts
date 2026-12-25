import { describe, expect, it } from "vitest";
import {
  applyRowRubberBand,
  computeRowRevealProgress,
  detectRowSwipeAxis,
  getFullSwipeThresholdPx,
  isRowFullSwipeArmed,
  isRowHoldArmed,
  resolveRowFullSwipeArmed,
  resolveRowSwipeRelease,
  SWIPE_ROW_FULL_HYSTERESIS_PX,
  SWIPE_ROW_HOLD_OFFSET_PX,
} from "./swipeRow";

describe("swipeRow two-stage gesture math", () => {
  it("locks bidirectional horizontal swipes quickly and yields to vertical scrolling", () => {
    expect(detectRowSwipeAxis(3, 1)).toBe("pending");
    expect(detectRowSwipeAxis(14, 4)).toBe("horizontal");
    expect(detectRowSwipeAxis(-14, -4)).toBe("horizontal");
    expect(detectRowSwipeAxis(6, 14)).toBe("vertical");
    expect(detectRowSwipeAxis(-8, 12)).toBe("vertical");
  });

  it("tracks buttery 1:1 through full-swipe commit and rubber-bands softly past it", () => {
    const fullThreshold = getFullSwipeThresholdPx(360);
    expect(applyRowRubberBand(0)).toBe(0);
    expect(applyRowRubberBand(60, 360)).toBe(60);
    expect(applyRowRubberBand(-SWIPE_ROW_HOLD_OFFSET_PX, 360)).toBe(
      -SWIPE_ROW_HOLD_OFFSET_PX
    );
    expect(applyRowRubberBand(fullThreshold, 360)).toBe(fullThreshold);

    const overRight = applyRowRubberBand(320, 360);
    expect(overRight).toBeGreaterThan(fullThreshold);
    expect(overRight).toBeLessThan(320);

    const overLeft = applyRowRubberBand(-320, 360);
    expect(overLeft).toBeLessThan(-fullThreshold);
    expect(overLeft).toBeGreaterThan(-320);
  });

  it("computes reveal progress, hold arming, and full-swipe arming monotonically", () => {
    expect(computeRowRevealProgress(0)).toBe(0);
    expect(computeRowRevealProgress(6)).toBe(0);
    expect(computeRowRevealProgress(47)).toBeCloseTo(0.5, 2);
    expect(computeRowRevealProgress(88)).toBe(1);

    expect(isRowHoldArmed(35)).toBe(false);
    expect(isRowHoldArmed(36)).toBe(true);

    const fullThreshold = getFullSwipeThresholdPx(360);
    expect(isRowFullSwipeArmed(fullThreshold - 1, 360)).toBe(false);
    expect(isRowFullSwipeArmed(fullThreshold, 360)).toBe(true);
    expect(isRowFullSwipeArmed(-fullThreshold, 360)).toBe(true);

    // Hysteresis holds armed state across minor thumb tremor until pulled back
    expect(resolveRowFullSwipeArmed(fullThreshold - 4, true, 360)).toBe(true);
    expect(
      resolveRowFullSwipeArmed(
        fullThreshold - SWIPE_ROW_FULL_HYSTERESIS_PX - 1,
        true,
        360
      )
    ).toBe(false);
    expect(resolveRowFullSwipeArmed(fullThreshold - 4, false, 360)).toBe(false);
  });

  it("holds open on partial swipe, commits on full swipe, and closes cleanly on pull-back or reversal", () => {
    expect(
      resolveRowSwipeRelease({ dragX: 68, velocityPxPerSec: 0, rowWidth: 360 })
    ).toEqual({ type: "hold", side: "left", offset: 88 });
    expect(
      resolveRowSwipeRelease({ dragX: -68, velocityPxPerSec: 0, rowWidth: 360 })
    ).toEqual({ type: "hold", side: "right", offset: -88 });

    expect(
      resolveRowSwipeRelease({ dragX: 22, velocityPxPerSec: 340, rowWidth: 360 })
    ).toEqual({ type: "hold", side: "left", offset: 88 });

    expect(
      resolveRowSwipeRelease({ dragX: 145, velocityPxPerSec: 0, rowWidth: 360 })
    ).toEqual({ type: "commit", action: "read" });
    expect(
      resolveRowSwipeRelease({ dragX: -145, velocityPxPerSec: 0, rowWidth: 360 })
    ).toEqual({ type: "commit", action: "save" });

    expect(
      resolveRowSwipeRelease({
        dragX: 105,
        velocityPxPerSec: 950,
        rowWidth: 360,
      })
    ).toEqual({ type: "commit", action: "read" });

    expect(
      resolveRowSwipeRelease({
        dragX: 50,
        velocityPxPerSec: -100,
        startedOpenSide: "left",
        rowWidth: 360,
      })
    ).toEqual({ type: "close" });

    expect(
      resolveRowSwipeRelease({
        dragX: 80,
        velocityPxPerSec: -320,
        rowWidth: 360,
      })
    ).toEqual({ type: "close" });
  });
});
