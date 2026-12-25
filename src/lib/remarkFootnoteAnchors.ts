/**
 * Remark plugin that restores clickable in-article footnote anchor targets
 * across LessWrong (`#fn...` ↔ `#fnref...`), Dan Luu / Pandoc (`#fn:N` ↔ `#fnref:N`),
 * and Substack / Astral Codex Ten (`#footnote-1` ↔ `#footnote-anchor-1`), and cleans
 * up raw standalone `^` footnote back-links into quiet inline `↩` return links.
 */

interface MdastNode {
  type: string;
  url?: string;
  value?: string;
  children?: MdastNode[];
  data?: {
    hProperties?: Record<string, unknown>;
  };
}

const FN_TARGET_RE = /^#fn(?!ref)([A-Za-z0-9:_-]+)$/;
const FN_BACKREF_RE = /^#fnref([A-Za-z0-9:_-]+)$/;
const SUBSTACK_TARGET_RE = /^#footnote-(?!anchor-)([A-Za-z0-9_-]+)$/;
const SUBSTACK_BACKREF_RE = /^#footnote-anchor-([A-Za-z0-9_-]+)$/;

function extractFootnoteHash(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  const hashIdx = rawUrl.indexOf("#");
  if (hashIdx === -1) return null;
  const hash = rawUrl.slice(hashIdx);
  if (
    FN_TARGET_RE.test(hash) ||
    FN_BACKREF_RE.test(hash) ||
    SUBSTACK_TARGET_RE.test(hash) ||
    SUBSTACK_BACKREF_RE.test(hash)
  ) {
    return hash;
  }
  return null;
}

function getNodeText(node: MdastNode): string {
  if (typeof node.value === "string") return node.value;
  if (!node.children) return "";
  return node.children.map(getNodeText).join("");
}

function findFootnoteBackref(
  node: MdastNode
): { noteId: string; linkNode: MdastNode } | null {
  if (node.type === "link" && typeof node.url === "string") {
    const hash = extractFootnoteHash(node.url);
    if (hash) {
      const fnMatch = hash.match(FN_BACKREF_RE);
      if (fnMatch) {
        return { noteId: `fn${fnMatch[1]}`, linkNode: node };
      }
      const subMatch = hash.match(SUBSTACK_BACKREF_RE);
      if (subMatch) {
        return { noteId: `footnote-${subMatch[1]}`, linkNode: node };
      }
    }
  }
  if (!node.children) return null;
  for (const child of node.children) {
    const found = findFootnoteBackref(child);
    if (found) return found;
  }
  return null;
}

function makeCleanInlineBackref(href: string): MdastNode {
  return {
    type: "link",
    url: href,
    children: [{ type: "text", value: "↩" }],
    data: {
      hProperties: {
        "aria-label": "Back to reference",
        title: "Back to reference",
        className:
          "!no-underline ml-1.5 text-muted-foreground hover:text-foreground",
      },
    },
  };
}

/**
 * LessWrong footnotes convert into:
 *   1. <sup>**[^](#fnref-...)**</sup>
 *
 *      Actual footnote body paragraph...
 * Lift that dangling `^` back-link out of its own leading paragraph and place
 * a quiet `↩` return arrow cleanly at the end of the footnote's last paragraph.
 */
function normalizeLeadingCaretBackref(listItem: MdastNode): void {
  const children = listItem.children;
  if (!children || children.length < 2) return;

  const first = children[0];
  if (first.type !== "paragraph") return;
  if (getNodeText(first).trim() !== "^") return;

  const backref = findFootnoteBackref(first);
  if (!backref) return;
  const normalizedHash = extractFootnoteHash(backref.linkNode.url);
  if (!normalizedHash) return;

  children.shift();

  const cleanLink = makeCleanInlineBackref(normalizedHash);
  const last = children[children.length - 1];
  if (last && last.type === "paragraph" && Array.isArray(last.children)) {
    last.children.push({ type: "text", value: " " }, cleanLink);
  } else {
    children.push({ type: "paragraph", children: [cleanLink] });
  }
}

export function remarkFootnoteAnchors() {
  return (tree: MdastNode) => {
    const assignedRefIds = new Set<string>();
    const assignedNoteIds = new Set<string>();

    function walk(node: MdastNode): void {
      if (node.type === "link" && typeof node.url === "string") {
        const hash = extractFootnoteHash(node.url);
        if (hash) {
          // Rewrite same-article absolute footnote links (e.g. LessWrong full post URLs)
          // to local `#...` anchors so citations and back-links jump inside Daybreak.
          node.url = hash;

          const fnRefMatch = hash.match(FN_TARGET_RE);
          const subRefMatch = hash.match(SUBSTACK_TARGET_RE);
          const refAnchorId = fnRefMatch
            ? `fnref${fnRefMatch[1]}`
            : subRefMatch
              ? `footnote-anchor-${subRefMatch[1]}`
              : null;

          if (refAnchorId && !assignedRefIds.has(refAnchorId)) {
            assignedRefIds.add(refAnchorId);
            node.data = {
              ...node.data,
              hProperties: {
                ...(node.data?.hProperties ?? {}),
                id: refAnchorId,
                className: "scroll-mt-8",
              },
            };
          } else if (
            (FN_BACKREF_RE.test(hash) || SUBSTACK_BACKREF_RE.test(hash)) &&
            getNodeText(node).trim() === "^"
          ) {
            node.children = [{ type: "text", value: "↩" }];
            node.data = {
              ...node.data,
              hProperties: {
                ...(node.data?.hProperties ?? {}),
                "aria-label": "Back to reference",
                title: "Back to reference",
                className:
                  "!no-underline ml-1 text-muted-foreground hover:text-foreground",
              },
            };
          }
        }
      } else if (node.type === "listItem") {
        const backref = findFootnoteBackref(node);
        if (backref) {
          normalizeLeadingCaretBackref(node);
          if (!assignedNoteIds.has(backref.noteId)) {
            assignedNoteIds.add(backref.noteId);
            node.data = {
              ...node.data,
              hProperties: {
                ...(node.data?.hProperties ?? {}),
                id: backref.noteId,
                className: "scroll-mt-8",
              },
            };
          }
        }
      } else if (node.type === "paragraph") {
        // Substack / Astral Codex Ten footnote anchor paragraph: `[1](#footnote-anchor-1)`
        if (
          node.children?.length === 1 &&
          node.children[0].type === "link" &&
          typeof node.children[0].url === "string"
        ) {
          const hash = extractFootnoteHash(node.children[0].url);
          const subBackMatch = hash?.match(SUBSTACK_BACKREF_RE);
          if (subBackMatch) {
            const noteAnchorId = `footnote-${subBackMatch[1]}`;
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
