import { describe, it, expect } from "vitest";
import {
  isValidNewsletterEmail,
  subscribeToNewsletter,
  formatDigestPreviewDate,
  NEWSLETTER_DISMISSED_STORAGE_KEY,
  NEWSLETTER_DISMISSED_EVENT,
} from "./newsletter";

describe("newsletter lib", () => {
  it("validates standard emails and trims surrounding whitespace", () => {
    expect(isValidNewsletterEmail("reader@example.com")).toBe(true);
    expect(isValidNewsletterEmail("  reader+digest@sub.example.co  ")).toBe(true);
    expect(isValidNewsletterEmail("")).toBe(false);
    expect(isValidNewsletterEmail("   ")).toBe(false);
    expect(isValidNewsletterEmail("not-an-email")).toBe(false);
    expect(isValidNewsletterEmail("foo@bar")).toBe(false);
  });

  it("returns subscribed with normalized lowercase email for valid input", async () => {
    const res = await subscribeToNewsletter("  Reader@Example.COM ");
    expect(res).toEqual({ status: "subscribed", email: "reader@example.com" });
  });

  it("returns invalid with a user-facing message for malformed input", async () => {
    const res = await subscribeToNewsletter("not-valid");
    expect(res.status).toBe("invalid");
    if (res.status === "invalid") {
      expect(res.message.length).toBeGreaterThan(0);
    }
  });

  it("formats preview dates as weekday, month day in en-US UTC", () => {
    const date = new Date("2026-12-13T12:00:00.000Z");
    expect(formatDigestPreviewDate(date)).toBe("Sunday, December 13");
  });

  it("exports stable storage key and same-tab sync event names", () => {
    expect(NEWSLETTER_DISMISSED_STORAGE_KEY).toBe("daybreak_newsletter_dismissed");
    expect(NEWSLETTER_DISMISSED_EVENT).toBe("daybreak:newsletter-dismissed");
  });
});
