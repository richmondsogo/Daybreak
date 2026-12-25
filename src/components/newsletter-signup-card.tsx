"use client";

import * as React from "react";
import { useId, useState, useSyncExternalStore } from "react";
import { ArrowUp, Check, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  ListItemTitleSelected,
  Meta,
  MonoMeta,
  UiLabelSmall,
} from "@/components/ui/typography";
import { APP_NAME } from "@/lib/brand";
import { attachHapticTrigger, hapticConfirm } from "@/lib/haptics";
import {
  isValidNewsletterEmail,
  NEWSLETTER_DISMISSED_EVENT,
  NEWSLETTER_DISMISSED_STORAGE_KEY,
  subscribeToNewsletter,
  type SubscribeNewsletterResult,
} from "@/lib/newsletter";
import { cn } from "@/lib/utils";

const PREVIEW_COLOPHON = "┼──┼──┼──┼──┼──┼──┼──┼";

let memoryDismissed = false;

export function resetNewsletterDismissedForTests(): void {
  memoryDismissed = false;
}

function readDismissedSnapshot(): boolean {
  if (memoryDismissed) {
    return true;
  }
  try {
    return window.localStorage.getItem(NEWSLETTER_DISMISSED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function getServerDismissedSnapshot(): boolean {
  return false;
}

function subscribeToDismissed(callback: () => void): () => void {
  const handleStorage = (event: StorageEvent) => {
    if (
      event.key === null ||
      event.key === NEWSLETTER_DISMISSED_STORAGE_KEY
    ) {
      if (event.newValue !== "1") {
        memoryDismissed = false;
      }
      callback();
    }
  };
  const handleLocalEvent = () => {
    callback();
  };

  window.addEventListener("storage", handleStorage);
  window.addEventListener(NEWSLETTER_DISMISSED_EVENT, handleLocalEvent);

  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(NEWSLETTER_DISMISSED_EVENT, handleLocalEvent);
  };
}

function persistDismissed(): void {
  memoryDismissed = true;
  try {
    window.localStorage.setItem(NEWSLETTER_DISMISSED_STORAGE_KEY, "1");
  } catch {
    // In-memory dismissal already set above; ignore storage quota/security errors.
  }
  window.dispatchEvent(new Event(NEWSLETTER_DISMISSED_EVENT));
}

function DawnMark() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-foreground"
    >
      <path d="M5 15a7 7 0 0 1 14 0Z" fill="currentColor" />
      <rect
        x="3"
        y="17.5"
        width="18"
        height="2"
        rx="1"
        fill="var(--selection)"
      />
    </svg>
  );
}

export interface NewsletterSignupCardProps {
  previewDate: string;
  fallback?: React.ReactNode;
  className?: string;
  onSubscribe?: (email: string) => Promise<SubscribeNewsletterResult>;
}

