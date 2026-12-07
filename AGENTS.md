# Daybreak Agent Instructions & Operating Agreement

Authoritative working agreement for Daybreak (`medium-reader`), a minimal personal reader collecting articles from across the web (Medium digests, RSS/Atom feeds, static HTML sites, open JSON endpoints). Read [`CONTEXT.md`](CONTEXT.md) and [`DESIGN.md`](DESIGN.md) before modifying domain logic or UI.

## Mandatory Agent Checklist

**Before you start:**
- Read [`CONTEXT.md`](CONTEXT.md) and [`DESIGN.md`](DESIGN.md) before changing domain logic or UI.
- Restate the owner's step scope at the top of every PR body (no silent scope substitution).
- Never touch live Turso (`TURSO_DATABASE_URL`), operational `data/medium-reader.db`, or real Gmail IMAP in tests.

**Before you finish:**
- Never write commit SHAs into any active committed doc (provenance lives in git history and PR descriptions).
- Never allow real network or IMAP calls in offline tests.
- Write only meaningful tests for real logic or regressions (no filler/ceremony tests that waste tokens).
- Run `pnpm check` and verify UI or route changes in a running server (`pnpm dev`) or `pnpm build`.

---

## 1. Data & Secret Safety

- **Disposable DBs & fakes in tests:** Tests use in-memory/temp SQLite DBs and injected fake IMAP/HTTP clients — never live Turso or operational `data/medium-reader.db`.
- **Environment boundary:** `src/app/` and `src/components/` never import `src/lib/ingest-env.ts` (ESLint-enforced). The web app reads only `DATABASE_PATH`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, and `LOG_LEVEL` from `src/lib/env.ts`.
- **Secret hygiene:** Never log or commit `.env`, `GMAIL_APP_PASSWORD`, or `TURSO_AUTH_TOKEN`. Catch IMAP errors and re-throw sanitized messages.
- **Private fixtures & safe rendering:** Keep `fixtures/` private (contains personal email data and full article HTML); never paste raw fixtures publicly. Render markdown with no raw HTML.

---

## 2. Precedence, Hosting & Git Workflow

- **Precedence:** Active user prompt -> `AGENTS.md` & [`BUILD_PROTOCOL.md`](BUILD_PROTOCOL.md) -> [`CONTEXT.md`](CONTEXT.md) & [`DESIGN.md`](DESIGN.md) -> `.agents/skills/` -> defaults.
- **Hosting:** Vercel Hobby + Turso Cloud SQLite + GitHub Actions twice-daily cron (or local SQLite WAL + CLI). Single TypeScript package, no separate API layer, no password gate.
- **Branch protection:** Never commit directly to `main`. Work on `step/NN-<slug>` branches, merge via `--no-ff` after checks pass, and delete merged branches locally (and on `origin` if pushed).
- **Standing rule:** Never run `git push --force` or `git push -f` without stopping and asking first.
- **Provenance:** Keep commit SHAs out of active docs, and do not write `docs/steps/` logs unless requested.

---

## 3. Architecture & Extraction Invariants

- **Layer seams:** `src/app/` = routes only; `src/db/*.ts` owns all async `@libsql/client` / `drizzle-orm` access; `src/ingest/` = pure pipeline functions behind network/IMAP interfaces.
- **Validation & helpers:** Validate external inputs (env, emails, fetched HTML/feeds) with `zod`. Build article URLs with `articlePath()` (`src/lib/routes.ts`) and read the app name from `src/lib/brand.ts`.
- **Chrome warnings & regex prototyping:** Surface new source chrome leaks as soft warnings in `errorSummary`. Prototype gnarly regexes in a standalone scratch script against real samples, then move the tested pattern into production and delete the scratch file before committing.
- **PowerShell UTF-8:** Set `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8` before piping Node output so UTF-8 isn't displayed as CP437 mojibake.
- **Dependencies:** Ask and justify before adding new packages.

---

## 4. Design System (`DESIGN.md`)

- Preserve Daybreak's quiet, dark-mode-first (`prefers-color-scheme`) master-detail aesthetic unless asked to change it.
- `IBM Plex Sans` for reading and UI; `Geist Mono` only for `<Wordmark>` and code blocks.
- Route all text styling through `src/components/ui/typography.tsx` (enforced by tests). Minimal end-of-article colophon: `┼──┼──┼──┼──┼──┼──┼──┼`.

---

## 5. Verification Before Completion

Run `pnpm check` (`pnpm lint && pnpm typecheck && pnpm test`), inspect `git status` and `git diff`, and verify App Router pages or UI changes against a running dev server (`pnpm dev` / browser) or `pnpm build` — `pnpm check` alone does not catch missing Next.js route exports or visual regressions.

---

## 6. Source Integration Policy

Daybreak ingests articles from diverse web sources (Medium digests, RSS/Atom feeds, static HTML sites, open JSON endpoints). Integrate sources cleanly behind typed interfaces in `src/ingest/` with real offline fixtures in `fixtures/`, respect upstream rate limits, and remove unused adapter code cleanly if a source is retired.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
