"use client";

import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { MotionConfig } from "motion/react";
import { Sidebar } from "./sidebar";
import { ReadStateProvider, useReadState } from "./read-state-context";
import { SavedStateProvider, useSavedState } from "./saved-state-context";
import { OfflineProvider, useOffline } from "./offline-context";
import { useSwipeBack } from "./use-swipe-back";
import { useReaderKeyboard } from "./use-reader-keyboard";
import { useArticleScrollPersistence } from "./use-article-scroll-persistence";
import { ArticleSkeleton } from "@/components/article-skeleton";
import { OfflineArticleNotice } from "@/components/offline-article-notice";
import { QuickJumpDialog } from "@/components/quick-jump-dialog";
import type { SidebarArticle } from "@/db/articles";
import {
  articlePath,
  isArticlePath,
  parseArticleIdFromPath,
} from "@/lib/routes";
import {
  clearLastActiveArticleId,
  getLastActiveArticleId,
  setLastActiveArticleId,
} from "@/lib/readingProgress";

interface PendingNavigation {
  article: SidebarArticle;
  fromPathname: string;
}

function isReturningFromArticleOrHistory(): boolean {
  if (typeof window === "undefined") return false;

  try {
    if (typeof performance !== "undefined" && performance.getEntriesByType) {
      const navEntries = performance.getEntriesByType(
        "navigation"
      ) as PerformanceNavigationTiming[];
      if (navEntries[0]?.type === "back_forward") {
        return true;
      }
    }
  } catch {
    // Ignore PerformanceNavigationTiming restrictions.
  }

  try {
    if (document.referrer) {
      const refUrl = new URL(document.referrer);
      if (
        refUrl.origin === window.location.origin &&
        isArticlePath(refUrl.pathname)
      ) {
        return true;
      }
    }
  } catch {
    // Ignore malformed referrer URLs.
  }

  return false;
}

function ReaderKeyboardLayer({
  articles,
  currentArticleId,
  quickJumpOpen,
  onToggleQuickJump,
  onOpenQuickJump,
  onCloseQuickJump,
  onNavigateToArticle,
}: {
  articles: SidebarArticle[];
  currentArticleId: number | null;
  quickJumpOpen: boolean;
  onToggleQuickJump: () => void;
  onOpenQuickJump: () => void;
  onCloseQuickJump: () => void;
  onNavigateToArticle: (article: SidebarArticle) => void;
}) {
  const { isLocallyRead, toggleReadLocally } = useReadState();
  const { isLocallySaved, toggleSavedLocally } = useSavedState();
  const {
    isOnline,
    isArticleCached,
    saveArticleOffline,
    removeSavedArticleOffline,
  } = useOffline();

  const handleToggleSaved = useCallback(
    (id: number) => {
      const nowSaved = toggleSavedLocally(id);
      if (nowSaved) {
        saveArticleOffline(id);
      } else {
        removeSavedArticleOffline(id);
      }
    },
    [toggleSavedLocally, saveArticleOffline, removeSavedArticleOffline]
  );

  useReaderKeyboard({
    articles,
    currentArticleId,
    quickJumpOpen,
    onToggleQuickJump,
    onOpenQuickJump,
    onOpenArticle: onNavigateToArticle,
    onToggleRead: toggleReadLocally,
    onToggleSaved: handleToggleSaved,
  });

  return (
    <QuickJumpDialog
      open={quickJumpOpen}
      articles={articles}
      isLocallyRead={isLocallyRead}
      isLocallySaved={isLocallySaved}
      isOnline={isOnline}
      isArticleCached={isArticleCached}
      onSelect={onNavigateToArticle}
      onClose={onCloseQuickJump}
    />
  );
}

