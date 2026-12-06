interface MdastNode {
  type: string;
  value?: string;
  children?: MdastNode[];
  data?: {
    hName?: string;
  };
}

const SINGLE_TAG_RE = /^<(sup|sub)>([^<]+)<\/\1>$/i;
const SHORTHAND_RE =
  /(?<!\[)\^([^\s^](?:[^^\n]{0,30}[^\s^])?)\^|(?<!~)~([^\s~](?:[^~\n]{0,30}[^\s~])?)~(?!~)/g;

function makeSubSupNode(tag: "sup" | "sub", children: MdastNode[]): MdastNode {
  return {
    type: tag === "sup" ? "superscript" : "subscript",
    data: { hName: tag },
    children,
  };
}

function splitTextShorthand(value: string): MdastNode[] {
  SHORTHAND_RE.lastIndex = 0;
  const result: MdastNode[] = [];
  let lastIndex = 0;
  let match = SHORTHAND_RE.exec(value);

  while (match !== null) {
    if (match.index > lastIndex) {
      result.push({ type: "text", value: value.slice(lastIndex, match.index) });
    }

    if (match[1] !== undefined) {
      result.push(makeSubSupNode("sup", [{ type: "text", value: match[1] }]));
    } else if (match[2] !== undefined) {
      result.push(makeSubSupNode("sub", [{ type: "text", value: match[2] }]));
    }

    lastIndex = match.index + match[0].length;
    match = SHORTHAND_RE.exec(value);
  }

  if (result.length === 0) {
    return [{ type: "text", value }];
  }

  if (lastIndex < value.length) {
    result.push({ type: "text", value: value.slice(lastIndex) });
  }

  return result;
}

function transformChildren(children: MdastNode[]): MdastNode[] {
  // First pass: recursively transform nested children (skipping code blocks & inline code)
  const preTransformed: MdastNode[] = [];
  for (const child of children) {
    if (child.type === "code" || child.type === "inlineCode") {
      preTransformed.push(child);
      continue;
    }

    if (child.type === "text" && typeof child.value === "string") {
      preTransformed.push(...splitTextShorthand(child.value));
      continue;
    }

    if (child.type === "html" && typeof child.value === "string") {
      const single = child.value.trim().match(SINGLE_TAG_RE);
      if (single) {
        const tag = single[1].toLowerCase() as "sup" | "sub";
        preTransformed.push(makeSubSupNode(tag, [{ type: "text", value: single[2] }]));
        continue;
      }
    }

    if (Array.isArray(child.children)) {
      child.children = transformChildren(child.children);
    }
    preTransformed.push(child);
  }

  // Second pass: pair sibling <sup>...</sup> and <sub>...</sub> html tokens
  const output: MdastNode[] = [];
  let i = 0;
  while (i < preTransformed.length) {
    const node = preTransformed[i];
    if (node.type === "html" && typeof node.value === "string") {
      const trimmed = node.value.trim().toLowerCase();
      if (trimmed === "<sup>" || trimmed === "<sub>") {
        const tag: "sup" | "sub" = trimmed === "<sup>" ? "sup" : "sub";
        const closeTag = `</${tag}>`;
        const closeIndex = preTransformed.findIndex(
          (candidate, idx) =>
            idx > i &&
            candidate.type === "html" &&
            typeof candidate.value === "string" &&
            candidate.value.trim().toLowerCase() === closeTag
        );

        if (closeIndex !== -1) {
          const inner = preTransformed.slice(i + 1, closeIndex);
          if (inner.length > 0) {
            output.push(makeSubSupNode(tag, inner));
          }
          i = closeIndex + 1;
          continue;
        }
      }
    }

    output.push(node);
    i++;
  }

  return output;
}

export function remarkSubSup() {
  return (tree: MdastNode) => {
    if (Array.isArray(tree.children)) {
      tree.children = transformChildren(tree.children);
    }
  };
}
