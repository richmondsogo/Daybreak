// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PwaInstallPrompt,
  resetPwaInstallDismissedForTests,
} from "./pwa-install-prompt";
import {
  isIosMobileBrowser,
  PWA_INSTALL_DISMISSED_STORAGE_KEY,
  type BeforeInstallPromptEvent,
} from "@/lib/pwa";

// @ts-expect-error test environment global
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function mockMatchMedia(matchesStandalone: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === "(display-mode: standalone)" ? matchesStandalone : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
}

function mockNavigatorProps(props: {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  standalone?: boolean;
}) {
  Object.defineProperty(window.navigator, "userAgent", {
    configurable: true,
    value: props.userAgent ?? "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0",
  });
  Object.defineProperty(window.navigator, "platform", {
    configurable: true,
    value: props.platform ?? "Win32",
  });
  Object.defineProperty(window.navigator, "maxTouchPoints", {
    configurable: true,
    value: props.maxTouchPoints ?? 0,
  });
  Object.defineProperty(window.navigator, "standalone", {
    configurable: true,
    value: props.standalone,
  });
}

describe("pwa detection helpers", () => {
  it("detects iPhone and iPadOS desktop-UA touch browsers without matching desktop macOS", () => {
    expect(
      isIosMobileBrowser({
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
        platform: "iPhone",
        maxTouchPoints: 5,
      })
    ).toBe(true);

    expect(
      isIosMobileBrowser({
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15",
        platform: "MacIntel",
        maxTouchPoints: 5,
      })
    ).toBe(true);

    expect(
      isIosMobileBrowser({
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15",
        platform: "MacIntel",
        maxTouchPoints: 0,
      })
    ).toBe(false);
  });
});

describe("PwaInstallPrompt", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    window.localStorage.clear();
    resetPwaInstallDismissedForTests();
    mockMatchMedia(false);
    mockNavigatorProps({});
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
    resetPwaInstallDismissedForTests();
    vi.restoreAllMocks();
  });

  it("renders nothing during SSR and on desktop browsers before beforeinstallprompt fires", async () => {
    expect(renderToStaticMarkup(<PwaInstallPrompt />)).toBe("");

    await act(async () => {
      root.render(<PwaInstallPrompt />);
    });

    expect(container.textContent).toBe("");
  });

  it("shows native install CTA on beforeinstallprompt, triggers prompt(), and hides on accept", async () => {
    await act(async () => {
      root.render(<PwaInstallPrompt />);
    });

    const promptSpy = vi.fn(async () => {});
    const installEvent = new Event("beforeinstallprompt", {
      cancelable: true,
    }) as BeforeInstallPromptEvent;
    Object.defineProperties(installEvent, {
      platforms: { value: ["web"] },
      prompt: { value: promptSpy },
      userChoice: { value: Promise.resolve({ outcome: "accepted", platform: "web" }) },
    });

    await act(async () => {
      window.dispatchEvent(installEvent);
    });

    expect(installEvent.defaultPrevented).toBe(true);
    expect(container.textContent).toContain("Daybreak on your home screen");
    expect(container.querySelector(".pwa-tile-land")).not.toBeNull();

    const addButton = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.trim() === "Add"
    );
    expect(addButton).toBeDefined();

    await act(async () => {
      addButton!.click();
    });

    expect(promptSpy).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(PWA_INSTALL_DISMISSED_STORAGE_KEY)).toBe("1");
    expect(container.textContent).toBe("");
  });

  it("shows iOS Add to Home Screen instructions on mobile iOS when not standalone", async () => {
    mockNavigatorProps({
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1",
      platform: "iPhone",
      maxTouchPoints: 5,
    });

    await act(async () => {
      root.render(<PwaInstallPrompt />);
    });

    expect(container.textContent).toContain("Daybreak on your home screen");
    expect(container.textContent).toContain("Add to Home Screen");
    expect(container.querySelector('svg[aria-label="Share"]')).not.toBeNull();
  });

  it("stays hidden when running in standalone PWA mode", async () => {
    mockMatchMedia(true);
    mockNavigatorProps({
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1",
      platform: "iPhone",
      maxTouchPoints: 5,
      standalone: true,
    });

    await act(async () => {
      root.render(<PwaInstallPrompt />);
    });

    expect(container.textContent).toBe("");
  });

  it("dismisses in-memory even if localStorage.setItem throws QuotaExceededError", async () => {
    mockNavigatorProps({
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1",
      platform: "iPhone",
      maxTouchPoints: 5,
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });

    await act(async () => {
      root.render(<PwaInstallPrompt />);
    });

    const dismissButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Dismiss install prompt"]'
    );
    expect(dismissButton).not.toBeNull();

    await act(async () => {
      dismissButton!.click();
    });

    expect(container.textContent).toBe("");
  });
});
