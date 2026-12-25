/**
 * Remark plugin that restores clickable in-article footnote anchor targets
 * (`#fn...` ↔ `#fnref...`) stripped during HTML-to-Markdown conversion so
 * footnote citations and back-links jump cleanly inside the reader pane.
 */

interface MdastNode {
  type: string;
  url?: string;
  children?: MdastNode[];
  data?: {
    hProperties?: Record<string, unknown>;
  };
}

const FN_TARGET_RE = /^#fn(?!ref)([A-Za-z0-9_-]+)$/;
const FN_BACKREF_RE = /^#fnref([A-Za-z0-9_-]+)$/;

function findBackrefIdInListItem(node: MdastNode): string | null {
  if (node.type === "link" && typeof node.url === "string") {
    const match = node.url.match(FN_BACKREF_RE);
    if (match) return match[1];
  }
  if (!node.children) return null;
  for (const child of node.children) {
    const found = findBackrefIdInListItem(child);
    if (found) return found;
  }
  return null;
}

export function remarkFootnoteAnchors() {
  return (tree: MdastNode) => {
    const assignedRefIds = new Set<string>();
    const assignedNoteIds = new Set<string>();

    function walk(node: MdastNode): void {
      if (node.type === "link" && typeof node.url === "string") {
        const refMatch = node.url.match(FN_TARGET_RE);
        if (refMatch) {
          const refAnchorId = `fnref${refMatch[1]}`;
          if (!assignedRefIds.has(refAnchorId)) {
            assignedRefIds.add(refAnchorId);
            node.data = {
              ...node.data,
              hProperties: {
                ...(node.data?.hProperties ?? {}),
                id: refAnchorId,
                className: "scroll-mt-8",
              },
            };
          }
        }
      } else if (node.type === "listItem") {
        const noteSuffix = findBackrefIdInListItem(node);
        if (noteSuffix) {
          const noteAnchorId = `fn${noteSuffix}`;
          if (!assignedNoteIds.has(noteAnchorId)) {
            assignedNoteIds.add(noteAnchorId);
            node.data = {
              ...node.data,
              hProperties: {
                ...(node.data?.hProperties ?? {}),
                id: noteAnchorId,
                className: "scroll-mt-8",
              },
            };
          }
        }
      }

      if (node.children) {
        for (const child of node.children) {
          walk(child);
        }
      }
    }

    walk(tree);
  };
}
