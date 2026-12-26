// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { SidebarArticle } from "@/db/articles";
import { SidebarSwipeRow } from "./sidebar-swipe-row";

// @ts-expect-error test environment global
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onNavigate,
    onClick,
    prefetch: _prefetch,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    prefetch?: boolean;
    onNavigate?: () => void;
    onClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
    [key: string]: unknown;
  }) => {
    void _prefetch;
    return (
      <a
        href={href}
        onClick={(e) => {
          onClick?.(e);
          if (!e.defaultPrevented) {
            e.preventDefault();
            onNavigate?.();
          }
        }}
        {...rest}
      >
        {children}
      </a>
    );
  },
}));

const ARTICLE: SidebarArticle = {
  id: 101,
  url: "https://example.com/101",
  title: "Quiet Interfaces",
  authorName: "Ada Lovelace",
  publicationName: "Works in Progress",
  readingTimeMinutes: 6,
};

function createTouchEvent(
  type: "touchstart" | "touchmove" | "touchend",
  clientX: number,
  clientY: number,
  identifier = 1
): Event {
  const touch = { identifier, clientX, clientY };
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "touches", {
    value: type === "touchend" ? [] : [touch],
  });
  Object.defineProperty(event, "changedTouches", {
    value: [touch],
  });
  return event;
}

