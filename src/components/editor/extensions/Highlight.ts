import Highlight from "@tiptap/extension-highlight";
import type { JSONContent, MarkdownToken } from "@tiptap/core";
import { normalizeOptionalMarkColor } from "../../../lib/markColors";

interface MarkdownParseHelpers {
  parseInline: (tokens: MarkdownToken[]) => JSONContent[];
  applyMark: (
    markType: string,
    content: JSONContent[],
    attrs?: Record<string, unknown>,
  ) => JSONContent;
}

interface ClosableToken extends MarkdownToken {
  text: string;
  tokens?: MarkdownToken[];
  attrs?: { color?: string };
}

// Coloured highlights serialize as `<mark data-highlight-color="#hex">text</mark>`;
// plain highlights stay portable markdown (`==text==`).
const COLORED_TOKEN =
  /^<mark\s+data-highlight-color="([^"]*)"\s*>([\s\S]*?)<\/mark>/i;
const DELIMITED_TOKEN = /^(==)(?!\s)([^=]*[^=\s])(==)/;

/**
 * Highlight mark with an optional colour (the toolbar/bubble palette).
 *
 * Kept as markdown-native `==text==` when no colour is chosen, so notes remain
 * readable/portable; choosing a palette colour stores a standard `<mark>` with
 * a data attribute and renders through a CSS variable.
 */
export const ColoredHighlight = Highlight.extend({
  // Inline-HTML marks must sort before markdown-native marks so they serialize
  // inside them: `**<mark …>text</mark>**` parses back cleanly.
  priority: 1100,

  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element) =>
          normalizeOptionalMarkColor(
            element.getAttribute("data-highlight-color"),
          ),
        renderHTML: (attributes) => {
          const color = normalizeOptionalMarkColor(attributes.color);
          if (!color) return {};
          return {
            "data-highlight-color": color,
            style: `--highlight-color:${color}`,
          };
        },
      },
    };
  },

  parseHTML() {
    return [
      { tag: "mark[data-highlight-color]" },
      // Plain <mark> from pasted HTML; comment annotations own the other marks.
      { tag: "mark:not([data-comment-id])" },
    ];
  },

  renderMarkdown(node: JSONContent, helpers: { renderChildren: (child: JSONContent) => string }) {
    const color = normalizeOptionalMarkColor(node.attrs?.color);
    const content = helpers.renderChildren(node);
    return color
      ? `<mark data-highlight-color="${color}">${content}</mark>`
      : `==${content}==`;
  },

  parseMarkdown(rawToken: MarkdownToken, helpers: MarkdownParseHelpers) {
    const token = rawToken as ClosableToken;
    const color = normalizeOptionalMarkColor(token.attrs?.color);
    return helpers.applyMark(
      "highlight",
      helpers.parseInline(token.tokens ?? []),
      color ? { color } : undefined,
    );
  },

  // The base extension owns the `==` tokenizer; override it so the same pass
  // also recognises the coloured <mark> form.
  markdownTokenizer: {
    name: "highlight",
    level: "inline" as const,
    start(src: string) {
      const indices = [
        src.indexOf("=="),
        src.search(/<mark\s+data-highlight-color=/i),
      ].filter((index) => index >= 0);
      return indices.length > 0 ? Math.min(...indices) : -1;
    },
    tokenize(
      src: string,
      _tokens: MarkdownToken[],
      lexer: { inlineTokens: (text: string) => MarkdownToken[] },
    ) {
      const colored = COLORED_TOKEN.exec(src);
      if (colored) {
        const [, color, text] = colored;
        return {
          type: "highlight",
          raw: colored[0],
          text,
          tokens: lexer.inlineTokens(text),
          attrs: { color },
        };
      }

      const delimited = DELIMITED_TOKEN.exec(src);
      if (!delimited) return undefined;
      const innerContent = delimited[2].trim();
      return {
        type: "highlight",
        raw: delimited[0],
        text: innerContent,
        tokens: lexer.inlineTokens(innerContent),
      };
    },
  },
});
