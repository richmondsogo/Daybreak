// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SidebarArticle } from "@/db/articles";

let currentPathname = "/";
const routerReplace = vi.fn();
const routerPrefetch = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => currentPathname,
  useRouter: () => ({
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

// @ts-expect-error test environment global
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const SAMPLE_ARTICLES: SidebarArticle[] = [
  {
    id: 1,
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
    routerReplace.mockReset();
    routerPrefetch.mockReset();
    window.localStorage.clear();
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
});
