# Daybreak Newsletter Signup UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a finished-looking, dismissible Daybreak newsletter signup card (UI-only, zero backend/Resend dependency) placed in the desktop empty state and at the end of every article, with Daybreak's signature aesthetic touches and a clean single-function swap point for connecting Resend later.

**Architecture:** Isolate email validation, preview date formatting, dismiss persistence key, and the UI-only `subscribeToNewsletter` stub inside `src/lib/newsletter.ts`. Add a compliant shadcn-style `Input` primitive (`src/components/ui/input.tsx`) and a `MonoMeta` variant in `src/components/ui/typography.tsx` so `src/components/newsletter-signup-card.tsx` obeys Daybreak's automated typography gate (`typography.test.tsx`). Wire the reusable card into `src/app/(reader)/page.tsx` and `src/app/(reader)/read/[id]/page.tsx` with server-formatted preview dates and `useSyncExternalStore`-backed dismissal so SSR hydration stays warning-free.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 5, Tailwind CSS v4 (`@container` / `@lg:`), `zod`, `lucide-react`, Vitest (`jsdom` + `react-dom/client`).

**Spec:** [docs/superpowers/specs/2026-12-13-newsletter-signup-ui-design.md](../specs/2026-12-13-newsletter-signup-ui-design.md)

## Global Constraints

- Zero new npm dependencies (`package.json` and `pnpm-lock.yaml` remain untouched).
- No backend routes, database schema changes, Resend SDK calls, or new env vars.
- Strict compliance with `src/components/ui/typography.test.tsx` (zero raw `text-xs`/`text-sm`/`text-base`/`font-*`/`leading-*` utility classes in `src/app/**` or `src/components/*.tsx`).
- Strict `prefers-color-scheme` semantic tokens from `src/app/globals.css` (including `var(--selection)` Klein Periwinkle accent, `shadow-elevated`, `border-border`, `bg-muted`, `text-foreground`, `text-muted-foreground`)—no hardcoded hex values in components.
- Sidebar (`src/app/(reader)/sidebar.tsx`) remains untouched.
- Exact copy: heading `"Daily Digest"`, description `"A few good reads from Daybreak, delivered to your inbox."`, placeholder `"you@example.com"`, confirmation `"You're on the list — first digest coming soon."`, empty-state fallback `"Select an article to read"`.

## Review Focus

- **Whitespace-padded and malformed emails (`"  user@example.com  "`, `"foo@"`, `""`):** Trimmed before validation; invalid emails keep the submit button disabled and return `{ status: "invalid" }` with an inline error if submitted programmatically.
- **Unavailable `localStorage` (private browsing / `SecurityError`):** Reading or writing dismiss state catches storage errors gracefully and falls back to in-memory dismissal without crashing.
- **SSR/client hydration consistency (timezone date & dismiss state):** `previewDate` is passed from Server Components, and dismissal uses `useSyncExternalStore` with a `false` server snapshot so React never emits hydration warnings.
- **Same-tab dismiss synchronization across routes:** Dismissing the card on `/read/[id]` immediately reflects as dismissed on `/` (and vice versa) via a shared custom window event.
- **Typography gate & accessibility:** `typography.test.tsx` passes with zero violations, `<label htmlFor>` uses `useId()`, decorative preview cards are `aria-hidden="true"`, and interactive controls expose clear `aria-label` and `focus-visible` states.

---

### Task 1: Newsletter Logic & Swappable Resend Stub

**Files:**
- Create: `src/lib/newsletter.ts`
- Create: `src/lib/newsletter.test.ts`

**Interfaces:**
- Consumes: `zod` (`z`), `APP_NAME` from `@/lib/brand` (optional if needed by callers)
- Produces:
  - `NEWSLETTER_DISMISSED_STORAGE_KEY: "daybreak_newsletter_dismissed"`
  - `NEWSLETTER_DISMISSED_EVENT: "daybreak:newsletter-dismissed"`
  - `newsletterEmailSchema: z.ZodString`
  - `isValidNewsletterEmail(raw: string): boolean`
  - `formatDigestPreviewDate(date?: Date): string`
  - `type SubscribeNewsletterResult = { status: "subscribed"; email: string } | { status: "invalid"; message: string }`
  - `subscribeToNewsletter(rawEmail: string): Promise<SubscribeNewsletterResult>`

