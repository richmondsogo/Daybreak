"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import {
  buildFaviconDataUri,
  type FaviconStatus,
  type FaviconTheme,
} from "@/lib/favicon";

const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";

function subscribeToOnlineStatus(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getClientOnlineSnapshot(): boolean {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine !== false;
}

function getServerOnlineSnapshot(): boolean {
  return true;
}

function subscribeToColorScheme(callback: () => void): () => void {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return () => {};
  }
  const mq = window.matchMedia(DARK_SCHEME_QUERY);
  if (typeof mq.addEventListener === "function") {
    mq.addEventListener("change", callback);
    return () => mq.removeEventListener("change", callback);
  }
  return () => {};
}

function getClientThemeSnapshot(): FaviconTheme {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return "dark";
  }
  return window.matchMedia(DARK_SCHEME_QUERY).matches ? "dark" : "light";
}

function getServerThemeSnapshot(): FaviconTheme {
  return "dark";
}

/**
 * Keeps the browser tab favicon coherent with OS theme (white tile in light
 * mode, black tile in dark mode) and switches cleanly to Daybreak's muted
 * hollow-sun offline state whenever the browser goes offline or visits /offline.
 */
export function FaviconSync() {
  const pathname = usePathname();
  const isOnline = useSyncExternalStore(
    subscribeToOnlineStatus,
    getClientOnlineSnapshot,
    getServerOnlineSnapshot
  );
  const theme = useSyncExternalStore(
    subscribeToColorScheme,
    getClientThemeSnapshot,
    getServerThemeSnapshot
  );

  const status: FaviconStatus =
    !isOnline || pathname === "/offline" ? "offline" : "online";

  useEffect(() => {
    if (typeof document === "undefined" || !document.head) return;

    const href = buildFaviconDataUri({ theme, status });
    const existingIcons = Array.from(
      document.head.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')
    );

    if (existingIcons.length === 0) {
      const link = document.createElement("link");
      link.rel = "icon";
      link.type = "image/svg+xml";
      link.href = href;
      link.dataset.daybreakFavicon = "true";
      link.dataset.theme = theme;
      link.dataset.status = status;
      document.head.appendChild(link);
      return;
    }

    for (const link of existingIcons) {
      link.type = "image/svg+xml";
      link.href = href;
      link.dataset.theme = theme;
      link.dataset.status = status;
    }
  }, [pathname, status, theme]);

  return null;
}
