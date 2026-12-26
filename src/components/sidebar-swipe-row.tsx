"use client";

import { memo } from "react";
import Link from "next/link";
import { Bookmark } from "lucide-react";
import type { SidebarArticle } from "@/db/articles";
import {
  ListItemTitle,
  ListItemTitleSelected,
  Meta,
} from "@/components/ui/typography";
import { attachHapticTrigger } from "@/lib/haptics";
import { articlePath } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { SwipeActionTray } from "./swipe-action-tray";
import { useSwipeRow } from "./use-swipe-row";

export interface SidebarSwipeRowProps {
  article: SidebarArticle;
  isSelected: boolean;
  isRead: boolean;
  isSaved: boolean;
  isOfflineUnavailable: boolean;
  isContextOpen?: boolean;
  onPrefetchIntent: (href: string, thumbnailUrl?: string | null) => void;
  onSelectArticle?: (article: SidebarArticle) => void;
  onOfflineUnavailableSelect?: (article: SidebarArticle) => void;
  onToggleRead: (id: number) => void;
  onToggleSaved: (id: number) => void;
}

function SidebarSwipeRowInner({
  article,
  isSelected,
  isRead,
  isSaved,
  isOfflineUnavailable,
  isContextOpen = false,
  onPrefetchIntent,
  onSelectArticle,
  onOfflineUnavailableSelect,
  onToggleRead,
  onToggleSaved,
}: SidebarSwipeRowProps) {
  const {
    containerRef,
    foregroundRef,
    leftTrayRef,
    rightTrayRef,
    setLeftCueRef,
    setRightCueRef,
    leftContentRef,
    rightContentRef,
    openSide,
    fullArmedSide,
    confirmed,
    traysMounted,
    triggerAction,
    handleLinkClickCapture,
  } = useSwipeRow({
    articleId: article.id,
    isRead,
    isSaved,
    onToggleRead,
    onToggleSaved,
  });

  const href = articlePath(article.id);
  const TitleComponent = isSelected ? ListItemTitleSelected : ListItemTitle;
  const byline = article.publicationName || article.authorName;

  return (
    <li
      data-article-id={article.id}
      data-saved={isSaved ? "true" : undefined}
      data-open-side={openSide !== "closed" ? openSide : undefined}
      data-offline-unavailable={isOfflineUnavailable ? "true" : undefined}
      className="m-0 p-0 scroll-my-3 [content-visibility:auto] [contain-intrinsic-size:auto_68px]"
    >
      <div
        ref={containerRef}
        className="relative mx-2 overflow-hidden rounded-lg touch-pan-y"
      >
        {traysMounted || openSide !== "closed" ? (
          <>
            <SwipeActionTray
              side="left"
              action="read"
              isOpen={openSide === "left"}
              isFullArmed={fullArmedSide === "left"}
              isConfirmed={confirmed?.action === "read"}
              isActiveState={isRead}
              confirmedLabel={
                confirmed?.action === "read" ? confirmed.label : undefined
              }
              trayRef={leftTrayRef}
              setCueRef={setLeftCueRef}
              contentRef={leftContentRef}
              onTrigger={triggerAction}
            />

            <SwipeActionTray
              side="right"
              action="save"
              isOpen={openSide === "right"}
              isFullArmed={fullArmedSide === "right"}
              isConfirmed={confirmed?.action === "save"}
              isActiveState={isSaved}
              confirmedLabel={
                confirmed?.action === "save" ? confirmed.label : undefined
              }
              trayRef={rightTrayRef}
              setCueRef={setRightCueRef}
              contentRef={rightContentRef}
              onTrigger={triggerAction}
            />
          </>
        ) : null}

        {/* Sliding foreground row surface */}
        <div
          ref={foregroundRef}
          data-displaced="false"
          className="relative z-10 rounded-lg bg-background transition-shadow duration-150 data-[displaced=true]:ring-1 data-[displaced=true]:ring-border/60 data-[displaced=true]:shadow-elevated"
        >
          <Link
            ref={attachHapticTrigger}
            href={href}
            prefetch={false}
            aria-current={isSelected ? "page" : undefined}
            onClickCapture={(event) => {
              if (handleLinkClickCapture(event)) {
                return;
              }
              if (isOfflineUnavailable && onOfflineUnavailableSelect) {
                event.preventDefault();
                onOfflineUnavailableSelect(article);
              }
            }}
            onMouseEnter={() => onPrefetchIntent(href, article.thumbnailUrl)}
            onFocus={() => onPrefetchIntent(href, article.thumbnailUrl)}
            onPointerDown={(event) => {
              if (event.pointerType === "mouse") {
                onPrefetchIntent(href, article.thumbnailUrl);
              }
            }}
            onNavigate={() => onSelectArticle?.(article)}
            className={cn(
              "relative block touch-pan-y select-none [-webkit-touch-callout:none] rounded-lg px-4 py-3 transition-[background-color,color,box-shadow,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] [@media(pointer:fine)]:active:scale-[0.985] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground",
              isSelected
                ? "bg-muted/60 shadow-elevated"
                : isContextOpen
                  ? "bg-muted/40 shadow-elevated"
                  : "hover:bg-muted/40 hover:shadow-elevated",
              isOfflineUnavailable && !isSelected && "opacity-50"
            )}
          >
            <TitleComponent
              isRead={isRead}
              className="block line-clamp-2 mb-2.5 transition-colors duration-200"
            >
              {article.title}
            </TitleComponent>
            <Meta className="flex min-w-0 items-center gap-1.5">
              {byline ? (
                <span className="truncate min-w-0">{byline}</span>
              ) : null}
              {byline && article.readingTimeMinutes != null ? (
                <span className="shrink-0">&middot;</span>
              ) : null}
              {article.readingTimeMinutes != null ? (
                <span className="shrink-0">
                  {article.readingTimeMinutes} min
                </span>
              ) : null}
              {isSaved ? (
                <>
                  {(byline || article.readingTimeMinutes != null) && (
                    <span className="shrink-0">&middot;</span>
                  )}
                  <span className="inline-flex shrink-0 items-center gap-1 text-foreground">
                    <Bookmark
                      className="h-3 w-3 shrink-0 fill-current"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    <span>Saved</span>
                  </span>
                </>
              ) : null}
            </Meta>
          </Link>
        </div>
      </div>
    </li>
  );
}

export const SidebarSwipeRow = memo(SidebarSwipeRowInner);
