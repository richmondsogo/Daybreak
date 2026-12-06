import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/db/instance", () => ({
  getDb: vi.fn(() => ({})),
}));

vi.mock("@/db/articles", () => ({
  setArticleRead: vi.fn().mockResolvedValue({}),
}));

vi.mock("@/db/articleCache", () => ({
  markCachedArticleRead: vi.fn(),
}));

import { setArticleRead } from "@/db/articles";
import { markCachedArticleRead } from "@/db/articleCache";
import { markArticleRead } from "./actions";

describe("server/actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("markArticleRead", () => {
    it("updates the article read status and in-memory reader cache", async () => {
      await markArticleRead(42);

      expect(setArticleRead).toHaveBeenCalledWith(expect.anything(), 42, true);
      expect(markCachedArticleRead).toHaveBeenCalledWith(42);
    });

    it("throws if id is invalid", async () => {
      await expect(markArticleRead(-1)).rejects.toThrow();
      await expect(markArticleRead(0)).rejects.toThrow();
      await expect(markArticleRead(1.5)).rejects.toThrow();
    });
  });
});
