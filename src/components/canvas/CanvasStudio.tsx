import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useCanvases } from "../../context/CanvasesContext";
import {
  ArrowLeftIcon,
  PencilIcon,
  SwatchIcon,
  TrashIcon,
  WorkflowIcon,
} from "../icons";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Input,
} from "../ui";
const CanvasSurface = lazy(() =>
  import("../editor/CanvasSurface").then((module) => ({
    default: module.CanvasSurface,
  })),
);

export function CanvasStudio() {
  const {
    activeCanvas,
    closeCanvas,
    saveCanvas,
    renameCanvas,
    deleteCanvas,
    loading,
  } = useCanvases();
  const [title, setTitle] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">(
    "idle",
  );
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  useEffect(() => {
    setTitle(activeCanvas?.title ?? "");
    setSaveState("idle");
  }, [activeCanvas?.id, activeCanvas?.title]);

  const handleChange = useCallback(
    async (json: string, preview?: string) => {
      if (!activeCanvas) return;
      setSaveState("saving");
      try {
        await saveCanvas({
          id: activeCanvas.id,
          scene: json,
          // Preview only arrives when the surface unmounts; rename is handled
          // separately on blur so scene autosaves never refetch the library.
          preview: preview ?? null,
        });
        setSaveState("saved");
      } catch (error) {
        setSaveState("idle");
        toast.error("Failed to save canvas");
        console.error(error);
      }
    },
    [activeCanvas, saveCanvas],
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
        <span className="text-2xs text-text-muted">
          {saveState === "saving"
            ? "Saving…"
            : saveState === "saved"
              ? "Saved"
              : ""}
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            aria-label="Delete canvas"
            onClick={() => setDeleteDialogOpen(true)}
          >
            <TrashIcon className="h-4 w-4 stroke-[1.6]" />
          </Button>
        </div>
      </header>

      <AlertDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{activeCanvas.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              The canvas and its preview will be permanently deleted. Notes that
              reference it will show a missing canvas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 text-white hover:bg-red-700"
              onClick={() => {
                void deleteCanvas(activeCanvas.id).then(() => {
                  toast.success("Canvas deleted");
                  closeCanvas();
                });
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="min-h-0 flex-1">
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center text-xs text-text-muted">
              Loading canvas…
            </div>
          }
        >
          <CanvasSurface
            key={activeCanvas.id}
            kind={activeCanvas.kind}
            initialJson={activeCanvas.scene}
            onChange={(json, preview) => void handleChange(json, preview)}
            previewOnUnmount
            className="h-full"
          />
        </Suspense>
      </div>
    </div>
  );
}
