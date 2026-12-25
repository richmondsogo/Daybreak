"use client";

import { useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { SidebarArticle } from "@/db/articles";
import {
  ListItemTitle,
  ListItemTitleSelected,
  Meta,
  Wordmark,
} from "@/components/ui/typography";
import { cn } from "@/lib/utils";
import { articlePath } from "@/lib/routes";
import { APP_NAME } from "@/lib/brand";
import {
  getIdlePrefetchPlan,
  type NetworkInformationLike,
} from "@/lib/prefetchStrategy";
import { PwaInstallPrompt } from "@/components/pwa-install-prompt";
import { useReadState } from "./read-state-context";

function getNavigatorConnection(): NetworkInformationLike | undefined {
  if (typeof navigator === "undefined") {
    return undefined;
  }
  return (
    navigator as Navigator & { connection?: NetworkInformationLike }
  ).connection;
}

export function Sidebar({
  articles,
  pendingArticleId = null,
  onSelectArticle,
  onResetPending,
  className,
}: {
  articles: SidebarArticle[];
  pendingArticleId?: number | null;
  onSelectArticle?: (article: SidebarArticle) => void;
  onResetPending?: () => void;
  className?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { isLocallyRead } = useReadState();
  const prefetchedRef = useRef<Set<string>>(new Set());
  const prewarmedImagesRef = useRef<Set<string>>(new Set());

  const prewarmImage = useCallback((url?: string | null) => {
    if (!url || typeof window === "undefined") {
      return;
    }
    if (prewarmedImagesRef.current.has(url)) {
      return;
    }
    prewarmedImagesRef.current.add(url);
    const img = new window.Image();
    img.referrerPolicy = "no-referrer";
    img.decoding = "async";
    img.src = url;
  }, []);

  const prefetchArticle = useCallback(
    (href: string, thumbnailUrl?: string | null, allowImage = true) => {
      if (!prefetchedRef.current.has(href)) {
        prefetchedRef.current.add(href);
        router.prefetch(href);
      }
      if (allowImage) {
        prewarmImage(thumbnailUrl);
      }
    },
    [router, prewarmImage]
  );

  const prefetchOnIntent = useCallback(
    (href: string, thumbnailUrl?: string | null) => {
      const plan = getIdlePrefetchPlan(getNavigatorConnection());
      prefetchArticle(href, thumbnailUrl, plan.allowIntentImagePrewarm);
    },
    [prefetchArticle]
  );

  // Warm the top visible articles once the browser is idle, staggered and scaled
  // to connection quality so slow links aren't clogged by background downloads.
  useEffect(() => {
    const plan = getIdlePrefetchPlan(getNavigatorConnection());
    if (plan.routeCount === 0) return;

    const top = articles.slice(0, plan.routeCount);
    if (top.length === 0) return;

    const staggerTimers: number[] = [];

    const warmTop = () => {
      top.forEach((article, idx) => {
        const href = articlePath(article.id);
        const includeImage = idx < plan.imageCount;
        const run = () => {
          prefetchArticle(
            href,
            includeImage ? article.thumbnailUrl : undefined,
            includeImage
          );
        };
        if (idx === 0 || plan.staggerMs <= 0) {
          run();
        } else {
          staggerTimers.push(window.setTimeout(run, idx * plan.staggerMs));
        }
      });
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    let idleId: number | undefined;
    let startTimer: number | undefined;

    if (typeof win.requestIdleCallback === "function") {
      idleId = win.requestIdleCallback(warmTop, { timeout: 800 });
    } else {
      startTimer = window.setTimeout(warmTop, 250);
    }

    return () => {
      if (idleId !== undefined) {
        win.cancelIdleCallback?.(idleId);
      }
      if (startTimer !== undefined) {
        window.clearTimeout(startTimer);
      }
      staggerTimers.forEach((id) => window.clearTimeout(id));
    };
  }, [articles, prefetchArticle]);

  return (
    <aside
      className={cn(
        "w-full md:w-[320px] lg:w-[360px] md:shrink-0 border-r bg-background flex flex-col min-h-dvh md:min-h-0 md:h-full",
        className
      )}
    >
      <div className="sticky top-0 z-20 flex min-h-[calc(3.5rem+env(safe-area-inset-top,0px))] items-center px-8 pt-[env(safe-area-inset-top,0px)] border-b bg-background shrink-0">
        <Link
          href="/"
          onNavigate={onResetPending}
          className="inline-block rounded-sm transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:opacity-80 active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground"
        >
          <Wordmark>{APP_NAME}</Wordmark>
        </Link>
      </div>
      <ul
        className="flex-1 md:min-h-0 md:overflow-y-auto overflow-x-clip md:overflow-x-hidden md:overscroll-y-contain flex flex-col gap-1 p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] list-none m-0
          [scrollbar-width:thin] [scrollbar-color:transparent_transparent]
          hover:[scrollbar-color:var(--border)_transparent]
          [&::-webkit-scrollbar]:w-1.5
          [&::-webkit-scrollbar-thumb]:bg-transparent
          hover:[&::-webkit-scrollbar-thumb]:bg-border
          [&::-webkit-scrollbar-thumb]:rounded-full
          [&::-webkit-scrollbar-track]:bg-transparent"
      >
        {articles.map((article) => {
          const href = articlePath(article.id);
          const isPending = pendingArticleId === article.id;
          const isSelected =
            isPending || (pendingArticleId === null && pathname === href);
          const isRead = isLocallyRead(article.id);
          const TitleComponent = isSelected
            ? ListItemTitleSelected
            : ListItemTitle;
          const byline = article.publicationName || article.authorName;

          return (
            <li
              key={article.id}
              data-article-id={article.id}
              className="m-0 p-0 scroll-my-3 [content-visibility:auto] [contain-intrinsic-size:auto_68px]"
            >
              <Link
                href={href}
                prefetch={false}
                aria-current={isSelected ? "page" : undefined}
                onMouseEnter={() => prefetchOnIntent(href, article.thumbnailUrl)}
                onFocus={() => prefetchOnIntent(href, article.thumbnailUrl)}
                onPointerDown={() => prefetchOnIntent(href, article.thumbnailUrl)}
                onTouchStart={() => prefetchOnIntent(href, article.thumbnailUrl)}
                onNavigate={() => onSelectArticle?.(article)}
                className={`block mx-2 rounded-lg px-4 py-3 transition-[background-color,color,box-shadow,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.985] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground ${
                  isSelected
                    ? "bg-muted/60 shadow-elevated"
                    : "hover:bg-muted/40 hover:shadow-elevated"
                }`}
              >
                <TitleComponent
                  isRead={isRead}
                  className="block line-clamp-2 mb-2.5 transition-colors duration-200"
                >
                  {article.title}
                </TitleComponent>
                <Meta className="flex min-w-0 items-center gap-1.5">
                  {byline ? <span className="truncate min-w-0">{byline}</span> : null}
                  {byline && article.readingTimeMinutes != null ? (
                    <span className="shrink-0">&middot;</span>
                  ) : null}
                  {article.readingTimeMinutes != null ? (
                    <span className="shrink-0">
                      {article.readingTimeMinutes} min
                    </span>
                  ) : null}
                </Meta>
              </Link>
            </li>
          );
        })}
      </ul>
      <PwaInstallPrompt />
    </aside>
  );
}
