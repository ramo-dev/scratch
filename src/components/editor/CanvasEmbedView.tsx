import { useEffect, useState } from "react";
import { NodeViewWrapper } from "@tiptap/react";
import type { ReactNodeViewProps } from "@tiptap/react";
import { useCanvases } from "../../context/CanvasesContext";
import * as canvasService from "../../services/canvases";
import { excalidrawPreviewUri } from "../../lib/drawings";
import { SwatchIcon, WorkflowIcon } from "../icons";
import type { CanvasDocument } from "../../types/note";

export function CanvasEmbedView({ node }: ReactNodeViewProps) {
  const { openCanvas } = useCanvases();
  const id = String(node.attrs.id ?? "");
  const [canvas, setCanvas] = useState<CanvasDocument | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!id) {
        setMissing(true);
        return;
      }
      try {
        const next = await canvasService.readCanvas(id);
        if (!cancelled) {
          setCanvas(next);
          setMissing(false);
        }
      } catch {
        if (!cancelled) setMissing(true);
      }
    };
    void load();
    window.addEventListener("canvas-changed", load);
    return () => {
      cancelled = true;
      window.removeEventListener("canvas-changed", load);
    };
  }, [id]);

  const previewUri = canvas?.preview
    ? canvas.kind === "excalidraw"
      ? excalidrawPreviewUri(canvas.preview)
      : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(canvas.preview)}`
    : null;

  return (
    <NodeViewWrapper
      className="canvas-embed my-2"
      data-canvas-ref={id}
      contentEditable={false}
    >
      <div className="flex items-center gap-3 rounded-lg border border-border bg-bg-secondary p-3">
        <div className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-white">
          {previewUri ? (
            <img src={previewUri} alt="" className="h-full w-full object-contain" />
          ) : canvas?.kind === "flow" ? (
            <WorkflowIcon className="h-5 w-5 text-text-muted" />
          ) : (
            <SwatchIcon className="h-5 w-5 text-text-muted" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-text">
            {missing
              ? "Canvas not found"
              : (canvas?.title ?? "Loading canvas…")}
          </div>
          <div className="text-2xs uppercase tracking-wide text-text-muted">
            {canvas?.kind === "flow" ? "Diagram" : "Canvas"} · shared reference
          </div>
        </div>
        {!missing && (
          <button
            type="button"
            className="rounded-md border border-border px-2.5 py-1 text-xs font-medium text-text transition-colors hover:bg-bg-muted"
            onClick={() => void openCanvas(id)}
          >
            Open canvas
          </button>
        )}
      </div>
    </NodeViewWrapper>
  );
}
