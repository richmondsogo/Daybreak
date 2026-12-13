import * as React from "react";
import { cn } from "@/lib/utils";

export function Input({
  className,
  type = "text",
  ...props
}: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-10 w-full rounded-full border border-border bg-background/80 px-4 py-2 text-base text-foreground shadow-elevated transition-[border-color,box-shadow,background-color] duration-150 placeholder:text-muted-foreground/70 focus-visible:border-[var(--selection)] focus-visible:ring-2 focus-visible:ring-[var(--selection)]/20 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 md:text-[15px] dark:bg-muted/40",
        className
      )}
      {...props}
    />
  );
}
