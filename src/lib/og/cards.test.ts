import { describe, expect, it } from "vitest";
import {
  createArticleOgImageResponse,
  createBrandOgImageResponse,
} from "./cards";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

async function expectValidPngResponse(response: Response): Promise<void> {
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("image/png");
  const bytes = new Uint8Array(await response.arrayBuffer());
  expect(bytes.byteLength).toBeGreaterThan(2_000);
  expect(Array.from(bytes.slice(0, PNG_SIGNATURE.length))).toEqual(
    PNG_SIGNATURE
  );
}

describe("Daybreak OG image rendering", () => {
  it("renders the brand Open Graph card as a valid PNG with local fonts", async () => {
    const response = await createBrandOgImageResponse();
    await expectValidPngResponse(response);
  });

  it("renders a dynamic article Open Graph card and handles missing articles gracefully", async () => {
    const articleResponse = await createArticleOgImageResponse({
      title: "Why Quiet Software Outlasts Noisy Platforms",
      subtitle: "Small, type-driven tools age better than algorithmic feeds.",
      authorName: "Sean Goedecke",
      publicationName: "Sean Goedecke",
      readingTimeMinutes: 6,
    });
    await expectValidPngResponse(articleResponse);

    const fallbackResponse = await createArticleOgImageResponse(null);
    await expectValidPngResponse(fallbackResponse);
  });
});
