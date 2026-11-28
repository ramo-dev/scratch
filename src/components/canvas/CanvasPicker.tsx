import { useCanvases } from "../../context/CanvasesContext";
import { excalidrawPreviewUri } from "../../lib/drawings";
import { PencilIcon, PlusIcon, WorkflowIcon, XIcon } from "../icons";
import { Button } from "../ui";

export function CanvasPicker({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (id: string) => void;
}) {
  const { canvases, createCanvas } = useCanvases();
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4">
      <div className="flex max-h-[70vh] w-full max-w-lg flex-col rounded-lg border border-border bg-bg shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <div className="text-sm font-medium text-text">Embed a canvas</div>
            <div className="text-xs text-text-muted">
              References stay in sync with the standalone canvas.
            </div>
          </div>
          <button
            type="button"
            aria-label="Close canvas picker"
            className="rounded p-1 text-text-muted hover:bg-bg-muted hover:text-text"
            onClick={onClose}
          >
            <XIcon className="h-4 w-4 stroke-[1.8]" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {canvases.map((canvas) => {
            const uri =
              canvas.kind === "excalidraw"
                ? excalidrawPreviewUri(canvas.preview)
                : canvas.preview
                  ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(canvas.preview)}`
                  : null;
            return (
              <button
                key={canvas.id}
                type="button"
                className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-bg-muted"
                onClick={() => {
                  onSelect(canvas.id);
                  onClose();
                }}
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
                  <span className="text-2xs uppercase tracking-wide text-text-muted">
                    {canvas.kind === "flow" ? "Diagram" : "Drawing"}
                  </span>
                </span>
              </button>
            );
          })}
          {canvases.length === 0 && (
            <p className="px-3 py-8 text-center text-xs text-text-muted">
              No canvases yet — create one to embed it.
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              const canvas = await createCanvas("excalidraw");
              onSelect(canvas.id);
              onClose();
            }}
          >
            <PlusIcon className="mr-1 h-3.5 w-3.5" /> New Drawing
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              const canvas = await createCanvas("flow");
              onSelect(canvas.id);
              onClose();
            }}
          >
            <WorkflowIcon className="mr-1 h-3.5 w-3.5" /> New Diagram
          </Button>
        </div>
      </div>
    </div>
  );
}
