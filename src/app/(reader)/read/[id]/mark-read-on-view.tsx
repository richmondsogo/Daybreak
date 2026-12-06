"use client";

import { useEffect, useRef } from "react";
import { useReadState } from "../../read-state-context";

interface MarkReadOnViewProps {
  id: number;
}

export function MarkReadOnView({ id }: MarkReadOnViewProps) {
  const { markReadLocally } = useReadState();
  const markedRef = useRef<number | null>(null);

  useEffect(() => {
    if (markedRef.current !== id) {
      markedRef.current = id;
      markReadLocally(id);
    }
  }, [id, markReadLocally]);

  return null;
}
