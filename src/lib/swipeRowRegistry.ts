/**
 * Imperative single-open-row registry so opening or swiping one row smoothly
 * closes any previously open sibling row WITHOUT triggering a 500-row Sidebar
 * React re-render on the main thread.
 */

interface ActiveRowEntry {
  id: number;
  close: () => void;
}

let activeRow: ActiveRowEntry | null = null;

export function claimOpenSwipeRow(id: number, close: () => void): void {
  if (activeRow && activeRow.id !== id) {
    const previous = activeRow;
    activeRow = null;
    previous.close();
  }
  activeRow = { id, close };
}

export function releaseOpenSwipeRow(id: number): void {
  if (activeRow?.id === id) {
    activeRow = null;
  }
}

export function closeAnyOpenSwipeRow(exceptId?: number): void {
  if (activeRow && activeRow.id !== exceptId) {
    const previous = activeRow;
    activeRow = null;
    previous.close();
  }
}
