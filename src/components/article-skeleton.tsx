import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { SidebarArticle } from "@/db/articles";
import { ArticleTitle, Meta, UiLabel } from "@/components/ui/typography";

interface ArticleSkeletonProps {
  article?: Pick<
    SidebarArticle,
    "title" | "authorName" | "publicationName" | "readingTimeMinutes"
  >;
  onBack?: () => void;
}

function formatSkeletonMeta(
  article: NonNullable<ArticleSkeletonProps["article"]>
): string {
  const parts: string[] = [];
  if (article.authorName && article.publicationName) {
    parts.push(`${article.authorName} in ${article.publicationName}`);
  } else if (article.authorName) {
    parts.push(article.authorName);
  } else if (article.publicationName) {
    parts.push(article.publicationName);
  }
  if (article.readingTimeMinutes != null) {
    parts.push(`${article.readingTimeMinutes} min read`);
  }
  return parts.join(" · ");
}

const BACK_LINK_CLASSES =
  "group inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-[color,transform] duration-150 active:scale-[0.96] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground rounded-sm";

export function ArticleSkeleton({ article, onBack }: ArticleSkeletonProps) {
  const metaText = article ? formatSkeletonMeta(article) : "";

  return (
    <article
      aria-busy="true"
      aria-label={article?.title ? `Loading ${article.title}` : "Loading article"}
      className="mx-auto w-full min-w-0 max-w-[720px] overflow-x-clip px-6 pt-[calc(3rem+env(safe-area-inset-top,0px))] pb-[calc(3rem+env(safe-area-inset-bottom,0px))]"
    >
      <div className="mb-8 md:hidden">
        {onBack ? (
          <button type="button" onClick={onBack} className={BACK_LINK_CLASSES}>
            <ArrowLeft className="h-3.5 w-3.5 icon-nudge-left" />
            <UiLabel>Back</UiLabel>
          </button>
        ) : (
          <Link href="/" className={BACK_LINK_CLASSES}>
            <ArrowLeft className="h-3.5 w-3.5 icon-nudge-left" />
            <UiLabel>Back</UiLabel>
          </Link>
        )}
      </div>

      <header className="mb-12 space-y-4 break-words">
        {article ? (
          <>
            <ArticleTitle>{article.title ?? "Untitled"}</ArticleTitle>
            {metaText ? (
              <Meta as="div" className="flex items-center gap-1.5">
                <span>{metaText}</span>
              </Meta>
            ) : null}
          </>
        ) : (
          <>
            <div className="space-y-3">
              <div className="skeleton-bar h-9 w-11/12 rounded-md" />
              <div className="skeleton-bar h-9 w-3/4 rounded-md" />
            </div>
            <div className="skeleton-bar h-4 w-52 rounded-md" />
          </>
        )}
      </header>

      <div className="space-y-6" aria-hidden="true">
        <div className="space-y-3">
          <div className="skeleton-bar h-4 w-full rounded-md" />
          <div className="skeleton-bar h-4 w-full rounded-md" />
          <div className="skeleton-bar h-4 w-5/6 rounded-md" />
        </div>
        <div className="space-y-3">
          <div className="skeleton-bar h-4 w-full rounded-md" />
          <div className="skeleton-bar h-4 w-11/12 rounded-md" />
          <div className="skeleton-bar h-4 w-4/5 rounded-md" />
        </div>
        <div className="space-y-3">
          <div className="skeleton-bar h-4 w-full rounded-md" />
          <div className="skeleton-bar h-4 w-11/12 rounded-md" />
          <div className="skeleton-bar h-4 w-2/3 rounded-md" />
        </div>
        <div className="space-y-3">
          <div className="skeleton-bar h-4 w-full rounded-md" />
          <div className="skeleton-bar h-4 w-5/6 rounded-md" />
        </div>
      </div>
    </article>
  );
}
