import Paragraph from "@tiptap/extension-paragraph";
import type { JSONContent } from "@tiptap/core";

interface MarkdownHelpers {
  renderChildren: (node: JSONContent) => string;
}

/**
 * Paragraph with portable alignment serialisation.
 *
 * Plain markdown has no block alignment, so aligned paragraphs are written as
 * raw HTML (`<p style="text-align: center;">…</p>`) which TipTap parses back
 * through TextAlign's `parseHTML`. Unaligned paragraphs keep plain markdown.
 */
export const AlignedParagraph = Paragraph.extend({
  renderMarkdown(node: JSONContent, helpers: MarkdownHelpers) {
    // Empty paragraphs have no content array; handing the node itself back to
    // renderChildren recurses forever in the markdown manager.
    const content = node.content?.length ? helpers.renderChildren(node) : "";
    const align = node.attrs?.textAlign;
    if (typeof align === "string" && align !== "left") {
      return `<p style="text-align: ${align};">${content}</p>`;
    }
    return content;
  },
});
