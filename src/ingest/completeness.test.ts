import { describe, expect, it } from "vitest";
import { assessCompleteness, isBlockedOrErrorPage } from "./completeness";
import { readFileSync } from "fs";
import { join } from "path";

describe("assessCompleteness", () => {
  it("detects 'complete' on free-direct fixture", () => {
    const html = readFileSync(join(process.cwd(), "fixtures/html/free-direct.html"), "utf-8");
    expect(assessCompleteness(html)).toBe("complete");
    expect(isBlockedOrErrorPage(html)).toBe(false);
  });

  it("detects 'complete' on member-freedium-mirror fixture", () => {
    const html = readFileSync(join(process.cwd(), "fixtures/html/member-freedium-mirror.html"), "utf-8");
    expect(assessCompleteness(html)).toBe("complete");
    expect(isBlockedOrErrorPage(html)).toBe(false);
  });

  it("detects 'locked' on member-direct fixture", () => {
    const html = readFileSync(join(process.cwd(), "fixtures/html/member-direct.html"), "utf-8");
    expect(assessCompleteness(html)).toBe("locked");
    expect(isBlockedOrErrorPage(html)).toBe(false);
  });

  it("detects 'locked' from isLockedPreviewOnly string", () => {
    expect(assessCompleteness('<script>window.__MIDDLEWARE_STATE__ = {"isLockedPreviewOnly":true};</script>')).toBe("locked");
  });

  it("detects 'locked' from Member-only story paragraph", () => {
    expect(assessCompleteness('<div><p class="pw-member-badge">Member-only story</p></div>')).toBe("locked");
  });
});

describe("isBlockedOrErrorPage", () => {
  it("detects Cloudflare Attention Required block page", () => {
    const html = `<html><head><title>Attention Required! | Cloudflare</title></head><body><h2>Why have I been blocked?</h2><p>This website is using a security service to protect itself from online attacks.</p></body></html>`;
    expect(isBlockedOrErrorPage(html)).toBe(true);
  });

  it("detects Cloudflare Just a moment challenge page", () => {
    const html = `<html><head><title>Just a moment...</title></head><body><p>Enable JavaScript and cookies to continue</p></body></html>`;
    expect(isBlockedOrErrorPage(html)).toBe(true);
  });

  it("detects parked domain stub pages", () => {
    const html = `<html><head><title>freedium.cfd</title></head><body><h1>freedium.cfd</h1><div>This domain may be for sale.</div></body></html>`;
    expect(isBlockedOrErrorPage(html)).toBe(true);
  });

  it("does not flag normal articles mentioning Cloudflare in prose", () => {
    const html = `<html><head><title>Cloudflare's withdrawal from Belgium</title></head><body><article><p>Cloudflare announced a network routing update affecting DNS resolvers in Belgium today.</p></article></body></html>`;
    expect(isBlockedOrErrorPage(html)).toBe(false);
  });
});
