"use client";

import * as React from "react";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { Share, X } from "lucide-react";
import { Meta, UiLabelSmall } from "@/components/ui/typography";
import { APP_NAME } from "@/lib/brand";
import { attachHapticTrigger } from "@/lib/haptics";
import {
  isIosMobileBrowser,
  isStandaloneDisplayMode,
  PWA_INSTALL_DISMISSED_EVENT,
  PWA_INSTALL_DISMISSED_STORAGE_KEY,
  type BeforeInstallPromptEvent,
} from "@/lib/pwa";
import { cn } from "@/lib/utils";

let memoryDismissed = false;

export function resetPwaInstallDismissedForTests(): void {
  memoryDismissed = false;
}

function readDismissedSnapshot(): boolean {
  if (memoryDismissed) {
    return true;
  }
  try {
    return window.localStorage.getItem(PWA_INSTALL_DISMISSED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function getServerDismissedSnapshot(): boolean {
  return false;
}

function subscribeToDismissed(callback: () => void): () => void {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === PWA_INSTALL_DISMISSED_STORAGE_KEY) {
      if (event.newValue !== "1") {
        memoryDismissed = false;
      }
      callback();
    }
  };
  const handleLocalEvent = () => {
    callback();
  };

  window.addEventListener("storage", handleStorage);
  window.addEventListener(PWA_INSTALL_DISMISSED_EVENT, handleLocalEvent);

  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(PWA_INSTALL_DISMISSED_EVENT, handleLocalEvent);
  };
}

function persistDismissed(): void {
  memoryDismissed = true;
  try {
    window.localStorage.setItem(PWA_INSTALL_DISMISSED_STORAGE_KEY, "1");
  } catch {
    // In-memory dismissal already set above; ignore storage quota/security errors.
  }
  window.dispatchEvent(new Event(PWA_INSTALL_DISMISSED_EVENT));
}

function subscribeToDisplayMode(callback: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mq = window.matchMedia("(display-mode: standalone)");
  if (typeof mq.addEventListener === "function") {
    mq.addEventListener("change", callback);
    return () => mq.removeEventListener("change", callback);
  }
  return () => {};
}

function readStandaloneSnapshot(): boolean {
  return isStandaloneDisplayMode();
}

function getServerStandaloneSnapshot(): boolean {
  return true;
}

function readIosEligibilitySnapshot(): boolean {
  return !isStandaloneDisplayMode() && isIosMobileBrowser();
}

function getServerIosEligibilitySnapshot(): boolean {
  return false;
}

function HomeScreenMiniScene() {
  const uid = useId().replace(/:/g, "");
  const glowId = `pwa-dawn-glow-${uid}`;

  return (
    <svg
      width="42"
      height="50"
      viewBox="0 0 42 50"
      fill="none"
      aria-hidden="true"
      className="shrink-0 select-none"
    >
      <defs>
        <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--selection)" stopOpacity="0.45" />
          <stop offset="100%" stopColor="var(--selection)" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Miniature phone body */}
      <rect
        x="1.5"
        y="1.5"
        width="39"
        height="47"
        rx="8.5"
        fill="var(--card)"
        stroke="var(--border)"
        strokeWidth="1.2"
      />

      {/* Top speaker / island pill */}
      <rect
        x="15"
        y="5.5"
        width="12"
        height="2"
        rx="1"
        fill="var(--muted-foreground)"
        fillOpacity="0.35"
      />

      {/* Quiet sibling home-screen app tiles (3x2 grid, center-top open for Daybreak) */}
      <rect x="6.5" y="13" width="7.5" height="7.5" rx="2" fill="var(--muted-foreground)" fillOpacity="0.18" />
      <rect x="28" y="13" width="7.5" height="7.5" rx="2" fill="var(--muted-foreground)" fillOpacity="0.18" />
      <rect x="6.5" y="24" width="7.5" height="7.5" rx="2" fill="var(--muted-foreground)" fillOpacity="0.14" />
      <rect x="17.25" y="24" width="7.5" height="7.5" rx="2" fill="var(--muted-foreground)" fillOpacity="0.14" />
      <rect x="28" y="24" width="7.5" height="7.5" rx="2" fill="var(--muted-foreground)" fillOpacity="0.14" />

      {/* Dashed target slot for Daybreak */}
      <rect
        x="17.25"
        y="13"
        width="7.5"
        height="7.5"
        rx="2"
        stroke="var(--selection)"
        strokeWidth="1"
        strokeDasharray="2 1.5"
        className="pwa-slot-pulse"
      />

      {/* Klein Periwinkle dawn bloom when Daybreak lands */}
      <circle
        cx="21"
        cy="16.75"
        r="7.5"
        fill={`url(#${glowId})`}
        className="pwa-tile-halo"
      />

      {/* Animated Daybreak dawn icon tile settling onto the home screen */}
      <g className="pwa-tile-land">
        <rect
          x="17.25"
          y="13"
          width="7.5"
          height="7.5"
          rx="2"
          fill="var(--foreground)"
        />
        <path
          d="M19.15 17.2a1.85 1.85 0 0 1 3.7 0Z"
          fill="var(--background)"
        />
        <rect
          x="18.6"
          y="17.9"
          width="4.8"
          height="0.75"
          rx="0.35"
          fill="var(--selection)"
        />
      </g>

      {/* Bottom home indicator */}
      <rect
        x="14.5"
        y="43.5"
        width="13"
        height="1.6"
        rx="0.8"
        fill="var(--muted-foreground)"
        fillOpacity="0.35"
      />
    </svg>
  );
}