- [ ] **Step 1: Write the failing unit tests in `src/lib/newsletter.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import {
  isValidNewsletterEmail,
  subscribeToNewsletter,
  formatDigestPreviewDate,
  NEWSLETTER_DISMISSED_STORAGE_KEY,
} from "./newsletter";

describe("newsletter lib", () => {
  it("validates standard emails and trims surrounding whitespace", () => {
    expect(isValidNewsletterEmail("reader@example.com")).toBe(true);
    expect(isValidNewsletterEmail("  reader+digest@sub.example.co  ")).toBe(true);
    expect(isValidNewsletterEmail("")).toBe(false);
    expect(isValidNewsletterEmail("   ")).toBe(false);
    expect(isValidNewsletterEmail("not-an-email")).toBe(false);
    expect(isValidNewsletterEmail("foo@bar")).toBe(false);
  });

  it("returns subscribed with normalized lowercase email for valid input", async () => {
    const res = await subscribeToNewsletter("  Reader@Example.COM ");
    expect(res).toEqual({ status: "subscribed", email: "reader@example.com" });
  });

  it("returns invalid with a user-facing message for malformed input", async () => {
    const res = await subscribeToNewsletter("not-valid");
    expect(res.status).toBe("invalid");
    if (res.status === "invalid") {
      expect(res.message.length).toBeGreaterThan(0);
    }
  });

  it("formats preview dates as weekday, month day in en-US UTC", () => {
    const date = new Date("2026-12-13T12:00:00.000Z");
    expect(formatDigestPreviewDate(date)).toBe("Sunday, December 13");
  });

  it("exports a stable localStorage dismiss key", () => {
    expect(NEWSLETTER_DISMISSED_STORAGE_KEY).toBe("daybreak_newsletter_dismissed");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/lib/newsletter.test.ts`
Expected: FAIL because `./newsletter` does not exist yet.

- [ ] **Step 3: Implement `src/lib/newsletter.ts`**

