import { z } from "zod";

export const NEWSLETTER_DISMISSED_STORAGE_KEY = "daybreak_newsletter_dismissed";
export const NEWSLETTER_DISMISSED_EVENT = "daybreak:newsletter-dismissed";

export const newsletterEmailSchema = z
  .string()
  .trim()
  .pipe(z.email("Please enter a valid email address."));

export type SubscribeNewsletterResult =
  | { status: "subscribed"; email: string }
  | { status: "invalid"; message: string };

export function isValidNewsletterEmail(raw: string): boolean {
  return newsletterEmailSchema.safeParse(raw).success;
}

export function formatDigestPreviewDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/**
 * UI-only placeholder handler for the Daybreak newsletter signup form.
 *
 * Swap this body for a Next.js Server Action calling Resend Contacts/Segments
 * once a verified custom sending domain is connected.
 */
export async function subscribeToNewsletter(
  rawEmail: string
): Promise<SubscribeNewsletterResult> {
  const parsed = newsletterEmailSchema.safeParse(rawEmail);
  if (!parsed.success) {
    const message =
      parsed.error.issues[0]?.message ?? "Please enter a valid email address.";
    return { status: "invalid", message };
  }

  return {
    status: "subscribed",
    email: parsed.data.toLowerCase(),
  };
}
