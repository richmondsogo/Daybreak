import type { Metadata } from "next";
import Link from "next/link";
import { BackToFeedLink } from "@/components/back-to-feed-link";
import { Meta, SectionLabel, Wordmark } from "@/components/ui/typography";
import { APP_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Offline",
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh w-full flex-col bg-background text-foreground">
      <header className="flex min-h-[calc(3.5rem+env(safe-area-inset-top,0px))] items-center border-b border-border/50 px-8 pt-[env(safe-area-inset-top,0px)]">
        <Link
          href="/"
          className="inline-block rounded-sm transition-opacity duration-120 hover:opacity-80 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground"
        >
          <Wordmark>{APP_NAME}</Wordmark>
        </Link>
      </header>

      <div className="flex flex-1 items-center justify-center p-8 text-center">
        <div className="max-w-md">
          <SectionLabel as="h1" className="block mb-2.5 text-foreground">
            You&apos;re offline.
          </SectionLabel>
          <Meta as="p" className="block mb-6">
            This article isn&apos;t saved on your device yet.
          </Meta>
          <BackToFeedLink
            label="Back to Daybreak"
            className="rounded-lg px-3 py-2 hover:bg-muted/40 hover:shadow-elevated"
          />
        </div>
      </div>
    </main>
  );
}