export interface PwaInstallPromptProps {
  className?: string;
}

export function PwaInstallPrompt({ className }: PwaInstallPromptProps) {
  const isDismissed = useSyncExternalStore(
    subscribeToDismissed,
    readDismissedSnapshot,
    getServerDismissedSnapshot
  );
  const isStandalone = useSyncExternalStore(
    subscribeToDisplayMode,
    readStandaloneSnapshot,
    getServerStandaloneSnapshot
  );
  const isIosEligible = useSyncExternalStore(
    subscribeToDisplayMode,
    readIosEligibilitySnapshot,
    getServerIosEligibilitySnapshot
  );

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isPrompting, setIsPrompting] = useState(false);

  useEffect(() => {
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      persistDismissed();
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  if (isDismissed || isStandalone) {
    return null;
  }

  const mode = deferredPrompt ? "native" : isIosEligible ? "ios" : "hidden";
  if (mode === "hidden") {
    return null;
  }

  async function handleInstallClick() {
    if (!deferredPrompt || isPrompting) {
      return;
    }
    setIsPrompting(true);
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (outcome === "accepted") {
        persistDismissed();
      }
    } finally {
      setIsPrompting(false);
    }
  }

  return (
    <div
      className={cn(
        "sticky bottom-0 z-20 shrink-0 bg-background/95 backdrop-blur-sm md:static md:bg-transparent md:backdrop-blur-none px-4 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]",
        className
      )}
    >
      <aside
        aria-label={`Install ${APP_NAME} to home screen`}
        className="pwa-prompt-enter relative overflow-hidden rounded-xl border border-border/60 bg-muted/25 p-3 pr-8 shadow-elevated"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_15%_100%,color-mix(in_srgb,var(--selection)_14%,transparent),transparent_65%)]"
        />

        <button
          ref={attachHapticTrigger}
          type="button"
          onClick={persistDismissed}
          aria-label="Dismiss install prompt"
          className="absolute top-2 right-2 z-10 flex size-6 cursor-pointer items-center justify-center rounded-full bg-foreground/8 text-muted-foreground transition-[background-color,color,transform] duration-150 after:absolute after:-inset-2 after:content-[''] hover:bg-foreground/15 hover:text-foreground active:scale-[0.92] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground"
        >
          <X className="size-3.5" strokeWidth={2} aria-hidden="true" />
        </button>

        <div className="relative flex items-center gap-3">
          <HomeScreenMiniScene />

          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <UiLabelSmall as="p" className="text-foreground">
              {APP_NAME} on your home screen
            </UiLabelSmall>

            {mode === "native" ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Meta as="p" className="min-w-0">
                  Read full-screen, even offline.
                </Meta>
                <button
                  ref={attachHapticTrigger}
                  type="button"
                  onClick={handleInstallClick}
                  disabled={isPrompting}
                  className="relative inline-flex shrink-0 cursor-pointer items-center rounded-lg bg-foreground px-2.5 py-1 text-background transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:opacity-90 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--selection)]"
                >
                  <UiLabelSmall className="text-background">
                    {isPrompting ? "Adding…" : "Add"}
                  </UiLabelSmall>
                </button>
              </div>
            ) : (
              <Meta as="p" className="flex flex-wrap items-center gap-1">
                <span>Tap</span>
                <Share
                  className="inline size-3.5 shrink-0 text-foreground"
                  strokeWidth={2}
                  role="img"
                  aria-label="Share"
                />
                <span>then &ldquo;Add to Home Screen&rdquo;</span>
              </Meta>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
