/**
 * Remark plugin that cleans leaked inline LaTeX commands (e.g. `\mathrm{Mg^{2+}}`,
 * `\mathbb{R}^{d \times 2}`, `\beta`, `\bar{F}`, `\times 10^{12}`) inside ordinary
 * Markdown text nodes into crisp Unicode typography and semantic `<sup>`/`<sub>`
 * elements — never touching `code` or `inlineCode` nodes and never requiring raw HTML.
 */

interface MdastNode {
  type: string;
  value?: string;
  children?: MdastNode[];
  data?: {
    hName?: string;
    hProperties?: Record<string, unknown>;
  };
}

const SYMBOL_MAP: Record<string, string> = {
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ε",
  varepsilon: "ε",
  zeta: "ζ",
  eta: "η",
  theta: "θ",
  vartheta: "ϑ",
  iota: "ι",
  kappa: "κ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  pi: "π",
  rho: "ρ",
  sigma: "σ",
  tau: "τ",
  upsilon: "υ",
  phi: "φ",
  varphi: "φ",
  chi: "χ",
  psi: "ψ",
  omega: "ω",
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Xi: "Ξ",
  Pi: "Π",
  Sigma: "Σ",
  Upsilon: "Υ",
  Phi: "Φ",
  Psi: "Ψ",
  Omega: "Ω",
  times: "×",
  cdot: "·",
  pm: "±",
  mp: "∓",
  approx: "≈",
  neq: "≠",
  ne: "≠",
  leq: "≤",
  le: "≤",
  geq: "≥",
  ge: "≥",
  ll: "≪",
  gg: "≫",
  sim: "∼",
  simeq: "≃",
  equiv: "≡",
  propto: "∝",
  infty: "∞",
  to: "→",
  rightarrow: "→",
  leftarrow: "←",
  leftrightarrow: "↔",
  Rightarrow: "⇒",
  Leftarrow: "⇐",
  Leftrightarrow: "⇔",
  mapsto: "↦",
  sum: "∑",
  prod: "∏",
  int: "∫",
  partial: "∂",
  nabla: "∇",
  in: "∈",
  notin: "∉",
  subset: "⊂",
  subseteq: "⊆",
  supset: "⊃",
  supseteq: "⊇",
  cup: "∪",
  cap: "∩",
  forall: "∀",
  exists: "∃",
  emptyset: "∅",
  ell: "ℓ",
  dots: "…",
  ldots: "…",
  cdots: "⋯",
  circ: "∘",
  star: "⋆",
  dagger: "†",
  mid: "|",
  Vert: "‖",
  vert: "|",
};

const BLACKBOARD_MAP: Record<string, string> = {
  R: "ℝ",
  N: "ℕ",
  Z: "ℤ",
  Q: "ℚ",
  C: "ℂ",
  E: "𝔼",
  P: "ℙ",
  H: "ℍ",
};

const CALLIGRAPHIC_MAP: Record<string, string> = {
  A: "𝒜",
  B: "ℬ",
  C: "𝒞",
  D: "𝒟",
  E: "ℰ",
  F: "ℱ",
  G: "𝒢",
  H: "ℋ",
  I: "ℐ",
  L: "ℒ",
  M: "ℳ",
  N: "𝒩",
  O: "𝒪",
  P: "𝒫",
  R: "ℛ",
  S: "𝒮",
  X: "𝒳",
  Y: "𝒴",
};

const ACCENT_MAP: Record<string, string> = {
  bar: "\u0304",
  overline: "\u0304",
  hat: "\u0302",
  widehat: "\u0302",
  tilde: "\u0303",
  widetilde: "\u0303",
  vec: "\u20d7",
  dot: "\u0307",
};

const TEXT_WRAPPER_COMMANDS = new Set([
  "mathrm",
  "text",
  "textsf",
  "textrm",
  "texttt",
  "textbf",
  "textit",
  "mathbf",
  "mathit",
  "mathsf",
  "mathtt",
  "operatorname",
  "rm",
]);

