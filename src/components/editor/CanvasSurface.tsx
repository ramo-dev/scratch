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
import { ChevronDownIcon } from "../icons";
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
  /** Generate the canvas-library thumbnail only when leaving the surface. */
  previewOnUnmount?: boolean;
}

const CHANGE_DEBOUNCE_MS = 1000;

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
  previewOnUnmount = false,
}: Pick<
  CanvasSurfaceProps,
  "initialJson" | "onChange" | "className" | "previewOnUnmount"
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
  const onChangeRef = useRef(onChange);
  const previewOnUnmountRef = useRef(previewOnUnmount);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  useEffect(() => {
    previewOnUnmountRef.current = previewOnUnmount;
  }, [previewOnUnmount]);

  const flush = useCallback(async (includePreview = false) => {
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
      if (includePreview) {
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
      onChangeRef.current(JSON.stringify(json, null, 2), preview);
    } catch (error) {
      console.error("Could not serialize drawing:", error);
    }
  }, [isDark]);

  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const schedule = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(
      () => void flushRef.current(false),
      CHANGE_DEBOUNCE_MS,
    );
  }, []);

  // Final save on leave: scenes always flush; the expensive SVG preview is
  // only exported here for the canvas library, never during typing/drawing.
  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      void flushRef.current(previewOnUnmountRef.current);
    },
    [],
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

type NodeShape = "rounded" | "rectangle" | "ellipse" | "diamond";
type EdgeStyle = "smoothstep" | "straight" | "step" | "default";

const NODE_SHAPES: Array<{ value: NodeShape; label: string }> = [
  { value: "rounded", label: "Rounded" },
  { value: "rectangle", label: "Rectangle" },
  { value: "ellipse", label: "Ellipse" },
  { value: "diamond", label: "Decision" },
];

const EDGE_STYLES: Array<{ value: EdgeStyle; label: string }> = [
  { value: "smoothstep", label: "Smooth" },
  { value: "straight", label: "Straight" },
  { value: "step", label: "Step" },
  { value: "default", label: "Curve" },
];

function shapeClass(shape: string): string {
  switch (shape) {
    case "rectangle":
      return "rounded-none";
    case "ellipse":
      return "rounded-full px-6 py-2.5";
    case "diamond":
      return "px-8 py-3";
    default:
      return "rounded-lg";
  }
}

