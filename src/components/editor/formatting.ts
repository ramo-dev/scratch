import Underline from "@tiptap/extension-underline";
import { TextStyle } from "@tiptap/extension-text-style";
import Superscript from "@tiptap/extension-superscript";
import Subscript from "@tiptap/extension-subscript";
import type { JSONContent, MarkdownToken } from "@tiptap/core";
import type { Editor as TiptapEditor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";

// Markdown serializers for marks without an official spec.
//
// The markdown serializer nests marks in schema order (last mark in the set
// wraps the others), so the inline-HTML marks are given a high extension
// priority: they then sort before the markdown-native marks (bold, italic,
// strike, link, highlight) and end up *inside* them — `**<u>text</u>**` parses
// back cleanly, whereas `<u>**text**</u>` would not. TextStyle has to sort
// before Link (priority 1000) so links wrap colour spans: `[<span>…</span>](url)`.
export const UnderlineMarkdown = Underline.extend({ priority: 1100 });

const SAFE_CSS_COLOR =
  /^(?:#[0-9a-f]{3,8}|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(?:,\s*[\d.]+)?\)|[a-z]+)$/i;

/** Keep stored markdown canonical: `rgb(r, g, b)` -> `#rrggbb` when opaque. */
function normalizeMarkdownColor(color: string): string | null {
  const trimmed = color.trim();
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(
    trimmed,
  );
  if (rgb) {
    const alpha = rgb[4];
    if (alpha !== undefined && Number(alpha) < 1) {
      return SAFE_CSS_COLOR.test(trimmed) ? trimmed : null;
    }
    const toHex = (value: string) =>
      Math.min(255, Number(value)).toString(16).padStart(2, "0");
    return `#${toHex(rgb[1])}${toHex(rgb[2])}${toHex(rgb[3])}`;
  }
  return SAFE_CSS_COLOR.test(trimmed) ? trimmed : null;
}

interface MarkdownParseHelpers {
  parseInline: (tokens: MarkdownToken[]) => JSONContent[];
  applyMark: (
    markType: string,
    content: JSONContent[],
    attrs?: Record<string, unknown>,
  ) => JSONContent;
}

interface MarkdownTokenizerHelpers {
  inlineTokens: (text: string) => MarkdownToken[];
}

interface HtmlMarkToken extends MarkdownToken {
  text: string;
  tokens?: MarkdownToken[];
  attrs?: { color?: string; fontSize?: string };
}

/**
 * Inline-HTML marks are parsed from raw tags, so without a tokenizer their inner
 * text stays literal (`<span>==x==</span>` would show the `==`). These tokenizers
 * re-run inline parsing on the element's content, mirroring the underline one.
 */
function htmlInlineMarkTokenizer(name: string, tagName: string) {
  const openTag = `<${tagName}>`;
  const closeTag = `</${tagName}>`;
  return {
    name,
    level: "inline" as const,
    start(src: string) {
      return src.toLowerCase().indexOf(openTag);
    },
    tokenize(
      src: string,
      _tokens: MarkdownToken[],
      lexer: MarkdownTokenizerHelpers,
    ) {
      if (!src.toLowerCase().startsWith(openTag)) return undefined;
      const closeIndex = src.toLowerCase().indexOf(closeTag, openTag.length);
      if (closeIndex < 0) return undefined;
      const text = src.slice(openTag.length, closeIndex);
      if (!text) return undefined;
      return {
        type: name,
        raw: src.slice(0, closeIndex + closeTag.length),
        text,
        tokens: lexer.inlineTokens(text),
      };
    },
  };
}

const FONT_SIZE_VALUE =
  /^(\d+(?:\.\d+)?)(em|rem|%|px|pt)$/i;

/** Keep stored sizes canonical and sane: relative units, 6-96px equivalent. */
function normalizeMarkdownFontSize(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = FONT_SIZE_VALUE.exec(value.trim());
  if (!match) return null;
  const number = Number(match[1]);
  const unit = match[2].toLowerCase();
  const px = unit === "em" || unit === "rem"
    ? number * 16
    : unit === "%"
      ? number * 0.16
      : unit === "pt"
        ? (number * 96) / 72
        : number;
  if (!Number.isFinite(px) || px < 6 || px > 96) return null;
  return `${Number(number.toFixed(2))}${unit}`;
}

export const TextStyleMarkdown = TextStyle.extend({
  priority: 1001,

  renderMarkdown(node, helpers) {
    const rawColor =
      typeof node.attrs?.color === "string" ? node.attrs.color : "";
    const color = rawColor ? normalizeMarkdownColor(rawColor) : null;
    const fontSize = normalizeMarkdownFontSize(node.attrs?.fontSize);
    const content = helpers.renderChildren(node);
    if (!color && !fontSize) return content;
    const styles: string[] = [];
    if (color) styles.push(`color:${color}`);
    if (fontSize) styles.push(`font-size:${fontSize}`);
    return `<span style="${styles.join(";")}">${content}</span>`;
  },

  markdownTokenizer: {
    name: "textStyle",
    level: "inline" as const,
    start(src: string) {
      return src.toLowerCase().indexOf("<span");
    },
    tokenize(
      src: string,
      _tokens: MarkdownToken[],
      lexer: MarkdownTokenizerHelpers,
    ) {
      const open = /^<span\s+style="([^"]*)"\s*>/i.exec(src);
      if (!open) return undefined;
      const colorMatch = /(?:^|;)\s*color:\s*([^;"]+)/i.exec(open[1]);
      const sizeMatch = /(?:^|;)\s*font-size:\s*([^;"]+)/i.exec(open[1]);
      const closeIndex = src.toLowerCase().indexOf("</span>", open[0].length);
      if (closeIndex < 0) return undefined;
      const text = src.slice(open[0].length, closeIndex);
      if (!text) return undefined;
      const color = colorMatch
        ? normalizeMarkdownColor(colorMatch[1].trim())
        : null;
      const fontSize = sizeMatch
        ? normalizeMarkdownFontSize(sizeMatch[1].trim())
        : null;
      if (!color && !fontSize) return undefined;
      const attrs: Record<string, string> = {};
      if (color) attrs.color = color;
      if (fontSize) attrs.fontSize = fontSize;
      return {
        type: "textStyle",
        raw: src.slice(0, closeIndex + "</span>".length),
        text,
        tokens: lexer.inlineTokens(text),
        attrs,
      };
    },
  },

  parseMarkdown(rawToken: MarkdownToken, helpers: MarkdownParseHelpers) {
    const token = rawToken as HtmlMarkToken;
    const attrs: Record<string, string> = {};
    if (token.attrs?.color) attrs.color = token.attrs.color;
    if (token.attrs?.fontSize) attrs.fontSize = token.attrs.fontSize;
    return helpers.applyMark(
      "textStyle",
      helpers.parseInline(token.tokens ?? []),
      Object.keys(attrs).length > 0 ? attrs : undefined,
    );
  },
});

export const SuperscriptMarkdown = Superscript.extend({
  priority: 1100,
  renderMarkdown: (node, helpers) =>
    `<sup>${helpers.renderChildren(node)}</sup>`,
  markdownTokenizer: htmlInlineMarkTokenizer("superscript", "sup"),
  parseMarkdown(rawToken: MarkdownToken, helpers: MarkdownParseHelpers) {
    const token = rawToken as HtmlMarkToken;
    return helpers.applyMark(
      "superscript",
      helpers.parseInline(token.tokens ?? []),
    );
  },
});

export const SubscriptMarkdown = Subscript.extend({
  priority: 1100,
  renderMarkdown: (node, helpers) =>
    `<sub>${helpers.renderChildren(node)}</sub>`,
  markdownTokenizer: htmlInlineMarkTokenizer("subscript", "sub"),
  parseMarkdown(rawToken: MarkdownToken, helpers: MarkdownParseHelpers) {
    const token = rawToken as HtmlMarkToken;
    return helpers.applyMark(
      "subscript",
      helpers.parseInline(token.tokens ?? []),
    );
  },
});

// Toolbar text-colour presets (the palette also offers a reset to the default).
export const TEXT_COLORS: Array<{ name: string; value: string }> = [
  { name: "Gray", value: "#78716c" },
  { name: "Red", value: "#dc2626" },
  { name: "Orange", value: "#ea580c" },
  { name: "Amber", value: "#ca8a04" },
  { name: "Green", value: "#16a34a" },
  { name: "Teal", value: "#0d9488" },
  { name: "Blue", value: "#2563eb" },
  { name: "Violet", value: "#7c3aed" },
];

// Unwrap the callout containing the cursor, keeping its content. `toggleWrap`
// cannot lift content out of an isolating callout, so replace the node with its
// own block content instead.
export function unwrapCallout(editor: TiptapEditor): void {
  editor
    .chain()
    .focus()
    .command(({ tr, state }) => {
      const { $from } = state.selection;
      let depth = -1;
      for (let d = $from.depth; d > 0; d -= 1) {
        if ($from.node(d).type.name === "callout") {
          depth = d;
          break;
        }
      }
      if (depth < 0) return false;
      const pos = $from.before(depth);
      const callout = $from.node(depth);
      tr.replaceWith(pos, pos + callout.nodeSize, callout.content);
      tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1)));
      tr.scrollIntoView();
      return true;
    })
    .run();
}

// Font-size steps (em, relative to the editor's base size). The default 1em is
// omitted from the markdown span so plain text stays clean.
export const FONT_SIZE_STEPS = [0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6, 1.8, 2, 2.25, 2.5];

export function fontSizeToEm(value: unknown): number {
  if (typeof value !== "string") return 1;
  const match = /^(\d+(?:\.\d+)?)\s*(em|rem|%|px|pt)?$/i.exec(value.trim());
  if (!match) return 1;
  const amount = Number(match[1]);
  const unit = (match[2] ?? "em").toLowerCase();
  const em =
    unit === "em" || unit === "rem"
      ? amount
      : unit === "%"
        ? amount / 100
        : unit === "px"
          ? amount / 16
          : (amount * 96) / 72 / 16;
  return Number.isFinite(em) && em > 0 ? em : 1;
}

/** Next step in the requested direction; null = reset to default, undefined = no-op. */
export function nextFontSize(currentEm: number, direction: 1 | -1): string | null | undefined {
  const epsilon = 0.001;
  if (direction > 0) {
    const next = FONT_SIZE_STEPS.find((step) => step > currentEm + epsilon);
    if (next === undefined) return undefined;
    return Math.abs(next - 1) < epsilon ? null : `${next}em`;
  }
  const smaller = [...FONT_SIZE_STEPS]
    .reverse()
    .find((step) => step < currentEm - epsilon);
  if (smaller === undefined) return undefined;
  return Math.abs(smaller - 1) < epsilon ? null : `${smaller}em`;
}

/**
 * Merge textStyle attributes (colour / font-size) across a selection without
 * dropping the other attribute on each run, and keep stored marks in sync for a
 * collapsed caret so the next typed text inherits the size.
 */
export function mergeTextStyleAttrs(
  editor: TiptapEditor,
  patch: Record<string, string | null>,
): void {
  editor
    .chain()
    .focus()
    .command(({ tr, state }) => {
      const markType = state.schema.marks.textStyle;
      if (!markType) return false;
      const clean = (attrs: Record<string, unknown>) =>
        Object.fromEntries(
          Object.entries(attrs).filter(
            ([, value]) => value !== null && value !== undefined && value !== "",
          ),
        );
      const { from, to, empty } = state.selection;

      if (empty) {
        const current = editor.getAttributes("textStyle") as Record<string, unknown>;
        const attrs = clean({ ...current, ...patch });
        const others = (state.storedMarks ?? []).filter((mark) => mark.type !== markType);
        tr.setStoredMarks(
          Object.keys(attrs).length > 0
            ? [...others, markType.create(attrs)]
            : others.length > 0
              ? others
              : null,
        );
        return true;
      }

      const runs: Array<{
        from: number;
        to: number;
        attrs: Record<string, unknown>;
      }> = [];
      tr.doc.nodesBetween(from, to, (node, pos) => {
        if (!node.isText) return;
        const start = Math.max(pos, from);
        const end = Math.min(pos + node.nodeSize, to);
        if (start >= end) return;
        const existing = node.marks.find((mark) => mark.type === markType);
        runs.push({
          from: start,
          to: end,
          attrs: clean({ ...(existing?.attrs ?? {}), ...patch }),
        });
      });
      tr.removeMark(from, to, markType);
      for (const run of runs) {
        if (Object.keys(run.attrs).length > 0) {
          tr.addMark(run.from, run.to, markType.create(run.attrs));
        }
      }
      return true;
    })
    .run();
}

