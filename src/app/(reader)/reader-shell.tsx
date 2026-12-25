"use client";

import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Sidebar } from "./sidebar";
import { ReadStateProvider, useReadState } from "./read-state-context";
import { SavedStateProvider, useSavedState } from "./saved-state-context";
import { OfflineProvider, useOffline } from "./offline-context";
import { useSwipeBack } from "./use-swipe-back";
import { useReaderKeyboard } from "./use-reader-keyboard";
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
  computeScrollTarget,
  getArticleProgress,
  getLastActiveArticleId,
  saveArticleProgress,
  setLastActiveArticleId,
} from "@/lib/readingProgress";

interface PendingNavigation {
  article: SidebarArticle;
  fromPathname: string;
}

interface ScrollMetrics {
  mode: "main" | "window";
  scrollTop: number;
  maxScroll: number;
}

const SAVE_THROTTLE_MS = 250;
const RESIZE_SETTLE_WINDOW_MS = 1500;

function getActiveScrollMetrics(main: HTMLElement | null): ScrollMetrics {
  if (main && typeof window !== "undefined") {
    const overflowY = window.getComputedStyle(main).overflowY;
    const mainMax = Math.max(0, main.scrollHeight - main.clientHeight);
    if ((overflowY === "auto" || overflowY === "scroll") && mainMax > 0) {
      return { mode: "main", scrollTop: main.scrollTop, maxScroll: mainMax };
    }
  }
  if (typeof window !== "undefined" && typeof document !== "undefined") {
    const docMax = Math.max(
      0,
      document.documentElement.scrollHeight - window.innerHeight
    );
    return { mode: "window", scrollTop: window.scrollY, maxScroll: docMax };
  }
  return { mode: "window", scrollTop: 0, maxScroll: 0 };
}

