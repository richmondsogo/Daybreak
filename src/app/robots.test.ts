import { describe, expect, it } from "vitest";
import robots, { BLOCKED_CRAWLER_USER_AGENTS } from "./robots";

describe("robots.txt rules", () => {
  it("blocks meta-webindexer and AI scrapers while keeping search engines and social link previewers allowed", () => {
    const config = robots();
    expect(Array.isArray(config.rules)).toBe(true);
    const rules = Array.isArray(config.rules) ? config.rules : [config.rules];

    const blockedRule = rules.find(
      (rule) =>
        Array.isArray(rule.userAgent) &&
        rule.userAgent.includes("meta-webindexer")
    );
    expect(blockedRule).toBeDefined();
    expect(blockedRule?.disallow).toBe("/");

    // Social link previewers and search engines must never appear in the block list.
    for (const allowedAgent of [
      "Googlebot",
      "Bingbot",
      "Applebot",
      "DuckDuckBot",
      "facebookexternalhit",
      "Twitterbot",
      "Slackbot",
    ]) {
      expect(BLOCKED_CRAWLER_USER_AGENTS).not.toContain(allowedAgent);
    }

    const defaultRule = rules.find((rule) => rule.userAgent === "*");
    expect(defaultRule).toBeDefined();
    expect(defaultRule?.allow).toBe("/");
    expect(defaultRule?.disallow).toEqual(["/offline", "/style-guide"]);
  });
});
