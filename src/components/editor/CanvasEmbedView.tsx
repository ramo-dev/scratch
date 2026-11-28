import { useEffect, useState } from "react";
import { NodeViewWrapper } from "@tiptap/react";
import type { ReactNodeViewProps } from "@tiptap/react";
import { useCanvases } from "../../context/CanvasesContext";
import * as canvasService from "../../services/canvases";
import { excalidrawPreviewUri } from "../../lib/drawings";
import { SwatchIcon, TrashIcon, WorkflowIcon } from "../icons";
import type { CanvasMetadata } from "../../types/note";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../ui";

export function CanvasEmbedView({ node, editor, getPos }: ReactNodeViewProps) {
  const { openCanvas } = useCanvases();
  const id = String(node.attrs.id ?? "");
  const [canvas, setCanvas] = useState<CanvasMetadata | null>(null);
  const [missing, setMissing] = useState(false);
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!id) {
        setMissing(true);
        return;
      }
      try {
        const next = await canvasService.readCanvasMetadata(id);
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
            <img src={previewUri} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain" />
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
        <button
          type="button"
          aria-label="Remove canvas reference"
          title="Remove canvas reference from note"
          className="rounded-md border border-border p-1.5 text-text-muted transition-colors hover:border-danger/40 hover:text-danger"
          onClick={() => setRemoveDialogOpen(true)}
        >
          <TrashIcon className="h-3.5 w-3.5 stroke-[1.7]" />
        </button>
      </div>
      <AlertDialog open={removeDialogOpen} onOpenChange={setRemoveDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove canvas reference?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the shared reference from the note. The canvas itself
              stays in the canvas library.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 text-white hover:bg-red-700"
              onClick={() => {
                const pos = getPos();
                if (typeof pos !== "number") return;
                const current = editor.state.doc.nodeAt(pos);
                if (!current) return;
                editor.view.dispatch(
                  editor.state.tr.delete(pos, pos + current.nodeSize),
                );
                editor.chain().focus().run();
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </NodeViewWrapper>
  );
}
