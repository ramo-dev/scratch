import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { Excalidraw, exportToSvg, serializeAsJSON } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  Handle,
  Position,
  addEdge,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChangeset,
  type Node,
  type NodeChangeset,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  flowPreviewSvg,
  parseDrawingJson,
  type DrawingLanguage,
} from "../../lib/drawings";
import { useTheme } from "../../context/ThemeContext";
import { Button } from "../ui";
import "./canvasSurface.css";

if (typeof window !== "undefined") {
  const excalidrawWindow = window as unknown as {
    EXCALIDRAW_ASSET_PATH?: string;
  };
  if (!excalidrawWindow.EXCALIDRAW_ASSET_PATH) {
    excalidrawWindow.EXCALIDRAW_ASSET_PATH = "/excalidraw-assets/";
  }
}

export interface CanvasSurfaceProps {
  kind: DrawingLanguage;
  initialJson: string;
  /** Called after a short idle period with the new scene JSON and an SVG preview. */
  onChange: (json: string, preview?: string) => void;
  className?: string;
  /** Generate an SVG preview for the canvas library; not needed for inline notes. */
  withPreview?: boolean;
}

const CHANGE_DEBOUNCE_MS = 700;

function cssVar(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value || fallback;
}

function ExcalidrawSurface({
  initialJson,
  onChange,
  className,
  withPreview = false,
}: Pick<
  CanvasSurfaceProps,
  "initialJson" | "onChange" | "className" | "withPreview"
>) {
  const { resolvedTheme } = useTheme();
  const parsed = useMemo(() => parseDrawingJson(initialJson), [initialJson]);
  const initialData = useMemo(
    () => ({
      elements: (parsed?.elements as never[]) ?? [],
      appState: {
        viewBackgroundColor: cssVar(
          "--color-bg",
          resolvedTheme === "dark" ? "#121212" : "#ffffff",
        ),
        gridSize: 20,
        ...((parsed?.appState as Record<string, unknown>) ?? {}),
      },
      files: (parsed?.files as Record<string, never>) ?? {},
    }),
    // The initial scene is only for mounting; saves must not reset the canvas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const stateRef = useRef(initialData);
  const timerRef = useRef<number | null>(null);
  const excalidrawRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const isDark = resolvedTheme === "dark";

  const flush = useCallback(async () => {
    const { elements, appState, files } = stateRef.current;
    try {
      const json = JSON.parse(
        serializeAsJSON(
          elements as never,
          appState as never,
          files as never,
          "local",
        ),
      ) as Record<string, unknown>;
      let preview: string | undefined;
      if (withPreview) {
        try {
          const svg = await exportToSvg({
            elements: elements as never,
            appState: {
              ...(appState as object),
              exportWithDarkMode: isDark,
            } as never,
            files: files as never,
          });
          preview = new XMLSerializer().serializeToString(svg);
          json.scratchPreview = preview;
        } catch (error) {
          console.error("Could not export drawing preview:", error);
        }
      }
      onChange(JSON.stringify(json, null, 2), preview);
    } catch (error) {
      console.error("Could not serialize drawing:", error);
    }
  }, [isDark, onChange, withPreview]);

  const schedule = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => void flush(), CHANGE_DEBOUNCE_MS);
  }, [flush]);

  useEffect(
    () => () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        void flush();
      }
    },
    [flush],
  );

  useEffect(() => {
    excalidrawRef.current?.updateScene({
      appState: {
        theme: resolvedTheme,
        viewBackgroundColor: cssVar(
          "--color-bg",
          resolvedTheme === "dark" ? "#121212" : "#ffffff",
        ),
      },
    });
  }, [resolvedTheme]);

  return (
    <div className={`scratch-canvas ${className ?? ""}`}>
      <div className="h-full min-h-0 overflow-hidden">
        <Excalidraw
          excalidrawAPI={(api) => {
            excalidrawRef.current = api;
          }}
          initialData={initialData as never}
          theme={resolvedTheme}
          onChange={(elements, appState, files) => {
            stateRef.current = {
              elements: elements as never[],
              appState: appState as never,
              files: files as never,
            };
            schedule();
          }}
        />
      </div>
    </div>
  );
}

