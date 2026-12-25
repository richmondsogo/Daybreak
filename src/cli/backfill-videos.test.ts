import { describe, expect, it, vi } from "vitest";
import { createMigratedDb } from "../db/client";
import { getArticleById, upsertArticle } from "../db/articles";
import { parseVideoBackfillArgs, runVideoBackfill } from "./backfill-videos";

function makeProse(words = 60): string {
  const chunk = "careful editorial prose explaining the demonstration clip below";
  return Array.from({ length: Math.ceil(words / 8) }, () => chunk).join(" ");
}

describe("backfill-videos CLI", () => {
  it("parses CLI flags safely with dry-run default", () => {
    expect(parseVideoBackfillArgs([])).toEqual({
      apply: false,
      limit: 150,
      ids: undefined,
      concurrency: 4,
    });
    expect(
      parseVideoBackfillArgs(["--apply", "--limit", "50", "--ids=1646,1578", "--concurrency", "6"])
    ).toEqual({
      apply: true,
      limit: 50,
      ids: [1646, 1578],
      concurrency: 6,
    });
  });

  it("recovers missing video embeds in apply mode while leaving dry-run untouched and respecting word-retention guardrails", async () => {
    const db = await createMigratedDb(":memory:");

    const { row: goodRow } = await upsertArticle(db, {
      url: "https://arstechnica.com/science/oddballs",
      title: "Animal Oddballs",
      publicationName: "Brutalist Report",
      contentMarkdown: makeProse(60),
      wordCount: 60,
      readingTimeMinutes: 1,
      fetchStatus: "ok",
      fetchedVia: "direct",
      ingestedAt: "2026-12-24T12:00:00.000Z",
    });

    const { row: truncatedRow } = await upsertArticle(db, {
      url: "https://example.com/truncated",
      title: "Long Essay",
      publicationName: "Lobsters",
      contentMarkdown: makeProse(200),
      wordCount: 200,
      readingTimeMinutes: 1,
      fetchStatus: "ok",
      fetchedVia: "direct",
      ingestedAt: "2026-12-24T11:00:00.000Z",
    });

    const httpFetch = vi.fn(async (url: string) => {
      if (url === "https://arstechnica.com/science/oddballs") {
        return {
          httpStatus: 200,
          contentType: "text/html",
          html: `<!doctype html><html><body><article>
            <h1>Animal Oddballs</h1>
            <p>${makeProse(65)}</p>
            <iframe src="https://www.youtube.com/embed/AiCSR-BFpL4" title="Animal Oddballs Trailer"></iframe>
          </article></body></html>`,
        };
      }
      if (url === "https://example.com/truncated") {
        return {
          httpStatus: 200,
          contentType: "text/html",
          html: `<!doctype html><html><body><article>
            <h1>Long Essay</h1>
            <p>${makeProse(40)}</p>
            <iframe src="https://www.youtube.com/embed/W4LvgKvMwTY"></iframe>
          </article></body></html>`,
        };
      }
      return { httpStatus: 404, contentType: "text/html", html: "" };
    });

    // Dry run must NOT modify DB
    const drySummary = await runVideoBackfill(
      { apply: false, limit: 10, concurrency: 2 },
      { db, httpFetch, includeInlineFeeds: false }
    );
    expect(drySummary.candidatesWithNewVideos).toBe(1);
    expect(drySummary.updated).toBe(0);
    expect(drySummary.skippedSafetyGuard).toBe(1);
    expect((await getArticleById(db, goodRow.id))?.contentMarkdown).not.toContain("daybreak-video");

    // Apply mode updates only the safe candidate and skips the truncated one
    const applySummary = await runVideoBackfill(
      { apply: true, limit: 10, concurrency: 2 },
      { db, httpFetch, includeInlineFeeds: false }
    );
    expect(applySummary.updated).toBe(1);
    expect(applySummary.skippedSafetyGuard).toBe(1);

    const updatedGood = await getArticleById(db, goodRow.id);
    expect(updatedGood?.contentMarkdown).toContain(
      '[Animal Oddballs Trailer](https://www.youtube.com/watch?v=AiCSR-BFpL4 "daybreak-video")'
    );

    const untouchedTruncated = await getArticleById(db, truncatedRow.id);
    expect(untouchedTruncated?.contentMarkdown).not.toContain("daybreak-video");
  });

  it("uses redirected finalUrl to resolve relative <video> paths accurately", async () => {
    const db = await createMigratedDb(":memory:");
    const { row } = await upsertArticle(db, {
      url: "https://eieio.games/shellvetica",
      title: "Shellvetica",
      publicationName: "Lobsters",
      contentMarkdown: makeProse(60),
      wordCount: 60,
      readingTimeMinutes: 1,
      fetchStatus: "ok",
      fetchedVia: "direct",
      ingestedAt: "2026-12-24T12:00:00.000Z",
    });

    const httpFetch = vi.fn(async () => ({
      httpStatus: 200,
      contentType: "text/html",
      finalUrl: "https://eieio.games/shellvetica/",
      html: `<!doctype html><html><body><article>
        <h1>Shellvetica</h1>
        <p>${makeProse(60)}</p>
        <video src="demo.mp4?v=1" controls></video>
      </article></body></html>`,
    }));

    const summary = await runVideoBackfill(
      { apply: true, limit: 10, concurrency: 1 },
      { db, httpFetch, includeInlineFeeds: false }
    );
    expect(summary.updated).toBe(1);
    const updated = await getArticleById(db, row.id);
    expect(updated?.contentMarkdown).toContain(
      '[Video](https://eieio.games/shellvetica/demo.mp4?v=1 "daybreak-video type=native")'
    );
  });
});
