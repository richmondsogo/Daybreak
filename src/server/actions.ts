"use server";

import { z } from "zod";
import { getDb } from "@/db/instance";
import { setArticleRead } from "@/db/articles";
import { markCachedArticleRead } from "@/db/articleCache";

const idSchema = z.number().int().positive();

export async function markArticleRead(id: number): Promise<void> {
  const parsedId = idSchema.parse(id);
  const db = getDb();
  await setArticleRead(db, parsedId, true);
  markCachedArticleRead(parsedId);
}
