"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { UiLabel } from "@/components/ui/typography";
import { attachHapticTrigger, hapticTick } from "@/lib/haptics";
import { clearLastActiveArticleId } from "@/lib/readingProgress";
import { cn } from "@/lib/utils";

export interface BackToFeedLinkProps {
  label?: string;
  className?: string;
}

export function BackToFeedLink({
  label = "Back",
  className,
}: BackToFeedLinkProps) {
  return (
    <Link
      ref={attachHapticTrigger}
      href="/"
      onClick={() => {
        clearLastActiveArticleId();
        hapticTick();
      }}
      className={cn(
        "group relative -ml-1.5 inline-flex items-center gap-1.5 rounded-sm px-1.5 py-1 text-muted-foreground transition-[color,transform] duration-150 hover:text-foreground active:scale-[0.96] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground",
        className
      )}
    >
      <ArrowLeft className="h-3.5 w-3.5 icon-nudge-left" aria-hidden="true" />
      <UiLabel className="text-current">{label}</UiLabel>
    </Link>
  );
}