function ScratchNode({ id, data }: NodeProps) {
  const { updateNodeData } = useReactFlow();
  const [editing, setEditing] = useState(false);
  const label = String((data as { label?: string })?.label ?? "");
  const shape = String((data as { shape?: string })?.shape ?? "rounded");
  const isDiamond = shape === "diamond";

  return (
    <div
      data-shape={shape}
      className={`relative flex min-h-[56px] min-w-[120px] items-center justify-center px-3 py-2 text-center text-sm text-text ${
        isDiamond
          ? "min-h-[90px] min-w-[160px] border-0 bg-transparent px-8 py-5"
          : `border-2 border-border bg-bg shadow-sm ${shapeClass(shape)}`
      }`}
      onDoubleClick={(event: ReactMouseEvent) => {
        event.stopPropagation();
        setEditing(true);
      }}
    >
      {isDiamond && (
        <svg
          aria-hidden="true"
          className="absolute inset-0 h-full w-full overflow-visible"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <polygon
            points="50,2 98,50 50,98 2,50"
            style={{
              fill: "var(--color-bg)",
              stroke: "var(--color-border)",
            }}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      <Handle type="target" position={Position.Left} />
      <div className="relative z-10">
        {editing ? (
          <input
            autoFocus
            aria-label="Node label"
            defaultValue={label}
            className="w-32 bg-transparent text-center text-sm outline-none"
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
      </div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

const nodeTypes = { scratch: ScratchNode };

function FlowSurface({
  initialJson,
  onChange,
  className,
  previewOnUnmount = false,
}: Pick<
  CanvasSurfaceProps,
  "initialJson" | "onChange" | "className" | "previewOnUnmount"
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
  const [nodeShape, setNodeShape] = useState<NodeShape>("rounded");
  const [edgeStyle, setEdgeStyle] = useState<EdgeStyle>("smoothstep");
  const selectionRef = useRef<{ nodes: string[]; edges: string[] }>({
    nodes: [],
    edges: [],
  });
  const onChangeRef = useRef(onChange);
  const previewOnUnmountRef = useRef(previewOnUnmount);
  const latestRef = useRef({ nodes, edges });
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  useEffect(() => {
    previewOnUnmountRef.current = previewOnUnmount;
  }, [previewOnUnmount]);
  useEffect(() => {
    latestRef.current = { nodes, edges };
  }, [nodes, edges]);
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
      onChangeRef.current(JSON.stringify(payload, null, 2));
    }, CHANGE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [nodes, edges]);

  // Final scene save + optional thumbnail when the surface closes.
  useEffect(
    () => () => {
      const { nodes: finalNodes, edges: finalEdges } = latestRef.current;
      const payload = { type: "flow", nodes: finalNodes, edges: finalEdges };
      onChangeRef.current(
        JSON.stringify(payload, null, 2),
        previewOnUnmountRef.current
          ? (flowPreviewSvg(payload) ?? undefined)
          : undefined,
      );
    },
    [],
  );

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
      setEdges((current) =>
        addEdge({ ...connection, type: edgeStyle }, current),
      ),
    [edgeStyle],
  );

  const onSelectionChange = useCallback(
    ({
      nodes: selectedNodes,
      edges: selectedEdges,
    }: {
      nodes: Node[];
      edges: Edge[];
    }) => {
      selectionRef.current = {
        nodes: selectedNodes.map((node) => node.id),
        edges: selectedEdges.map((edge) => edge.id),
      };
      if (selectedNodes.length === 1) {
        const shape = selectedNodes[0].data?.shape;
        if (typeof shape === "string") setNodeShape(shape as NodeShape);
      }
      if (selectedEdges.length === 1) {
        const type = selectedEdges[0].type;
        if (
          typeof type === "string" &&
          EDGE_STYLES.some((style) => style.value === type)
        ) {
          setEdgeStyle(type as EdgeStyle);
        }
      }
    },
    [],
  );

  const applyNodeShape = (shape: NodeShape) => {
    setNodeShape(shape);
    const selected = new Set(selectionRef.current.nodes);
    if (selected.size === 0) return;
    setNodes((current) =>
      current.map((node) =>
        selected.has(node.id)
          ? { ...node, data: { ...node.data, shape } }
          : node,
      ),
    );
  };

  const applyEdgeStyle = (type: EdgeStyle) => {
    setEdgeStyle(type);
    // With edges selected restyle just those; otherwise restyle all connections
    // so the control gives immediate feedback and stays the default for new ones.
    const targets =
      selectionRef.current.edges.length > 0
        ? new Set(selectionRef.current.edges)
        : new Set(edges.map((edge) => edge.id));
    if (targets.size === 0) return;
    setEdges((current) =>
      current.map((edge) =>
        targets.has(edge.id) ? { ...edge, type } : edge,
      ),
    );
  };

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
        data: { label: "New node", shape: nodeShape },
      },
    ]);
  };

  return (
    <div className={`scratch-canvas ${className ?? ""}`}>
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-3 py-1.5">
        <div className="relative flex h-7 items-center">
          <select
            aria-label="Node shape"
            value={nodeShape}
            onChange={(event) => applyNodeShape(event.target.value as NodeShape)}
            className="h-7 appearance-none rounded-md border border-border bg-bg-secondary pl-2 pr-5 text-xs text-text outline-none transition-colors hover:bg-bg-muted"
          >
            {NODE_SHAPES.map((shape) => (
              <option key={shape.value} value={shape.value}>
                {shape.label}
              </option>
            ))}
          </select>
          <ChevronDownIcon className="pointer-events-none absolute right-1 h-3 w-3 stroke-[1.8] text-text-muted" />
        </div>
        <Button size="xs" variant="outline" onClick={addNode}>
          Add node
        </Button>
        <div className="relative flex h-7 items-center">
          <select
            aria-label="Connection type"
            value={edgeStyle}
            onChange={(event) =>
              applyEdgeStyle(event.target.value as EdgeStyle)
            }
            className="h-7 appearance-none rounded-md border border-border bg-bg-secondary pl-2 pr-5 text-xs text-text outline-none transition-colors hover:bg-bg-muted"
          >
            {EDGE_STYLES.map((style) => (
              <option key={style.value} value={style.value}>
                {style.label}
              </option>
            ))}
          </select>
          <ChevronDownIcon className="pointer-events-none absolute right-1 h-3 w-3 stroke-[1.8] text-text-muted" />
        </div>
        <span className="hidden text-2xs text-text-muted sm:inline">
          Select to restyle · drag to connect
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
          onSelectionChange={onSelectionChange}
          onlyRenderVisibleElements
          fitView
          fitViewOptions={{ padding: 0.3, maxZoom: 1 }}
          onInit={(instance) => {
            window.requestAnimationFrame(() =>
              instance.fitView({ padding: 0.3, maxZoom: 1 }),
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