export function NewsletterSignupCard({
  previewDate,
  fallback = null,
  className,
  onSubscribe = subscribeToNewsletter,
}: NewsletterSignupCardProps) {
  const inputId = useId();
  const errorId = useId();
  const isDismissed = useSyncExternalStore(
    subscribeToDismissed,
    readDismissedSnapshot,
    getServerDismissedSnapshot
  );

  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [subscribedEmail, setSubscribedEmail] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (isDismissed) {
    return <>{fallback}</>;
  }

  const canSubmit = isValidNewsletterEmail(email) && !isSubmitting;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const result = await onSubscribe(email);
      if (result.status === "subscribed") {
        setSubscribedEmail(result.email);
        setEmail("");
      } else {
        setErrorMessage(result.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section
      aria-label="Daybreak Daily Digest newsletter"
      className={cn(
        "@container group/newsletter relative overflow-hidden rounded-xl border border-border/60 bg-muted/25 shadow-elevated",
        className
      )}
    >
      {/* Whisper-soft Klein Periwinkle dawn glow echoing Daybreak's illustration */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_85%_100%,color-mix(in_srgb,var(--selection)_15%,transparent),transparent_62%)]"
      />

      <button
        ref={attachHapticTrigger}
        type="button"
        onClick={persistDismissed}
        aria-label="Dismiss newsletter signup"
        className="absolute top-2.5 right-2.5 z-10 flex size-6 cursor-pointer items-center justify-center rounded-full bg-foreground/8 text-muted-foreground transition-[background-color,color,transform] duration-150 after:absolute after:-inset-2 after:content-[''] hover:bg-foreground/15 hover:text-foreground active:scale-[0.92] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground"
      >
        <X className="size-3.5" strokeWidth={2} aria-hidden="true" />
      </button>

      <div className="relative grid grid-cols-1 @lg:grid-cols-2">
        <div className="flex flex-col gap-4 p-6 @lg:py-7 @lg:pl-7 @lg:pr-2">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <DawnMark />
              <ListItemTitleSelected as="h2">Daily Digest</ListItemTitleSelected>
            </div>
            <Meta as="p" className="text-pretty">
              A few good reads from Daybreak, delivered to your inbox.
            </Meta>
          </div>

          {subscribedEmail ? (
            <div
              role="status"
              className="flex min-h-10 items-center gap-2.5 rounded-xl border border-border/60 bg-background/60 px-3.5 py-2"
            >
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--selection)] text-[var(--selection-foreground)]">
                <Check className="size-3" strokeWidth={3} aria-hidden="true" />
              </span>
              <Meta as="p" className="text-foreground">
                You&apos;re on the list — first digest coming soon.
              </Meta>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="w-full">
              <div className="flex flex-col gap-2">
                <div className="relative">
                  <label htmlFor={inputId} className="sr-only">
                    Email address
                  </label>
                  <Input
                    id={inputId}
                    type="email"
                    inputMode="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    enterKeyHint="send"
                    autoComplete="email"
                    placeholder="tunde@sardine.com"
                    required
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      if (errorMessage) {
                        setErrorMessage(null);
                      }
                    }}
                    aria-invalid={errorMessage ? true : undefined}
                    aria-describedby={errorMessage ? errorId : undefined}
                    className="pr-12"
                  />
                  <button
                    ref={attachHapticTrigger}
                    type="submit"
                    disabled={!canSubmit}
                    onClick={() => {
                      if (canSubmit) hapticConfirm();
                    }}
                    aria-label="Subscribe to Daily Digest"
                    className={cn(
                      "absolute top-1/2 right-1 flex size-8 -translate-y-1/2 items-center justify-center rounded-full transition-[background-color,color,opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.94] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--selection)]",
                      canSubmit
                        ? "cursor-pointer bg-foreground text-background hover:opacity-90"
                        : "cursor-not-allowed bg-foreground/10 text-muted-foreground/60"
                    )}
                  >
                    <ArrowUp
                      className="size-4"
                      strokeWidth={2.5}
                      aria-hidden="true"
                    />
                  </button>
                </div>
                {errorMessage ? (
                  <Meta
                    as="p"
                    id={errorId}
                    role="alert"
                    className="pl-2 text-destructive"
                  >
                    {errorMessage}
                  </Meta>
                ) : null}
              </div>
            </form>
          )}
        </div>

        <div
          aria-hidden="true"
          className="relative hidden min-h-[216px] select-none @lg:block"
        >
          <div className="absolute top-10 -right-8 flex aspect-3/5 w-60 rotate-1 flex-col gap-2 rounded-lg border border-border/50 bg-card/70 p-4 shadow-elevated transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/newsletter:rotate-[0.5deg] motion-reduce:transform-none" />
          <div className="absolute top-9 -right-9 flex aspect-3/5 w-60 rotate-3 flex-col gap-2 rounded-lg border border-border/70 bg-card p-4 shadow-elevated transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover/newsletter:-translate-y-0.5 group-hover/newsletter:rotate-2 motion-reduce:transform-none">
            <div className="flex flex-col gap-0.5">
              <div className="grid grid-cols-4 gap-2">
                <MonoMeta>From:</MonoMeta>
                <MonoMeta className="col-span-3 text-foreground/80">
                  {APP_NAME.toLowerCase()}
                </MonoMeta>
              </div>
              <div className="grid grid-cols-4 gap-2">
                <MonoMeta>To:</MonoMeta>
                <MonoMeta className="col-span-3">you@gmail.com</MonoMeta>
              </div>
            </div>

            <MonoMeta
              as="div"
              className="overflow-hidden whitespace-nowrap opacity-45"
            >
              {PREVIEW_COLOPHON}
            </MonoMeta>

            <div className="flex flex-col gap-0.5">
              <UiLabelSmall as="div" className="text-foreground">
                Daily Digest
              </UiLabelSmall>
              <Meta as="div">{previewDate}</Meta>
            </div>

            <div className="flex flex-col gap-2 pt-0.5">
              <div className="h-1.5 w-8 rounded-full bg-[var(--selection)]/70" />
              <div className="h-2 w-[82%] rounded-full bg-foreground/10" />
              <div className="h-2 w-[62%] rounded-full bg-foreground/10" />
              <div className="h-2 w-[74%] rounded-full bg-foreground/10" />
              <div className="h-2 w-[38%] rounded-full bg-foreground/10" />
              <div className="h-2 w-[56%] rounded-full bg-foreground/10" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
