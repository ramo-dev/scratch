import {
  Node,
  createAtomBlockMarkdownSpec,
  mergeAttributes,
} from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { CanvasEmbedView } from "../CanvasEmbedView";

export interface CanvasRefAttrs {
  id: string;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    canvas: {
      /** Insert a reference to a standalone canvas document. */
      insertCanvasRef: (attrs: CanvasRefAttrs) => ReturnType;
    };
  }
}

/**
 * Shared canvas reference. The canvas itself is a first-class document; the
 * note only stores its id, so editing the canvas updates every note that
 * embeds it.
 */
export const CanvasRef = Node.create({
  name: "canvas",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      id: { default: "" },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-canvas-ref]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-canvas-ref": "" }),
    ];
  },

  addCommands() {
    return {
      insertCanvasRef:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs }),
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(CanvasEmbedView);
  },

  ...createAtomBlockMarkdownSpec({
    nodeName: "canvas",
    requiredAttributes: ["id"],
    allowedAttributes: ["id"],
  }),
});
