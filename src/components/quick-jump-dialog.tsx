"use client";

import * as React from "react";
import { Search } from "lucide-react";
import type { SidebarArticle } from "@/db/articles";
import { Input } from "@/components/ui/input";
import {
  ListItemTitle,
  ListItemTitleSelected,
  Meta,
} from "@/components/ui/typography";
import { attachHapticTrigger, hapticTick, isIosDevice } from "@/lib/haptics";
import { cn } from "@/lib/utils";

const MAX_VISIBLE_RESULTS = 12;

export function filterQuickJumpArticles(
  articles: SidebarArticle[],
  query: string,
  limit = MAX_VISIBLE_RESULTS,
  isLocallySaved?: (id: number) => boolean
): SidebarArticle[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) {
    return articles.slice(0, limit);
  }

  const matched: SidebarArticle[] = [];
  for (const article of articles) {
    const haystack = [
      article.title ?? "",
      article.publicationName ?? "",
      article.authorName ?? "",
      isLocallySaved?.(article.id) ? "saved" : "",
    ]
      .join(" ")
      .toLowerCase();

    if (tokens.every((token) => haystack.includes(token))) {
      matched.push(article);
      if (matched.length >= limit) break;
    }
  }
  return matched;
}

export interface QuickJumpDialogProps {
  open: boolean;
  articles: SidebarArticle[];
  isLocallyRead: (id: number) => boolean;
  isLocallySaved?: (id: number) => boolean;
  isOnline?: boolean;
  isArticleCached?: (id: number) => boolean;
  onSelect: (article: SidebarArticle) => void;
  onClose: () => void;
}

export function QuickJumpDialog({
  open,
  articles,
  isLocallyRead,
  isLocallySaved,
  isOnline = true,
  isArticleCached,
  onSelect,
  onClose,
}: QuickJumpDialogProps) {
  if (!open) {
    return null;
  }

  return (
    <QuickJumpModal
      articles={articles}
      isLocallyRead={isLocallyRead}
      isLocallySaved={isLocallySaved}
      isOnline={isOnline}
      isArticleCached={isArticleCached}
      onSelect={onSelect}
      onClose={onClose}
    />
  );
}

