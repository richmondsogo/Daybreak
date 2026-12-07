# Build Protocol

This document defines the standard development workflow for Daybreak. It exists for clarity and clean git history on a lean personal project, not as a bureaucratic checklist.

---

## Roles

### Planner
Owns understanding and scope: clarifies requirements and ambiguity before work begins, scopes each step, proposes the approach, and reviews implementation against the plan.

### Builder
Owns implementation and verification: builds only the approved scope, writes meaningful tests where logic or regressions warrant them (never filler tests), runs verification, and reports actual results.

Both roles can run in one conversation or across separate conversations for larger steps.

---

## The standard loop

```
Understand -> Plan -> Branch -> Approve -> Implement -> Verify -> Review diff -> PR, Merge (--no-ff) & Cleanup
```

1. **Understand** — Read existing code, `CONTEXT.md`, and `DESIGN.md` before forming an opinion.
2. **Plan** — Write a brief numbered plan with verify steps. Surface uncertainties.
3. **Branch** — Create an isolated branch (`step/NN-<slug>`) off `main`. Never commit directly to `main`.
4. **Approve** — Confirm the plan with the owner before modifying files.
5. **Implement** — Execute the approved scope cleanly on the branch.
6. **Verify** — Run `pnpm check` (`lint`, `typecheck`, `test`), plus `pnpm build` or live browser inspection (`pnpm dev`) for UI/route changes.
7. **Review diff** — Inspect `git status` and `git diff` to ensure surgical changes and zero leftover scratch files.
8. **PR & Merge** — Land onto `main` with a standard merge commit (`--no-ff`) so granular history stays intact. Immediately delete the merged branch locally (`git branch -d <branch>`) and on remote (`git push origin --delete <branch>` if it was pushed). Provenance lives in git history and the PR description — never write commit SHAs into active committed docs.

---

## Key rules

- **Branching & Git**: Protect `main` using `step/NN-<slug>` branches and `--no-ff` merges. Delete merged branches locally (and on `origin` if pushed) immediately after merging. Never run `git push --force` / `-f` without asking first. Do not create `docs/steps/` logs unless requested.
- **Surgical diffs & dependencies**: Touch only what the approved scope requires. Ask before adding any new dependency.
- **Meaningful tests only**: Test real logic, parsers (with offline fixtures in `fixtures/`), and bug regressions. Never allow real network, IMAP, or live Turso calls in unit tests. Never delete or weaken existing tests to pass.
- **Visual work**: Follow `DESIGN.md` and `src/components/ui/typography.tsx`. Verify UI and Next.js App Router changes in a running browser (`pnpm dev`).
- **Database & CI**: Schema edits in `src/db/schema.ts` generate migrations via `pnpm db:generate`. Validate changes to `.github/workflows/*.yml` with `actionlint` when touched. Update `CONTEXT.md`, `DESIGN.md`, or `docs/adr/` only when decisions or domain boundaries actually change.
