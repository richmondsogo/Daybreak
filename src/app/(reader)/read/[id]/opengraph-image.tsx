import { getArticleForReader } from "@/db/articles";
import { getCachedArticle, setCachedArticle } from "@/db/articleCache";
import { getDb } from "@/db/instance";
import { createArticleOgImageResponse } from "@/lib/og/cards";
import { parseArticleId } from "@/lib/routes";

export const revalidate = 604800;
export const alt = "Daybreak article preview";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default async function ArticleOpenGraphImage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: rawId } = await params;
  const id = parseArticleId(rawId);

  if (id === null) {
    return createArticleOgImageResponse(null);
  }

  let article = getCachedArticle(id);
  if (!article) {
    const db = getDb();
    article = await getArticleForReader(db, id);
    if (article) {
      setCachedArticle(id, article);
    }
  }

  return createArticleOgImageResponse(article);
}
