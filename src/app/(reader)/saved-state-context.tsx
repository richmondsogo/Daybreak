"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";

export const SAVED_STATE_STORAGE_KEY = "daybreak.savedArticleIds";
export const MAX_LOCAL_SAVED_IDS = 500;

const EMPTY_SAVED_SET = new Set<number>();

let hasCachedSnapshot = false;
let cachedRawValue: string | null = null;
let cachedSavedIds: number[] = [];
let cachedSavedSet: Set<number> = EMPTY_SAVED_SET;

const listeners = new Set<() => void>();
let isWindowListenerAttached = false;

function parseStoredSavedIds(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<number>();
    const validIds: number[] = [];
    for (const item of parsed) {
      if (
        typeof item === "number" &&
        Number.isInteger(item) &&
        item > 0 &&
        !seen.has(item)
      ) {
        seen.add(item);
        validIds.push(item);
      }
    }
    return validIds;
  } catch {
    return [];
  }
}

function safeReadStorageRaw(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(SAVED_STATE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function updateCacheFromRaw(raw: string | null): void {
  cachedRawValue = raw;
  cachedSavedIds = parseStoredSavedIds(raw);
  cachedSavedSet =
    cachedSavedIds.length > 0 ? new Set(cachedSavedIds) : EMPTY_SAVED_SET;
  hasCachedSnapshot = true;
}

export function getSavedArticleIdsSnapshot(): Set<number> {
  if (typeof window === "undefined") {
    return EMPTY_SAVED_SET;
  }
  const raw = safeReadStorageRaw();
  if (!hasCachedSnapshot || raw !== cachedRawValue) {
    updateCacheFromRaw(raw);
  }
  return cachedSavedSet;
}

function getServerSavedArticleIdsSnapshot(): Set<number> {
  return EMPTY_SAVED_SET;
}

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

function handleWindowStorage(event: StorageEvent): void {
  if (event.key !== null && event.key !== SAVED_STATE_STORAGE_KEY) {
    return;
  }
  hasCachedSnapshot = false;
  notifyListeners();
}

export function subscribeToSavedState(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window !== "undefined" && !isWindowListenerAttached) {
    window.addEventListener("storage", handleWindowStorage);
    isWindowListenerAttached = true;
  }

  return () => {
    listeners.delete(listener);
    if (
      typeof window !== "undefined" &&
      listeners.size === 0 &&
      isWindowListenerAttached
    ) {
      window.removeEventListener("storage", handleWindowStorage);
      isWindowListenerAttached = false;
    }
  };
}

function persistSavedIds(nextIds: number[]): void {
  const nextRaw = JSON.stringify(nextIds);
  cachedRawValue = nextRaw;
  cachedSavedIds = nextIds;
  cachedSavedSet = nextIds.length > 0 ? new Set(nextIds) : EMPTY_SAVED_SET;
  hasCachedSnapshot = true;

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SAVED_STATE_STORAGE_KEY, nextRaw);
    } catch {
      // Keep the in-memory saved state for the active tab if storage is blocked or full.
    }
  }

  notifyListeners();
}

export function saveArticleInBrowser(id: number): void {
  if (!Number.isInteger(id) || id <= 0) return;

  const currentSet = getSavedArticleIdsSnapshot();
  if (currentSet.has(id)) return;

  const baseIds = cachedSavedIds.slice();
  baseIds.push(id);
  const cappedIds =
    baseIds.length > MAX_LOCAL_SAVED_IDS
      ? baseIds.slice(baseIds.length - MAX_LOCAL_SAVED_IDS)
      : baseIds;

  persistSavedIds(cappedIds);
}

export function unsaveArticleInBrowser(id: number): void {
  if (!Number.isInteger(id) || id <= 0) return;

  const currentSet = getSavedArticleIdsSnapshot();
  if (!currentSet.has(id)) return;

  const nextIds = cachedSavedIds.filter((existing) => existing !== id);
  persistSavedIds(nextIds);
}

export function toggleArticleSavedInBrowser(id: number): boolean {
  if (!Number.isInteger(id) || id <= 0) return false;

  const currentSet = getSavedArticleIdsSnapshot();
  if (currentSet.has(id)) {
    unsaveArticleInBrowser(id);
    return false;
  }
  saveArticleInBrowser(id);
  return true;
}

export function resetBrowserSavedStateForTests(): void {
  hasCachedSnapshot = false;
  cachedRawValue = null;
  cachedSavedIds = [];
  cachedSavedSet = EMPTY_SAVED_SET;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(SAVED_STATE_STORAGE_KEY);
    } catch {
      // Ignore storage access errors during test cleanup.
    }
  }
}

interface SavedStateContextValue {
  savedArticleIds: ReadonlySet<number>;
  saveLocally: (id: number) => void;
  unsaveLocally: (id: number) => void;
  toggleSavedLocally: (id: number) => boolean;
  isLocallySaved: (id: number) => boolean;
}

const SavedStateContext = createContext<SavedStateContextValue>({
  savedArticleIds: EMPTY_SAVED_SET,
  saveLocally: () => {},
  unsaveLocally: () => {},
  toggleSavedLocally: () => false,
  isLocallySaved: () => false,
});

export function SavedStateProvider({ children }: { children: ReactNode }) {
  const savedArticleIds = useSyncExternalStore(
    subscribeToSavedState,
    getSavedArticleIdsSnapshot,
    getServerSavedArticleIdsSnapshot
  );

  const saveLocally = useCallback((id: number) => {
    saveArticleInBrowser(id);
  }, []);

  const unsaveLocally = useCallback((id: number) => {
    unsaveArticleInBrowser(id);
  }, []);

  const toggleSavedLocally = useCallback((id: number) => {
    return toggleArticleSavedInBrowser(id);
  }, []);

  const isLocallySaved = useCallback(
    (id: number) => savedArticleIds.has(id),
    [savedArticleIds]
  );

  const value = useMemo(
    () => ({
      savedArticleIds,
      saveLocally,
      unsaveLocally,
      toggleSavedLocally,
      isLocallySaved,
    }),
    [
      savedArticleIds,
      saveLocally,
      unsaveLocally,
      toggleSavedLocally,
      isLocallySaved,
    ]
  );

  return (
    <SavedStateContext.Provider value={value}>
      {children}
    </SavedStateContext.Provider>
  );
}

export function useSavedState(): SavedStateContextValue {
  return useContext(SavedStateContext);
}
