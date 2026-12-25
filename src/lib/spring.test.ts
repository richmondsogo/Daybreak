import { describe, expect, it } from "vitest";
import { stepSpring } from "./spring";

describe("spring physics", () => {
  it("converges smoothly from initial offset to target with velocity handoff", () => {
    let state = { value: 140, velocity: 320 };
    for (let i = 0; i < 90; i++) {
      state = stepSpring(state, 88, 1 / 60, {
        dampingRatio: 0.88,
        response: 0.28,
      });
    }
    expect(Math.abs(state.value - 88)).toBeLessThan(0.5);
    expect(Math.abs(state.velocity)).toBeLessThan(5);
  });

  it("preserves initial flick momentum before settling onto the target", () => {
    const firstFrame = stepSpring(
      { value: 50, velocity: 900 },
      88,
      1 / 60,
      { dampingRatio: 0.85, response: 0.28 }
    );
    expect(firstFrame.value).toBeGreaterThan(60);
    expect(firstFrame.velocity).toBeGreaterThan(0);
  });
});
