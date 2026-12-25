interface HastTextNode {
  type: "text";
  value?: string;
}

interface HastElementNode {
  type: "element";
  tagName?: string;
  children?: HastNode[];
}

type HastNode =
  | HastTextNode
  | HastElementNode
  | { type?: string; children?: HastNode[] };

export interface TableColumnLayout {
  colWidths: number[];
  totalMinWidth: number;
  hasEmptyHeader: boolean;
}

function extractHastPlainText(node: HastNode | undefined): string {
  if (!node) return "";
  if (node.type === "text" && "value" in node && typeof node.value === "string") {
    return node.value;
  }
  if ("children" in node && Array.isArray(node.children)) {
    return node.children.map((child) => extractHastPlainText(child)).join("");
  }
  return "";
}

function findDirectElements(
  node: HastNode | undefined,
  tagNames: Set<string>
): HastElementNode[] {
  if (!node || !("children" in node) || !Array.isArray(node.children)) {
    return [];
  }
  const results: HastElementNode[] = [];
  for (const child of node.children) {
    if (
      child.type === "element" &&
      "tagName" in child &&
      typeof child.tagName === "string" &&
      tagNames.has(child.tagName.toLowerCase())
    ) {
      results.push(child as HastElementNode);
    }
  }
  return results;
}

function percentile75(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.75));
  return sorted[idx];
}

function longestTokenLength(text: string): number {
  let max = 0;
  for (const token of text.split(/\s+/)) {
    if (token.length > max) max = token.length;
  }
  // Cap token contribution so a single raw URL or hash never forces an absurdly wide column.
  return Math.min(max, 22);
}

/**
 * Inspects a HAST `<table>` tree synchronously on the server and computes
 * content-proportional column widths so compact tables fit 100% cleanly while
 * wide multi-column prose matrices keep readable line lengths instead of
 * collapsing into 1-word vertical strips.
 */
export function computeTableColumnLayout(
  tableNode: unknown
): TableColumnLayout {
  const root = tableNode as HastNode | undefined;
  const sections = findDirectElements(root, new Set(["thead", "tbody", "tfoot"]));
  const directTrs = findDirectElements(root, new Set(["tr"]));

  let headerRow: HastElementNode | null = null;
  const bodyRows: HastElementNode[] = [];

  for (const section of sections) {
    const tag = section.tagName?.toLowerCase();
    const trs = findDirectElements(section, new Set(["tr"]));
    if (tag === "thead" && trs.length > 0 && !headerRow) {
      headerRow = trs[0];
      bodyRows.push(...trs.slice(1));
    } else {
      bodyRows.push(...trs);
    }
  }
  if (!headerRow && directTrs.length > 0) {
    headerRow = directTrs[0];
    bodyRows.push(...directTrs.slice(1));
  } else if (directTrs.length > 0) {
    bodyRows.push(...directTrs);
  }

  const headerCells = headerRow
    ? findDirectElements(headerRow, new Set(["th", "td"])).map((c) =>
        extractHastPlainText(c).replace(/\s+/g, " ").trim()
      )
    : [];

  const bodyMatrix = bodyRows.map((tr) =>
    findDirectElements(tr, new Set(["th", "td"])).map((c) =>
      extractHastPlainText(c).replace(/\s+/g, " ").trim()
    )
  );

  const colCount = Math.max(
    headerCells.length,
    ...bodyMatrix.map((row) => row.length),
    0
  );

  const hasEmptyHeader =
    headerCells.length > 0 && headerCells.every((text) => text.length === 0);

  if (colCount === 0) {
    return { colWidths: [], totalMinWidth: 0, hasEmptyHeader };
  }

  const colWidths: number[] = [];

  for (let c = 0; c < colCount; c++) {
    const headerText = headerCells[c] ?? "";
    const headerLen = headerText.length;
    const bodyTexts = bodyMatrix.map((row) => row[c] ?? "");
    const bodyLens = bodyTexts.map((t) => t.length);
    const maxBodyLen = bodyLens.length > 0 ? Math.max(...bodyLens) : 0;
    const p75BodyLen = percentile75(bodyLens);

    let maxWord = longestTokenLength(headerText);
    for (const t of bodyTexts) {
      const len = longestTokenLength(t);
      if (len > maxWord) maxWord = len;
    }

    // Approximate comfortable non-breaking word floor at 14px IBM Plex Sans (~7.5px/char + 28px padding)
    const wordFloor = Math.min(
      184,
      Math.max(68, Math.ceil((maxWord * 7.5 + 28) / 4) * 4)
    );

    let tierWidth = 76;
    if (p75BodyLen >= 160 || maxBodyLen >= 360) {
      tierWidth = 280;
    } else if (p75BodyLen >= 100 || maxBodyLen >= 180) {
      tierWidth = 240;
    } else if (p75BodyLen >= 55 || maxBodyLen >= 110) {
      tierWidth = 200;
    } else if (p75BodyLen >= 28 || maxBodyLen >= 52) {
      tierWidth = 148;
    } else if (maxBodyLen >= 14 || headerLen >= 14) {
      tierWidth = 112;
    }

    colWidths.push(Math.max(wordFloor, tierWidth));
  }

  const totalMinWidth = colWidths.reduce((sum, w) => sum + w, 0);
  return { colWidths, totalMinWidth, hasEmptyHeader };
}
