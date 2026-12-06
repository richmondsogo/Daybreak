export interface InterleavableArticle {
  publicationName?: string | null;
  authorName?: string | null;
}

function getProviderKey(article: InterleavableArticle): string {
  return (
    article.publicationName?.trim() ||
    article.authorName?.trim() ||
    ""
  ).toLowerCase();
}

/**
 * Spreads articles across providers within a bounded recency window so new
 * items stay near the top while avoiding adjacent rows from the same source.
 */
export function interleaveArticles<T extends InterleavableArticle>(
  articles: readonly T[],
  lookahead = 24
): T[] {
  if (articles.length <= 1) {
    return [...articles];
  }

  const remaining = [...articles];
  const result: T[] = [];
  const lastSeenPos = new Map<string, number>();

  while (remaining.length > 0) {
    const pos = result.length;
    const prevProvider = pos > 0 ? getProviderKey(result[pos - 1]) : "";
    const windowEnd = Math.min(lookahead, remaining.length);

    let chosenIndex = -1;
    let bestLastSeen = Infinity;

    for (let i = 0; i < windowEnd; i++) {
      const provider = getProviderKey(remaining[i]);
      if (provider !== "" && provider === prevProvider) {
        continue;
      }
      const seenAt = provider === "" ? -Infinity : (lastSeenPos.get(provider) ?? -Infinity);
      if (chosenIndex === -1 || seenAt < bestLastSeen) {
        chosenIndex = i;
        bestLastSeen = seenAt;
        if (seenAt === -Infinity && i === 0) {
          break;
        }
      }
    }

    if (chosenIndex === -1) {
      for (let i = windowEnd; i < remaining.length; i++) {
        const provider = getProviderKey(remaining[i]);
        if (provider === "" || provider !== prevProvider) {
          chosenIndex = i;
          break;
        }
      }
    }

    if (chosenIndex === -1) {
      chosenIndex = 0;
    }

    const [picked] = remaining.splice(chosenIndex, 1);
    result.push(picked);

    const pickedProvider = getProviderKey(picked);
    if (pickedProvider !== "") {
      lastSeenPos.set(pickedProvider, pos);
    }
  }

  return result;
}
