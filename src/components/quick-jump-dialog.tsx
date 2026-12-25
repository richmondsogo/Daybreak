"use client";

import * as React from "react";
import type { SidebarArticle } from "@/db/articles";
import { Input } from "@/components/ui/input";
import {
  ListItemTitle,
  ListItemTitleSelected,
  Meta,
} from "@/components/ui/typography";
import { cn } from "@/lib/utils";

const MAX_VISIBLE_RESULTS = 12;

export function filterQuickJumpArticles(
  articles: SidebarArticle[],
  query: string,
  limit = MAX_VISIBLE_RESULTS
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
  onSelect: (article: SidebarArticle) => void;
  onClose: () => void;
}

export function QuickJumpDialog({
  open,
  articles,
  isLocallyRead,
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
      onSelect={onSelect}
      onClose={onClose}
    />
  );
}

function QuickJumpModal({
  articles,
  isLocallyRead,
  onSelect,
  onClose,
}: Omit<QuickJumpDialogProps, "open">) {
  const [query, setQuery] = React.useState("");
  const [selectedIndex, setSelectedIndex] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const listRef = React.useRef<HTMLUListElement | null>(null);
  const previousFocusRef = React.useRef<HTMLElement | null>(null);

  const results = React.useMemo(
    () => filterQuickJumpArticles(articles, query),
    [articles, query]
  );

  const clampedIndex =
    results.length > 0 ? Math.min(selectedIndex, results.length - 1) : 0;

  React.useEffect(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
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
        setSelectedIndex((prev) => (prev - 1 + results.length) % results.length);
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
      className="fixed inset-0 z-50 flex items-start justify-center bg-background/70 px-4 pt-20 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-lg border border-border/50 bg-background shadow-elevated">
        <Input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelectedIndex(0);
          }}
          placeholder="Jump to article…"
          aria-label="Filter articles"
          autoComplete="off"
          spellCheck={false}
          className="h-12 rounded-none border-0 border-b border-border/50 bg-transparent px-4 shadow-none focus-visible:border-border/50 focus-visible:ring-0 dark:bg-transparent"
        />

        <ul
          ref={listRef}
          role="listbox"
          className="max-h-96 overflow-y-auto overscroll-y-contain p-1.5 list-none m-0 space-y-0.5
            [scrollbar-width:thin] [scrollbar-color:transparent_transparent]
            hover:[scrollbar-color:var(--border)_transparent]
            [&::-webkit-scrollbar]:w-1.5
            [&::-webkit-scrollbar-thumb]:bg-transparent
            hover:[&::-webkit-scrollbar-thumb]:bg-border
            [&::-webkit-scrollbar-thumb]:rounded-full
            [&::-webkit-scrollbar-track]:bg-transparent"
        >
          {results.length === 0 ? (
            <li className="px-3 py-6 text-center">
              <Meta as="span">No matching articles</Meta>
            </li>
          ) : (
            results.map((article, index) => {
              const isSelected = index === clampedIndex;
              const isRead = isLocallyRead(article.id);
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
                  className="m-0 p-0"
                >
                  <button
                    type="button"
                    onMouseEnter={() => setSelectedIndex(index)}
                    onClick={() => {
                      onSelect(article);
                      onClose();
                    }}
                    className={cn(
                      "block w-full cursor-pointer rounded-lg px-3 py-2.5 text-left transition-colors duration-120 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isSelected
                        ? "bg-muted/60 shadow-elevated"
                        : "hover:bg-muted/40 hover:shadow-elevated"
                    )}
                  >
                    <TitleComponent
                      isRead={isRead}
                      className="block line-clamp-1 mb-1"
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
