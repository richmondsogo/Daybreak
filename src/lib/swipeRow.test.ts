import { describe, expect, it } from "vitest";
import {
  applyRowRubberBand,
  computeRowRevealProgress,
  detectRowSwipeAxis,
  isRowSwipeArmed,
  resolveRowSwipeCommit,
  SWIPE_ROW_COMMIT_DISTANCE_PX,
  SWIPE_ROW_MAX_DRAG_PX,
} from "./swipeRow";

describe("swipeRow gesture math", () => {
  it("locks bidirectional horizontal swipes and yields to vertical scrolling", () => {
    expect(detectRowSwipeAxis(4, 2)).toBe("pending");
    expect(detectRowSwipeAxis(18, 4)).toBe("horizontal");
    expect(detectRowSwipeAxis(-18, -5)).toBe("horizontal");
    expect(detectRowSwipeAxis(8, 16)).toBe("vertical");
    expect(detectRowSwipeAxis(-10, 12)).toBe("vertical");
  });

  it("tracks 1:1 up to commit distance and rubber-bands smoothly past it", () => {
    expect(applyRowRubberBand(0)).toBe(0);
    expect(applyRowRubberBand(40)).toBe(40);
    expect(applyRowRubberBand(-84)).toBe(-84);

    const overRight = applyRowRubberBand(180);
    expect(overRight).toBeGreaterThan(SWIPE_ROW_COMMIT_DISTANCE_PX);
    expect(overRight).toBeLessThan(SWIPE_ROW_MAX_DRAG_PX);

    const overLeft = applyRowRubberBand(-180);
    expect(overLeft).toBeLessThan(-SWIPE_ROW_COMMIT_DISTANCE_PX);
    expect(overLeft).toBeGreaterThan(-SWIPE_ROW_MAX_DRAG_PX);
  });

  it("computes reveal progress and armed state monotonically", () => {
    expect(computeRowRevealProgress(0)).toBe(0);
    expect(computeRowRevealProgress(12)).toBe(0);
    expect(computeRowRevealProgress(48)).toBeCloseTo(0.5, 2);
    expect(computeRowRevealProgress(84)).toBe(1);
    expect(computeRowRevealProgress(-120)).toBe(1);

    expect(isRowSwipeArmed(83)).toBe(false);
    expect(isRowSwipeArmed(84)).toBe(true);
    expect(isRowSwipeArmed(-84)).toBe(true);
  });

  it("commits read on right swipe, save on left swipe, supports fast flicks, and honors reversal cancels", () => {
    expect(resolveRowSwipeCommit({ dragX: 86, velocityPxPerSec: 0 })).toBe("read");
    expect(resolveRowSwipeCommit({ dragX: -86, velocityPxPerSec: 0 })).toBe("save");

    // Below threshold without velocity cancels
    expect(resolveRowSwipeCommit({ dragX: 50, velocityPxPerSec: 120 })).toBeNull();
    expect(resolveRowSwipeCommit({ dragX: -50, velocityPxPerSec: -120 })).toBeNull();

    // Fast flick commits even before full distance
    expect(resolveRowSwipeCommit({ dragX: 40, velocityPxPerSec: 520 })).toBe("read");
    expect(resolveRowSwipeCommit({ dragX: -40, velocityPxPerSec: -520 })).toBe("save");

    // Reversing direction cancels even past threshold
    expect(resolveRowSwipeCommit({ dragX: 95, velocityPxPerSec: -300 })).toBeNull();
    expect(resolveRowSwipeCommit({ dragX: -95, velocityPxPerSec: 300 })).toBeNull();
  });
});
