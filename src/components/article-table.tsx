"use client";

import * as React from "react";
import { cn } from "../lib/utils";
import {
  computeTableColumnLayout,
  type TableColumnLayout,
} from "../lib/tableLayout";

export { computeTableColumnLayout, type TableColumnLayout };

export interface ArticleTableProps
  extends React.TableHTMLAttributes<HTMLTableElement> {
  layout?: TableColumnLayout;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  node?: any;
}

export function ArticleTable({
  layout: precomputedLayout,
  node,
  children,
  className,
  style,
  ...props
}: ArticleTableProps) {
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const tableRef = React.useRef<HTMLTableElement | null>(null);
  const [scrollState, setScrollState] = React.useState({
    isScrollable: false,
    canScrollLeft: false,
    canScrollRight: false,
  });

  const layout = React.useMemo(
    () => precomputedLayout ?? computeTableColumnLayout(node),
    [precomputedLayout, node]
  );

  const updateScrollState = React.useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const isScrollable = maxScroll > 4;
    const canScrollLeft = isScrollable && el.scrollLeft > 4;
    const canScrollRight = isScrollable && el.scrollLeft < maxScroll - 4;
    setScrollState((prev) =>
      prev.isScrollable === isScrollable &&
      prev.canScrollLeft === canScrollLeft &&
      prev.canScrollRight === canScrollRight
        ? prev
        : { isScrollable, canScrollLeft, canScrollRight }
    );
  }, []);

  React.useEffect(() => {
    const el = scrollRef.current;
    const tableEl = tableRef.current;
    if (!el) return;
    updateScrollState();

    let cancelled = false;
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) updateScrollState();
      });
    }

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => updateScrollState());
      observer.observe(el);
      if (tableEl) observer.observe(tableEl);
      return () => {
        cancelled = true;
        observer.disconnect();
      };
    }
    window.addEventListener("resize", updateScrollState);
    return () => {
      cancelled = true;
      window.removeEventListener("resize", updateScrollState);
    };
  }, [updateScrollState, layout.totalMinWidth]);

  const mergedStyle: React.CSSProperties | undefined =
    layout.totalMinWidth > 0
      ? { minWidth: `${layout.totalMinWidth}px`, ...style }
      : style;

  return (
    <div className="article-table-shell relative my-8">
      <div
        ref={scrollRef}
        onScroll={updateScrollState}
        tabIndex={scrollState.isScrollable ? 0 : undefined}
        role={scrollState.isScrollable ? "region" : undefined}
        aria-label={scrollState.isScrollable ? "Scrollable table" : undefined}
        className={cn(
          "article-table-wrap rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          layout.hasEmptyHeader && "article-table-empty-head",
          scrollState.isScrollable && "article-table-scrollable"
        )}
      >
        <table ref={tableRef} className={className} style={mergedStyle} {...props}>
          {layout.colWidths.length > 0 ? (
            <colgroup>
              {layout.colWidths.map((width, index) => (
                <col key={index} style={{ width: `${width}px` }} />
              ))}
            </colgroup>
          ) : null}
          {children}
        </table>
      </div>

      {/* Quiet edge fades signal horizontal overflow without adding button or card chrome */}
      {scrollState.isScrollable ? (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-background via-background/75 to-transparent transition-opacity duration-120 motion-reduce:transition-none"
            style={{ opacity: scrollState.canScrollLeft ? 1 : 0 }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-background via-background/80 to-transparent transition-opacity duration-120 motion-reduce:transition-none"
            style={{ opacity: scrollState.canScrollRight ? 1 : 0 }}
          />
        </>
      ) : null}
    </div>
  );
}
