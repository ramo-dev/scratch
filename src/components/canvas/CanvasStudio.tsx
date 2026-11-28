import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useCanvases } from "../../context/CanvasesContext";
import {
  excalidrawPreviewUri,
  flowPreviewSvg,
  parseDrawingJson,
} from "../../lib/drawings";
import {
  ArrowLeftIcon,
  PencilIcon,
  SwatchIcon,
  TrashIcon,
  WorkflowIcon,
} from "../icons";
import { Button, Input } from "../ui";

const DrawingEditor = lazy(() => import("../editor/DrawingEditor"));

export function CanvasStudio() {
  const {
    activeCanvas,
    closeCanvas,
    saveCanvas,
    renameCanvas,
    deleteCanvas,
    loading,
  } = useCanvases();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");

  useEffect(() => {
    setTitle(activeCanvas?.title ?? "");
    setEditing(Boolean(activeCanvas && !activeCanvas.preview));
  }, [activeCanvas?.id, activeCanvas?.preview, activeCanvas?.title]);

  const handleSave = useCallback(
    async (json: string) => {
      if (!activeCanvas) return;
      try {
        const parsed = parseDrawingJson(json);
        const preview =
          activeCanvas.kind === "excalidraw"
            ? typeof parsed?.scratchPreview === "string"
              ? parsed.scratchPreview
              : null
            : parsed
              ? flowPreviewSvg(parsed)
              : null;
        await saveCanvas({
          id: activeCanvas.id,
          scene: json,
          preview,
          title: title.trim() || undefined,
        });
        setEditing(false);
        toast.success("Canvas saved");
      } catch (error) {
        toast.error("Failed to save canvas");
        console.error(error);
      }
    },
    [activeCanvas, saveCanvas, title],
  );

  if (!activeCanvas) {
    return (
      <div className="flex h-full flex-1 flex-col items-center justify-center gap-3 bg-bg text-text">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-bg-muted">
          {loading ? (
            <SwatchIcon className="h-6 w-6 animate-pulse text-text-muted" />
          ) : (
            <PencilIcon className="h-6 w-6 text-text-muted" />
          )}
        </div>
        <div className="text-sm font-medium">No canvas selected</div>
        <p className="max-w-sm text-center text-xs text-text-muted">
          Pick a canvas in the sidebar, or use the + button there to create a
          drawing or architecture diagram.
        </p>
      </div>
    );
  }

  const previewUri = activeCanvas.preview
    ? activeCanvas.kind === "excalidraw"
      ? excalidrawPreviewUri(activeCanvas.preview)
      : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(activeCanvas.preview)}`
    : null;

  return (
    <div className="flex h-full flex-1 flex-col bg-bg text-text">
      <header className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2.5">
        <Button
          size="xs"
          variant="ghost"
          aria-label="Back to notes"
          onClick={closeCanvas}
        >
          <ArrowLeftIcon className="h-4 w-4 stroke-[1.7]" />
        </Button>
        <span className="text-text-muted">
          {activeCanvas.kind === "flow" ? (
            <WorkflowIcon className="h-4 w-4" />
          ) : (
            <SwatchIcon className="h-4 w-4" />
          )}
        </span>
        <Input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={() => {
            if (title.trim() && title !== activeCanvas.title) {
              void renameCanvas(activeCanvas.id, title);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
          aria-label="Canvas title"
          className="h-8 max-w-md text-sm font-medium"
        />
        <span className="rounded-full bg-bg-muted px-2 py-0.5 text-2xs uppercase tracking-wide text-text-muted">
          {activeCanvas.kind === "flow" ? "Diagram" : "Drawing"}
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
            <PencilIcon className="mr-1 h-3.5 w-3.5" /> Edit canvas
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Delete canvas"
            onClick={() => {
              if (!window.confirm(`Delete “${activeCanvas.title}”?`)) return;
              void deleteCanvas(activeCanvas.id).then(() => {
                toast.success("Canvas deleted");
                closeCanvas();
              });
            }}
          >
            <TrashIcon className="h-4 w-4 stroke-[1.6]" />
          </Button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-auto p-6">
        {previewUri ? (
          <img
            src={previewUri}
            alt={`${activeCanvas.title} preview`}
            className="mx-auto max-w-full rounded-lg border border-border bg-white"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border">
            <p className="text-sm text-text-muted">
              This canvas has no preview yet.
            </p>
            <Button size="sm" variant="primary" onClick={() => setEditing(true)}>
              Open canvas editor
            </Button>
          </div>
        )}
      </div>

      {editing && (
        <Suspense fallback={null}>
          <DrawingEditor
            kind={activeCanvas.kind}
            initialJson={activeCanvas.scene}
            onSave={(json) => void handleSave(json)}
            onClose={() => setEditing(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