function ReaderShellContent({
  children,
  articles,
}: {
  children: ReactNode;
  articles: SidebarArticle[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { isOnline, isArticleCached } = useOffline();
  const isArticle = isArticlePath(pathname);
  const activeArticleId = parseArticleIdFromPath(pathname);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const sidebarRef = useRef<HTMLElement | null>(null);
  const scrimRef = useRef<HTMLDivElement | null>(null);
  const feedScrollYRef = useRef(0);
  const didCheckInitialResumeRef = useRef(false);
  const prevCommittedPathRef = useRef(pathname);
  const [pendingNav, setPendingNav] = useState<PendingNavigation | null>(null);
  const [offlineNoticeArticle, setOfflineNoticeArticle] =
    useState<SidebarArticle | null>(null);
  const [quickJumpOpen, setQuickJumpOpen] = useState(false);
  const [exitingFromPath, setExitingFromPath] = useState<string | null>(null);
  const [prevPathname, setPrevPathname] = useState(pathname);

  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    if (pendingNav !== null) {
      setPendingNav(null);
    }
    if (offlineNoticeArticle !== null) {
      setOfflineNoticeArticle(null);
    }
    if (exitingFromPath !== null) {
      setExitingFromPath(null);
    }
  }

  const pendingArticle =
    pendingNav && pendingNav.fromPathname === pathname
      ? pendingNav.article
      : null;
  const activeOfflineNotice = isOnline ? null : offlineNoticeArticle;
  const isExitingToHome =
    exitingFromPath !== null && exitingFromPath === pathname;
  const showArticlePane =
    !isExitingToHome &&
    (isArticle || pendingArticle !== null || activeOfflineNotice !== null);

  const handleToggleQuickJump = useCallback(() => {
    setQuickJumpOpen((prev) => !prev);
  }, []);

  const handleOpenQuickJump = useCallback(() => {
    setQuickJumpOpen(true);
  }, []);

  const handleCloseQuickJump = useCallback(() => {
    setQuickJumpOpen(false);
  }, []);

  const handleOfflineUnavailableSelect = useCallback(
    (article: SidebarArticle) => {
      if (!showArticlePane && typeof window !== "undefined") {
        feedScrollYRef.current = window.scrollY;
      }
      setExitingFromPath(null);
      setPendingNav(null);
      setOfflineNoticeArticle(article);
    },
    [showArticlePane]
  );

  const handleSelectArticle = useCallback(
    (article: SidebarArticle) => {
      const targetHref = articlePath(article.id);
      if (targetHref === pathname && !isExitingToHome) {
        if (pendingNav !== null) {
          setPendingNav(null);
          router.replace(pathname);
        }
        if (offlineNoticeArticle !== null) {
          setOfflineNoticeArticle(null);
        }
        return;
      }

      if (!isOnline && !isArticleCached(article.id)) {
        handleOfflineUnavailableSelect(article);
        return;
      }

      if (!showArticlePane && typeof window !== "undefined") {
        feedScrollYRef.current = window.scrollY;
      }
      setExitingFromPath(null);
      setOfflineNoticeArticle(null);
      setPendingNav({ article, fromPathname: pathname });
    },
    [
      handleOfflineUnavailableSelect,
      isArticleCached,
      isExitingToHome,
      isOnline,
      offlineNoticeArticle,
      pathname,
      pendingNav,
      router,
      showArticlePane,
    ]
  );

  const handleKeyboardNavigateArticle = useCallback(
    (article: SidebarArticle) => {
      const targetHref = articlePath(article.id);
      if (!isOnline && targetHref !== pathname && !isArticleCached(article.id)) {
        handleOfflineUnavailableSelect(article);
      } else {
        handleSelectArticle(article);
        if (targetHref !== pathname) {
          router.push(targetHref);
        }
      }
      if (typeof document !== "undefined") {
        const row = document.querySelector<HTMLElement>(
          `aside li[data-article-id="${article.id}"]`
        );
        row?.scrollIntoView?.({ block: "nearest" });
      }
    },
    [
      handleOfflineUnavailableSelect,
      handleSelectArticle,
      isArticleCached,
      isOnline,
      pathname,
      router,
    ]
  );

  const handleCancelPending = useCallback(() => {
    clearLastActiveArticleId();
    setPendingNav(null);
    setOfflineNoticeArticle(null);
    router.replace(pathname);
  }, [pathname, router]);

  const handleDismissOfflineNotice = useCallback(() => {
    setOfflineNoticeArticle(null);
  }, []);

  const handleResetPending = useCallback(() => {
    clearLastActiveArticleId();
    setOfflineNoticeArticle(null);
    setExitingFromPath(null);
    if (pendingNav !== null) {
      setPendingNav(null);
      if (pathname === "/") {
        router.replace("/");
      }
    }
  }, [pathname, pendingNav, router]);

  const handleSwipeBackStart = useCallback(() => {
    if (isOnline) {
      router.prefetch("/");
    }
  }, [isOnline, router]);

  const handleSwipeBack = useCallback(() => {
    if (activeOfflineNotice !== null) {
      setOfflineNoticeArticle(null);
      return;
    }
    clearLastActiveArticleId();
    const hadPending = pendingNav !== null;
    if (hadPending) {
      setPendingNav(null);
    }
    if (pathname !== "/") {
      setExitingFromPath(pathname);
    }
    if (hadPending) {
      router.replace("/");
    } else {
      router.push("/");
    }
  }, [activeOfflineNotice, pathname, pendingNav, router]);

  useSwipeBack({
    targetRef: mainRef,
    shellRef,
    underlayRef: sidebarRef,
    scrimRef,
    enabled: showArticlePane && !quickJumpOpen,
    onSwipeStart: handleSwipeBackStart,
    onNavigateBack: handleSwipeBack,
  });

  // Cold-start auto-resume: only reopen the last article when launching fresh
  // onto "/" while online — never hijack Back navigation, offline returns, or
  // explicit navigation from a /read/[id] page.
  useEffect(() => {
    if (didCheckInitialResumeRef.current) {
      return;
    }
    didCheckInitialResumeRef.current = true;
    if (pathname !== "/") {
      return;
    }
    if (isReturningFromArticleOrHistory()) {
      clearLastActiveArticleId();
      return;
    }
    if (!isOnline) {
      return;
    }
    const lastId = getLastActiveArticleId();
    if (lastId === null) {
      return;
    }
    const exists = articles.some((article) => article.id === lastId);
    if (!exists) {
      clearLastActiveArticleId();
      return;
    }
    router.replace(articlePath(lastId));
  }, [articles, isOnline, pathname, router]);

  useEffect(() => {
    const handlePopState = () => {
      if (window.location.pathname === "/") {
        clearLastActiveArticleId();
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  useEffect(() => {
    const previousPath = prevCommittedPathRef.current;
    prevCommittedPathRef.current = pathname;

    if (
      activeArticleId !== null &&
      pendingArticle === null &&
      activeOfflineNotice === null &&
      !isExitingToHome
    ) {
      setLastActiveArticleId(activeArticleId);
    } else if (pathname === "/" && isArticlePath(previousPath)) {
      clearLastActiveArticleId();
    }
  }, [
    activeArticleId,
    activeOfflineNotice,
    isExitingToHome,
    pathname,
    pendingArticle,
  ]);

  useArticleScrollPersistence({
    mainRef,
    feedScrollYRef,
    activeArticleId,
    pathname,
    showArticlePane,
    isSuppressed:
      pendingArticle !== null ||
      activeOfflineNotice !== null ||
      isExitingToHome,
  });

  return (
    <>
      <ReaderKeyboardLayer
        articles={articles}
        currentArticleId={
          activeOfflineNotice?.id ?? pendingArticle?.id ?? activeArticleId
        }
        quickJumpOpen={quickJumpOpen}
        onToggleQuickJump={handleToggleQuickJump}
        onOpenQuickJump={handleOpenQuickJump}
        onCloseQuickJump={handleCloseQuickJump}
        onNavigateToArticle={handleKeyboardNavigateArticle}
      />
      <div
        ref={shellRef}
        data-swipe-back="false"
        className="group/shell relative flex min-h-dvh md:h-dvh w-full overflow-x-clip md:overflow-hidden bg-background"
      >
        <Sidebar
          asideRef={sidebarRef}
          articles={articles}
          pendingArticleId={pendingArticle?.id ?? null}
          offlineNoticeArticleId={activeOfflineNotice?.id ?? null}
          pullToSearchEnabled={!showArticlePane && !quickJumpOpen}
          onSelectArticle={handleSelectArticle}
          onOfflineUnavailableSelect={handleOfflineUnavailableSelect}
          onResetPending={handleResetPending}
          onOpenQuickJump={handleOpenQuickJump}
          className={
            showArticlePane
              ? "hidden md:flex max-md:group-data-[swipe-back=true]/shell:flex max-md:group-data-[swipe-back=true]/shell:fixed max-md:group-data-[swipe-back=true]/shell:inset-0 max-md:group-data-[swipe-back=true]/shell:z-0 max-md:group-data-[swipe-back=true]/shell:overflow-hidden max-md:group-data-[swipe-back=true]/shell:pointer-events-none"
              : "flex"
          }
        />
        <div
          ref={scrimRef}
          aria-hidden="true"
          style={{ opacity: 0 }}
          className="pointer-events-none fixed inset-0 z-[5] hidden bg-background max-md:group-data-[swipe-back=true]/shell:block"
        />
        <main
          ref={mainRef}
          className={`${
            showArticlePane ? "flex" : "hidden md:flex"
          } relative z-10 flex-1 flex-col min-w-0 md:h-full md:overflow-y-auto overflow-x-clip md:overflow-x-hidden md:overscroll-y-contain bg-background
            max-md:group-data-[swipe-back=true]/shell:border-l max-md:group-data-[swipe-back=true]/shell:border-border/60 max-md:group-data-[swipe-back=true]/shell:shadow-[-12px_0_32px_rgba(0,0,0,0.18)] dark:max-md:group-data-[swipe-back=true]/shell:shadow-[-16px_0_40px_rgba(0,0,0,0.65)]
            [scrollbar-width:thin] [scrollbar-color:transparent_transparent]
            hover:[scrollbar-color:var(--border)_transparent]
            [&::-webkit-scrollbar]:w-1.5
            [&::-webkit-scrollbar-thumb]:bg-transparent
            hover:[&::-webkit-scrollbar-thumb]:bg-border
            [&::-webkit-scrollbar-thumb]:rounded-full
            [&::-webkit-scrollbar-track]:bg-transparent`}
        >
          {activeOfflineNotice ? (
            <OfflineArticleNotice
              article={activeOfflineNotice}
              onBack={handleDismissOfflineNotice}
            />
          ) : pendingArticle ? (
            <ArticleSkeleton
              article={pendingArticle}
              onBack={handleCancelPending}
            />
          ) : (
            children
          )}
        </main>
      </div>
    </>
  );
}

export function ReaderShell({
  children,
  articles,
}: {
  children: ReactNode;
  articles: SidebarArticle[];
}) {
  return (
    <MotionConfig reducedMotion="user">
      <ReadStateProvider>
        <SavedStateProvider>
          <OfflineProvider articles={articles}>
            <ReaderShellContent articles={articles}>
              {children}
            </ReaderShellContent>
          </OfflineProvider>
        </SavedStateProvider>
      </ReadStateProvider>
    </MotionConfig>
  );
}
