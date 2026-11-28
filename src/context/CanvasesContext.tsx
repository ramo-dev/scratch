import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import * as canvasService from "../services/canvases";
import { makeExcalidrawJson, makeFlowJson } from "../lib/drawings";
import type {
  CanvasDocument,
  CanvasKind,
  CanvasMetadata,
  CanvasWriteResult,
} from "../types/note";

export type LibraryMode = "notes" | "canvases";

interface CanvasesContextValue {
  mode: LibraryMode;
  setMode: (mode: LibraryMode) => void;
  canvases: CanvasMetadata[];
  activeCanvas: CanvasDocument | null;
  loading: boolean;
  activeId: string | null;
  refresh: () => Promise<void>;
  createCanvas: (kind: CanvasKind) => Promise<CanvasDocument>;
  openCanvas: (id: string) => Promise<void>;
  closeCanvas: () => void;
  saveCanvas: (input: {
    id: string;
    scene: string;
    preview?: string | null;
    title?: string;
  }) => Promise<CanvasWriteResult>;
  renameCanvas: (id: string, title: string) => Promise<void>;
  deleteCanvas: (id: string) => Promise<void>;
}

const CanvasesContext = createContext<CanvasesContextValue | null>(null);
const MODE_KEY = "scratch-library-mode";

export function CanvasesProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<LibraryMode>(() => {
    try {
      return localStorage.getItem(MODE_KEY) === "canvases"
        ? "canvases"
        : "notes";
    } catch {
      return "notes";
    }
  });
  const [canvases, setCanvases] = useState<CanvasMetadata[]>([]);
  const [activeCanvas, setActiveCanvas] = useState<CanvasDocument | null>(null);
  const [loading, setLoading] = useState(false);

  const setMode = useCallback((next: LibraryMode) => {
    setModeState(next);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      // Ignore storage restrictions.
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      setCanvases(await canvasService.listCanvases());
    } catch (error) {
      console.error("Failed to list canvases:", error);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Keep embeds and lists in sync when a canvas is saved/deleted elsewhere.
  useEffect(() => {
    const onChanged = () => void refresh();
    window.addEventListener("canvas-changed", onChanged);
    return () => window.removeEventListener("canvas-changed", onChanged);
  }, [refresh]);

  const openCanvas = useCallback(async (id: string) => {
    setLoading(true);
    try {
      const canvas = await canvasService.readCanvas(id);
      setActiveCanvas(canvas);
      setMode("canvases");
    } catch (error) {
      console.error("Failed to open canvas:", error);
    } finally {
      setLoading(false);
    }
  }, [setMode]);

  const closeCanvas = useCallback(() => setActiveCanvas(null), []);

  const createCanvas = useCallback(
    async (kind: CanvasKind) => {
      const canvas = await canvasService.createCanvas({
        kind,
        scene: kind === "excalidraw" ? makeExcalidrawJson() : makeFlowJson(),
      });
      setActiveCanvas(canvas);
      setMode("canvases");
      await refresh();
      return canvas;
    },
    [refresh, setMode],
  );

  const saveCanvas = useCallback(
    async (input: {
      id: string;
      scene: string;
      preview?: string | null;
      title?: string;
    }) => {
      const saved = await canvasService.saveCanvas(input);
      // Scene autosaves no longer re-fetch the whole library (which would ship
      // every canvas preview back). Update the one row locally instead.
      setCanvases((current) => {
        const exists = current.some((canvas) => canvas.id === saved.id);
        const next = exists
          ? current.map((canvas) =>
              canvas.id === saved.id
                ? {
                    ...canvas,
                    ...saved,
                    preview: input.preview ?? canvas.preview,
                  }
                : canvas,
            )
          : [saved, ...current];
        return next.sort((a, b) => b.modified - a.modified);
      });
      setActiveCanvas((current) =>
        current?.id === saved.id
          ? {
              ...current,
              ...saved,
              scene: input.scene,
              preview: input.preview ?? current.preview,
            }
          : current,
      );
      // Only preview/title changes need embeds/thumbnails to refresh.
      if (input.preview != null || input.title != null) {
        window.dispatchEvent(new CustomEvent("canvas-changed"));
      }
      return saved;
    },
    [],
  );

  const renameCanvas = useCallback(
    async (id: string, title: string) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      const current = await canvasService.readCanvas(id);
      const saved = await canvasService.saveCanvas({
        id,
        scene: current.scene,
        preview: current.preview ?? null,
        title: trimmed,
      });
      setCanvases((canvases) =>
        canvases.map((canvas) =>
          canvas.id === id
            ? { ...canvas, ...saved, preview: canvas.preview }
            : canvas,
        ),
      );
      setActiveCanvas((canvas) =>
        canvas?.id === id
          ? { ...canvas, ...saved, title: trimmed, preview: canvas.preview }
          : canvas,
      );
      window.dispatchEvent(new CustomEvent("canvas-changed"));
    },
    [],
  );

  const deleteCanvas = useCallback(
    async (id: string) => {
      await canvasService.deleteCanvas(id);
      setActiveCanvas((current) => (current?.id === id ? null : current));
      await refresh();
      window.dispatchEvent(new CustomEvent("canvas-changed"));
    },
    [refresh],
  );

  const value = useMemo<CanvasesContextValue>(
    () => ({
      mode,
      setMode,
      canvases,
      activeCanvas,
      loading,
      activeId: activeCanvas?.id ?? null,
      refresh,
      createCanvas,
      openCanvas,
      closeCanvas,
      saveCanvas,
      renameCanvas,
      deleteCanvas,
    }),
    [
      mode,
      setMode,
      canvases,
      activeCanvas,
      loading,
      refresh,
      createCanvas,
      openCanvas,
      closeCanvas,
      saveCanvas,
      renameCanvas,
      deleteCanvas,
    ],
  );

  return (
    <CanvasesContext.Provider value={value}>
      {children}
    </CanvasesContext.Provider>
  );
}

export function useCanvases(): CanvasesContextValue {
  const context = useContext(CanvasesContext);
  if (!context) {
    throw new Error("useCanvases must be used inside CanvasesProvider");
  }
  return context;
}
