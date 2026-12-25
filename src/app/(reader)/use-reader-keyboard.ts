"use client";

import { useEffect } from "react";
import type { SidebarArticle } from "@/db/articles";

function isEditableOrInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable) {
    return true;
  }
  const tag = target.tagName.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") {
    return true;
  }
  // Never steal single-key shortcuts (`k`, `m`, etc.) when the native video player holds focus.
  if (target.closest('[role="region"][aria-label^="Video player"]')) {
    return true;
  }
  return false;
}

function isSafeExternalUrl(url?: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export interface UseReaderKeyboardOptions {
  articles: SidebarArticle[];
  currentArticleId: number | null;
  quickJumpOpen: boolean;
  onToggleQuickJump: () => void;
  onOpenQuickJump: () => void;
  onOpenArticle: (article: SidebarArticle) => void;
  onToggleRead: (id: number) => void;
  onToggleSaved?: (id: number) => void;
}

/**
 * Invisible power-user keyboard navigation for Daybreak:
 * - `j` / `k`: next / previous article in the sidebar
 * - `o` / `v`: open the active article's original source URL in a new tab
 * - `m` / `u`: toggle local read/unread state on the active article
 * - `s`: toggle local saved/offline state on the active article
 * - `/` or `Cmd+K` / `Ctrl+K`: open quiet Quick Jump filter
 */
export function useReaderKeyboard({
  articles,
  currentArticleId,
  quickJumpOpen,
  onToggleQuickJump,
  onOpenQuickJump,
  onOpenArticle,
  onToggleRead,
  onToggleSaved,
}: UseReaderKeyboardOptions): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) {
        return;
      }

      const key = event.key.toLowerCase();

      // Cmd+K / Ctrl+K toggles Quick Jump from anywhere.
      if ((event.metaKey || event.ctrlKey) && !event.altKey && key === "k") {
        event.preventDefault();
        onToggleQuickJump();
        return;
      }

      // Single-key shortcuts are disabled while Quick Jump is open, modifiers are held,
      // or focus is inside an input or focused video player.
      if (
        quickJumpOpen ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isEditableOrInteractiveTarget(event.target)
      ) {
        return;
      }

      if (event.key === "/") {
        event.preventDefault();
        onOpenQuickJump();
        return;
      }

      if (key === "j" || key === "k") {
        if (articles.length === 0) return;
        event.preventDefault();

        const currentIndex =
          currentArticleId !== null
            ? articles.findIndex((a) => a.id === currentArticleId)
            : -1;

        let targetIndex: number;
        if (key === "j") {
          targetIndex =
            currentIndex === -1
              ? 0
              : Math.min(articles.length - 1, currentIndex + 1);
        } else {
          targetIndex =
            currentIndex <= 0 ? 0 : currentIndex - 1;
        }

        const target = articles[targetIndex];
        if (target && target.id !== currentArticleId) {
          onOpenArticle(target);
        }
        return;
      }

      if ((key === "o" || key === "v") && currentArticleId !== null) {
        const active = articles.find((a) => a.id === currentArticleId);
        if (active && isSafeExternalUrl(active.url)) {
          event.preventDefault();
          window.open(active.url, "_blank", "noopener,noreferrer");
        }
        return;
      }

      if ((key === "m" || key === "u") && currentArticleId !== null) {
        event.preventDefault();
        onToggleRead(currentArticleId);
        return;
      }

      if (key === "s" && currentArticleId !== null && onToggleSaved) {
        event.preventDefault();
        onToggleSaved(currentArticleId);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    articles,
    currentArticleId,
    quickJumpOpen,
    onToggleQuickJump,
    onOpenQuickJump,
    onOpenArticle,
    onToggleRead,
    onToggleSaved,
  ]);
}
