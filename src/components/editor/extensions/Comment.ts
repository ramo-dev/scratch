import {
  Mark,
  mergeAttributes,
  type JSONContent,
  type MarkdownToken,
  type MarkdownLexerConfiguration,
} from "@tiptap/core";
import {
  DEFAULT_COMMENT_COLOR,
  normalizeCommentColor,
} from "../../../lib/commentColors";

export interface CommentMarkAttrs {
  id: string;
  body: string;
  color: string;
}

interface MarkdownRenderHelpers {
  renderChildren: (node: JSONContent) => string;
}

interface MarkdownParseHelpers {
  parseInline: (tokens: MarkdownToken[]) => JSONContent[];
  applyMark: (
    markType: string,
    content: JSONContent[],
    attrs?: Record<string, unknown>,
  ) => JSONContent;
}

interface CommentMarkdownToken extends MarkdownToken {
  text: string;
  tokens?: MarkdownToken[];
  attrs?: { id?: string; color?: string; body?: string };
}

// `<mark data-comment-id="…" data-comment-color="#f2c94c" data-comment="…">text</mark>`
// (the colour attribute is optional so older notes still parse).
const COMMENT_TOKEN =
  /^<mark\s+data-comment-id="([^"]*)"(?:\s+data-comment-color="([^"]*)")?\s+data-comment="([^"]*)"\s*>([\s\S]*?)<\/mark>/i;

/**
 * Google-Docs style comment annotation.
 *
 * The comment id, highlight colour and (URI-encoded) markdown body live on the
 * mark itself, so the whole annotation round-trips through plain markdown — no
 * side table, and exported notes keep their comments readable.
 */
export const Comment = Mark.create({
  name: "comment",
  inclusive: false,
  keepOnSplit: false,
  excludes: "comment",

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-comment-id"),
        renderHTML: (attributes) =>
          attributes.id ? { "data-comment-id": attributes.id } : {},
      },
      color: {
        default: DEFAULT_COMMENT_COLOR,
        parseHTML: (element) =>
          normalizeCommentColor(element.getAttribute("data-comment-color")),
        renderHTML: (attributes) => {
          const color = normalizeCommentColor(attributes.color);
          return {
            "data-comment-color": color,
            style: `--comment-color:${color}`,
          };
        },
      },
      body: {
        default: "",
        parseHTML: (element) => {
          const raw = element.getAttribute("data-comment");
          if (!raw) return "";
          try {
            return decodeURIComponent(raw);
          } catch {
            return raw;
          }
        },
        renderHTML: (attributes) =>
          attributes.body
            ? { "data-comment": encodeURIComponent(attributes.body) }
            : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: "mark[data-comment-id]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "mark",
      mergeAttributes(HTMLAttributes, { class: "scratch-comment" }),
      0,
    ];
  },

  renderMarkdown(node: JSONContent, helpers: MarkdownRenderHelpers) {
    const id = typeof node.attrs?.id === "string" ? node.attrs.id : "";
    const color = normalizeCommentColor(node.attrs?.color);
    const body = typeof node.attrs?.body === "string" ? node.attrs.body : "";
    const content = helpers.renderChildren(node);
    return `<mark data-comment-id="${id}" data-comment-color="${color}" data-comment="${encodeURIComponent(body)}">${content}</mark>`;
  },

  // Raw inline HTML is not reassembled from separate open/close tokens, so the
  // mark owns a tokenizer for its own serialized form.
  markdownTokenizer: {
    name: "comment",
    level: "inline" as const,
    start(src: string) {
      return src.search(/<mark\s+data-comment-id=/i);
    },
    tokenize(
      src: string,
      _tokens: MarkdownToken[],
      lexer: MarkdownLexerConfiguration,
    ) {
      const match = COMMENT_TOKEN.exec(src);
      if (!match) return undefined;
      const [, id, color, encoded, text] = match;
      return {
        type: "comment",
        raw: match[0],
        text,
        tokens: lexer.inlineTokens(text),
        attrs: { id, color, body: encoded },
      };
    },
  },

  parseMarkdown(rawToken: MarkdownToken, helpers: MarkdownParseHelpers) {
    const token = rawToken as CommentMarkdownToken;
    const id = token.attrs?.id ?? "";
    const color = normalizeCommentColor(token.attrs?.color);
    const encoded = token.attrs?.body ?? "";
    let body = encoded;
    try {
      body = decodeURIComponent(encoded);
    } catch {
      body = encoded;
    }
    return helpers.applyMark(
      "comment",
      helpers.parseInline(token.tokens ?? []),
      { id, color, body },
    );
  },
});
