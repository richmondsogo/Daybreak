"use client";

import {
  computeRowRevealProgress,
  SWIPE_ROW_HOLD_OFFSET_PX,
} from "@/lib/swipeRow";

export interface SwipeRowDomTargets {
  foreground: HTMLDivElement | null;
  leftTray: HTMLDivElement | null;
  rightTray: HTMLDivElement | null;
  leftCue: HTMLButtonElement | null;
  rightCue: HTMLButtonElement | null;
  leftContent: HTMLSpanElement | null;
  rightContent: HTMLSpanElement | null;
}

export interface SwipeRowPaintState {
  activeTraySide: "none" | "left" | "right";
  displaced: boolean;
}

/**
 * Pure composite-only frame painter for a swipeable sidebar row.
 * Writes only `transform` (`translate3d` / `scale`) and `opacity` directly to
 * the active row elements (zero React renders, zero inherited CSS variables).
 *
 * Keeps the Read / Save icon + label mathematically centered in the middle of
 * the revealed strip at every displacement past the 88px hold detent:
 * - Left revealed width `x > 88`: center shift = `(x - 88) / 2`
 * - Right revealed width `x < -88`: center shift = `(x + 88) / 2`
 */
export function paintSwipeRowFrame(
  offsetX: number,
  targets: SwipeRowDomTargets,
  state: SwipeRowPaintState
): number {
  const {
    foreground,
    leftTray,
    rightTray,
    leftCue,
    rightCue,
    leftContent,
    rightContent,
  } = targets;

  const isDisplaced = Math.abs(offsetX) >= 0.25;
  if (state.displaced !== isDisplaced) {
    state.displaced = isDisplaced;
    if (foreground) {
      foreground.dataset.displaced = isDisplaced ? "true" : "false";
    }
  }

  if (!isDisplaced) {
    if (foreground) foreground.style.transform = "";
    if (leftCue) leftCue.style.transform = "";
    if (rightCue) rightCue.style.transform = "";
    if (state.activeTraySide !== "none") {
      if (leftTray) leftTray.style.opacity = "0";
      if (rightTray) rightTray.style.opacity = "0";
      state.activeTraySide = "none";
    }
    if (leftContent) {
      leftContent.style.opacity = "0";
      leftContent.style.transform = "scale(0.86)";
    }
    if (rightContent) {
      rightContent.style.opacity = "0";
      rightContent.style.transform = "scale(0.86)";
    }
    return 0;
  }

  if (foreground) {
    foreground.style.transform = `translate3d(${offsetX.toFixed(2)}px, 0, 0)`;
  }

  const reveal = computeRowRevealProgress(offsetX);
  const trayOpacity = Math.min(1, Math.abs(offsetX) / 36).toFixed(3);
  const contentOpacity = Math.min(1, reveal * 1.25).toFixed(3);
  const contentScale = `scale(${(0.86 + reveal * 0.14).toFixed(3)})`;
  const side: "left" | "right" = offsetX > 0 ? "left" : "right";

  const activeTray = side === "left" ? leftTray : rightTray;
  const otherTray = side === "left" ? rightTray : leftTray;
  const activeCue = side === "left" ? leftCue : rightCue;
  const otherCue = side === "left" ? rightCue : leftCue;
  const activeContent = side === "left" ? leftContent : rightContent;

  if (state.activeTraySide !== side) {
    if (otherTray) otherTray.style.opacity = "0";
    if (otherCue) otherCue.style.transform = "";
    state.activeTraySide = side;
  }

  if (activeTray) {
    activeTray.style.opacity = trayOpacity;
  }
  if (activeContent) {
    activeContent.style.opacity = contentOpacity;
    activeContent.style.transform = contentScale;
  }

  if (activeCue) {
    const centerShift =
      side === "left"
        ? Math.max(0, (offsetX - SWIPE_ROW_HOLD_OFFSET_PX) / 2)
        : Math.min(0, (offsetX + SWIPE_ROW_HOLD_OFFSET_PX) / 2);
    activeCue.style.transform =
      Math.abs(centerShift) < 0.25
        ? ""
        : `translate3d(${centerShift.toFixed(2)}px, 0, 0)`;
  }

  return offsetX;
}
