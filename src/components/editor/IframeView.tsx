import type { ReactElement } from "react";
import { NodeViewWrapper } from "@tiptap/react";
import type { NodeViewProps } from "@tiptap/react";
import { toast } from "sonner";
import { CopyIcon, ExternalLinkIcon, TrashIcon } from "../icons";
import { openUrl, writeClipboardText } from "../../lib/bridge";
import { cn } from "../../lib/utils";

const SANDBOX =
  "allow-scripts allow-same-origin allow-popups allow-presentation allow-forms";

const DEFAULT_WIDTH = 560;
const DEFAULT_HEIGHT = 315;

/** Embed sources are https-only; never render javascript:/data: URLs. */
function safeEmbedSrc(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

function dimension(value: unknown, fallback: number): number {
  const parsed = Number.parseFloat(String(value ?? ""));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function IframeView({
  node,
  selected,
  deleteNode,
}: NodeViewProps): ReactElement {
  const src = safeEmbedSrc(node.attrs.src);
  const width = dimension(node.attrs.width, DEFAULT_WIDTH);
  const height = dimension(node.attrs.height, DEFAULT_HEIGHT);
  const title =
    typeof node.attrs.title === "string" && node.attrs.title.trim()
      ? node.attrs.title.trim()
      : "Embedded content";

  const handleOpen = () => {
    if (!src) return;
    openUrl(src).catch(() => toast.error("Failed to open embed"));
  };

  const handleCopy = () => {
    if (!src) return;
    writeClipboardText(src)
      .then(() => toast.success("Embed URL copied"))
      .catch(() => toast.error("Failed to copy URL"));
  };

  return (
    <NodeViewWrapper
      as="div"
      className={cn("iframe-embed-wrapper", selected && "is-selected")}
    >
      <div className="iframe-embed-header" contentEditable={false}>
        <span className="iframe-embed-title" title={title}>
          {title}
        </span>
        {src && (
          <>
            <button
              type="button"
              className="iframe-embed-action"
              title="Open in browser"
              aria-label="Open embed in browser"
              onClick={handleOpen}
            >
              <ExternalLinkIcon className="w-3.5 h-3.5 stroke-[1.7]" />
            </button>
            <button
              type="button"
              className="iframe-embed-action"
              title="Copy URL"
              aria-label="Copy embed URL"
              onClick={handleCopy}
            >
              <CopyIcon className="w-3.5 h-3.5 stroke-[1.7]" />
            </button>
          </>
        )}
        <button
          type="button"
          className="iframe-embed-action"
          title="Remove embed"
          aria-label="Remove embed"
          onClick={() => deleteNode()}
        >
          <TrashIcon className="w-3.5 h-3.5 stroke-[1.7]" />
        </button>
      </div>
      <div
        className="iframe-embed-frame-wrap"
        style={{ aspectRatio: `${width} / ${height}` }}
      >
        {src ? (
          <iframe
            src={src}
            title={title}
            className="iframe-embed-frame"
            sandbox={SANDBOX}
            // YouTube's embedded player requires a Referer header (Error 153 otherwise).
            referrerPolicy="strict-origin-when-cross-origin"
            loading="lazy"
            allowFullScreen
          />
        ) : (
          <div className="iframe-embed-placeholder">
            This embed URL is not allowed. Remove it and add an https embed
            instead.
          </div>
        )}
      </div>
    </NodeViewWrapper>
  );
}
