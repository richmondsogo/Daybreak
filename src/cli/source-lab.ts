import { httpFetch } from "../ingest/httpFetch";
import { DEFAULT_SOURCES } from "../ingest/sources/registry";
import {
  evaluateSourceCandidate,
  SOURCE_LAB_BENCH,
  type SourceLabCandidate,
  type SourceLabReport,
} from "../ingest/sources/sourceLab";

export interface SourceLabCliOptions {
  mode: "bench" | "active" | "all" | "custom";
  urls: string[];
  sampleLimit: number;
  json: boolean;
}

export function parseSourceLabArgs(argv: string[]): SourceLabCliOptions {
  let mode: SourceLabCliOptions["mode"] = "bench";
  const urls: string[] = [];
  let sampleLimit = 2;
  let json = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--active") {
      mode = "active";
    } else if (arg === "--all") {
      mode = "all";
    } else if (arg === "--bench") {
      mode = "bench";
    } else if (arg === "--json") {
      json = true;
    } else if (arg.startsWith("--url=")) {
      const val = arg.slice("--url=".length).trim();
      if (val) urls.push(val);
    } else if (arg === "--url" && argv[i + 1]) {
      const val = argv[++i].trim();
      if (val) urls.push(val);
    } else if (arg.startsWith("--limit=")) {
      const parsed = parseInt(arg.slice("--limit=".length), 10);
      if (Number.isFinite(parsed) && parsed > 0) sampleLimit = parsed;
    } else if (arg === "--limit" && argv[i + 1]) {
      const parsed = parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed > 0) sampleLimit = parsed;
    }
  }

  if (urls.length > 0) {
    mode = "custom";
  }

  return { mode, urls, sampleLimit, json };
}

function buildCandidates(options: SourceLabCliOptions): SourceLabCandidate[] {
  if (options.mode === "custom") {
    return options.urls.map((url) => {
      let name = url;
      let id = "custom";
      try {
        const host = new URL(url).hostname.replace(/^www\./, "");
        name = host;
        id = host.split(".")[0].replace(/[^a-z0-9-]/gi, "").toLowerCase();
      } catch {
        // Keep raw fallback
      }
      return { id, name, url };
    });
  }

  const activeAsCandidates: SourceLabCandidate[] = DEFAULT_SOURCES.map((s) => ({
    id: s.id,
    name: s.name,
    url: s.url,
    note: `active (${s.contentMode}, max ${s.maxItems})`,
  }));

  if (options.mode === "active") return activeAsCandidates;
  if (options.mode === "all") return [...activeAsCandidates, ...SOURCE_LAB_BENCH];
  return [...SOURCE_LAB_BENCH];
}

function formatVerdictBadge(report: SourceLabReport): string {
  const mode = report.recommendedMode ? `:${report.recommendedMode}` : "";
  return `${report.verdict.toUpperCase()}${mode}`;
}

async function main() {
  const options = parseSourceLabArgs(process.argv.slice(2));
  const candidates = buildCandidates(options);

  const reports: SourceLabReport[] = [];
  const concurrency = 4;
  let nextIndex = 0;

  const workers = Array.from(
    { length: Math.min(concurrency, candidates.length || 1) },
    async () => {
      while (nextIndex < candidates.length) {
        const candidate = candidates[nextIndex++];
        const report = await evaluateSourceCandidate(candidate, {
          httpFetch,
          sampleLimit: options.sampleLimit,
        });
        reports.push(report);
      }
    }
  );
  await Promise.all(workers);

  const order = new Map(candidates.map((c, idx) => [c.url, idx]));
  reports.sort(
    (a, b) => (order.get(a.inputUrl) ?? 0) - (order.get(b.inputUrl) ?? 0)
  );

  if (options.json) {
    console.log(JSON.stringify(reports, null, 2));
    return;
  }

  console.log(`=== Daybreak Source Lab (${options.mode}) ===`);
  console.log(`Evaluated ${reports.length} source(s) (sample=${options.sampleLimit})\n`);

  for (const r of reports) {
    const latest = r.latestPublishedDate ? r.latestPublishedDate.slice(0, 10) : "no-date";
    console.log(
      `[${formatVerdictBadge(r)}] ${r.name} (${r.id}) — ${r.itemsFound} items · ~${r.medianWords} words · latest ${latest} · ${r.feedLatencyMs}ms`
    );
    console.log(`  feed: ${r.resolvedFeedUrl}`);
    if (r.note) console.log(`  note: ${r.note}`);
    console.log(`  why:  ${r.reason}`);
    for (const s of r.samples) {
      const words = s.fetchedWords !== undefined ? `fetch=${s.fetchedWords}w` : `inline=${s.inlineWords}w`;
      const media = [
        s.hasImages ? "img" : "",
        s.hasTables ? "tbl" : "",
        s.videoCount > 0 ? `vid:${s.videoCount}` : "",
      ]
        .filter(Boolean)
        .join(",");
      console.log(`    · ${s.title.slice(0, 72)} (${words}${media ? ` | ${media}` : ""})`);
    }
    if (options.mode === "custom" && r.suggestedDefinition) {
      console.log("\n  Ready-to-paste registry entry:");
      console.log(
        JSON.stringify(r.suggestedDefinition, null, 2)
          .split("\n")
          .map((line) => `  ${line}`)
          .join("\n")
      );
    }
    console.log("");
  }
}

if (process.argv[1]?.includes("source-lab")) {
  main().catch((err) => {
    console.error("Fatal error during source lab:", err);
    process.exit(1);
  });
}