function applyReaderScroll(
  main: HTMLElement | null,
  mode: "main" | "window",
  top: number
): void {
  if (mode === "main") {
    main?.scrollTo({ top, behavior: "instant" });
    window.scrollTo({ top: 0, behavior: "instant" });
  } else {
    main?.scrollTo({ top: 0, behavior: "instant" });
    window.scrollTo({ top, behavior: "instant" });
  }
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
  const [isSwipeBackActive, setIsSwipeBackActive] = useState(false);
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
    if (isSwipeBackActive) {
      setIsSwipeBackActive(false);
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
    setIsSwipeBackActive(true);
    if (isOnline) {
      router.prefetch("/");
    }
  }, [isOnline, router]);

  const handleSwipeBackEnd = useCallback(() => {
    setIsSwipeBackActive(false);
  }, []);

  const handleSwipeBack = useCallback(() => {
    setIsSwipeBackActive(false);
    if (activeOfflineNotice !== null) {
      setOfflineNoticeArticle(null);
      return;
    }
    clearLastActiveArticleId();
    const hadPending = pendingNav !== null;
    if (hadPending) {
      setPendingNav(null);
    }
    // Always keep the already-revealed sidebar on screen immediately with zero
    // skeleton or blank-screen flash while Next.js completes the route change to "/".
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
    underlayRef: sidebarRef,
    scrimRef,
    enabled: showArticlePane && !quickJumpOpen,
    onSwipeStart: handleSwipeBackStart,
    onSwipeEnd: handleSwipeBackEnd,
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

  // Clear last active article when browser Back returns to "/".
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

  // Track last active article for cold-start resume, and clear it whenever the
  // user explicitly navigates back from an article to "/".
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

  useEffect(() => {
    if (showArticlePane) {
      return;
    }
    const handleScroll = () => {
      if (!isArticlePath(window.location.pathname)) {
        feedScrollYRef.current = window.scrollY;
      }
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
    };
  }, [showArticlePane]);

  // Scroll management and saved position restoration.
  useEffect(() => {
    const main = mainRef.current;

    // Feed view, offline notice, or in-flight skeleton: restore feed scroll or reset to top.
    if (
      activeArticleId === null ||
      pendingArticle !== null ||
      activeOfflineNotice !== null ||
      isExitingToHome
    ) {
      main?.scrollTo({ top: 0, behavior: "instant" });
      window.scrollTo({
        top: showArticlePane ? 0 : feedScrollYRef.current,
        behavior: "instant",
      });
      return;
    }

    const saved = getArticleProgress(activeArticleId);
    let isRestoring = false;
    let userHasInteracted = false;
    let restoreFrameId: number | undefined;
    let scrollFrameId: number | undefined;
    let saveTimerId: number | undefined;
    let lastSaveTime = 0;
    let latestMetrics: ScrollMetrics | null = null;

    const applySavedPosition = () => {
      if (!saved) return;
      const metrics = getActiveScrollMetrics(main);
      const target = computeScrollTarget(saved, metrics.maxScroll);
      isRestoring = true;
      applyReaderScroll(main, metrics.mode, target);
      latestMetrics = {
        mode: metrics.mode,
        scrollTop: target,
        maxScroll: metrics.maxScroll,
      };
      if (restoreFrameId !== undefined) {
        window.cancelAnimationFrame(restoreFrameId);
      }
      restoreFrameId = window.requestAnimationFrame(() => {
        isRestoring = false;
      });
    };

    if (saved) {
      applySavedPosition();
    } else {
      main?.scrollTo({ top: 0, behavior: "instant" });
      window.scrollTo({ top: 0, behavior: "instant" });
    }

    // Re-apply saved ratio if async images shift layout right after mount,
    // stopping immediately on any user scroll/input or after the settle window.
    let resizeObserver: ResizeObserver | undefined;
    let settleTimerId: number | undefined;

    const stopSettleWatch = () => {
      userHasInteracted = true;
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = undefined;
      }
      if (settleTimerId !== undefined) {
        window.clearTimeout(settleTimerId);
        settleTimerId = undefined;
      }
    };

    if (saved && typeof ResizeObserver !== "undefined" && main) {
      const targetEl = main.querySelector("article") ?? main;
      resizeObserver = new ResizeObserver(() => {
        if (!userHasInteracted) {
          applySavedPosition();
        }
      });
      resizeObserver.observe(targetEl);
      settleTimerId = window.setTimeout(
        stopSettleWatch,
        RESIZE_SETTLE_WINDOW_MS
      );
    }

    const flushSave = () => {
      if (saveTimerId !== undefined) {
        window.clearTimeout(saveTimerId);
        saveTimerId = undefined;
      }
      const metrics = latestMetrics ?? getActiveScrollMetrics(main);
      if (metrics.maxScroll > 0) {
        saveArticleProgress(
          activeArticleId,
          metrics.scrollTop,
          metrics.maxScroll
        );
        lastSaveTime = Date.now();
      }
    };

    const scheduleSave = () => {
      const now = Date.now();
      const elapsed = now - lastSaveTime;
      if (elapsed >= SAVE_THROTTLE_MS) {
        flushSave();
      } else if (saveTimerId === undefined) {
        saveTimerId = window.setTimeout(flushSave, SAVE_THROTTLE_MS - elapsed);
      }
    };

    const handleArticleScroll = () => {
      if (isRestoring) return;
      stopSettleWatch();
      if (scrollFrameId !== undefined) return;
      scrollFrameId = window.requestAnimationFrame(() => {
        scrollFrameId = undefined;
        latestMetrics = getActiveScrollMetrics(main);
        scheduleSave();
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushSave();
      }
    };

    const handlePageHide = () => {
      flushSave();
    };

    main?.addEventListener("scroll", handleArticleScroll, { passive: true });
    window.addEventListener("scroll", handleArticleScroll, { passive: true });
    window.addEventListener("wheel", stopSettleWatch, { passive: true });
    window.addEventListener("touchstart", stopSettleWatch, { passive: true });
    window.addEventListener("pointerdown", stopSettleWatch, { passive: true });
    window.addEventListener("pagehide", handlePageHide);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      flushSave();
      stopSettleWatch();
      if (restoreFrameId !== undefined) {
        window.cancelAnimationFrame(restoreFrameId);
      }
      if (scrollFrameId !== undefined) {
        window.cancelAnimationFrame(scrollFrameId);
      }
      if (saveTimerId !== undefined) {
        window.clearTimeout(saveTimerId);
      }
      main?.removeEventListener("scroll", handleArticleScroll);
      window.removeEventListener("scroll", handleArticleScroll);
      window.removeEventListener("wheel", stopSettleWatch);
      window.removeEventListener("touchstart", stopSettleWatch);
      window.removeEventListener("pointerdown", stopSettleWatch);
      window.removeEventListener("pagehide", handlePageHide);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [
    activeArticleId,
    activeOfflineNotice,
    isExitingToHome,
    pathname,
    showArticlePane,
    pendingArticle,
  ]);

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
      <div className="relative flex min-h-dvh md:h-dvh w-full overflow-x-clip md:overflow-hidden bg-background">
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
              ? isSwipeBackActive
                ? "flex fixed inset-0 z-0 overflow-hidden pointer-events-none md:static md:z-auto md:pointer-events-auto"
                : "hidden md:flex"
              : "flex"
          }
        />
        {showArticlePane && isSwipeBackActive ? (
          <div
            ref={scrimRef}
            aria-hidden="true"
            style={{ opacity: 0.28 }}
            className="pointer-events-none fixed inset-0 z-[5] bg-background md:hidden"
          />
        ) : null}
        <main
          ref={mainRef}
          className={`${
            showArticlePane ? "flex" : "hidden md:flex"
          } relative z-10 flex-1 flex-col min-w-0 md:h-full md:overflow-y-auto overflow-x-clip md:overflow-x-hidden md:overscroll-y-contain bg-background
            ${
              isSwipeBackActive
                ? "border-l border-border/60 shadow-[-12px_0_32px_rgba(0,0,0,0.18)] dark:shadow-[-16px_0_40px_rgba(0,0,0,0.65)] md:border-l-0 md:shadow-none"
                : ""
            }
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
    <ReadStateProvider>
      <SavedStateProvider>
        <OfflineProvider articles={articles}>
          <ReaderShellContent articles={articles}>{children}</ReaderShellContent>
        </OfflineProvider>
      </SavedStateProvider>
    </ReadStateProvider>
  );
}
