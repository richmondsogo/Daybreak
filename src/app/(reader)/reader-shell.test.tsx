// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SidebarArticle } from "@/db/articles";

let currentPathname = "/";
const routerPush = vi.fn();
const routerReplace = vi.fn();
const routerPrefetch = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => currentPathname,
  useRouter: () => ({
    push: routerPush,
    replace: routerReplace,
    prefetch: routerPrefetch,
  }),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    onNavigate,
    onClick,
    children,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
    prefetch?: boolean;
    onNavigate?: (event: { preventDefault: () => void }) => void;
  }) => {
    // Strip Next.js-only prop before spreading onto DOM <a>
    const { prefetch: _prefetch, ...anchorProps } = rest as Record<
      string,
      unknown
    >;
    void _prefetch;
    return (
      <a
        href={href}
        {...anchorProps}
        onClick={(e) => {
          onClick?.(e);
          if (e.defaultPrevented) return;
          e.preventDefault();
          onNavigate?.({ preventDefault: () => {} });
        }}
      >
        {children}
      </a>
    );
  },
}));

import { ReaderShell } from "./reader-shell";
import {
  getArticleProgress,
  getLastActiveArticleId,
  saveArticleProgress,
  setLastActiveArticleId,
} from "@/lib/readingProgress";

import {
  getReadArticleIdsSnapshot,
  markArticleReadInBrowser,
  resetBrowserReadStateForTests,
} from "./read-state-context";
import {
  getSavedArticleIdsSnapshot,
  resetBrowserSavedStateForTests,
} from "./saved-state-context";

// @ts-expect-error test environment global
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const SAMPLE_ARTICLES: SidebarArticle[] = [
  {
    id: 1,
    url: "https://example.com/first",
    title: "First Article Title",
    authorName: "Ada Lovelace",
    publicationName: "Daybreak Notes",
    readingTimeMinutes: 5,
    thumbnailUrl: null,
    isRead: false,
    isSaved: false,
  },
  {
    id: 2,
    url: "https://example.com/second",
    title: "Second Article Title",
    authorName: "Grace Hopper",
    publicationName: "Systems Journal",
    readingTimeMinutes: 4,
    thumbnailUrl: null,
    isRead: false,
    isSaved: false,
  },
];

