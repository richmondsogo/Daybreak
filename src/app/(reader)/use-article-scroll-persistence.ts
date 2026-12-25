"use client";

import { useEffect, type RefObject } from "react";
import {
  computeScrollTarget,
  getArticleProgress,
  saveArticleProgress,
} from "@/lib/readingProgress";
import { isArticlePath } from "@/lib/routes";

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

export interface UseArticleScrollPersistenceOptions {
  mainRef: RefObject<HTMLElement | null>;
  feedScrollYRef: RefObject<number>;
  activeArticleId: number | null;
  pathname: string;
  showArticlePane: boolean;
  isSuppressed: boolean;
}

/**
 * Restores and persists per-article reading scroll position across both
 * desktop (`main` scroll container) and mobile (`window` scroll), while
 * preserving the feed scroll position when returning to `/`.
 */
export function useArticleScrollPersistence({
  mainRef,
  feedScrollYRef,
  activeArticleId,
  pathname,
  showArticlePane,
  isSuppressed,
}: UseArticleScrollPersistenceOptions): void {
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
  }, [feedScrollYRef, showArticlePane]);

  useEffect(() => {
    const main = mainRef.current;

    if (activeArticleId === null || isSuppressed) {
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
    feedScrollYRef,
    isSuppressed,
    mainRef,
    pathname,
    showArticlePane,
  ]);
}
