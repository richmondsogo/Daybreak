"use client";

import { ReactNode, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { Sidebar } from "./sidebar";
import { ReadStateProvider } from "./read-state-context";
import type { SidebarArticle } from "@/db/articles";
import { isArticlePath } from "@/lib/routes";

export function ReaderShell({
  children,
  articles,
}: {
  children: ReactNode;
  articles: SidebarArticle[];
}) {
  const pathname = usePathname();
  const isArticle = isArticlePath(pathname);
  const mainRef = useRef<HTMLElement | null>(null);
  const feedScrollYRef = useRef(0);

  useEffect(() => {
    if (isArticle) {
      return;
    }
    const handleScroll = () => {
      if (!isArticlePath(window.location.pathname)) {
        feedScrollYRef.current = window.scrollY;
      }
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
    };
  }, [isArticle]);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: "instant" });
    window.scrollTo({
      top: isArticle ? 0 : feedScrollYRef.current,
      behavior: "instant",
    });
  }, [pathname, isArticle]);

  return (
    <ReadStateProvider>
      <div className="flex min-h-dvh md:h-dvh w-full overflow-x-clip md:overflow-hidden bg-background">
        <Sidebar articles={articles} className={isArticle ? "hidden md:flex" : "flex"} />
        <main
          ref={mainRef}
          className={`${
            isArticle ? "flex" : "hidden md:flex"
          } flex-1 flex-col min-w-0 md:h-full md:overflow-y-auto overflow-x-clip md:overflow-x-hidden md:overscroll-y-contain bg-background
            [scrollbar-width:thin] [scrollbar-color:transparent_transparent]
            hover:[scrollbar-color:var(--border)_transparent]
            [&::-webkit-scrollbar]:w-1.5
            [&::-webkit-scrollbar-thumb]:bg-transparent
            hover:[&::-webkit-scrollbar-thumb]:bg-border
            [&::-webkit-scrollbar-thumb]:rounded-full
            [&::-webkit-scrollbar-track]:bg-transparent`}
        >
          {children}
        </main>
      </div>
    </ReadStateProvider>
  );
}