describe("SidebarSwipeRow", () => {
  let container: HTMLUListElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("ul");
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

  it("omits hidden swipe trays until a horizontal swipe starts so closed rows stay lightweight", async () => {
    await act(async () => {
      root.render(
        <SidebarSwipeRow
          article={ARTICLE}
          isSelected={false}
          isRead={false}
          isSaved={false}
          isOfflineUnavailable={false}
          onPrefetchIntent={vi.fn()}
          onToggleRead={vi.fn()}
          onToggleSaved={vi.fn()}
        />
      );
    });

    expect(container.querySelectorAll("button[data-swipe-action]")).toHaveLength(
      0
    );
  });

  it("holds open on partial right swipe so the user can tap Read, and suppresses synthetic link click", async () => {
    const onToggleRead = vi.fn();
    const onToggleSaved = vi.fn();
    const onSelectArticle = vi.fn();

    await act(async () => {
      root.render(
        <SidebarSwipeRow
          article={ARTICLE}
          isSelected={false}
          isRead={false}
          isSaved={false}
          isOfflineUnavailable={false}
          onPrefetchIntent={vi.fn()}
          onSelectArticle={onSelectArticle}
          onToggleRead={onToggleRead}
          onToggleSaved={onToggleSaved}
        />
      );
    });

    const rowSurface = container.querySelector<HTMLDivElement>("li > div")!;
    const link = container.querySelector<HTMLAnchorElement>("a")!;

    // Partial right swipe (~72px) holds open instead of immediately firing
    await act(async () => {
      rowSurface.dispatchEvent(createTouchEvent("touchstart", 20, 100));
      rowSurface.dispatchEvent(createTouchEvent("touchmove", 36, 101));
      rowSurface.dispatchEvent(createTouchEvent("touchmove", 108, 102));
      rowSurface.dispatchEvent(createTouchEvent("touchend", 108, 102));
      link.click();
    });

    expect(onToggleRead).not.toHaveBeenCalled();
    expect(onSelectArticle).not.toHaveBeenCalled();
    expect(container.querySelector("li")?.getAttribute("data-open-side")).toBe(
      "left"
    );

    // Tapping the revealed Read button confirms with a brief beat before gliding shut
    vi.useFakeTimers();
    try {
      const readButton = container.querySelector<HTMLButtonElement>(
        'button[data-swipe-action="read"]'
      )!;
      await act(async () => {
        readButton.click();
      });

      expect(onToggleRead).toHaveBeenCalledTimes(1);
      expect(onToggleRead).toHaveBeenCalledWith(101);
      expect(onToggleSaved).not.toHaveBeenCalled();
      expect(readButton.getAttribute("data-confirmed")).toBe("true");
      expect(container.querySelector("li")?.getAttribute("data-open-side")).toBe(
        "left"
      );

      await act(async () => {
        vi.advanceTimersByTime(600);
      });
      expect(
        container.querySelector("li")?.getAttribute("data-open-side")
      ).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("commits immediately on a full left swipe and renders Saved metadata when saved", async () => {
    const onToggleRead = vi.fn();
    const onToggleSaved = vi.fn();

    await act(async () => {
      root.render(
        <SidebarSwipeRow
          article={ARTICLE}
          isSelected={false}
          isRead={false}
          isSaved={false}
          isOfflineUnavailable={false}
          onPrefetchIntent={vi.fn()}
          onToggleRead={onToggleRead}
          onToggleSaved={onToggleSaved}
        />
      );
    });

    const rowSurface = container.querySelector<HTMLDivElement>("li > div")!;

    // Full left swipe (~210px past lock) flips tray to high-contrast inverted state and commits on release
    vi.useFakeTimers();
    try {
      await act(async () => {
        rowSurface.dispatchEvent(createTouchEvent("touchstart", 300, 100));
        rowSurface.dispatchEvent(createTouchEvent("touchmove", 282, 101));
        rowSurface.dispatchEvent(createTouchEvent("touchmove", 60, 102));
      });

      const rightTray = container.querySelector<HTMLDivElement>(
        'li > div > div:nth-child(2)'
      )!;
      const saveBtn = container.querySelector<HTMLButtonElement>(
        'button[data-swipe-action="save"]'
      )!;
      expect(rightTray.getAttribute("data-full-armed")).toBe("true");
      expect(rightTray.getAttribute("data-activated")).toBe("true");
      expect(rightTray.className).toContain("bg-foreground/[0.11]");
      expect(rightTray.className).not.toMatch(/(?:^|\s)bg-foreground(?:\s|$)/);
      // Save button shifts by half of (offsetX + 88) to stay centered in the revealed area
      expect(saveBtn.style.transform).toMatch(/^translate3d\(-\d+(\.\d+)?px, 0, 0\)$/);

      await act(async () => {
        rowSurface.dispatchEvent(createTouchEvent("touchend", 60, 102));
      });

      expect(onToggleSaved).toHaveBeenCalledTimes(1);
      expect(onToggleSaved).toHaveBeenCalledWith(101);
      expect(onToggleRead).not.toHaveBeenCalled();

      // Holds brief confirmation beat, then closes cleanly
      expect(saveBtn.getAttribute("data-confirmed")).toBe("true");

      await act(async () => {
        vi.advanceTimersByTime(600);
      });
      expect(
        container.querySelector("li")?.getAttribute("data-open-side")
      ).toBeNull();
    } finally {
      vi.useRealTimers();
    }

    await act(async () => {
      root.render(
        <SidebarSwipeRow
          article={ARTICLE}
          isSelected={false}
          isRead={false}
          isSaved={true}
          isOfflineUnavailable={false}
          onPrefetchIntent={vi.fn()}
          onToggleRead={onToggleRead}
          onToggleSaved={onToggleSaved}
        />
      );
    });

    expect(container.textContent).toContain("Saved");
    expect(container.querySelector("li")?.getAttribute("data-saved")).toBe(
      "true"
    );
  });

  it("yields to vertical scrolling without triggering hold, read, or save", async () => {
    const onToggleRead = vi.fn();
    const onToggleSaved = vi.fn();

    await act(async () => {
      root.render(
        <SidebarSwipeRow
          article={ARTICLE}
          isSelected={false}
          isRead={false}
          isSaved={false}
          isOfflineUnavailable={false}
          onPrefetchIntent={vi.fn()}
          onToggleRead={onToggleRead}
          onToggleSaved={onToggleSaved}
        />
      );
    });

    const rowSurface = container.querySelector<HTMLDivElement>("li > div")!;

    await act(async () => {
      rowSurface.dispatchEvent(createTouchEvent("touchstart", 100, 100));
      rowSurface.dispatchEvent(createTouchEvent("touchmove", 106, 130));
      rowSurface.dispatchEvent(createTouchEvent("touchmove", 180, 180));
      rowSurface.dispatchEvent(createTouchEvent("touchend", 180, 180));
    });

    expect(onToggleRead).not.toHaveBeenCalled();
    expect(onToggleSaved).not.toHaveBeenCalled();
    expect(
      container.querySelector("li")?.getAttribute("data-open-side")
    ).toBeNull();
  });

  it("intercepts clicks on offline-unavailable articles cleanly", async () => {
    const onSelectArticle = vi.fn();
    const onOfflineUnavailableSelect = vi.fn();

    await act(async () => {
      root.render(
        <SidebarSwipeRow
          article={ARTICLE}
          isSelected={false}
          isRead={false}
          isSaved={false}
          isOfflineUnavailable={true}
          onPrefetchIntent={vi.fn()}
          onSelectArticle={onSelectArticle}
          onOfflineUnavailableSelect={onOfflineUnavailableSelect}
          onToggleRead={vi.fn()}
          onToggleSaved={vi.fn()}
        />
      );
    });

    const link = container.querySelector<HTMLAnchorElement>("a")!;
    expect(link.className).toContain("opacity-50");

    await act(async () => {
      link.click();
    });

    expect(onOfflineUnavailableSelect).toHaveBeenCalledTimes(1);
    expect(onOfflineUnavailableSelect).toHaveBeenCalledWith(ARTICLE);
    expect(onSelectArticle).not.toHaveBeenCalled();
  });

  it("closes a held-open row imperatively when a sibling row starts swiping", async () => {
    const secondArticle: SidebarArticle = {
      ...ARTICLE,
      id: 102,
      url: "https://example.com/102",
      title: "Second Quiet Interface",
    };

    await act(async () => {
      root.render(
        <>
          <SidebarSwipeRow
            article={ARTICLE}
            isSelected={false}
            isRead={false}
            isSaved={false}
            isOfflineUnavailable={false}
            onPrefetchIntent={vi.fn()}
            onToggleRead={vi.fn()}
            onToggleSaved={vi.fn()}
          />
          <SidebarSwipeRow
            article={secondArticle}
            isSelected={false}
            isRead={false}
            isSaved={false}
            isOfflineUnavailable={false}
            onPrefetchIntent={vi.fn()}
            onToggleRead={vi.fn()}
            onToggleSaved={vi.fn()}
          />
        </>
      );
    });

    const rows = container.querySelectorAll<HTMLLIElement>("li");
    const firstSurface = rows[0].querySelector<HTMLDivElement>(":scope > div")!;
    const secondSurface = rows[1].querySelector<HTMLDivElement>(":scope > div")!;

    await act(async () => {
      firstSurface.dispatchEvent(createTouchEvent("touchstart", 20, 100));
      firstSurface.dispatchEvent(createTouchEvent("touchmove", 36, 101));
      firstSurface.dispatchEvent(createTouchEvent("touchmove", 108, 102));
      firstSurface.dispatchEvent(createTouchEvent("touchend", 108, 102));
    });
    expect(rows[0].getAttribute("data-open-side")).toBe("left");

    await act(async () => {
      secondSurface.dispatchEvent(createTouchEvent("touchstart", 20, 180));
      secondSurface.dispatchEvent(createTouchEvent("touchmove", 36, 181));
      secondSurface.dispatchEvent(createTouchEvent("touchmove", 108, 182));
      secondSurface.dispatchEvent(createTouchEvent("touchend", 108, 182));
    });
    expect(rows[0].getAttribute("data-open-side")).toBeNull();
    expect(rows[1].getAttribute("data-open-side")).toBe("left");
  });
});
