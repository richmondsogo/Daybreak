"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";

export const READ_STATE_STORAGE_KEY = "daybreak.readArticleIds";
export const MAX_LOCAL_READ_IDS = 2000;

const EMPTY_READ_SET = new Set<number>();

let hasCachedSnapshot = false;
let cachedRawValue: string | null = null;
let cachedReadIds: number[] = [];
let cachedReadSet: Set<number> = EMPTY_READ_SET;

const listeners = new Set<() => void>();
let isWindowListenerAttached = false;

function parseStoredReadIds(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<number>();
    const validIds: number[] = [];
    for (const item of parsed) {
      if (typeof item === "number" && Number.isInteger(item) && item > 0 && !seen.has(item)) {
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
    return window.localStorage.getItem(READ_STATE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function updateCacheFromRaw(raw: string | null): void {
  cachedRawValue = raw;
  cachedReadIds = parseStoredReadIds(raw);
  cachedReadSet = cachedReadIds.length > 0 ? new Set(cachedReadIds) : EMPTY_READ_SET;
  hasCachedSnapshot = true;
}

export function getReadArticleIdsSnapshot(): Set<number> {
  if (typeof window === "undefined") {
    return EMPTY_READ_SET;
  }
  const raw = safeReadStorageRaw();
  if (!hasCachedSnapshot || raw !== cachedRawValue) {
    updateCacheFromRaw(raw);
  }
  return cachedReadSet;
}

function getServerReadArticleIdsSnapshot(): Set<number> {
  return EMPTY_READ_SET;
}

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

function handleWindowStorage(event: StorageEvent): void {
  if (event.key !== null && event.key !== READ_STATE_STORAGE_KEY) {
    return;
  }
  hasCachedSnapshot = false;
  notifyListeners();
}

export function subscribeToReadState(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window !== "undefined" && !isWindowListenerAttached) {
    window.addEventListener("storage", handleWindowStorage);
    isWindowListenerAttached = true;
  }

  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined" && listeners.size === 0 && isWindowListenerAttached) {
      window.removeEventListener("storage", handleWindowStorage);
      isWindowListenerAttached = false;
    }
  };
}

function persistReadIds(nextIds: number[]): void {
  const nextRaw = JSON.stringify(nextIds);
  cachedRawValue = nextRaw;
  cachedReadIds = nextIds;
  cachedReadSet = nextIds.length > 0 ? new Set(nextIds) : EMPTY_READ_SET;
  hasCachedSnapshot = true;

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(READ_STATE_STORAGE_KEY, nextRaw);
    } catch {
      // Keep the in-memory read state for the active tab if storage is blocked or full.
    }
  }

  notifyListeners();
}

export function markArticleReadInBrowser(id: number): void {
  if (!Number.isInteger(id) || id <= 0) return;

  const currentSet = getReadArticleIdsSnapshot();
  if (currentSet.has(id)) return;

  const baseIds = cachedReadIds.slice();
  baseIds.push(id);
  const cappedIds =
    baseIds.length > MAX_LOCAL_READ_IDS
      ? baseIds.slice(baseIds.length - MAX_LOCAL_READ_IDS)
      : baseIds;

  persistReadIds(cappedIds);
}

export function markArticleUnreadInBrowser(id: number): void {
  if (!Number.isInteger(id) || id <= 0) return;

  const currentSet = getReadArticleIdsSnapshot();
  if (!currentSet.has(id)) return;

  const nextIds = cachedReadIds.filter((existing) => existing !== id);
  persistReadIds(nextIds);
}

export function toggleArticleReadInBrowser(id: number): boolean {
  if (!Number.isInteger(id) || id <= 0) return false;

  const currentSet = getReadArticleIdsSnapshot();
  if (currentSet.has(id)) {
    markArticleUnreadInBrowser(id);
    return false;
  }
  markArticleReadInBrowser(id);
  return true;
}

export function resetBrowserReadStateForTests(): void {
  hasCachedSnapshot = false;
  cachedRawValue = null;
  cachedReadIds = [];
  cachedReadSet = EMPTY_READ_SET;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(READ_STATE_STORAGE_KEY);
    } catch {
      // Ignore storage access errors during test cleanup.
    }
  }
}

interface ReadStateContextValue {
  markReadLocally: (id: number) => void;
  markUnreadLocally: (id: number) => void;
  toggleReadLocally: (id: number) => boolean;
  isLocallyRead: (id: number) => boolean;
}

const ReadStateContext = createContext<ReadStateContextValue>({
  markReadLocally: () => {},
  markUnreadLocally: () => {},
  toggleReadLocally: () => false,
  isLocallyRead: () => false,
});

export function ReadStateProvider({ children }: { children: ReactNode }) {
  const localReadIds = useSyncExternalStore(
    subscribeToReadState,
    getReadArticleIdsSnapshot,
    getServerReadArticleIdsSnapshot
  );

  const markReadLocally = useCallback((id: number) => {
    markArticleReadInBrowser(id);
  }, []);

  const markUnreadLocally = useCallback((id: number) => {
    markArticleUnreadInBrowser(id);
  }, []);

  const toggleReadLocally = useCallback((id: number) => {
    return toggleArticleReadInBrowser(id);
  }, []);

  const isLocallyRead = useCallback(
    (id: number) => localReadIds.has(id),
    [localReadIds]
  );

  const value = useMemo(
    () => ({
      markReadLocally,
      markUnreadLocally,
      toggleReadLocally,
      isLocallyRead,
    }),
    [markReadLocally, markUnreadLocally, toggleReadLocally, isLocallyRead]
  );

  return (
    <ReadStateContext.Provider value={value}>{children}</ReadStateContext.Provider>
  );
}

export function useReadState(): ReadStateContextValue {
  return useContext(ReadStateContext);
}
