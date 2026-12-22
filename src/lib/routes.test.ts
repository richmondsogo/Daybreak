import { describe, it, expect } from "vitest";
import {
  articlePath,
  isArticlePath,
  parseArticleId,
  parseArticleIdFromPath,
} from "./routes";

describe("routes - articlePath", () => {
  it("formats article path with numeric id", () => {
    expect(articlePath(1)).toBe("/read/1");
  });

  it("formats article path with string id", () => {
    expect(articlePath("42")).toBe("/read/42");
  });
});

describe("routes - isArticlePath", () => {
  it("returns true for article paths with or without trailing slash", () => {
    expect(isArticlePath("/read/12")).toBe(true);
    expect(isArticlePath("/read/12/")).toBe(true);
  });

  it("returns false for non-article paths", () => {
    expect(isArticlePath("/")).toBe(false);
    expect(isArticlePath("/read")).toBe(false);
    expect(isArticlePath("/read/")).toBe(false);
    expect(isArticlePath("/a/12")).toBe(false);
    expect(isArticlePath("/reader")).toBe(false);
    expect(isArticlePath("/read/12/nested")).toBe(false);
  });
});

describe("routes - parseArticleId", () => {
  it("parses positive base-10 integer strings and rejects invalid ids", () => {
    expect(parseArticleId("1")).toBe(1);
    expect(parseArticleId("42")).toBe(42);
    expect(parseArticleId("0")).toBeNull();
    expect(parseArticleId("-5")).toBeNull();
    expect(parseArticleId("42abc")).toBeNull();
    expect(parseArticleId("abc")).toBeNull();
    expect(parseArticleId("")).toBeNull();
  });
});

describe("routes - parseArticleIdFromPath", () => {
  it("extracts positive integer ids from /read/:id paths", () => {
    expect(parseArticleIdFromPath("/read/1")).toBe(1);
    expect(parseArticleIdFromPath("/read/42/")).toBe(42);
    expect(parseArticleIdFromPath("/")).toBeNull();
    expect(parseArticleIdFromPath("/read/abc")).toBeNull();
    expect(parseArticleIdFromPath("/read/0")).toBeNull();
  });
});