function ScratchNode({ id, data }: NodeProps) {
  const { updateNodeData } = useReactFlow();
  const [editing, setEditing] = useState(false);
  const label = String((data as { label?: string })?.label ?? "");
  return (
    <div
      className="rounded-md border-2 border-border bg-bg px-3 py-2 text-sm text-text shadow-sm"
      onDoubleClick={(event: ReactMouseEvent) => {
        event.stopPropagation();
        setEditing(true);
      }}
    >
      <Handle type="target" position={Position.Left} />
      {editing ? (
        <input
          autoFocus
          defaultValue={label}
          className="w-32 bg-transparent text-sm outline-none"
          onBlur={(event) => {
            updateNodeData(id, { label: event.target.value });
            setEditing(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              updateNodeData(id, { label: event.currentTarget.value });
              setEditing(false);
            }
          }}
        />
      ) : (
        <span>{label || "Node"}</span>
      )}
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

const nodeTypes = { scratch: ScratchNode };

function FlowSurface({
  initialJson,
  onChange,
  className,
  withPreview = false,
}: Pick<
  CanvasSurfaceProps,
  "initialJson" | "onChange" | "className" | "withPreview"
>) {
  const parsed = useMemo(() => parseDrawingJson(initialJson), [initialJson]);
  const initial = useMemo(
    () => ({
      nodes: (Array.isArray(parsed?.nodes) ? parsed.nodes : []) as Node[],
      edges: (Array.isArray(parsed?.edges) ? parsed.edges : []) as Edge[],
    }),
    // Only used for mounting; later saves must not reset the canvas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [nodes, setNodes] = useState<Node[]>(initial.nodes);
  const [edges, setEdges] = useState<Edge[]>(initial.edges);
  const mountedRef = useRef(false);

  // One debounce after state settles, instead of scheduling inside every
  // pointer-move updater (fewer timers, fewer serializations).
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      const payload = { type: "flow", nodes, edges };
      onChange(
        JSON.stringify(payload, null, 2),
        withPreview ? (flowPreviewSvg(payload) ?? undefined) : undefined,
      );
    }, CHANGE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [nodes, edges, onChange, withPreview]);

  const onNodesChange = useCallback(
    (changes: NodeChangeset<Node>) =>
      setNodes((current) => changes.applyTo(current)),
    [],
  );
  const onEdgesChange = useCallback(
    (changes: EdgeChangeset<Edge>) =>
      setEdges((current) => changes.applyTo(current)),
    [],
  );
  const onConnect = useCallback(
    (connection: Connection) =>
      setEdges((current) => addEdge({ ...connection, type: "smoothstep" }, current)),
    [],
  );

  const addNode = () => {
    const id = `node_${Date.now().toString(36)}`;
    setNodes((current) => [
      ...current,
      {
        id,
        type: "scratch",
        position: {
          x: 80 + (current.length % 4) * 40,
          y: 80 + (current.length % 3) * 60,
        },
        data: { label: "New node" },
      },
    ]);
  };

  return (
    <div className={`scratch-canvas ${className ?? ""}`}>
      <div className="flex items-center gap-2 border-b border-border px-3 py-1.5">
        <Button size="xs" variant="outline" onClick={addNode}>
          Add node
        </Button>
        <span className="text-2xs text-text-muted">
          Drag nodes, connect handles, double-click to rename
        </span>
      </div>
      <div className="h-[calc(100%-2.25rem)] min-h-0">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onlyRenderVisibleElements
          fitView
          fitViewOptions={{ padding: 0.2 }}
          onInit={(instance) => {
            window.requestAnimationFrame(() =>
              instance.fitView({ padding: 0.2 }),
            );
          }}
        >
          <Background />
          <Controls />
        </ReactFlow>
      </div>
    </div>
  );
}

/** Live Excalidraw / React Flow canvas used inline in notes and in the studio. */
export function CanvasSurface(props: CanvasSurfaceProps) {
  if (props.kind === "flow") {
    return (
      <ReactFlowProvider>
        <FlowSurface {...props} />
      </ReactFlowProvider>
    );
  }
  return <ExcalidrawSurface {...props} />;
}
