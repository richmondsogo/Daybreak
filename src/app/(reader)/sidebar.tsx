"use client";

import { useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { SidebarArticle } from "@/db/articles";
import { Meta, Wordmark } from "@/components/ui/typography";
import { SidebarSwipeRow } from "@/components/sidebar-swipe-row";
import { cn } from "@/lib/utils";
import { articlePath } from "@/lib/routes";
import { APP_NAME } from "@/lib/brand";
import {
  getIdlePrefetchPlan,
  type NetworkInformationLike,
} from "@/lib/prefetchStrategy";
import { PwaInstallPrompt } from "@/components/pwa-install-prompt";
import { useReadState } from "./read-state-context";
import { useSavedState } from "./saved-state-context";
import { useOffline } from "./offline-context";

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
  offlineNoticeArticleId = null,
  onSelectArticle,
  onOfflineUnavailableSelect,
  onResetPending,
  className,
}: {
  articles: SidebarArticle[];
  pendingArticleId?: number | null;
  offlineNoticeArticleId?: number | null;
  onSelectArticle?: (article: SidebarArticle) => void;
  onOfflineUnavailableSelect?: (article: SidebarArticle) => void;
  onResetPending?: () => void;
  className?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { isLocallyRead, toggleReadLocally } = useReadState();
  const { isLocallySaved, toggleSavedLocally } = useSavedState();
  const { isOnline, isArticleCached, cacheArticleNow } = useOffline();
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
      if (!isOnline) return;
      const plan = getIdlePrefetchPlan(getNavigatorConnection());
      prefetchArticle(href, thumbnailUrl, plan.allowIntentImagePrewarm);
    },
    [isOnline, prefetchArticle]
  );

  const handleToggleSaved = useCallback(
    (id: number) => {
      const nowSaved = toggleSavedLocally(id);
      if (nowSaved) {
        cacheArticleNow(id);
      }
    },
    [toggleSavedLocally, cacheArticleNow]
  );

  // Warm the top visible articles once the browser is idle, staggered and scaled
  // to connection quality so slow links aren't clogged by background downloads.
  useEffect(() => {
    if (!isOnline) return;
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
      requestIdleCallback?: (
        cb: () => void,
        opts?: { timeout: number }
      ) => number;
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
  }, [articles, isOnline, prefetchArticle]);

  return (
    <aside
      className={cn(
        "w-full md:w-[320px] lg:w-[360px] md:shrink-0 border-r bg-background flex flex-col min-h-dvh md:min-h-0 md:h-full",
        className
      )}
    >
      <div className="sticky top-0 z-20 flex min-h-[calc(3.5rem+env(safe-area-inset-top,0px))] items-center justify-between gap-2 px-8 pt-[env(safe-area-inset-top,0px)] border-b bg-background shrink-0">
        <Link
          href="/"
          onNavigate={onResetPending}
          className="inline-block rounded-sm transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:opacity-80 active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground"
        >
          <Wordmark>{APP_NAME}</Wordmark>
        </Link>
        {!isOnline ? (
          <Meta role="status" aria-live="polite" className="shrink-0">
            Offline
          </Meta>
        ) : null}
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
          const isOfflineNotice = offlineNoticeArticleId === article.id;
          const isSelected =
            isPending ||
            isOfflineNotice ||
            (pendingArticleId === null &&
              offlineNoticeArticleId === null &&
              pathname === href);
          const isRead = isLocallyRead(article.id);
          const isSaved = isLocallySaved(article.id);
          const isOfflineUnavailable =
            !isOnline && pathname !== href && !isArticleCached(article.id);

          return (
            <SidebarSwipeRow
              key={article.id}
              article={article}
              isSelected={isSelected}
              isRead={isRead}
              isSaved={isSaved}
              isOfflineUnavailable={isOfflineUnavailable}
              onPrefetchIntent={prefetchOnIntent}
              onSelectArticle={onSelectArticle}
              onOfflineUnavailableSelect={onOfflineUnavailableSelect}
              onToggleRead={toggleReadLocally}
              onToggleSaved={handleToggleSaved}
            />
          );
        })}
      </ul>
      <PwaInstallPrompt />
    </aside>
  );
}