Implement `NEWSLETTER_DISMISSED_STORAGE_KEY`, `NEWSLETTER_DISMISSED_EVENT`, `newsletterEmailSchema` (`z.string().trim().email(...)`), `isValidNewsletterEmail`, `formatDigestPreviewDate` (using `Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })`), and `subscribeToNewsletter` (pure client-side placeholder returning `{ status: "subscribed", email: parsed.data.toLowerCase() }` with a clear JSDoc comment marking where to swap in the Resend Server Action once a custom domain is verified).

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/lib/newsletter.test.ts`
Expected: PASS (5 tests passing).

- [ ] **Step 5: Commit**

```bash
git add src/lib/newsletter.ts src/lib/newsletter.test.ts
git commit -m "feat(newsletter): add validation, preview date formatter, and swappable subscribe stub"
```

---

### Task 2: Typography Variant & Input Primitive

**Files:**
- Modify: `src/components/ui/typography.tsx`
- Modify: `src/components/ui/typography.test.tsx`
- Create: `src/components/ui/input.tsx`

**Interfaces:**
- Consumes: `cn` from `@/lib/utils`, `cva` from `class-variance-authority`
- Produces:
  - `MonoMeta` exported from `src/components/ui/typography.tsx` (`variant: "mono-meta"`, `font-mono text-[11px] leading-[16px] text-muted-foreground`)
  - `Input` exported from `src/components/ui/input.tsx` (`React.ComponentProps<"input">`, styled with Daybreak semantic tokens and Klein Periwinkle focus ring `focus-visible:border-[var(--selection)] focus-visible:ring-2 focus-visible:ring-[var(--selection)]/20`)

- [ ] **Step 1: Write the failing test in `src/components/ui/typography.test.tsx`**

Add a test verifying `MonoMeta` renders with `font-mono` and `text-muted-foreground`:

```tsx
describe("typography - MonoMeta", () => {
  it("renders with font-mono and text-muted-foreground", () => {
    const html = renderToStaticMarkup(<MonoMeta>daybreak</MonoMeta>);
    expect(html).toContain("font-mono");
    expect(html).toContain("text-muted-foreground");
    expect(html).toContain("daybreak");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/components/ui/typography.test.tsx`
Expected: FAIL because `MonoMeta` is not exported from `./typography`.

- [ ] **Step 3: Add `MonoMeta` to `src/components/ui/typography.tsx` and create `src/components/ui/input.tsx`**

- In `src/components/ui/typography.tsx`: add `"mono-meta": "font-mono text-[11px] leading-[16px] text-muted-foreground"` to `typographyVariants` and export `MonoMeta`.
- Create `src/components/ui/input.tsx`: clean pill-compatible `<Input>` primitive using `bg-background/80 dark:bg-muted/40`, `border border-border`, `text-sm md:text-[15px] text-foreground placeholder:text-muted-foreground/70`, `focus-visible:border-[var(--selection)] focus-visible:ring-2 focus-visible:ring-[var(--selection)]/20 focus-visible:outline-none`, `disabled:cursor-not-allowed disabled:opacity-50`, and `cn(...)` override support.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/components/ui/typography.test.tsx`
Expected: PASS (all typography tests + typography gate pass).

- [ ] **Step 5: Commit**

```bash
git add src/components/ui/typography.tsx src/components/ui/typography.test.tsx src/components/ui/input.tsx
git commit -m "feat(ui): add MonoMeta typography variant and Input primitive"
```

---

### Task 3: Newsletter Signup Card Component (with Daybreak Signature Touches)

**Files:**
- Create: `src/components/newsletter-signup-card.tsx`
- Create: `src/components/newsletter-signup-card.test.tsx`

**Interfaces:**
- Consumes:
  - `isValidNewsletterEmail`, `subscribeToNewsletter`, `NEWSLETTER_DISMISSED_STORAGE_KEY`, `NEWSLETTER_DISMISSED_EVENT`, `SubscribeNewsletterResult` from `@/lib/newsletter`
  - `Input` from `@/components/ui/input`
  - `ListItemTitleSelected`, `Meta`, `MonoMeta`, `UiLabelSmall` from `@/components/ui/typography`
  - `APP_NAME` from `@/lib/brand`
  - `ArrowUp`, `Check`, `X` from `lucide-react`
- Produces:
  - `NewsletterSignupCard({ previewDate, fallback, className, onSubscribe }: NewsletterSignupCardProps)`

**Design Details ("Daybreak Touch"):**
- Outer wrapper: `@container group/newsletter relative overflow-hidden rounded-xl border border-border/60 bg-muted/25 shadow-elevated`.
- Subtle Klein Periwinkle dawn radial wash behind the right-hand preview cards (`var(--selection)` at low opacity, matching `NotFoundIllustration`), strictly via CSS variable (`bg-[radial-gradient(ellipse_at_bottom_right,color-mix(in_srgb,var(--selection)_14%,transparent),transparent_68%)]`).
- Header mark: minimalist Daybreak dawn icon (rising semicircle sun + horizon bar matching `src/app/icon.svg`, using `currentColor` + subtle `var(--selection)` horizon accent) next to `<ListItemTitleSelected as="h2">Daily Digest</ListItemTitleSelected>`.
- Form: `sr-only` `<label htmlFor={inputId}>Email address</label>`, pill `<Input>` (`rounded-full h-10 pl-4 pr-12`), circular `ArrowUp` submit button (`disabled={!canSubmit || isSubmitting}`, switches to `bg-foreground text-background` when valid with tactile `active:scale-[0.95] motion-reduce:active:scale-100`).
- Confirmation state: inline Klein Periwinkle / foreground check badge + `<Meta as="p" role="status">You're on the list — first digest coming soon.</Meta>`.
- Right column (`hidden @lg:block select-none`, `aria-hidden="true"`): two stacked rotated mini email cards (`rotate-1` back sheet, `rotate-3` front sheet; gentle hover nudge `group-hover/newsletter:rotate-[2deg] group-hover/newsletter:-translate-y-0.5 motion-reduce:transform-none transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]`), using `bg-card border border-border/60 shadow-elevated`, showing:
  - `From:` `daybreak` (lowercase `APP_NAME.toLowerCase()` in `<MonoMeta>`)
  - `To:` `you@gmail.com` in `<MonoMeta>`
  - Subtle colophon divider (`┼──┼──┼──┼──┼──┼`) in `<MonoMeta className="opacity-50">`
  - `"Daily Digest"` (`<UiLabelSmall>`) + `previewDate` (`<Meta>`)
  - 5 quiet skeleton bars (`bg-foreground/10`).
- Dismiss button: top-right circular `X` button (`aria-label="Dismiss newsletter signup"`), writes `"1"` to `localStorage` (inside `try/catch` with in-memory fallback), dispatches `NEWSLETTER_DISMISSED_EVENT`, and renders `fallback ?? null` when dismissed. Uses `useSyncExternalStore` (server snapshot `() => false`) so SSR matches initial hydration cleanly.

- [ ] **Step 1: Write the failing component tests in `src/components/newsletter-signup-card.test.tsx`**

Write tests (`// @vitest-environment jsdom`) covering:
1. Initial SSR/DOM render: shows `"Daily Digest"`, `"A few good reads from Daybreak, delivered to your inbox."`, `previewDate`, `From:` / `daybreak`, disabled submit button, and decorative preview marked `aria-hidden="true"`.
2. Email validation UX: typing `"not-an-email"` keeps submit disabled; typing `"  reader@example.com  "` enables submit.
3. Submit confirmation flow: submitting a valid email calls `onSubscribe` (defaults to `subscribeToNewsletter`) and renders `"You're on the list — first digest coming soon."` with `role="status"`.
4. Invalid forced submission: dispatching `submit` directly on malformed input surfaces an inline error without entering subscribed state.
5. Dismiss persistence & fallback + cross-instance sync: clicking dismiss writes `NEWSLETTER_DISMISSED_STORAGE_KEY = "1"`, renders `fallback` (or `null` when omitted), and immediately dismisses a second mounted instance in the same tab.
6. Restricted `localStorage` resilience: when `localStorage.getItem` / `setItem` throw `DOMException("SecurityError")`, the card still renders and dismisses in-memory without throwing.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/components/newsletter-signup-card.test.tsx`
Expected: FAIL because `./newsletter-signup-card` does not exist yet.

- [ ] **Step 3: Implement `src/components/newsletter-signup-card.tsx`**

Implement `NewsletterSignupCard` with zero forbidden typography utility classes (verified by `typography.test.tsx`).

- [ ] **Step 4: Run component test and typography gate**

Run: `pnpm vitest run src/components/newsletter-signup-card.test.tsx src/components/ui/typography.test.tsx`
Expected: PASS (all tests green, typography gate passes with 0 violations).

- [ ] **Step 5: Commit**

```bash
git add src/components/newsletter-signup-card.tsx src/components/newsletter-signup-card.test.tsx
git commit -m "feat(ui): add Daybreak NewsletterSignupCard component"
```

---

### Task 4: Wire Card into Empty State & End of Article + Live Verification

**Files:**
- Modify: `src/app/(reader)/page.tsx`
- Modify: `src/app/(reader)/read/[id]/page.tsx`

**Interfaces:**
- Consumes:
  - `NewsletterSignupCard` from `@/components/newsletter-signup-card`
  - `formatDigestPreviewDate` from `@/lib/newsletter`
  - `UiLabel` from `@/components/ui/typography`
- Produces:
  - Desktop empty state (`/`) rendering `<NewsletterSignupCard previewDate={formatDigestPreviewDate()} fallback={<UiLabel as="p" className="text-muted-foreground">Select an article to read</UiLabel>} />` inside a centered `max-w-[580px] w-full px-6` container.
  - End-of-article slot (`/read/[id]`) rendering `<NewsletterSignupCard previewDate={formatDigestPreviewDate()} className="mt-10" />` below the article colophon (and after `KottkeComments` if present) within the existing `max-w-[720px]` article column.

- [ ] **Step 1: Update `src/app/(reader)/page.tsx` and `src/app/(reader)/read/[id]/page.tsx`**

Wire `<NewsletterSignupCard>` into both routes while preserving `export const revalidate = 300;` and zero raw typography classes.

- [ ] **Step 2: Run full static & unit checks (`pnpm check`)**

Run: `pnpm check`
Expected: `eslint`, `tsc --noEmit`, and `vitest run` all pass with zero errors or warnings.

- [ ] **Step 3: Run production build (`pnpm build`)**

Run: `pnpm build`
Expected: Next.js production build succeeds cleanly.

- [ ] **Step 4: Verify live UI in browser (`pnpm dev`)**

Start `pnpm dev` and inspect in a real browser across:
- Desktop `/` empty state (dark mode + light mode) — verify 2-column tilted card layout, typography, focus ring, email submit confirmation, and dismiss fallback to `"Select an article to read"`.
- Desktop `/read/<id>` — verify card sits cleanly beneath the colophon with balanced rhythm.
- Mobile viewport (`390×844`) on `/read/<id>` — verify 1-column `@container` collapse, comfortable tap targets, and zero horizontal overflow.

- [ ] **Step 5: Commit**

```bash
git add src/app/(reader)/page.tsx src/app/(reader)/read/[id]/page.tsx
git commit -m "feat(reader): place newsletter signup card in empty state and article footer"
```