describe("ReaderShell pending navigation lifecycle", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    currentPathname = "/";
    routerPush.mockReset();
    routerReplace.mockReset();
    routerPrefetch.mockReset();
    window.localStorage.clear();
    resetBrowserReadStateForTests();
    resetBrowserSavedStateForTests();
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      value: 0,
    });
    window.scrollTo = vi.fn();
    Element.prototype.scrollTo = vi.fn();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    window.localStorage.clear();
    resetBrowserReadStateForTests();
    vi.restoreAllMocks();
  });

  async function renderAt(pathname: string, bodyLabel: string) {
    currentPathname = pathname;
    await act(async () => {
      root.render(
        <ReaderShell articles={SAMPLE_ARTICLES}>
          <div data-testid="route-content">{bodyLabel}</div>
        </ReaderShell>
      );
    });
  }

  it("shows the homescreen instead of resurrecting the article skeleton after navigating back from an article", async () => {
    await renderAt("/", "Homescreen");

    expect(container.querySelector('article[aria-busy="true"]')).toBeNull();
    expect(container.querySelector('[data-testid="route-content"]')?.textContent).toBe(
      "Homescreen"
    );

    const firstLink = container.querySelector<HTMLAnchorElement>(
      'aside a[href="/read/1"]'
    );
    expect(firstLink).not.toBeNull();

    // Clicking the article immediately displays its optimistic skeleton before pathname changes.
    await act(async () => {
      firstLink!.click();
    });
    expect(
      container
        .querySelector('article[aria-busy="true"]')
        ?.getAttribute("aria-label")
    ).toBe("Loading First Article Title");
    expect(container.querySelector("aside")?.className).toContain("hidden md:flex");

    // Once Next.js finishes navigating to /read/1, the real article content renders.
    await renderAt("/read/1", "Article 1 Body");
    expect(container.querySelector('article[aria-busy="true"]')).toBeNull();
    expect(container.querySelector('[data-testid="route-content"]')?.textContent).toBe(
      "Article 1 Body"
    );

    // Navigating back to / must show the homescreen and sidebar, never the stale article skeleton.
    await renderAt("/", "Homescreen");
    expect(container.querySelector('article[aria-busy="true"]')).toBeNull();
    expect(container.querySelector('[data-testid="route-content"]')?.textContent).toBe(
      "Homescreen"
    );
    expect(container.querySelector("aside")?.className).not.toContain("hidden");
  });

  it("does not resurrect a stale skeleton when navigating back from one article to the previous article", async () => {
    await renderAt("/read/1", "Article 1 Body");

    const secondLink = container.querySelector<HTMLAnchorElement>(
      'aside a[href="/read/2"]'
    );
    expect(secondLink).not.toBeNull();

    await act(async () => {
      secondLink!.click();
    });
    expect(
      container
        .querySelector('article[aria-busy="true"]')
        ?.getAttribute("aria-label")
    ).toBe("Loading Second Article Title");

    await renderAt("/read/2", "Article 2 Body");
    expect(container.querySelector('article[aria-busy="true"]')).toBeNull();

    // Browser Back returns to /read/1; it must render Article 1, not Article 2's skeleton.
    await renderAt("/read/1", "Article 1 Body");
    expect(container.querySelector('article[aria-busy="true"]')).toBeNull();
    expect(container.querySelector('[data-testid="route-content"]')?.textContent).toBe(
      "Article 1 Body"
    );
  });

  it("cancels an in-flight skeleton when Back is tapped before navigation completes", async () => {
    await renderAt("/", "Homescreen");

    const firstLink = container.querySelector<HTMLAnchorElement>(
      'aside a[href="/read/1"]'
    )!;
    await act(async () => {
      firstLink.click();
    });

    const cancelBackButton = container.querySelector<HTMLButtonElement>(
      'article[aria-busy="true"] button'
    );
    expect(cancelBackButton).not.toBeNull();

    await act(async () => {
      cancelBackButton!.click();
    });

    expect(container.querySelector('article[aria-busy="true"]')).toBeNull();
    expect(container.querySelector('[data-testid="route-content"]')?.textContent).toBe(
      "Homescreen"
    );
    expect(routerReplace).toHaveBeenCalledWith("/");
  });

  it("auto-resumes the last active article on a cold visit to / and clears stale ids", async () => {
    setLastActiveArticleId(2);
    await renderAt("/", "Homescreen");
    expect(routerReplace).toHaveBeenCalledWith("/read/2");

    // Re-mounting with a purged/non-existent article id clears it without redirecting.
    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    routerReplace.mockReset();
    setLastActiveArticleId(999);

    await renderAt("/", "Homescreen");
    expect(routerReplace).not.toHaveBeenCalled();
    expect(getLastActiveArticleId()).toBeNull();
  });

  it("clears the last active article when navigating back to / from an article", async () => {
    await renderAt("/read/1", "Article 1 Body");
    expect(getLastActiveArticleId()).toBe(1);

    await renderAt("/", "Homescreen");
    expect(getLastActiveArticleId()).toBeNull();
  });

  it("restores saved scroll position and persists updates on scroll and pagehide", async () => {
    saveArticleProgress(1, 500, 1000, 1000);

    Object.defineProperty(document.documentElement, "scrollHeight", {
      configurable: true,
      value: 2000,
    });
    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      value: 1000,
    });

    await renderAt("/read/1", "Article 1 Body");

    expect(window.scrollTo).toHaveBeenCalledWith({
      top: 500,
      behavior: "instant",
    });

    // Simulate scrolling further down and closing the page.
    await act(async () => {
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
    });
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      value: 750,
    });
    await act(async () => {
      window.dispatchEvent(new Event("scroll"));
      await new Promise((resolve) => window.requestAnimationFrame(resolve));
      window.dispatchEvent(new Event("pagehide"));
    });

    expect(getArticleProgress(1)?.ratio).toBe(0.75);
  });

  it("navigates back to / and clears last active article on a rightward swipe on mobile", async () => {
    vi.useFakeTimers();
    const originalMatchMedia = window.matchMedia;
    const originalInnerWidth = window.innerWidth;

    try {
      Object.defineProperty(window, "innerWidth", {
        configurable: true,
        value: 390,
      });
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("max-width: 767px"),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      await renderAt("/read/1", "Article 1 Body");
      expect(getLastActiveArticleId()).toBe(1);

      const main = container.querySelector("main")!;
      const makeTouch = (clientX: number, clientY: number) =>
        ({ identifier: 1, clientX, clientY }) as Touch;

      const dispatchTouch = (
        type: string,
        touches: Touch[],
        changedTouches: Touch[] = touches
      ) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, "touches", { value: touches });
        Object.defineProperty(event, "changedTouches", { value: changedTouches });
        main.dispatchEvent(event);
      };

      await act(async () => {
        dispatchTouch("touchstart", [makeTouch(24, 240)]);
        vi.advanceTimersByTime(20);
        dispatchTouch("touchmove", [makeTouch(60, 244)]);
        vi.advanceTimersByTime(30);
        dispatchTouch("touchmove", [makeTouch(220, 248)]);
        dispatchTouch("touchend", [], [makeTouch(220, 248)]);
        vi.advanceTimersByTime(500);
      });

      expect(routerPrefetch).toHaveBeenCalledWith("/");
      expect(routerPush).toHaveBeenCalledWith("/");
      expect(getLastActiveArticleId()).toBeNull();
    } finally {
      window.matchMedia = originalMatchMedia;
      Object.defineProperty(window, "innerWidth", {
        configurable: true,
        value: originalInnerWidth,
      });
      vi.useRealTimers();
    }
  });

  it("ignores swipe-back on desktop viewports and on vertical mobile scrolls", async () => {
    vi.useFakeTimers();
    const originalMatchMedia = window.matchMedia;

    try {
      // Desktop viewport: matchMedia(max-width: 767px) returns false.
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      await renderAt("/read/1", "Article 1 Body");
      const main = container.querySelector("main")!;
      const makeTouch = (clientX: number, clientY: number) =>
        ({ identifier: 1, clientX, clientY }) as Touch;
      const dispatchTouch = (
        type: string,
        touches: Touch[],
        changedTouches: Touch[] = touches
      ) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, "touches", { value: touches });
        Object.defineProperty(event, "changedTouches", { value: changedTouches });
        main.dispatchEvent(event);
      };

      await act(async () => {
        dispatchTouch("touchstart", [makeTouch(24, 240)]);
        vi.advanceTimersByTime(20);
        dispatchTouch("touchmove", [makeTouch(220, 244)]);
        dispatchTouch("touchend", [], [makeTouch(220, 244)]);
        vi.advanceTimersByTime(260);
      });
      expect(routerPush).not.toHaveBeenCalled();

      // Mobile viewport with vertical scroll must not navigate back.
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("max-width: 767px"),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      await act(async () => {
        dispatchTouch("touchstart", [makeTouch(120, 400)]);
        vi.advanceTimersByTime(20);
        dispatchTouch("touchmove", [makeTouch(130, 320)]);
        vi.advanceTimersByTime(20);
        dispatchTouch("touchmove", [makeTouch(260, 220)]);
        dispatchTouch("touchend", [], [makeTouch(260, 220)]);
        vi.advanceTimersByTime(260);
      });
      expect(routerPush).not.toHaveBeenCalled();
    } finally {
      window.matchMedia = originalMatchMedia;
      vi.useRealTimers();
    }
  });

  it("supports invisible power-user keyboard shortcuts (j/k, o, m, / and Cmd+K Quick Jump) without visible hints or conflicts", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);

    await renderAt("/read/1", "Article 1 Body");
    // No visible shortcut hint badges or search triggers on screen
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.textContent).not.toMatch(/⌘K|Ctrl\+K|Press \/|Shortcuts/i);

    // `j` moves to next article (/read/2)
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "j", bubbles: true }));
    });
    expect(routerPush).toHaveBeenCalledWith("/read/2");

    // Simulate settled route on /read/2, then `k` moves back to /read/1
    routerPush.mockReset();
    await renderAt("/read/2", "Article 2 Body");
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", bubbles: true }));
    });
    expect(routerPush).toHaveBeenCalledWith("/read/1");

    // Simulate settled route on /read/1 after pressing `k`, then `o` opens Article 1's original source URL
    await renderAt("/read/1", "Article 1 Body");
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "o", bubbles: true }));
    });
    expect(openSpy).toHaveBeenCalledWith(
      "https://example.com/first",
      "_blank",
      "noopener,noreferrer"
    );

    // `m` toggles local read/unread state in browser storage
    await act(async () => {
      markArticleReadInBrowser(1);
    });
    expect(getReadArticleIdsSnapshot().has(1)).toBe(true);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "m", bubbles: true }));
    });
    expect(getReadArticleIdsSnapshot().has(1)).toBe(false);

    // Single-key shortcuts do NOT hijack inputs or focused video players
    routerPush.mockReset();
    const input = document.createElement("input");
    container.appendChild(input);
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "j", bubbles: true }));
    });
    expect(routerPush).not.toHaveBeenCalled();

    const videoRegion = document.createElement("div");
    videoRegion.setAttribute("role", "region");
    videoRegion.setAttribute("aria-label", "Video player");
    container.appendChild(videoRegion);
    await act(async () => {
      videoRegion.dispatchEvent(new KeyboardEvent("keydown", { key: "k", bubbles: true }));
    });
    expect(routerPush).not.toHaveBeenCalled();

    // `/` opens invisible Quick Jump dialog, filters by author/publication, and Enter navigates
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true }));
    });
    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    const searchInput = dialog!.querySelector("input") as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )!.set!;
      setter.call(searchInput, "Hopper");
      searchInput.dispatchEvent(new Event("input", { bubbles: true }));
      searchInput.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(dialog!.querySelectorAll('[role="option"]')).toHaveLength(1);

    await act(async () => {
      searchInput.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
      );
    });
    expect(routerPush).toHaveBeenCalledWith("/read/2");
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    // Cmd+K toggles Quick Jump open and Escape closes it
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true })
      );
    });
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    await act(async () => {
      container
        .querySelector('[role="dialog"]')!
        .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it("supports keyboard `s` save toggle and Quick Jump filtering for saved articles", async () => {
    await renderAt("/read/1", "Article 1 Body");
    expect(getSavedArticleIdsSnapshot().has(1)).toBe(false);

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "s", bubbles: true }));
    });
    expect(getSavedArticleIdsSnapshot().has(1)).toBe(true);
    expect(
      container.querySelector('aside li[data-article-id="1"]')?.textContent
    ).toContain("Saved");

    // Typing "saved" in Quick Jump surfaces only saved articles
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true }));
    });
    const dialog = container.querySelector('[role="dialog"]')!;
    const searchInput = dialog.querySelector("input") as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )!.set!;
      setter.call(searchInput, "saved");
      searchInput.dispatchEvent(new Event("input", { bubbles: true }));
      searchInput.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const options = dialog.querySelectorAll('[role="option"]');
    expect(options).toHaveLength(1);
    expect(options[0].textContent).toContain("First Article Title");
  });

  it("shows quiet Offline header status and inline OfflineArticleNotice for uncached articles when offline", async () => {
    const originalOnLine = Object.getOwnPropertyDescriptor(
      window.navigator,
      "onLine"
    );

    try {
      await renderAt("/", "Homescreen");
      expect(container.querySelector('aside [role="status"]')).toBeNull();

      Object.defineProperty(window.navigator, "onLine", {
        configurable: true,
        value: false,
      });
      await act(async () => {
        window.dispatchEvent(new Event("offline"));
      });

      expect(
        container.querySelector('aside [role="status"]')?.textContent?.trim()
      ).toBe("Offline");

      const firstLink = container.querySelector<HTMLAnchorElement>(
        'aside li[data-article-id="1"] a'
      )!;
      await act(async () => {
        firstLink.click();
      });

      expect(container.querySelector("main")?.textContent).toContain(
        "Not saved offline."
      );
      expect(container.querySelector('main [aria-busy="true"]')).toBeNull();

      // Going back online clears the offline notice and header indicator
      Object.defineProperty(window.navigator, "onLine", {
        configurable: true,
        value: true,
      });
      await act(async () => {
        window.dispatchEvent(new Event("online"));
      });
      expect(container.querySelector('aside [role="status"]')).toBeNull();
      expect(container.querySelector("main")?.textContent).not.toContain(
        "Not saved offline."
      );
    } finally {
      if (originalOnLine) {
        Object.defineProperty(window.navigator, "onLine", originalOnLine);
      } else {
        Object.defineProperty(window.navigator, "onLine", {
          configurable: true,
          value: true,
        });
      }
    }
  });

  it("opens Quick Jump when pulling down from the top of the feed and never auto-resumes when offline", async () => {
    const originalOnLine = Object.getOwnPropertyDescriptor(
      window.navigator,
      "onLine"
    );

    try {
      // Offline mount on "/" must NOT redirect back to lastActiveArticleId
      setLastActiveArticleId(1);
      Object.defineProperty(window.navigator, "onLine", {
        configurable: true,
        value: false,
      });
      await renderAt("/", "Homescreen");
      expect(routerReplace).not.toHaveBeenCalled();

      // Pull down from top of feed opens Quick Jump
      const feedUl = container.querySelector<HTMLUListElement>("aside ul")!;
      const feedBody = feedUl.parentElement!;
      const makeTouch = (clientX: number, clientY: number) =>
        ({ identifier: 1, clientX, clientY }) as Touch;
      const dispatchTouch = (
        type: string,
        touches: Touch[],
        changedTouches: Touch[] = touches
      ) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, "touches", { value: touches });
        Object.defineProperty(event, "changedTouches", { value: changedTouches });
        feedBody.dispatchEvent(event);
      };

      await act(async () => {
        dispatchTouch("touchstart", [makeTouch(180, 120)]);
        dispatchTouch("touchmove", [makeTouch(180, 145)]);
        dispatchTouch("touchmove", [makeTouch(180, 320)]);
        dispatchTouch("touchend", [], [makeTouch(180, 320)]);
      });

      expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    } finally {
      if (originalOnLine) {
        Object.defineProperty(window.navigator, "onLine", originalOnLine);
      } else {
        Object.defineProperty(window.navigator, "onLine", {
          configurable: true,
          value: true,
        });
      }
    }
  });

  it("opens Daybreak desktop context menu on sidebar row right-click and preserves native menu on Shift+Right-Click", async () => {
    await renderAt("/", "Homescreen");
    const firstRowLink = container.querySelector<HTMLAnchorElement>(
      'aside li[data-article-id="1"] a'
    )!;

    // Shift+Right-Click leaves native browser context menu unblocked
    const shiftEvent = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      shiftKey: true,
      clientX: 120,
      clientY: 140,
    });
    await act(async () => {
      firstRowLink.dispatchEvent(shiftEvent);
    });
    expect(shiftEvent.defaultPrevented).toBe(false);
    expect(document.body.querySelector('[role="menu"]')).toBeNull();

    // Plain Right-Click opens Daybreak context menu
    const plainEvent = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: 120,
      clientY: 140,
    });
    await act(async () => {
      firstRowLink.dispatchEvent(plainEvent);
    });
    expect(plainEvent.defaultPrevented).toBe(true);
    const items = Array.from(
      document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')
    ).map((el) => el.textContent?.trim());
    expect(items).toEqual([
      "Open in new tab",
      "Open original",
      "Copy link",
      "Mark as read",
      "Save",
    ]);
  });
});
