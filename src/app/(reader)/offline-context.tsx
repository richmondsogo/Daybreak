"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { SidebarArticle } from "@/db/articles";
import type { NetworkInformationLike } from "@/lib/prefetchStrategy";
import {
  buildOfflineWarmUrls,
  collectCurrentPageAssetUrls,
  readCachedArticleIdsFromBrowserCaches,
} from "@/lib/offlineCache";
import { articlePath } from "@/lib/routes";
import { useSavedState } from "./saved-state-context";

const EMPTY_CACHED_SET = new Set<number>();

function subscribeToOnlineStatus(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getClientOnlineSnapshot(): boolean {
  if (typeof navigator === "undefined") {
    return true;
  }
  return navigator.onLine !== false;
}

function getServerOnlineSnapshot(): boolean {
  return true;
}

function getNavigatorConnection(): NetworkInformationLike | undefined {
  if (typeof navigator === "undefined") {
    return undefined;
  }
  return (navigator as Navigator & { connection?: NetworkInformationLike })
    .connection;
}

function postMessageToSw(message: Record<string, unknown>): void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return;
  }
  const controller = navigator.serviceWorker.controller;
  if (controller) {
    controller.postMessage(message);
    return;
  }
  void navigator.serviceWorker.ready
    .then((registration) => {
      registration.active?.postMessage(message);
    })
    .catch(() => {
      // Ignore SW readiness failures on unsupported/restricted origins.
    });
}

interface OfflineContextValue {
  isOnline: boolean;
  cachedArticleIds: ReadonlySet<number>;
  isArticleCached: (id: number) => boolean;
  cacheArticleNow: (id: number) => void;
}

const OfflineContext = createContext<OfflineContextValue>({
  isOnline: true,
  cachedArticleIds: EMPTY_CACHED_SET,
  isArticleCached: () => false,
  cacheArticleNow: () => {},
});

export function OfflineProvider({
  articles,
  children,
}: {
  articles: SidebarArticle[];
  children: ReactNode;
}) {
  const isOnline = useSyncExternalStore(
    subscribeToOnlineStatus,
    getClientOnlineSnapshot,
    getServerOnlineSnapshot
  );
  const { savedArticleIds } = useSavedState();
  const [cachedArticleIds, setCachedArticleIds] =
    useState<ReadonlySet<number>>(EMPTY_CACHED_SET);
  const hasRegisteredRef = useRef(false);

  // Register Service Worker in production; cleanly unregister in development so HMR stays untouched.
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      hasRegisteredRef.current
    ) {
      return;
    }
    hasRegisteredRef.current = true;

    if (process.env.NODE_ENV !== "production") {
      void navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          for (const reg of registrations) {
            if (reg.active?.scriptURL.endsWith("/sw.js")) {
              void reg.unregister();
            }
          }
        })
        .catch(() => {});
      return;
    }

    let cancelled = false;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as
        | { type?: string; ids?: unknown }
        | null
        | undefined;
      if (data?.type === "CACHED_ARTICLES_UPDATED" && Array.isArray(data.ids)) {
        const validIds = data.ids.filter(
          (id): id is number =>
            typeof id === "number" && Number.isInteger(id) && id > 0
        );
        setCachedArticleIds(new Set(validIds));
      }
    };

    navigator.serviceWorker.addEventListener("message", handleSwMessage);

    void navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then(() => navigator.serviceWorker.ready)
      .then(() => {
        const assetUrls = collectCurrentPageAssetUrls();
        if (assetUrls.length > 0) {
          postMessageToSw({ type: "CACHE_ASSETS", urls: assetUrls });
        }
        postMessageToSw({ type: "REQUEST_CACHED_IDS" });
        return readCachedArticleIdsFromBrowserCaches();
      })
      .then((ids) => {
        if (!cancelled) {
          setCachedArticleIds(ids);
        }
      })
      .catch(() => {
        // Gracefully degrade when SW registration is blocked (e.g. private browsing).
      });

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("message", handleSwMessage);
    };
  }, []);

  // Keep cached IDs synced whenever online/offline connectivity changes.
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      return;
    }
    let cancelled = false;
    void readCachedArticleIdsFromBrowserCaches().then((ids) => {
      if (!cancelled) {
        setCachedArticleIds(ids);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOnline]);

  // Quietly warm Saved articles + top recent articles on idle when online.
  useEffect(() => {
    if (
      process.env.NODE_ENV !== "production" ||
      !isOnline ||
      typeof window === "undefined" ||
      !("serviceWorker" in navigator)
    ) {
      return;
    }

    const urls = buildOfflineWarmUrls({
      articleIds: articles.map((a) => a.id),
      savedArticleIds,
      connection: getNavigatorConnection(),
    });
    if (urls.length === 0) {
      return;
    }

    const runWarm = () => {
      postMessageToSw({ type: "CACHE_ARTICLES", urls });
    };

    const win = window as Window & {
      requestIdleCallback?: (
        cb: () => void,
        opts?: { timeout: number }
      ) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    let idleId: number | undefined;
    let timerId: number | undefined;

    if (typeof win.requestIdleCallback === "function") {
      idleId = win.requestIdleCallback(runWarm, { timeout: 2500 });
    } else {
      timerId = window.setTimeout(runWarm, 1200);
    }

    return () => {
      if (idleId !== undefined) {
        win.cancelIdleCallback?.(idleId);
      }
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
    };
  }, [articles, isOnline, savedArticleIds]);

  const cacheArticleNow = useCallback(
    (id: number) => {
      if (!Number.isInteger(id) || id <= 0) return;
      if (process.env.NODE_ENV !== "production" || !isOnline) return;
      postMessageToSw({
        type: "CACHE_ARTICLES",
        urls: [articlePath(id)],
      });
    },
    [isOnline]
  );

  const isArticleCached = useCallback(
    (id: number) => cachedArticleIds.has(id),
    [cachedArticleIds]
  );

  const value = useMemo(
    () => ({
      isOnline,
      cachedArticleIds,
      isArticleCached,
      cacheArticleNow,
    }),
    [isOnline, cachedArticleIds, isArticleCached, cacheArticleNow]
  );

  return (
    <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>
  );
}

export function useOffline(): OfflineContextValue {
  return useContext(OfflineContext);
}
