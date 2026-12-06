"use client";

import { useEffect, useRef } from "react";
import { markArticleRead } from "@/server/actions";
import { useReadState } from "../../read-state-context";

interface MarkReadOnViewProps {
  id: number;
  isRead: boolean;
}

export function MarkReadOnView({ id, isRead }: MarkReadOnViewProps) {
  const { markReadLocally } = useReadState();
  const markedRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isRead && markedRef.current !== id) {
      markedRef.current = id;
      markReadLocally(id);
      void markArticleRead(id);
    }
  }, [id, isRead, markReadLocally]);

  return null;
}