const KNOWN_LATEX_HINT_RE =
  /\\(?:mathrm|text(?:sf|rm|tt|bf|it)?|math(?:bf|it|sf|tt|bb|cal)|operatorname|frac|sqrt|bar|overline|hat|widehat|tilde|widetilde|vec|dot|alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Upsilon|Phi|Psi|Omega|times|cdot|pm|mp|approx|neq?|leq?|geq?|ll|gg|sim|simeq|equiv|propto|infty|to|rightarrow|leftarrow|leftrightarrow|Rightarrow|Leftarrow|Leftrightarrow|mapsto|sum|prod|int|partial|nabla|in|notin|subseteq?|supseteq?|cup|cap|forall|exists|emptyset|ell|dots|ldots|cdots|circ|star|dagger|left|right)\b/;

function readBracedGroup(
  src: string,
  startIdx: number
): { content: string; endIdx: number } | null {
  let i = startIdx;
  while (i < src.length && src[i] === " ") i++;
  if (src[i] !== "{") return null;
  let depth = 0;
  let out = "";
  for (; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{") {
      if (depth > 0) out += ch;
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return { content: out, endIdx: i + 1 };
      }
      out += ch;
    } else {
      out += ch;
    }
  }
  return null;
}

function readSingleTokenOrGroup(
  src: string,
  startIdx: number
): { content: string; endIdx: number } | null {
  const braced = readBracedGroup(src, startIdx);
  if (braced) return braced;
  let i = startIdx;
  while (i < src.length && src[i] === " ") i++;
  if (i >= src.length) return null;
  if (src[i] === "\\") {
    const m = src.slice(i).match(/^\\[A-Za-z]+/);
    if (m) return { content: m[0], endIdx: i + m[0].length };
  }
  if (/[A-Za-z0-9+\-]/.test(src[i])) {
    return { content: src[i], endIdx: i + 1 };
  }
  return null;
}

function convertLatexToPlainText(input: string): string {
  const nodes = parseInlineLatexNodes(input);
  return nodes
    .map((n) => {
      if (n.type === "text") return n.value ?? "";
      return (n.children ?? []).map((c) => c.value ?? "").join("");
    })
    .join("");
}

function pushText(out: MdastNode[], value: string): void {
  if (!value) return;
  const last = out[out.length - 1];
  if (last && last.type === "text") {
    last.value = (last.value ?? "") + value;
  } else {
    out.push({ type: "text", value });
  }
}

