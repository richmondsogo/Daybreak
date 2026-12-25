import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Meta, SectionLabel, UiLabel, Wordmark } from "@/components/ui/typography";
import { APP_NAME } from "@/lib/brand";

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
            This article hasn&apos;t been cached on this device yet. Saved and
            recently synced articles remain readable from your list.
          </Meta>
          <Link
            href="/"
            className="group inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-muted-foreground transition-colors duration-120 hover:bg-muted/40 hover:text-foreground hover:shadow-elevated focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5 icon-nudge-left" aria-hidden="true" />
            <UiLabel className="text-current">Back to articles</UiLabel>
          </Link>
        </div>
      </div>
    </main>
  );
}
