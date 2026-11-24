import {
  Node,
  createBlockMarkdownSpec,
  isNodeActive,
  mergeAttributes,
  parseAttributes as parsePandocAttributes,
} from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import type { EditorState } from "@tiptap/pm/state";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { CalloutView } from "../CalloutView";

export type CalloutType = "info" | "tip" | "warning" | "danger";

export interface CalloutAttrs {
  type: CalloutType;
  title: string;
}

export const CALLOUT_TYPES: readonly CalloutType[] = [
  "info",
  "tip",
  "warning",
  "danger",
];

export const CALLOUT_LABELS: Record<CalloutType, string> = {
  info: "Note",
  tip: "Tip",
  warning: "Warning",
  danger: "Danger",
};

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    callout: {
      /** Wrap the selection in a callout, or toggle/retarget the current one. */
      toggleCallout: (type: CalloutType) => ReturnType;
    };
  }
}

function isCalloutType(value: unknown): value is CalloutType {
  return (
    value === "info" ||
    value === "tip" ||
    value === "warning" ||
    value === "danger"
  );
}

/** Locate the callout wrapping (or selected at) the current selection. */
function findActiveCallout(
  state: EditorState,
): { pos: number; node: PMNode } | null {
  const { selection } = state;
  if (
    selection instanceof NodeSelection &&
    selection.node.type.name === "callout"
  ) {
    return { pos: selection.from, node: selection.node };
  }
  const { $from } = selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name === "callout") {
      return { pos: $from.before(depth), node };
    }
  }
  return null;
}

function quoteAttribute(value: string): string {
  const quote = value.includes('"') && !value.includes("'") ? "'" : '"';
  return `${quote}${value}${quote}`;
}

function parseCalloutAttributes(attrString: string): Record<string, unknown> {
  const parsed = parsePandocAttributes(attrString);
  const attrs: Record<string, unknown> = {
    type: isCalloutType(parsed.type) ? parsed.type : "info",
  };
  if (typeof parsed.title === "string" && parsed.title.trim()) {
    attrs.title = parsed.title.trim();
  }
  return attrs;
}

function serializeCalloutAttributes(attrs: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof attrs.type === "string" && attrs.type !== "info") {
    parts.push(`type=${quoteAttribute(attrs.type)}`);
  }
  if (typeof attrs.title === "string" && attrs.title.trim()) {
    parts.push(`title=${quoteAttribute(attrs.title.trim())}`);
  }
  return parts.join(" ");
}

const calloutMarkdown = createBlockMarkdownSpec({
  nodeName: "callout",
  content: "block",
  allowedAttributes: ["type", "title"],
  defaultAttributes: { type: "info" },
  parseAttributes: parseCalloutAttributes,
  serializeAttributes: serializeCalloutAttributes,
});

/**
 * `createBlockMarkdownSpec` can emit a callout whose content parsed to zero
 * blocks (e.g. `:::callout\n\n:::` in source mode). `content: "block+"` needs
 * at least one block, so normalize that case to an empty paragraph.
 */
const calloutMarkdownSpec: typeof calloutMarkdown = {
  ...calloutMarkdown,
  parseMarkdown: (token, helpers) => {
    const parsed = calloutMarkdown.parseMarkdown(token, helpers);
    if (
      parsed &&
      !Array.isArray(parsed) &&
      "type" in parsed &&
      parsed.type === "callout" &&
      (parsed.content?.length ?? 0) === 0
    ) {
      return { ...parsed, content: [{ type: "paragraph" }] };
    }
    return parsed;
  },
};

export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  isolating: true,

  addOptions() {
    return {
      HTMLAttributes: {} as Record<string, unknown>,
    };
  },

  addAttributes() {
    return {
      type: {
        default: "info" as CalloutType,
        parseHTML: (element: HTMLElement) => {
          const raw = element.getAttribute("data-callout-type");
          return isCalloutType(raw) ? raw : "info";
        },
      },
      title: {
        default: "",
        parseHTML: (element: HTMLElement) =>
          element.getAttribute("data-callout-title") ?? "",
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-callout]" }];
  },

  renderHTML({ node }) {
    const type = isCalloutType(node.attrs.type) ? node.attrs.type : "info";
    const title =
      typeof node.attrs.title === "string" ? node.attrs.title.trim() : "";
    return [
      "div",
      mergeAttributes(this.options.HTMLAttributes, {
        "data-callout": "true",
        "data-callout-type": type,
        ...(title ? { "data-callout-title": title } : {}),
      }),
      0,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutView);
  },

  addCommands() {
    return {
      toggleCallout:
        (type) =>
        ({ commands, state, tr }) => {
          if (!isNodeActive(state, this.name)) {
            return commands.wrapIn(this.name, { type, title: "" });
          }
          if (!isNodeActive(state, this.name, { type })) {
            return commands.updateAttributes(this.name, { type });
          }
          // Same type: unwrap. ProseMirror's lift cannot cross an isolating
          // node, so replace the callout with its children directly.
          const callout = findActiveCallout(state);
          if (!callout) return false;
          tr.replaceWith(
            callout.pos,
            callout.pos + callout.node.nodeSize,
            callout.node.content,
          );
          tr.setSelection(TextSelection.near(tr.doc.resolve(callout.pos + 1)));
          tr.scrollIntoView();
          return true;
        },
    };
  },

  ...calloutMarkdownSpec,
});
