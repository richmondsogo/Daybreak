import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { APP_NAME } from "@/lib/brand";
import { NotFoundIllustration } from "@/components/not-found-illustration";
import { ArticleTitle, Meta, UiLabel, Wordmark } from "@/components/ui/typography";

export default function NotFound() {
  return (
    <main className="min-h-dvh bg-background text-foreground flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="max-w-md w-full flex flex-col items-center">
        <Link
          href="/"
          className="mb-10 text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground rounded-sm"
        >
          <Wordmark>{APP_NAME}</Wordmark>
        </Link>

        <NotFoundIllustration className="mb-8" />

        <Meta as="p" className="mb-2 tracking-widest uppercase">
          404
        </Meta>
        <ArticleTitle className="mb-3">
          Nothing to read here.
        </ArticleTitle>
        <Meta as="p" className="mb-8">
          Either the link is broken, or you&apos;ve officially reached the end of the internet.
        </Meta>

        <Link
          href="/"
          className="group inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-2 text-foreground shadow-elevated transition-[background-color,border-color,transform] duration-150 hover:bg-accent active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5 icon-nudge-left" />
          <UiLabel>Back to {APP_NAME}</UiLabel>
        </Link>
      </div>
    </main>
  );
}
