"use client";

import type { RefCallback, RefObject } from "react";
import { Bookmark, Check, Circle } from "lucide-react";
import { UiLabelSmall } from "@/components/ui/typography";
import type { SwipeRowAction } from "@/lib/swipeRow";
import { cn } from "@/lib/utils";

export interface SwipeActionTrayProps {
  side: "left" | "right";
  action: SwipeRowAction;
  isOpen: boolean;
  isFullArmed: boolean;
  isConfirmed: boolean;
  isActiveState: boolean;
  confirmedLabel?: string;
  trayRef: RefObject<HTMLDivElement | null>;
  setCueRef: RefCallback<HTMLButtonElement>;
  contentRef: RefObject<HTMLSpanElement | null>;
  onTrigger: (action: SwipeRowAction) => void;
}

/**
 * Quiet Daybreak monochrome action well behind a swipeable sidebar row.
 * - Stage 1 (revealing / held open): soft recessed `bg-muted/45 text-muted-foreground`.
 * - Stage 2 (long-swipe armed OR confirmed): lifts cleanly into solid tonal
 *   `bg-muted text-foreground` with a crisp inset hairline (`ring-foreground/20`),
 *   spring icon pop, and committed glyph morph — zero bright white glare.
 */
export function SwipeActionTray({
  side,
  action,
  isOpen,
  isFullArmed,
  isConfirmed,
  isActiveState,
  confirmedLabel,
  trayRef,
  setCueRef,
  contentRef,
  onTrigger,
}: SwipeActionTrayProps) {
  const isActivated = isFullArmed || isConfirmed;

  let label: string;
  let ariaLabel: string;
  if (action === "read") {
    label = confirmedLabel ?? (isActiveState ? "Unread" : "Read");
    ariaLabel = isActiveState ? "Mark as unread" : "Mark as read";
  } else {
    label = confirmedLabel ?? (isActiveState ? "Unsave" : "Save");
    ariaLabel = isActiveState
      ? "Remove saved article"
      : "Save article offline";
  }

  // Morph glyph the instant long-swipe arms or commits so state change is clear.
  const readShowsCheck =
    action === "read"
      ? confirmedLabel
        ? confirmedLabel === "Read"
        : !isActiveState
      : false;

  const saveShowsFilled =
    action === "save"
      ? confirmedLabel
        ? confirmedLabel === "Saved"
        : isFullArmed
          ? !isActiveState
          : isActiveState
      : false;

  return (
    <div
      ref={trayRef}
      aria-hidden={!isOpen}
      data-full-armed={isFullArmed ? "true" : "false"}
      data-activated={isActivated ? "true" : "false"}
      style={{ opacity: 0 }}
      className={cn(
        "absolute inset-0 flex items-center rounded-lg transition-[background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] select-none motion-reduce:transition-none",
        side === "left" ? "justify-start" : "justify-end",
        isActivated
          ? "bg-foreground/[0.11] text-foreground shadow-elevated ring-1 ring-inset ring-foreground/20"
          : "bg-foreground/[0.045] text-muted-foreground",
        isOpen ? "pointer-events-auto" : "pointer-events-none"
      )}
    >
      <button
        ref={setCueRef}
        type="button"
        tabIndex={isOpen ? 0 : -1}
        data-swipe-action={action}
        data-confirmed={isConfirmed ? "true" : "false"}
        data-armed={isFullArmed ? "true" : "false"}
        aria-label={ariaLabel}
        onClick={() => onTrigger(action)}
        className="group relative flex h-full w-[88px] shrink-0 cursor-pointer items-center justify-center rounded-lg text-current transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          ref={contentRef}
          style={{ opacity: 0, transform: "scale(0.86)" }}
          className="flex flex-col items-center gap-1"
        >
          <span
            className={cn(
              "flex h-4 w-4 items-center justify-center transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-active:scale-90 motion-reduce:transition-none",
              isActivated && "scale-[1.24]"
            )}
          >
            {action === "read" ? (
              readShowsCheck ? (
                <Check
                  className="h-4 w-4 shrink-0"
                  strokeWidth={isActivated ? 2.5 : 2}
                  aria-hidden="true"
                />
              ) : (
                <Circle
                  className="h-4 w-4 shrink-0"
                  strokeWidth={isActivated ? 2.25 : 1.75}
                  aria-hidden="true"
                />
              )
            ) : (
              <Bookmark
                className={cn(
                  "h-4 w-4 shrink-0",
                  saveShowsFilled && "fill-current"
                )}
                strokeWidth={isActivated ? 2.25 : 1.75}
                aria-hidden="true"
              />
            )}
          </span>
          <UiLabelSmall className="text-current">{label}</UiLabelSmall>
        </span>
      </button>
    </div>
  );
}
