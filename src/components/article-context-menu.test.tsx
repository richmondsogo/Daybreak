// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { SidebarArticle } from "@/db/articles";
import { ArticleContextMenu } from "./article-context-menu";

// @ts-expect-error test environment global
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ARTICLE: SidebarArticle = {
  id: 42,
  url: "https://simonwillison.net/2026/Dec/9/dbshare-town",
  title: "dbshare.town publishes SQLite databases",
  authorName: "Simon Willison",
  publicationName: "Simon Willison",
  readingTimeMinutes: 3,
  thumbnailUrl: null,
  isRead: false,
  isSaved: false,
};

describe("ArticleContextMenu", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it("renders native link actions alongside read and save toggles and executes clipboard/window actions", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    const onClose = vi.fn();
    const onToggleRead = vi.fn();
    const onToggleSaved = vi.fn();

    await act(async () => {
      root.render(
        <ArticleContextMenu
          target={{ article: ARTICLE, x: 120, y: 180 }}
          isRead={false}
          isSaved={false}
          onClose={onClose}
          onToggleRead={onToggleRead}
          onToggleSaved={onToggleSaved}
        />
      );
    });

    const menuItems = Array.from(
      document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')
    );
    const labels = menuItems.map((el) => el.textContent?.trim());
    expect(labels).toEqual([
      "Open in new tab",
      "Open original",
      "Copy link",
      "Mark as read",
      "Save",
    ]);

    await act(async () => {
      menuItems[2].click(); // Copy link
    });
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/read/42`);

    await act(async () => {
      root.render(
        <ArticleContextMenu
          target={{ article: ARTICLE, x: 120, y: 180 }}
          isRead={true}
          isSaved={true}
          onClose={onClose}
          onToggleRead={onToggleRead}
          onToggleSaved={onToggleSaved}
        />
      );
    });

    const updatedItems = Array.from(
      document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')
    );
    expect(updatedItems.map((el) => el.textContent?.trim())).toEqual([
      "Open in new tab",
      "Open original",
      "Copy link",
      "Mark as unread",
      "Remove from saved",
    ]);

    await act(async () => {
      updatedItems[1].click(); // Open original
    });
    expect(openSpy).toHaveBeenCalledWith(
      ARTICLE.url,
      "_blank",
      "noopener,noreferrer"
    );

    await act(async () => {
      updatedItems[3].click(); // Mark as unread
      updatedItems[4].click(); // Remove from saved
    });
    expect(onToggleRead).toHaveBeenCalledWith(42);
    expect(onToggleSaved).toHaveBeenCalledWith(42);
  });
});
