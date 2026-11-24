import type { ReactElement } from "react";
import { NodeViewContent, NodeViewWrapper } from "@tiptap/react";
import type { NodeViewProps } from "@tiptap/react";
import { Checkbox } from "../ui";

/**
 * React node view for `taskItem`. Keeps the markdown-backed task list working
 * while replacing the native checkbox with the shadcn Checkbox.
 *
 * The structure mirrors the extension's default node view so the task list CSS
 * (and `li[data-checked="true"] > div` struck-through styling) keeps applying:
 * `li[data-checked] > span (checkbox) + div (content)`.
 */
export function TaskItemView({
  node,
  updateAttributes,
  HTMLAttributes,
}: NodeViewProps): ReactElement {
  const checked = Boolean(node.attrs.checked);

  return (
    <NodeViewWrapper
      as="li"
      {...HTMLAttributes}
      data-checked={checked}
      className="task-item"
    >
      <span className="task-item-checkbox" contentEditable={false}>
        <Checkbox
          checked={checked}
          aria-label={checked ? "Mark task as not done" : "Mark task as done"}
          onCheckedChange={(value) => updateAttributes({ checked: value })}
          tabIndex={0}
        />
      </span>
      <NodeViewContent className="flex-1 min-w-0" />
    </NodeViewWrapper>
  );
}
