"use client";

import { useMemo } from "react";
import { Menu } from "@base-ui/react/menu";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  Circle,
  ExternalLink,
  Link2,
} from "lucide-react";
import type { SidebarArticle } from "@/db/articles";
import { UiLabel } from "@/components/ui/typography";
import { articlePath } from "@/lib/routes";
import { cn } from "@/lib/utils";

export interface ArticleContextMenuTarget {
  article: SidebarArticle;
  x: number;
  y: number;
}

export interface ArticleContextMenuProps {
  target: ArticleContextMenuTarget | null;
  isRead: boolean;
  isSaved: boolean;
  onClose: () => void;
  onToggleRead: (id: number) => void;
  onToggleSaved: (id: number) => void;
}

function isSafeExternalUrl(url?: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

async function copyTextToClipboard(text: string): Promise<void> {
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall back to execCommand below on restricted contexts.
    }
  }

  if (typeof document === "undefined" || !document.body) return;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.cssText =
    "position:fixed;top:-9999px;left:-9999px;opacity:0;pointer-events:none;";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand("copy");
  } catch {
    // Ignore copy errors if blocked.
  } finally {
    textarea.remove();
  }
}

const ITEM_CLASS =
  "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-foreground outline-none select-none data-[highlighted]:bg-muted/80";

/**
 * Quiet Daybreak desktop context menu for sidebar article rows.
 * Preserves essential browser link actions (Open in new tab, Copy link) alongside
 * Daybreak actions (Open original, Mark read/unread, Save offline).
 * Shift+Right-Click on a row—or right-clicking anywhere outside a row—keeps the
 * native browser context menu intact.
 */
export function ArticleContextMenu({
  target,
  isRead,
  isSaved,
  onClose,
  onToggleRead,
  onToggleSaved,
}: ArticleContextMenuProps) {
  const virtualAnchor = useMemo(() => {
    if (!target) return null;
    const { x, y } = target;
    return {
      getBoundingClientRect: () =>
        ({
          x,
          y,
          top: y,
          left: x,
          bottom: y,
          right: x,
          width: 0,
          height: 0,
          toJSON: () => ({}),
        }) as DOMRect,
    };
  }, [target]);

  if (!target || !virtualAnchor) {
    return null;
  }

  const { article } = target;
  const localPath = articlePath(article.id);
  const hasOriginalUrl = isSafeExternalUrl(article.url);

  const handleOpenInNewTab = () => {
    window.open(localPath, "_blank", "noopener,noreferrer");
  };

  const handleOpenOriginal = () => {
    if (!hasOriginalUrl) return;
    window.open(article.url, "_blank", "noopener,noreferrer");
  };

  const handleCopyLink = () => {
    const absoluteUrl =
      typeof window !== "undefined"
        ? new URL(localPath, window.location.origin).toString()
        : localPath;
    void copyTextToClipboard(absoluteUrl);
  };

  return (
    <Menu.Root
      open={true}
      modal={false}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose();
        }
      }}
    >
      <Menu.Portal>
        <Menu.Positioner
          anchor={virtualAnchor}
          side="bottom"
          align="start"
          sideOffset={2}
          collisionPadding={8}
          className="z-50 outline-none"
        >
          <Menu.Popup
            aria-label={`Actions for ${article.title ?? "article"}`}
            className="min-w-[196px] rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-[0_12px_36px_-8px_rgba(0,0,0,0.18)] outline-none transition-opacity duration-100 data-[ending-style]:opacity-0 dark:shadow-[0_16px_44px_-8px_rgba(0,0,0,0.72)]"
          >
            <Menu.Item className={ITEM_CLASS} onClick={handleOpenInNewTab}>
              <ExternalLink
                className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <UiLabel className="text-current">Open in new tab</UiLabel>
            </Menu.Item>

            {hasOriginalUrl ? (
              <Menu.Item className={ITEM_CLASS} onClick={handleOpenOriginal}>
                <ArrowUpRight
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <UiLabel className="text-current">Open original</UiLabel>
              </Menu.Item>
            ) : null}

            <Menu.Item className={ITEM_CLASS} onClick={handleCopyLink}>
              <Link2
                className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <UiLabel className="text-current">Copy link</UiLabel>
            </Menu.Item>

            <Menu.Separator className="my-1 h-px bg-border/50" />

            <Menu.Item
              className={ITEM_CLASS}
              onClick={() => onToggleRead(article.id)}
            >
              {isRead ? (
                <Circle
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              ) : (
                <Check
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              )}
              <UiLabel className="text-current">
                {isRead ? "Mark as unread" : "Mark as read"}
              </UiLabel>
            </Menu.Item>

            <Menu.Item
              className={ITEM_CLASS}
              onClick={() => onToggleSaved(article.id)}
            >
              <Bookmark
                className={cn(
                  "h-3.5 w-3.5 shrink-0 text-muted-foreground",
                  isSaved && "fill-current text-foreground"
                )}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <UiLabel className="text-current">
                {isSaved ? "Remove from saved" : "Save"}
              </UiLabel>
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
