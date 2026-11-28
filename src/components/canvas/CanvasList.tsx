import { useMemo } from "react";
import { useCanvases } from "../../context/CanvasesContext";
import { excalidrawPreviewUri } from "../../lib/drawings";
import { PencilIcon, PlusIcon, WorkflowIcon } from "../icons";
import { Button } from "../ui";
import { formatDate } from "../../lib/formatDate";

export function CanvasList({ filter = "" }: { filter?: string }) {
  const { canvases, activeId, openCanvas, createCanvas, loading } =
    useCanvases();

  const filtered = useMemo(() => {
    const query = filter.trim().toLowerCase();
    return query
      ? canvases.filter((canvas) =>
          canvas.title.toLowerCase().includes(query),
        )
      : canvases;
  }, [canvases, filter]);

  if (!loading && canvases.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
        <PencilIcon className="h-6 w-6 text-text-muted" />
        <div className="text-sm font-medium text-text">No canvases yet</div>
        <p className="text-xs text-text-muted">
          Create a sketch canvas or a node/edge architecture diagram.
        </p>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="primary"
            onClick={() => void createCanvas("excalidraw")}
          >
            <PlusIcon className="mr-1 h-3.5 w-3.5" /> Drawing
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void createCanvas("flow")}
          >
            <WorkflowIcon className="mr-1 h-3.5 w-3.5" /> Diagram
          </Button>
        </div>
      </div>
    );
  }

  const previewSrc = (kind: string, preview?: string | null) => {
    if (!preview) return null;
    return kind === "excalidraw"
      ? excalidrawPreviewUri(preview)
      : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(preview)}`;
  };

  return (
    <div className="flex flex-col gap-1 p-1.5">
      {filtered.map((canvas) => {
        const uri = previewSrc(canvas.kind, canvas.preview);
        return (
          <button
            key={canvas.id}
            type="button"
            onClick={() => void openCanvas(canvas.id)}
            className={`flex items-start gap-2.5 rounded-md border px-2 py-2 text-left transition-colors ${
              activeId === canvas.id
                ? "border-accent/40 bg-accent/10"
                : "border-transparent hover:bg-bg-muted"
            }`}
          >
            <span className="flex h-10 w-14 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-white">
              {uri ? (
                <img src={uri} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain" />
              ) : canvas.kind === "flow" ? (
                <WorkflowIcon className="h-4 w-4 text-text-muted" />
              ) : (
                <PencilIcon className="h-4 w-4 text-text-muted" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm text-text">
                {canvas.title}
              </span>
              <span className="block text-2xs text-text-muted">
                {canvas.kind === "flow" ? "Diagram" : "Drawing"} ·{" "}
                {formatDate(canvas.modified)}
              </span>
            </span>
          </button>
        );
      })}
      {filtered.length === 0 && (
        <p className="px-3 py-6 text-center text-xs text-text-muted">
          No canvases match “{filter}”.
        </p>
      )}
      <div className="mt-1 flex gap-1.5 px-1">
        <Button
          size="xs"
          variant="ghost"
          className="flex-1"
          onClick={() => void createCanvas("excalidraw")}
        >
          <PlusIcon className="mr-1 h-3 w-3" /> Drawing
        </Button>
        <Button
          size="xs"
          variant="ghost"
          className="flex-1"
          onClick={() => void createCanvas("flow")}
        >
          <WorkflowIcon className="mr-1 h-3 w-3" /> Diagram
        </Button>
      </div>
    </div>
  );
}
