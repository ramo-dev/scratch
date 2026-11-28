import {
  useCallback,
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
import type { DrawingLanguage } from "../../lib/drawings";
import { parseDrawingJson } from "../../lib/drawings";
import { Button } from "../ui";

if (typeof window !== "undefined") {
  const excalidrawWindow = window as unknown as {
    EXCALIDRAW_ASSET_PATH?: string;
  };
  if (!excalidrawWindow.EXCALIDRAW_ASSET_PATH) {
    excalidrawWindow.EXCALIDRAW_ASSET_PATH = "/excalidraw-assets/";
  }
}

interface DrawingEditorProps {
  kind: DrawingLanguage;
  initialJson: string;
  onSave: (json: string) => void;
  onClose: () => void;
}

function ExcalidrawPanel({
  initialJson,
  onSave,
}: {
  initialJson: string;
  onSave: (json: string) => void;
}) {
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
    [parsed],
  );
  const stateRef = useRef(initialData);
  const isDark = document.documentElement.classList.contains("dark");

  const save = useCallback(async () => {
    const { elements, appState, files } = stateRef.current;
    try {
      const svg = await exportToSvg({
        elements: elements as never,
        appState: {
          ...(appState as object),
          exportWithDarkMode: isDark,
        } as never,
        files: files as never,
      });
      const preview = new XMLSerializer().serializeToString(svg);
      const json = JSON.parse(
        serializeAsJSON(
          elements as never,
          appState as never,
          files as never,
          "local",
        ),
      ) as Record<string, unknown>;
      json.scratchPreview = preview;
      onSave(JSON.stringify(json, null, 2));
    } catch (error) {
      console.error("Could not export drawing:", error);
      onSave(initialJson);
    }
  }, [initialJson, isDark, onSave]);

  return (
    <>
      <div className="min-h-0 flex-1 overflow-hidden">
        <Excalidraw
          initialData={initialData as never}
          theme={isDark ? "dark" : "light"}
          onChange={(elements, appState, files) => {
            stateRef.current = {
              elements: elements as never[],
              appState: appState as never,
              files: files as never,
            };
          }}
        />
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
        <Button size="sm" variant="primary" onClick={() => void save()}>
          Save drawing
        </Button>
      </div>
    </>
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

function FlowPanel({
  initialJson,
  onSave,
}: {
  initialJson: string;
  onSave: (json: string) => void;
}) {
  const parsed = useMemo(() => parseDrawingJson(initialJson), [initialJson]);
  const [nodes, setNodes] = useState<Node[]>(
    (Array.isArray(parsed?.nodes) ? parsed.nodes : []) as Node[],
  );
  const [edges, setEdges] = useState<Edge[]>(
    (Array.isArray(parsed?.edges) ? parsed.edges : []) as Edge[],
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
    <>
      <div className="flex items-center gap-2 border-b border-border px-4 py-2">
        <Button size="sm" variant="outline" onClick={addNode}>
          Add node
        </Button>
        <span className="text-xs text-text-muted">
          Drag nodes, connect handles, double-click a node to rename.
        </span>
      </div>
      <div className="min-h-0 flex-1">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          fitView
        >
          <Background />
          <Controls />
        </ReactFlow>
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
        <Button
          size="sm"
          variant="primary"
          onClick={() =>
            onSave(
              JSON.stringify({ type: "flow", nodes, edges }, null, 2),
            )
          }
        >
          Save diagram
        </Button>
      </div>
    </>
  );
}

export default function DrawingEditor({
  kind,
  initialJson,
  onSave,
  onClose,
}: DrawingEditorProps) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
      <div className="flex h-[88vh] w-full max-w-[1200px] flex-col overflow-hidden rounded-lg border border-border bg-bg shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <div className="text-sm font-medium text-text">
              {kind === "excalidraw" ? "Drawing" : "Diagram"}
            </div>
            <div className="text-xs text-text-muted">
              {kind === "excalidraw"
                ? "Sketch prototypes and architecture on an Excalidraw canvas."
                : "Structured node/edge architecture diagram."}
            </div>
          </div>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </div>
        {kind === "excalidraw" ? (
          <ExcalidrawPanel initialJson={initialJson} onSave={onSave} />
        ) : (
          <ReactFlowProvider>
            <FlowPanel initialJson={initialJson} onSave={onSave} />
          </ReactFlowProvider>
        )}
      </div>
    </div>
  );
}
