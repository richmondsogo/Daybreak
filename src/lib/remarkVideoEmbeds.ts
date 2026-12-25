import {
  parseBareVideoLink,
  parseVideoMarkdownLink,
  type ParsedVideoEmbed,
} from "./videoEmbeds";

interface MdastNode {
  type: string;
  value?: string;
  url?: string;
  title?: string | null;
  children?: MdastNode[];
  data?: {
    hName?: string;
    hProperties?: Record<string, string | undefined>;
  };
}

function extractPlainText(nodes: MdastNode[] | undefined): string {
  if (!Array.isArray(nodes)) return "";
  let out = "";
  for (const node of nodes) {
    if (typeof node.value === "string") {
      out += node.value;
    } else if (Array.isArray(node.children)) {
      out += extractPlainText(node.children);
    }
  }
  return out;
}

function isWhitespaceText(node: MdastNode): boolean {
  return node.type === "text" && typeof node.value === "string" && !node.value.trim();
}

function tryParagraphToVideoEmbed(paragraph: MdastNode): ParsedVideoEmbed | null {
  if (paragraph.type !== "paragraph" || !Array.isArray(paragraph.children)) {
    return null;
  }

  const meaningful = paragraph.children.filter((child) => !isWhitespaceText(child));
  if (meaningful.length !== 1) {
    return null;
  }

  const only = meaningful[0];
  if (only.type !== "link" || typeof only.url !== "string") {
    return null;
  }

  const linkText = extractPlainText(only.children).trim();

  const explicit = parseVideoMarkdownLink(only.url, only.title, linkText);
  if (explicit) {
    return explicit;
  }

  return parseBareVideoLink(only.url, linkText);
}

function makeVideoEmbedNode(embed: ParsedVideoEmbed): MdastNode {
  const hProperties: Record<string, string | undefined> = {
    "data-provider": embed.provider,
    "data-canonical-url": embed.canonicalUrl,
    "data-embed-url": embed.embedUrl,
    "data-aspect": embed.aspect,
  };
  if (embed.title) {
    hProperties["data-title"] = embed.title;
  }
  if (embed.posterUrl) {
    hProperties["data-poster-url"] = embed.posterUrl;
  }
  if (embed.aspectRatio) {
    hProperties["data-aspect-ratio"] = embed.aspectRatio;
  }
  if (embed.loop) {
    hProperties["data-loop"] = "1";
  }
  if (embed.fps) {
    hProperties["data-fps"] = String(embed.fps);
  }

  return {
    type: "videoEmbed",
    data: {
      hName: "daybreak-video",
      hProperties,
    },
  };
}

function transformChildren(children: MdastNode[]): MdastNode[] {
  const output: MdastNode[] = [];

  for (const child of children) {
    if (child.type === "code" || child.type === "inlineCode") {
      output.push(child);
      continue;
    }

    if (child.type === "paragraph") {
      const embed = tryParagraphToVideoEmbed(child);
      if (embed) {
        output.push(makeVideoEmbedNode(embed));
        continue;
      }
    }

    if (Array.isArray(child.children)) {
      child.children = transformChildren(child.children);
    }

    output.push(child);
  }

  return output;
}

/**
 * Remark plugin that promotes Daybreak video embed links (and standalone bare
 * video URL paragraphs) into block-level `daybreak-video` nodes with zero raw HTML.
 */
export function remarkVideoEmbeds() {
  return (tree: MdastNode) => {
    if (Array.isArray(tree.children)) {
      tree.children = transformChildren(tree.children);
    }
  };
}
