# Design Document: Daybreak Newsletter Signup UI (UI-Only)

## Status
Draft — Pending Owner Approval

## Size
Small change (UI-only component, two reader placements, isolated client stub, zero backend/schema/dependency changes).

## Intent & Why
Add a finished-looking newsletter signup card to Daybreak now—before a custom sending domain is purchased—so the reader looks complete and connecting Resend later is a single handler swap.

## Goals, Non-Goals, and Anti-Goals
- **Goals:**
  - Build a dismissible, container-queried (`@container` / `@lg:grid-cols-2`) newsletter signup card modeled on the Brian Lovin Daily Digest card: title + 1-line pitch + pill email input with circular arrow-up submit button + top-right dismiss (`×`) button on the left, and two stacked, rotated mini email preview cards (`From: Daybreak`, `To: you@gmail.com`, `Daily Digest`, today's date, skeleton bars) on the right when wide enough (`@lg`).
  - Adapt colors, elevation, and type cleanly to Daybreak's `prefers-color-scheme` semantic tokens (`src/app/globals.css`) and typography gate (`src/components/ui/typography.tsx`, verified by `typography.test.tsx`).
  - Persist dismissal in `localStorage` across placements without hydration mismatch.
  - Isolate submission behind a single client stub (`src/lib/newsletter.ts`) that validates the email and transitions to a realistic confirmation state today, ready to swap for a Resend Server Action once a domain is connected.
- **Non-Goals:**
  - Installing `resend` or any new npm package.
  - Database schema changes, environment variables, Resend API integration, or GitHub Actions sending workflows.
  - Changes to the sidebar or article ingestion pipelines.
- **Anti-Goals:**
  - Breaking `typography.test.tsx` or introducing hardcoded hex/non-token colors that clash in light or dark mode.
  - Sending or persisting reader email addresses anywhere while in UI-only mode.
  - Crowding the sidebar or breaking Daybreak's viewport-locked scroll layout.

## Constraints
- Zero new dependencies (`package.json` unchanged).
- Strict compliance with Daybreak's typography gate (`src/components/ui/typography.test.tsx`) and `prefers-color-scheme` dark/light semantic tokens.
- Keep the submit boundary clean (`src/lib/newsletter.ts`) so wiring Resend later only requires replacing the submit function with a Server Action call.
- Note on `DESIGN.md`: this single dismissible newsletter banner intentionally introduces a subtle elevated card + rotated email preview graphic (an explicit exception to the reader list's no-cards rule); the sidebar remains untouched.

## Approaches Considered
1. **Desktop empty state + end of every article (Selected):**
   - Renders the full 2-column card centered in the desktop empty state (`src/app/(reader)/page.tsx`) and below the end-of-article colophon (`src/app/(reader)/read/[id]/page.tsx`, 2-column on desktop, 1-column on mobile).
   - *Tradeoffs:* Keeps the sidebar completely quiet, displays the tilted email preview at its intended proportions, and still reaches mobile readers and direct article links—at the cost of mobile visitors only seeing it after opening an article.
   - *Why selected:* Chosen by the owner for preserving Daybreak's quiet sidebar while showing the full card naturally on desktop and remaining accessible on mobile.
2. **Top of sidebar list + desktop empty state:**
   - Visible immediately on mobile, but takes vertical space at the top of the `320px–360px` sidebar and cannot display the 2-column tilted email preview there.
3. **Desktop empty state only (`/`):**
   - Simplest footprint, but invisible on mobile (`ReaderShell` hides `<main>` on `/` on mobile) and invisible on direct `/read/[id]` visits.

## Decided vs. Left to the Builder
- **Decided:**
  - Placement: desktop empty state (`/`) and below the article colophon (`/read/[id]`).
  - Layout & aesthetic: 2-column `@container` card matching the Brian Lovin digest banner, adapted to Daybreak's dark-first tokens and `IBM Plex Sans` / `Geist Mono` (`From:` / `To:` preview header).
  - UI-only behavior: email validation, active/disabled submit arrow state, realistic client-side subscribed confirmation state via a swappable stub, and `localStorage`-backed dismiss button.
- **Left to the Builder (our proposed calls):**
  - **Copy:** Heading `"Daily Digest"`, description `"A few good reads from Daybreak, delivered to your inbox."`, email placeholder `"you@example.com"`, confirmed message `"You're on the list — first digest coming soon."`
  - **Empty state fallback when dismissed:** If the user dismisses the card on `/`, gracefully show the existing quiet `"Select an article to read"` label so the right pane never looks broken.
  - **Component placement:** Reusable `<NewsletterSignupCard />` component (with typography routed cleanly through `src/components/ui/typography.tsx` or `src/components/ui/` primitives so `typography.test.tsx` passes cleanly), plus focused unit tests for email validation and submit/dismiss behavior.
