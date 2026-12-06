"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

interface ReadStateContextValue {
  markReadLocally: (id: number) => void;
  isLocallyRead: (id: number) => boolean;
}

const defaultValue: ReadStateContextValue = {
  markReadLocally: () => {},
  isLocallyRead: () => false,
};

const ReadStateContext = createContext<ReadStateContextValue>(defaultValue);

export function ReadStateProvider({ children }: { children: ReactNode }) {
  const [readIds, setReadIds] = useState<Set<number>>(() => new Set());

  const markReadLocally = useCallback((id: number) => {
    setReadIds((prev) => {
      if (prev.has(id)) {
        return prev;
      }
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const isLocallyRead = useCallback(
    (id: number) => readIds.has(id),
    [readIds]
  );

  const value = useMemo(
    () => ({ markReadLocally, isLocallyRead }),
    [markReadLocally, isLocallyRead]
  );

  return (
    <ReadStateContext.Provider value={value}>
      {children}
    </ReadStateContext.Provider>
  );
}

export function useReadState(): ReadStateContextValue {
  return useContext(ReadStateContext);
}
