"use client";

import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Sidebar } from "./sidebar";
import { ReadStateProvider } from "./read-state-context";
import { ArticleSkeleton } from "@/components/article-skeleton";
import type { SidebarArticle } from "@/db/articles";
import { articlePath, isArticlePath } from "@/lib/routes";

interface PendingNavigation {
  article: SidebarArticle;
  fromPathname: string;
}

export function ReaderShell({
  children,
  articles,
}: {
  children: ReactNode;
  articles: SidebarArticle[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isArticle = isArticlePath(pathname);
  const mainRef = useRef<HTMLElement | null>(null);
  const feedScrollYRef = useRef(0);
  const [pendingNav, setPendingNav] = useState<PendingNavigation | null>(null);
  const [prevPathname, setPrevPathname] = useState(pathname);

  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    if (pendingNav !== null) {
      setPendingNav(null);
    }
  }

  const pendingArticle =
    pendingNav && pendingNav.fromPathname === pathname
      ? pendingNav.article
      : null;
  const showArticlePane = isArticle || pendingArticle !== null;

  const handleSelectArticle = useCallback(
    (article: SidebarArticle) => {
      const targetHref = articlePath(article.id);
      if (targetHref === pathname) {
        if (pendingNav !== null) {
          setPendingNav(null);
          router.replace(pathname);
        }
        return;
      }

      if (!showArticlePane && typeof window !== "undefined") {
        feedScrollYRef.current = window.scrollY;
      }
      setPendingNav({ article, fromPathname: pathname });
    },
    [pathname, pendingNav, router, showArticlePane]
  );

  const handleCancelPending = useCallback(() => {
    setPendingNav(null);
    router.replace(pathname);
  }, [pathname, router]);

  const handleResetPending = useCallback(() => {
    if (pendingNav !== null) {
      setPendingNav(null);
      if (pathname === "/") {
        router.replace("/");
      }
    }
  }, [pathname, pendingNav, router]);

  useEffect(() => {
    if (showArticlePane) {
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
  }, [showArticlePane]);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: "instant" });
    window.scrollTo({
      top: showArticlePane ? 0 : feedScrollYRef.current,
      behavior: "instant",
    });
  }, [pathname, showArticlePane, pendingArticle?.id]);

  return (
    <ReadStateProvider>
      <div className="flex min-h-dvh md:h-dvh w-full overflow-x-clip md:overflow-hidden bg-background">
        <Sidebar
          articles={articles}
          pendingArticleId={pendingArticle?.id ?? null}
          onSelectArticle={handleSelectArticle}
          onResetPending={handleResetPending}
          className={showArticlePane ? "hidden md:flex" : "flex"}
        />
        <main
          ref={mainRef}
          className={`${
            showArticlePane ? "flex" : "hidden md:flex"
          } flex-1 flex-col min-w-0 md:h-full md:overflow-y-auto overflow-x-clip md:overflow-x-hidden md:overscroll-y-contain bg-background
            [scrollbar-width:thin] [scrollbar-color:transparent_transparent]
            hover:[scrollbar-color:var(--border)_transparent]
            [&::-webkit-scrollbar]:w-1.5
            [&::-webkit-scrollbar-thumb]:bg-transparent
            hover:[&::-webkit-scrollbar-thumb]:bg-border
            [&::-webkit-scrollbar-thumb]:rounded-full
            [&::-webkit-scrollbar-track]:bg-transparent`}
        >
          {pendingArticle ? (
            <ArticleSkeleton
              article={pendingArticle}
              onBack={handleCancelPending}
            />
          ) : (
            children
          )}
        </main>
      </div>
    </ReadStateProvider>
  );
}
