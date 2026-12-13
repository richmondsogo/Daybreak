export const PWA_INSTALL_DISMISSED_STORAGE_KEY = "daybreak:pwa-install-dismissed";
export const PWA_INSTALL_DISMISSED_EVENT = "daybreak:pwa-install-dismissed";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

export type PwaInstallMode = "hidden" | "native" | "ios";

interface NavigatorLike {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  standalone?: boolean;
}

export function isStandaloneDisplayMode(win?: Pick<Window, "matchMedia" | "navigator">): boolean {
  const target = win ?? (typeof window !== "undefined" ? window : undefined);
  if (!target) {
    return false;
  }

  const nav = target.navigator as NavigatorLike | undefined;
  if (nav?.standalone === true) {
    return true;
  }

  if (typeof target.matchMedia === "function") {
    return target.matchMedia("(display-mode: standalone)").matches;
  }

  return false;
}

export function isIosMobileBrowser(nav?: NavigatorLike): boolean {
  const target = nav ?? (typeof navigator !== "undefined" ? (navigator as NavigatorLike) : undefined);
  if (!target) {
    return false;
  }

  const ua = target.userAgent ?? "";
  if (/iPad|iPhone|iPod/.test(ua)) {
    return true;
  }

  // iPadOS 13+ reports MacIntel with multi-touch points.
  if (target.platform === "MacIntel" && (target.maxTouchPoints ?? 0) > 1) {
    return true;
  }

  return false;
}