export function parseInlineLatexNodes(
  input: string,
  initialInMathContext = false
): MdastNode[] {
  const out: MdastNode[] = [];
  let i = 0;
  let inMathContext = initialInMathContext;

  while (i < input.length) {
    // Handle `^{...}` / `_{...}` / `^x` / `_x` when directly inside or following a LaTeX math construct
    if ((input[i] === "^" || input[i] === "_") && inMathContext) {
      const tag = input[i] === "^" ? "sup" : "sub";
      const arg = readSingleTokenOrGroup(input, i + 1);
      if (arg) {
        const innerNodes = parseInlineLatexNodes(arg.content, true);
        if (innerNodes.length > 0) {
          out.push({
            type: tag === "sup" ? "inlineMathSup" : "inlineMathSub",
            data: { hName: tag },
            children: innerNodes,
          });
          i = arg.endIdx;
          continue;
        }
      }
    }

    if (input[i] === "\\") {
      // Escaped spacing commands (`\,`, `\;`, `\ `, `\!`)
      if (i + 1 < input.length && /[,;:! ]/.test(input[i + 1])) {
        pushText(out, input[i + 1] === "!" ? "" : " ");
        i += 2;
        continue;
      }

      const cmdMatch = input.slice(i).match(/^\\([A-Za-z]+)/);
      if (cmdMatch) {
        const cmd = cmdMatch[1];
        const afterCmd = i + cmdMatch[0].length;

        if (cmd === "left" || cmd === "right") {
          inMathContext = true;
          i = afterCmd;
          continue;
        }

        if (TEXT_WRAPPER_COMMANDS.has(cmd)) {
          const group = readBracedGroup(input, afterCmd);
          if (group) {
            inMathContext = true;
            const inner = parseInlineLatexNodes(group.content, true);
            for (const node of inner) {
              if (node.type === "text") pushText(out, node.value ?? "");
              else out.push(node);
            }
            i = group.endIdx;
            continue;
          }
        }

        if (cmd === "mathbb" || cmd === "mathcal") {
          const arg = readSingleTokenOrGroup(input, afterCmd);
          if (arg) {
            inMathContext = true;
            const table = cmd === "mathbb" ? BLACKBOARD_MAP : CALLIGRAPHIC_MAP;
            const trimmed = arg.content.trim();
            pushText(out, table[trimmed] ?? trimmed);
            i = arg.endIdx;
            continue;
          }
        }

        if (ACCENT_MAP[cmd]) {
          const arg = readSingleTokenOrGroup(input, afterCmd);
          if (arg) {
            inMathContext = true;
            const base = convertLatexToPlainText(arg.content).trim();
            const combining = ACCENT_MAP[cmd];
            pushText(
              out,
              base.length === 1 ? `${base}${combining}` : `${base}`
            );
            i = arg.endIdx;
            continue;
          }
        }

        if (cmd === "sqrt") {
          const arg = readSingleTokenOrGroup(input, afterCmd);
          if (arg) {
            inMathContext = true;
            const inner = convertLatexToPlainText(arg.content).trim();
            pushText(out, inner.length <= 2 ? `√${inner}` : `√(${inner})`);
            i = arg.endIdx;
            continue;
          }
        }

        if (cmd === "frac") {
          const num = readBracedGroup(input, afterCmd);
          const den = num ? readBracedGroup(input, num.endIdx) : null;
          if (num && den) {
            inMathContext = true;
            const a = convertLatexToPlainText(num.content).trim();
            const b = convertLatexToPlainText(den.content).trim();
            pushText(out, `${a}/${b}`);
            i = den.endIdx;
            continue;
          }
        }

        if (SYMBOL_MAP[cmd]) {
          inMathContext = true;
          pushText(out, SYMBOL_MAP[cmd]);
          // Consume a single separating space only if immediately followed by a superscript/subscript
          i = afterCmd;
          continue;
        }
      }
    }

    const ch = input[i];
    if (ch === " " || ch === "," || ch === ";" || ch === "." || ch === ")") {
      // Allow short numeric base like `\times10^{12}` to stay in math context,
      // while resetting after prose punctuation/whitespace.
      if (ch !== ")") {
        inMathContext = false;
      }
    } else if (/[0-9A-Za-z]/.test(ch)) {
      // Keep math context alive across immediately attached digits/identifiers (e.g. \times10^{12}, \mathrm{Mg}^{2+})
    } else if (ch !== "(" && ch !== "+" && ch !== "-") {
      inMathContext = false;
    }

    pushText(out, ch);
    i++;
  }

  return out;
}

export function cleanInlineLatexToPlainText(input: string): string {
  if (!input || !KNOWN_LATEX_HINT_RE.test(input)) {
    return input;
  }
  return convertLatexToPlainText(input);
}

function transformNode(node: MdastNode): void {
  if (
    !node.children ||
    node.type === "code" ||
    node.type === "inlineCode" ||
    node.type === "html"
  ) {
    return;
  }

  const nextChildren: MdastNode[] = [];
  let changed = false;

  for (const child of node.children) {
    if (
      child.type === "text" &&
      typeof child.value === "string" &&
      child.value.includes("\\") &&
      KNOWN_LATEX_HINT_RE.test(child.value)
    ) {
      const parsed = parseInlineLatexNodes(child.value);
      nextChildren.push(...parsed);
      changed = true;
    } else {
      transformNode(child);
      nextChildren.push(child);
    }
  }

  if (changed) {
    node.children = nextChildren;
  }
}

export function remarkInlineMath() {
  return (tree: MdastNode) => {
    transformNode(tree);
  };
}
