import { describe, expect, it } from "vitest";
import {
  applyPullRubberBand,
  computePullSearchProgress,
  detectPullSearchLock,
  isPullSearchArmed,
  PULL_SEARCH_MAX_PX,
  PULL_SEARCH_THRESHOLD_PX,
  shouldOpenQuickJumpOnPullRelease,
} from "./pullToSearch";

describe("pullToSearch gesture math", () => {
  it("locks downward pulls while ignoring horizontal swipes and upward scrolls", () => {
    expect(detectPullSearchLock(2, 6)).toBe("pending");
    expect(detectPullSearchLock(4, 20)).toBe("pull");
    expect(detectPullSearchLock(20, 6)).toBe("ignored");
    expect(detectPullSearchLock(0, -20)).toBe("ignored");
  });

  it("rubber-bands downward pull smoothly below PULL_SEARCH_MAX_PX", () => {
    expect(applyPullRubberBand(0)).toBe(0);
    expect(applyPullRubberBand(-20)).toBe(0);

    const mid = applyPullRubberBand(120);
    expect(mid).toBeGreaterThan(35);
    expect(mid).toBeLessThan(PULL_SEARCH_MAX_PX);

    const huge = applyPullRubberBand(800);
    expect(huge).toBeGreaterThan(mid);
    expect(huge).toBeLessThan(PULL_SEARCH_MAX_PX);
  });

  it("computes arming and release commit with flick support and reversal cancel", () => {
    expect(computePullSearchProgress(0)).toBe(0);
    expect(computePullSearchProgress(PULL_SEARCH_THRESHOLD_PX)).toBe(1);
    expect(isPullSearchArmed(PULL_SEARCH_THRESHOLD_PX - 1)).toBe(false);
    expect(isPullSearchArmed(PULL_SEARCH_THRESHOLD_PX)).toBe(true);

    expect(
      shouldOpenQuickJumpOnPullRelease({
        pullY: PULL_SEARCH_THRESHOLD_PX,
        velocityY: 0,
      })
    ).toBe(true);
    expect(
      shouldOpenQuickJumpOnPullRelease({ pullY: 36, velocityY: 500 })
    ).toBe(true);
    expect(
      shouldOpenQuickJumpOnPullRelease({ pullY: 36, velocityY: 80 })
    ).toBe(false);
    expect(
      shouldOpenQuickJumpOnPullRelease({
        pullY: PULL_SEARCH_THRESHOLD_PX + 10,
        velocityY: -260,
      })
    ).toBe(false);
  });
});
