import { describe, expect, it } from "vitest";
import { getIdlePrefetchPlan } from "./prefetchStrategy";

describe("getIdlePrefetchPlan", () => {
  it("disables speculative prefetching and image prewarming when saveData is enabled", () => {
    expect(
      getIdlePrefetchPlan({ saveData: true, effectiveType: "4g" })
    ).toEqual({
      routeCount: 0,
      imageCount: 0,
      staggerMs: 0,
      allowIntentImagePrewarm: false,
    });
  });

  it("disables speculative prefetching on 2g and slow-2g connections", () => {
    expect(getIdlePrefetchPlan({ effectiveType: "slow-2g" })).toEqual({
      routeCount: 0,
      imageCount: 0,
      staggerMs: 0,
      allowIntentImagePrewarm: false,
    });
    expect(getIdlePrefetchPlan({ effectiveType: "2g" })).toEqual({
      routeCount: 0,
      imageCount: 0,
      staggerMs: 0,
      allowIntentImagePrewarm: false,
    });
  });

  it("limits 3g prefetching to staggered text routes with no hero image downloads", () => {
    expect(getIdlePrefetchPlan({ effectiveType: "3g" })).toEqual({
      routeCount: 3,
      imageCount: 0,
      staggerMs: 150,
      allowIntentImagePrewarm: false,
    });
  });

  it("uses staggered route and light hero image prewarming on 4g or unknown connections", () => {
    const expected = {
      routeCount: 6,
      imageCount: 2,
      staggerMs: 80,
      allowIntentImagePrewarm: true,
    };
    expect(getIdlePrefetchPlan({ effectiveType: "4g" })).toEqual(expected);
    expect(getIdlePrefetchPlan(undefined)).toEqual(expected);
  });
});
