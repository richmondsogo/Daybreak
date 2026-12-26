import { ReactNode } from "react";
import { getDb } from "@/db/instance";
import { listArticles, toSidebarArticles } from "@/db/articles";
import { interleaveArticles } from "@/lib/interleaveArticles";
import { ReaderShell } from "./reader-shell";

// Aligns with the 3x/day GitHub Actions ingest schedule (05:23, 11:23, 17:23 UTC).
export const revalidate = 21600;

export default async function ReaderLayout({ children }: { children: ReactNode }) {
  const db = getDb();
  const articles = toSidebarArticles(interleaveArticles(await listArticles(db)));

  return <ReaderShell articles={articles}>{children}</ReaderShell>;
}
