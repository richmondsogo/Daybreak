// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let mockPathname = "/";

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
}));

import { FaviconSync } from "./favicon-sync";

// @ts-expect-error test environment global
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("FaviconSync", () => {
  let container: HTMLDivElement;
  let root: Root;
  let isDark = false;
  let schemeListeners: Array<() => void> = [];
  const originalMatchMedia = window.matchMedia;
  const originalOnLine = Object.getOwnPropertyDescriptor(
    window.navigator,
    "onLine"
  );

  beforeEach(() => {
    mockPathname = "/";
    isDark = false;
    schemeListeners = [];
    document.head
      .querySelectorAll('link[rel~="icon"]')
      .forEach((node) => node.remove());

    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      value: true,
    });

    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-color-scheme: dark") ? isDark : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: (_event: string, listener: () => void) => {
        schemeListeners.push(listener);
      },
      removeEventListener: (_event: string, listener: () => void) => {
        schemeListeners = schemeListeners.filter((l) => l !== listener);
      },
      dispatchEvent: vi.fn(),
    }));

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    document.head
      .querySelectorAll('link[rel~="icon"]')
      .forEach((node) => node.remove());
    window.matchMedia = originalMatchMedia;
    if (originalOnLine) {
      Object.defineProperty(window.navigator, "onLine", originalOnLine);
    } else {
      Object.defineProperty(window.navigator, "onLine", {
        configurable: true,
        value: true,
      });
    }
    vi.restoreAllMocks();
  });

  it("syncs favicon href across light, dark, and offline transitions", async () => {
    const existingLink = document.createElement("link");
    existingLink.rel = "icon";
    existingLink.href = "/icon.svg";
    document.head.appendChild(existingLink);

    await act(async () => {
      root.render(<FaviconSync />);
    });

    // 1. Light + online -> white tile
    expect(existingLink.dataset.theme).toBe("light");
    expect(existingLink.dataset.status).toBe("online");
    expect(decodeURIComponent(existingLink.href)).toContain('fill="#ffffff"');
    expect(decodeURIComponent(existingLink.href)).toContain('fill="#141414"');

    // 2. Switch OS to dark -> black tile
    isDark = true;
    await act(async () => {
      schemeListeners.forEach((cb) => cb());
    });
    expect(existingLink.dataset.theme).toBe("dark");
    expect(existingLink.dataset.status).toBe("online");
    expect(decodeURIComponent(existingLink.href)).toContain('fill="#0a0a0a"');
    expect(decodeURIComponent(existingLink.href)).toContain('fill="#fafafa"');

    // 3. Go offline -> dark tile with hollow muted sun + split horizon
    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      value: false,
    });
    await act(async () => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(existingLink.dataset.theme).toBe("dark");
    expect(existingLink.dataset.status).toBe("offline");
    expect(decodeURIComponent(existingLink.href)).toContain('fill="#0a0a0a"');
    expect(decodeURIComponent(existingLink.href)).toContain('stroke="#8a8a8a"');

    // 4. Back online -> restores solid dark online favicon
    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      value: true,
    });
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    expect(existingLink.dataset.status).toBe("online");
    expect(decodeURIComponent(existingLink.href)).toContain('fill="#fafafa"');
  });

  it("shows the offline favicon when visiting /offline even if navigator.onLine is true", async () => {
    mockPathname = "/offline";
    await act(async () => {
      root.render(<FaviconSync />);
    });
    const link = document.head.querySelector<HTMLLinkElement>(
      'link[rel~="icon"]'
    );
    expect(link).not.toBeNull();
    expect(link?.dataset.status).toBe("offline");
  });
});
