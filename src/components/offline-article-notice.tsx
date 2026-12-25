"use client";

import { ArrowLeft } from "lucide-react";
import type { SidebarArticle } from "@/db/articles";
import {
  ArticleTitle,
  Meta,
  SectionLabel,
  UiLabel,
} from "@/components/ui/typography";
import { attachHapticTrigger, hapticTick } from "@/lib/haptics";

interface OfflineArticleNoticeProps {
  article: Pick<
    SidebarArticle,
    "title" | "authorName" | "publicationName" | "readingTimeMinutes"
  >;
  onBack?: () => void;
}

function formatMeta(article: OfflineArticleNoticeProps["article"]): string {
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

export function OfflineArticleNotice({
  article,
  onBack,
}: OfflineArticleNoticeProps) {
  const metaText = formatMeta(article);

  return (
    <article className="article-enter mx-auto w-full min-w-0 max-w-[720px] overflow-x-clip px-6 pt-[calc(3rem+env(safe-area-inset-top,0px))] pb-[calc(3rem+env(safe-area-inset-bottom,0px))]">
      {onBack ? (
        <div className="mb-8 md:hidden">
          <button
            ref={attachHapticTrigger}
            type="button"
            onClick={() => {
              hapticTick();
              onBack();
            }}
            className="group relative -ml-1.5 inline-flex items-center gap-1.5 rounded-sm px-1.5 py-1 text-muted-foreground transition-[color,transform] duration-150 hover:text-foreground active:scale-[0.96] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5 icon-nudge-left" aria-hidden="true" />
            <UiLabel>Back</UiLabel>
          </button>
        </div>
      ) : null}

      <header className="mb-10 space-y-4 border-b border-border/50 pb-8 break-words">
        <ArticleTitle>{article.title ?? "Untitled"}</ArticleTitle>
        {metaText ? (
          <Meta as="div" className="flex items-center gap-1.5">
            <span>{metaText}</span>
          </Meta>
        ) : null}
      </header>

      <div className="max-w-md">
        <SectionLabel as="h2" className="block mb-2.5 text-foreground">
          Not saved offline.
        </SectionLabel>
        <Meta as="p">Reconnect to read this one.</Meta>
      </div>
    </article>
  );
}