function QuickJumpModal({
  articles,
  isLocallyRead,
  isLocallySaved,
  isOnline = true,
  isArticleCached,
  onSelect,
  onClose,
}: Omit<QuickJumpDialogProps, "open">) {
  const [query, setQuery] = React.useState("");
  const [selectedIndex, setSelectedIndex] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const listRef = React.useRef<HTMLUListElement | null>(null);
  const previousFocusRef = React.useRef<HTMLElement | null>(null);

  const results = React.useMemo(
    () =>
      filterQuickJumpArticles(
        articles,
        query,
        MAX_VISIBLE_RESULTS,
        isLocallySaved
      ),
    [articles, query, isLocallySaved]
  );

  const clampedIndex =
    results.length > 0 ? Math.min(selectedIndex, results.length - 1) : 0;

  React.useLayoutEffect(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    inputRef.current?.focus();
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected) {
        prev.focus();
      }
    };
  }, []);

  React.useEffect(() => {
    if (!listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(
      `[data-result-index="${clampedIndex}"]`
    );
    activeEl?.scrollIntoView?.({ block: "nearest" });
  }, [clampedIndex]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }

    if (
      event.key === "ArrowDown" ||
      (event.ctrlKey && event.key.toLowerCase() === "n")
    ) {
      event.preventDefault();
      if (results.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % results.length);
      }
      return;
    }

    if (
      event.key === "ArrowUp" ||
      (event.ctrlKey && event.key.toLowerCase() === "p")
    ) {
      event.preventDefault();
      if (results.length > 0) {
        setSelectedIndex(
          (prev) => (prev - 1 + results.length) % results.length
        );
      }
      return;
    }

    if (event.key === "Enter") {
      const target = results[clampedIndex];
      if (target) {
        event.preventDefault();
        onSelect(target);
        onClose();
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Jump to article"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      onKeyDown={handleKeyDown}
      className="fixed inset-0 z-50 flex items-start justify-center overscroll-contain bg-background/75 px-4 pt-16 sm:pt-[14vh] backdrop-blur-sm"
    >
      <div className="w-full max-w-[580px] overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-[0_20px_50px_-12px_rgba(0,0,0,0.18)] dark:shadow-[0_24px_64px_-12px_rgba(0,0,0,0.72)]">
        <div className="flex h-14 items-center gap-3 border-b border-border/60 px-5">
          <Search
            className="h-4 w-4 shrink-0 text-muted-foreground"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <Input
            ref={inputRef}
            autoFocus
            type="search"
            inputMode="search"
            enterKeyHint="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Search articles…"
            aria-label="Filter articles"
            autoComplete="off"
            spellCheck={false}
            className="h-full border-0 bg-transparent px-0 shadow-none focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent [&::-webkit-search-cancel-button]:hidden"
          />
        </div>

        <ul
          ref={listRef}
          role="listbox"
          className="max-h-[min(62vh,464px)] overflow-y-auto overscroll-y-contain p-2 list-none m-0 space-y-1
            [scrollbar-width:thin] [scrollbar-color:transparent_transparent]
            hover:[scrollbar-color:var(--border)_transparent]
            [&::-webkit-scrollbar]:w-1.5
            [&::-webkit-scrollbar-thumb]:bg-transparent
            hover:[&::-webkit-scrollbar-thumb]:bg-border
            [&::-webkit-scrollbar-thumb]:rounded-full
            [&::-webkit-scrollbar-track]:bg-transparent"
        >
          {results.length === 0 ? (
            <li className="px-4 py-12 text-center">
              <Meta as="p">No matching articles</Meta>
            </li>
          ) : (
            results.map((article, index) => {
              const isSelected = index === clampedIndex;
              const isRead = isLocallyRead(article.id);
              const isSaved = isLocallySaved?.(article.id) ?? false;
              const isOfflineUnavailable =
                !isOnline && !(isArticleCached?.(article.id) ?? false);
              const TitleComponent = isSelected
                ? ListItemTitleSelected
                : ListItemTitle;
              const byline = article.publicationName || article.authorName;

              return (
                <li
                  key={article.id}
                  data-result-index={index}
                  role="option"
                  aria-selected={isSelected}
                  className="m-0 p-0 scroll-my-2"
                >
                  <button
                    ref={attachHapticTrigger}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(index)}
                    onClick={() => {
                      hapticTick();
                      onSelect(article);
                      if (isIosDevice()) {
                        window.setTimeout(onClose, 0);
                      } else {
                        onClose();
                      }
                    }}
                    className={cn(
                      "relative block w-full cursor-pointer rounded-lg px-3 py-3 text-left transition-[background-color,color,box-shadow] duration-120 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isSelected
                        ? "bg-muted/80 shadow-elevated"
                        : "hover:bg-muted/50",
                      isOfflineUnavailable && !isSelected && "opacity-50"
                    )}
                  >
                    <TitleComponent
                      isRead={isSelected ? false : isRead}
                      className="block line-clamp-1 mb-1.5"
                    >
                      {article.title}
                    </TitleComponent>
                    <Meta className="flex min-w-0 items-center gap-1.5">
                      {byline ? (
                        <span className="min-w-0 truncate">{byline}</span>
                      ) : null}
                      {byline && article.readingTimeMinutes != null ? (
                        <span className="shrink-0">&middot;</span>
                      ) : null}
                      {article.readingTimeMinutes != null ? (
                        <span className="shrink-0">
                          {article.readingTimeMinutes} min
                        </span>
                      ) : null}
                      {isSaved ? (
                        <>
                          {(byline || article.readingTimeMinutes != null) && (
                            <span className="shrink-0">&middot;</span>
                          )}
                          <span className="shrink-0 text-foreground">Saved</span>
                        </>
                      ) : null}
                    </Meta>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}
