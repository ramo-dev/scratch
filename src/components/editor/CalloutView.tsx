import type { ReactElement } from "react";
import { NodeViewContent, NodeViewWrapper } from "@tiptap/react";
import type { NodeViewProps } from "@tiptap/react";
import { cn } from "../../lib/utils";
import type { CalloutType } from "./extensions/Callout";

const LABELS: Record<CalloutType, string> = {
  info: "Note",
  tip: "Tip",
  warning: "Warning",
  danger: "Danger",
};

function isCalloutType(value: unknown): value is CalloutType {
  return (
    value === "info" ||
    value === "tip" ||
    value === "warning" ||
    value === "danger"
  );
}

function CalloutTypeIcon({ type }: { type: CalloutType }): ReactElement {
  const common = {
    width: 16,
    height: 16,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  switch (type) {
    case "info":
      return (
        <svg {...common}>
          <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0" />
          <path d="M12 9h.01" />
          <path d="M11 12h1v4h1" />
        </svg>
      );
    case "tip":
      return (
        <svg {...common}>
          <path d="M9 18h6" />
          <path d="M10 22h4" />
          <path d="M12 2a7 7 0 0 0 -4 12.7c.6.5 1 1.3 1 2.3h6c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2z" />
        </svg>
      );
    case "warning":
      return (
        <svg {...common}>
          <path d="M12 3l9 16h-18z" />
          <path d="M12 9v4" />
          <path d="M12 17h.01" />
        </svg>
      );
    case "danger":
      return (
        <svg {...common}>
          <path d="M8 2h8l6 6v8l-6 6h-8l-6 -6v-8z" />
          <path d="M12 8v4" />
          <path d="M12 16h.01" />
        </svg>
      );
  }
}

export function CalloutView({ node }: NodeViewProps): ReactElement {
  const type: CalloutType = isCalloutType(node.attrs.type)
    ? node.attrs.type
    : "info";
  const title =
    typeof node.attrs.title === "string" ? node.attrs.title.trim() : "";

  return (
    <NodeViewWrapper
      as="div"
      className={cn("callout-node", `callout-${type}`)}
      data-callout="true"
      data-callout-type={type}
    >
      <div className="callout-header" contentEditable={false}>
        <span className="callout-icon" aria-hidden="true">
          <CalloutTypeIcon type={type} />
        </span>
        <span className="callout-label">{title || LABELS[type]}</span>
      </div>
      <NodeViewContent className="callout-content" />
    </NodeViewWrapper>
  );
}
