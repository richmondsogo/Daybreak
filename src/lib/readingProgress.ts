export const READING_PROGRESS_STORAGE_KEY = "daybreak.readingProgress";
export const LAST_ACTIVE_ARTICLE_STORAGE_KEY = "daybreak.lastActiveArticleId";
export const MAX_SAVED_PROGRESS_ENTRIES = 200;
export const MIN_SAVE_SCROLL_PX = 24;

export interface ArticleReadingProgress {
  ratio: number;
  scrollTop: number;
  updatedAt: number;
}

type ProgressMap = Record<string, ArticleReadingProgress>;

export function clampRatio(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function computeScrollTarget(
  saved: ArticleReadingProgress,
  maxScroll: number
): number {
  if (!Number.isFinite(maxScroll) || maxScroll <= 0) {
    return 0;
  }
  const target = Math.round(clampRatio(saved.ratio) * maxScroll);
  return Math.max(0, Math.min(maxScroll, target));
}

function isValidArticleId(id: number): boolean {
  return Number.isInteger(id) && id > 0;
}

function parseProgressMap(raw: string | null): ProgressMap {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const result: ProgressMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      const id = Number.parseInt(key, 10);
      if (!/^\d+$/.test(key) || !isValidArticleId(id)) continue;
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const entry = value as Record<string, unknown>;
      const ratio = entry.ratio;
      const scrollTop = entry.scrollTop;
      const updatedAt = entry.updatedAt;
      if (
        typeof ratio !== "number" ||
        !Number.isFinite(ratio) ||
        typeof scrollTop !== "number" ||
        !Number.isFinite(scrollTop) ||
        scrollTop < 0 ||
        typeof updatedAt !== "number" ||
        !Number.isFinite(updatedAt)
      ) {
        continue;
      }
      result[key] = {
        ratio: clampRatio(ratio),
        scrollTop: Math.round(scrollTop),
        updatedAt,
      };
    }
    return result;
  } catch {
    return {};
  }
}

function readProgressMap(): ProgressMap {
  if (typeof window === "undefined") return {};
  try {
    return parseProgressMap(
      window.localStorage.getItem(READING_PROGRESS_STORAGE_KEY)
    );
  } catch {
    return {};
  }
}

function writeProgressMap(map: ProgressMap): void {
  if (typeof window === "undefined") return;
  const entries = Object.entries(map);
  let nextMap = map;
  if (entries.length > MAX_SAVED_PROGRESS_ENTRIES) {
    entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
    nextMap = Object.fromEntries(entries.slice(0, MAX_SAVED_PROGRESS_ENTRIES));
  }
  try {
    if (Object.keys(nextMap).length === 0) {
      window.localStorage.removeItem(READING_PROGRESS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(
        READING_PROGRESS_STORAGE_KEY,
        JSON.stringify(nextMap)
      );
    }
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function getArticleProgress(
  articleId: number
): ArticleReadingProgress | null {
  if (!isValidArticleId(articleId)) return null;
  const map = readProgressMap();
  return map[String(articleId)] ?? null;
}

export function saveArticleProgress(
  articleId: number,
  scrollTop: number,
  maxScroll: number,
  now = Date.now()
): void {
  if (!isValidArticleId(articleId)) return;
  const map = readProgressMap();
  const key = String(articleId);

  if (
    !Number.isFinite(scrollTop) ||
    !Number.isFinite(maxScroll) ||
    maxScroll <= 0 ||
    scrollTop < MIN_SAVE_SCROLL_PX
  ) {
    if (key in map) {
      delete map[key];
      writeProgressMap(map);
    }
    return;
  }

  map[key] = {
    ratio: clampRatio(scrollTop / maxScroll),
    scrollTop: Math.round(scrollTop),
    updatedAt: now,
  };
  writeProgressMap(map);
}

export function clearArticleProgress(articleId: number): void {
  if (!isValidArticleId(articleId)) return;
  const map = readProgressMap();
  const key = String(articleId);
  if (key in map) {
    delete map[key];
    writeProgressMap(map);
  }
}

export function getLastActiveArticleId(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_ACTIVE_ARTICLE_STORAGE_KEY);
    if (!raw || !/^\d+$/.test(raw)) return null;
    const id = Number.parseInt(raw, 10);
    return isValidArticleId(id) ? id : null;
  } catch {
    return null;
  }
}

export function setLastActiveArticleId(articleId: number): void {
  if (!isValidArticleId(articleId) || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      LAST_ACTIVE_ARTICLE_STORAGE_KEY,
      String(articleId)
    );
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function clearLastActiveArticleId(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(LAST_ACTIVE_ARTICLE_STORAGE_KEY);
  } catch {
    // Ignore storage access errors.
  }
}
