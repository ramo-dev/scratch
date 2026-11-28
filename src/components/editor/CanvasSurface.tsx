import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  Excalidraw,
  exportToSvg,
  serializeAsJSON,
} from "@excalidraw/excalidraw";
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
import { Button } from "../ui";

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
}

const CHANGE_DEBOUNCE_MS = 550;

function ExcalidrawSurface({
  initialJson,
  onChange,
  className,
}: Pick<CanvasSurfaceProps, "initialJson" | "onChange" | "className">) {
  const parsed = useMemo(() => parseDrawingJson(initialJson), [initialJson]);
  const initialData = useMemo(
    () => ({
      elements: (parsed?.elements as never[]) ?? [],
      appState: {
        viewBackgroundColor: "#ffffff",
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
  const isDark = document.documentElement.classList.contains("dark");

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
      onChange(JSON.stringify(json, null, 2), preview);
    } catch (error) {
      console.error("Could not serialize drawing:", error);
    }
  }, [isDark, onChange]);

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

  return (
    <div className={className}>
      <div className="h-full min-h-0 overflow-hidden">
        <Excalidraw
          initialData={initialData as never}
          theme={isDark ? "dark" : "light"}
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
}: Pick<CanvasSurfaceProps, "initialJson" | "onChange" | "className">) {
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
  const timerRef = useRef<number | null>(null);

  const schedule = useCallback(
    (nextNodes: Node[], nextEdges: Edge[]) => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        const payload = { type: "flow", nodes: nextNodes, edges: nextEdges };
        onChange(
          JSON.stringify(payload, null, 2),
          flowPreviewSvg(payload) ?? undefined,
        );
      }, CHANGE_DEBOUNCE_MS);
    },
    [onChange],
  );

  const update = useCallback(
    (nextNodes: Node[], nextEdges: Edge[]) => {
      setNodes(nextNodes);
      setEdges(nextEdges);
      schedule(nextNodes, nextEdges);
    },
    [schedule],
  );

  const onNodesChange = useCallback(
    (changes: NodeChangeset<Node>) => {
      setNodes((current) => {
        const next = changes.applyTo(current);
        schedule(next, edges);
        return next;
      });
    },
    [edges, schedule],
  );
  const onEdgesChange = useCallback(
    (changes: EdgeChangeset<Edge>) => {
      setEdges((current) => {
        const next = changes.applyTo(current);
        schedule(nodes, next);
        return next;
      });
    },
    [nodes, schedule],
  );
  const onConnect = useCallback(
    (connection: Connection) => {
      const next = addEdge(
        { ...connection, type: "smoothstep" },
        edges,
      );
      update(nodes, next);
    },
    [edges, nodes, update],
  );

  const addNode = () => {
    const id = `node_${Date.now().toString(36)}`;
    const next = [
      ...nodes,
      {
        id,
        type: "scratch",
        position: {
          x: 80 + (nodes.length % 4) * 40,
          y: 80 + (nodes.length % 3) * 60,
        },
        data: { label: "New node" },
      },
    ];
    update(next, edges);
  };

  return (
    <div className={className}>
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
