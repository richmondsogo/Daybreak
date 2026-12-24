// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import {
  computeExitDurationMs,
  computeSwipeVelocity,
  detectSwipeDirection,
  isInsideHorizontalScrollable,
  isInteractiveInputTarget,
  parseTranslateX,
  projectSwipeDisplacement,
  shouldCommitSwipeBack,
  SWIPE_MAX_EXIT_MS,
  SWIPE_MIN_EXIT_MS,
} from "./swipeBack";

describe("swipeBack", () => {
  it("locks direction only past hysteresis and requires rightward dominance", () => {
    expect(detectSwipeDirection(5, 2)).toBe("pending");
    expect(detectSwipeDirection(20, 4)).toBe("horizontal");
    expect(detectSwipeDirection(-25, 2)).toBe("vertical");
    expect(detectSwipeDirection(14, 14)).toBe("vertical");
    expect(detectSwipeDirection(4, 24)).toBe("vertical");
  });

  it("computes recent velocity and zeroes stale velocity after a pause", () => {
    expect(
      computeSwipeVelocity(
        [
          { x: 0, t: 0 },
          { x: 60, t: 100 },
        ],
        110
      )
    ).toBeCloseTo(600, 1);

    // Pausing for > 100ms before lifting the finger cancels flick momentum.
    expect(
      computeSwipeVelocity(
        [
          { x: 0, t: 0 },
          { x: 60, t: 100 },
        ],
        350
      )
    ).toBe(0);
  });

  it("projects momentum and commits or cancels using distance and velocity", () => {
    expect(projectSwipeDisplacement(500)).toBeGreaterThan(100);

    // Past 32% of a 375px screen commits even when released slowly.
    expect(
      shouldCommitSwipeBack({
        dragX: 130,
        velocityPxPerSec: 10,
        viewportWidth: 375,
      })
    ).toBe(true);

    // Quick rightward flick commits even before the 32% midpoint.
    expect(
      shouldCommitSwipeBack({
        dragX: 45,
        velocityPxPerSec: 650,
        viewportWidth: 375,
      })
    ).toBe(true);

    // Short slow drag cancels back to the article.
    expect(
      shouldCommitSwipeBack({
        dragX: 40,
        velocityPxPerSec: 80,
        viewportWidth: 375,
      })
    ).toBe(false);

    // Reversing back left cancels even past the midpoint.
    expect(
      shouldCommitSwipeBack({
        dragX: 200,
        velocityPxPerSec: -400,
        viewportWidth: 375,
      })
    ).toBe(false);
  });

  it("scales exit duration within safe bounds and parses CSS matrix transforms", () => {
    const fast = computeExitDurationMs(120, 1800, 375);
    const slow = computeExitDurationMs(40, 200, 375);
    expect(fast).toBeGreaterThanOrEqual(SWIPE_MIN_EXIT_MS);
    expect(fast).toBeLessThanOrEqual(SWIPE_MAX_EXIT_MS);
    expect(slow).toBe(SWIPE_MAX_EXIT_MS);

    expect(parseTranslateX("none")).toBe(0);
    expect(parseTranslateX("matrix(1, 0, 0, 1, 84.5, 0)")).toBe(84.5);
    expect(
      parseTranslateX("matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 120, 0, 0, 1)")
    ).toBe(120);
  });

  it("guards interactive inputs and horizontally scrollable containers", () => {
    const input = document.createElement("input");
    const div = document.createElement("div");
    expect(isInteractiveInputTarget(input)).toBe(true);
    expect(isInteractiveInputTarget(div)).toBe(false);

    const main = document.createElement("main");
    const pre = document.createElement("pre");
    pre.style.overflowX = "auto";
    const code = document.createElement("code");
    pre.appendChild(code);
    main.appendChild(pre);
    document.body.appendChild(main);

    Object.defineProperty(pre, "scrollWidth", { configurable: true, value: 600 });
    Object.defineProperty(pre, "clientWidth", { configurable: true, value: 300 });
    expect(isInsideHorizontalScrollable(code, main)).toBe(true);

    Object.defineProperty(pre, "scrollWidth", { configurable: true, value: 300 });
    expect(isInsideHorizontalScrollable(code, main)).toBe(false);

    main.remove();
  });
});
