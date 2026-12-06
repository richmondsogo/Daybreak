import "dotenv/config";
import path from "node:path";
import { env } from "../lib/env";
import { createDb } from "../db/client";
import { httpFetch } from "../ingest/httpFetch";
import { fetchSources } from "../ingest/sources/fetchSources";
import { selectSources } from "../ingest/sources/registry";

function parseCliArgs(argv: string[]): {
  dryRun: boolean;
  sourceIds: string[];
} {
  let dryRun = false;
  const sourceIds: string[] = [];

  for (const arg of argv) {
    if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg.startsWith("--source=")) {
      const list = arg.slice("--source=".length);
      for (const id of list.split(",")) {
        if (id.trim()) sourceIds.push(id.trim());
      }
    }
  }

  return { dryRun, sourceIds };
}

async function main() {
  const { dryRun, sourceIds } = parseCliArgs(process.argv.slice(2));
  const sources = selectSources(sourceIds);

  const delayMs = Number(process.env.ARTICLE_FETCH_DELAY_MS ?? "800");
  const concurrency = Number(process.env.ARTICLE_FETCH_CONCURRENCY ?? "3");
  const sleep = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));

  const url =
    env.TURSO_DATABASE_URL || path.resolve(process.cwd(), env.DATABASE_PATH);
  const db =
    dryRun && !env.TURSO_DATABASE_URL
      ? undefined
      : createDb({
          url,
          authToken: env.TURSO_AUTH_TOKEN,
        });

  const summary = await fetchSources({
    db,
    sources,
    httpFetch,
    sleep,
    articleFetchDelayMs: Number.isFinite(delayMs) ? delayMs : 800,
    concurrency: Number.isFinite(concurrency) ? concurrency : 3,
    dryRun,
  });

  console.log(
    `=== Fetch Sources Summary (${dryRun ? "DRY RUN" : "LIVE"}) ===`
  );
  console.log(`Status: ${summary.status}`);
  console.log(
    `Sources: ${summary.sourcesAttempted - summary.sourcesFailed}/${summary.sourcesAttempted} ok | Candidates: ${summary.candidatesFound} | Skipped existing: ${summary.skippedExisting} | Upserted: ${summary.articlesUpserted} | Skipped quality: ${summary.articlesSkippedQuality} | Failed: ${summary.articlesFailed}`
  );

  for (const item of summary.perSource) {
    const statusLabel = item.error ? `ERR (${item.error})` : "OK";
    console.log(
      `- ${item.sourceId.padEnd(14)} | ${statusLabel} | found=${item.candidatesFound} existing=${item.skippedExisting} upserted=${item.articlesUpserted} quality_skip=${item.articlesSkippedQuality} failed=${item.articlesFailed}`
    );
    if (dryRun && item.sampleTitles.length > 0) {
      for (const title of item.sampleTitles) {
        console.log(`    · ${title}`);
      }
    }
  }

  if (summary.errorSummary && summary.errorSummary.length > 0) {
    console.log("\nWarnings / Errors:");
    for (const err of summary.errorSummary) {
      console.log(`- [${err.context}] ${err.message}`);
    }
  }

  process.exit(summary.status === "failed" ? 1 : 0);
}

main().catch((err) => {
  console.error("Unhandled exception in fetch-sources:");
  console.error(err instanceof Error ? err.stack || err.message : String(err));
  process.exit(1);
});
