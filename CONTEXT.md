# Daybreak — Domain Context (`CONTEXT.md`)

**Daybreak** (`medium-reader`) is a personal web application and ingestion CLI that fetches articles from Medium Daily Digest emails and other web sources, extracts full article content into clean Markdown, stores articles in SQLite (local WAL or Turso cloud), and serves a distraction-free, dark-mode-first reading interface.

---

## Core Bounded Contexts

### 1. Ingestion Pipelines (`src/ingest/`, `src/cli/`, `.github/workflows/`)
- **Medium Digests**: `ImapflowClient` → `parseDigestEmail` → `normalizeUrl` → `fetchArticleHtml` (direct fetch with Freedium mirror fallbacks) → `extractArticleContent` (JSDOM + Readability + Turndown) → `cleanArticleMarkdown` + `extractSubtitle` → `upsertArticle` + `markEmailProcessed`.
- **Web Sources (`src/ingest/sources/`)**: `parseFeed` (RSS 2.0 / Atom 1.0) discovers articles across 27 curated sources (`registry.ts`), skips existing `"ok"` URLs (`getExistingOkArticleUrls`), converts inline HTML (`htmlFragmentToMarkdown`) or fetches full HTML (`extractArticleContent`), rejects blocked/error pages and enforces a 3+ minute reading-time floor with 4x candidate backfill, and upserts via `upsertArticle`. `sourceLab.ts` (`pnpm source-lab`) probes and vets candidate feeds before promotion.
- **Orchestration**: Runs either locally via CLI (`pnpm fetch-digests`, `pnpm fetch-sources`) or autonomously in the cloud via GitHub Actions (`.github/workflows/fetch-digests.yml`) on a 3x-daily cron (05:23, 11:23, and 17:23 UTC).
- **Concurrency & Politeness**: Both pipelines process candidate articles with bounded worker concurrency (`ARTICLE_FETCH_CONCURRENCY`) and per-worker politeness delays (`ARTICLE_FETCH_DELAY_MS`).
- **Resilience**: Paywalled Medium fetches automatically fall back to configured Freedium mirrors. New Medium UI chrome leaks surface as soft warnings in `errorSummary` via `detectResidualChromeMarkers()`. Web source failures are isolated per source so one dead feed never blocks the run.

### 2. Storage & Repository Layer (`src/db/`)
- **Engine**: SQLite via `@libsql/client` (supporting both local file-based SQLite and remote Turso cloud databases) and Drizzle ORM. All repository methods are asynchronous.
- **Tables**:
  - `articles`: Deduplicated by canonical `url` (`UNIQUE`), indexed by `ingested_at` (`articles_ingested_at_idx`) for fast reverse-chronological sidebar queries.
  - `processed_emails`: Tracks processed IMAP `message_id`s so digest runs are idempotent.
- **Boundary**: Only `src/db/*.ts` imports `@libsql/client` or `drizzle-orm` directly. `listArticles(db, { limit })` bounds sidebar queries to `DEFAULT_SIDEBAR_ARTICLE_LIMIT` (`500`).

### 3. Reader Web UI (`src/app/`, `src/components/`, `public/sw.js`)
- **Architecture**: Next.js App Router deployed on Vercel with Server Components for read-only database queries, strictly browser-local read/saved state (`localStorage` via `ReadStateProvider` & `SavedStateProvider`), modular two-stage `motion/react` spring swipe rows (`SidebarSwipeRow`, `useSwipeRow`, `SwipeActionTray`, `swipe-row-painter.ts`, imperative `swipeRowRegistry`), desktop row context menu (`ArticleContextMenu`), mobile top pull-down search (`usePullToSearch`), parallax swipe-back (`useSwipeBack`), extracted scroll persistence (`useArticleScrollPersistence`), cross-platform haptics (`haptics.ts`, `haptics-ios-tap.ts`, `haptics-ios-drag.ts`), and a production Service Worker (`public/sw.js`, preserved `daybreak-saved-v1` cache, `v2` shell caches, `/offline`) for offline reading.
- **Environment Boundary**: Web routes (`src/app/`, `src/components/`) never import `src/lib/ingest-env.ts` (enforced by ESLint). They read only `DATABASE_PATH`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, and `LOG_LEVEL` from `src/lib/env.ts`.
- **Design System**: Strict typography gate (`src/components/ui/typography.tsx`), `IBM Plex Sans` + `Geist Mono` (`<Wordmark>` and code blocks), OS-driven `prefers-color-scheme`, viewport-locked master-detail layout (`ReaderShell`), and zero pagination/filter buttons.

---

## Key Glossary

| Term | Meaning in Daybreak |
| :--- | :--- |
| **Digest Email** | A Medium Daily Digest email fetched via IMAP (`noreply@medium.com`) containing ~10–15 curated article links. |
| **Canonical URL** | The stripped canonical article URL (`normalizeUrl`) used as the unique deduplication key in `articles.url`. |
| **Chrome Leakage** | Residual Medium or Freedium UI boilerplate (follow links, clap counters, image zoom prompts, member-only banners) stripped by `cleanArticleMarkdown`. |
| **Fetched Via** | Which source succeeded for an article body: `"direct"`, `"freedium"`, `"freedium-mirror"`, or `"failed"`. |
| **Fetch Status** | Lifecycle state of an article row: `"pending"`, `"fetched"`, `"ok"` (cleanly ingested web-source rows), `"partial"`, or `"failed"`. |
| **Wordmark** | The lowercase `daybreak` brand label rendered in `Geist Mono` (`font-mono`) in the sidebar header. |
