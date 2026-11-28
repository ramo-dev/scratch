/** Drawing blocks are plain fenced code blocks (`excalidraw` / `flow`) with JSON. */

export type DrawingLanguage = "excalidraw" | "flow";

export const EXCALIDRAW_EMPTY_SCENE = {
  type: "excalidraw",
  version: 2,
  source: "scratch",
  elements: [],
  appState: { viewBackgroundColor: "#ffffff", gridSize: 20 },
  files: {},
};

export const FLOW_STARTER = {
  type: "flow",
  nodes: [
    {
      id: "client",
      type: "scratch",
      position: { x: 40, y: 40 },
      data: { label: "Client" },
      width: 170,
      height: 64,
    },
    {
      id: "api",
      type: "scratch",
      position: { x: 300, y: 40 },
      data: { label: "API" },
      width: 170,
      height: 64,
    },
    {
      id: "db",
      type: "scratch",
      position: { x: 560, y: 40 },
      data: { label: "Database" },
      width: 170,
      height: 64,
    },
  ],
  edges: [
    { id: "e1", source: "client", target: "api", type: "smoothstep" },
    { id: "e2", source: "api", target: "db", type: "smoothstep" },
  ],
};

export function makeExcalidrawJson(): string {
  return JSON.stringify(EXCALIDRAW_EMPTY_SCENE, null, 2);
}

export function makeFlowJson(): string {
  return JSON.stringify(FLOW_STARTER, null, 2);
}

export function parseDrawingJson(text: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function excalidrawPreviewUri(
  preview: string | undefined | null,
): string | null {
  if (!preview) return null;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(preview)}`;
}

function escapeXml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

interface FlowNode {
  id: string;
  position?: { x?: number; y?: number };
  width?: number;
  height?: number;
  data?: { label?: string; shape?: string };
}

interface FlowEdge {
  source: string;
  target: string;
  type?: string;
  label?: string;
  data?: { arrow?: string };
}

/** Lightweight static SVG preview for React Flow JSON (no React instance per block). */
export function flowPreviewSvg(data: Record<string, unknown>): string | null {
  const nodes = Array.isArray(data.nodes) ? (data.nodes as FlowNode[]) : [];
  if (nodes.length === 0) return null;
  const edges = Array.isArray(data.edges) ? (data.edges as FlowEdge[]) : [];
  const width = 170;
  const height = 64;
  const boxes = nodes.map((node, index) => ({
    id: node.id,
    label: String(node.data?.label ?? index + 1),
    shape: String(node.data?.shape ?? "rounded"),
    x: Number(node.position?.x ?? index * 210),
    y: Number(node.position?.y ?? 0),
    w: Number(node.width ?? width),
    h: Number(node.height ?? height),
  }));
  const minX = Math.min(...boxes.map((b) => b.x)) - 24;
  const minY = Math.min(...boxes.map((b) => b.y)) - 24;
  const maxX = Math.max(...boxes.map((b) => b.x + b.w)) + 24;
  const maxY = Math.max(...boxes.map((b) => b.y + b.h)) + 24;
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const edgeSvg = edges
    .map((edge) => {
      const from = byId.get(edge.source);
      const to = byId.get(edge.target);
      if (!from || !to) return "";
      const x1 = from.x + from.w;
      const y1 = from.y + from.h / 2;
      const x2 = to.x;
      const y2 = to.y + to.h / 2;
      const mid = (x1 + x2) / 2;
      let d: string;
      if (edge.type === "straight") {
        d = `M ${x1} ${y1} L ${x2} ${y2}`;
      } else if (edge.type === "step") {
        d = `M ${x1} ${y1} H ${mid} V ${y2} H ${x2}`;
      } else {
        d = `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`;
      }
      const arrow = edge.data?.arrow ?? "end";
      const markerEnd = arrow === "none" ? "" : ' marker-end="url(#arrow)"';
      const markerStart =
        arrow === "both" ? ' marker-start="url(#arrow)"' : "";
      const label = edge.label
        ? `<text x="${mid}" y="${(y1 + y2) / 2 - 6}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" fill="#475569">${escapeXml(edge.label)}</text>`
        : "";
      return `<path d="${d}" fill="none" stroke="#64748b" stroke-width="1.5"${markerStart}${markerEnd}/>${label}`;
    })
    .join("");
  const nodeSvg = boxes
    .map((box) => {
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      const fill = `fill="#ffffff" stroke="#94a3b8" stroke-width="1.5"`;
      let shapeEl: string;
      if (box.shape === "ellipse") {
        shapeEl = `<ellipse cx="${cx}" cy="${cy}" rx="${box.w / 2}" ry="${box.h / 2}" ${fill}/>`;
      } else if (box.shape === "diamond") {
        shapeEl = `<polygon points="${cx},${box.y} ${box.x + box.w},${cy} ${cx},${box.y + box.h} ${box.x},${cy}" ${fill}/>`;
      } else if (box.shape === "hexagon") {
        shapeEl = `<polygon points="${box.x + box.w * 0.25},${box.y} ${box.x + box.w * 0.75},${box.y} ${box.x + box.w},${cy} ${box.x + box.w * 0.75},${box.y + box.h} ${box.x + box.w * 0.25},${box.y + box.h} ${box.x},${cy}" ${fill}/>`;
      } else if (box.shape === "parallelogram") {
        shapeEl = `<polygon points="${box.x + box.w * 0.18},${box.y} ${box.x + box.w},${box.y} ${box.x + box.w * 0.82},${box.y + box.h} ${box.x},${box.y + box.h}" ${fill}/>`;
      } else if (box.shape === "cylinder") {
        shapeEl = `<g><path d="M${box.x} ${box.y + box.h * 0.22} L${box.x} ${box.y + box.h * 0.78} C${box.x} ${box.y + box.h * 0.93} ${box.x + box.w * 0.22} ${box.y + box.h} ${cx} ${box.y + box.h} C${box.x + box.w * 0.78} ${box.y + box.h} ${box.x + box.w} ${box.y + box.h * 0.93} ${box.x + box.w} ${box.y + box.h * 0.78} L${box.x + box.w} ${box.y + box.h * 0.22}" ${fill}/><ellipse cx="${cx}" cy="${box.y + box.h * 0.22}" rx="${box.w / 2}" ry="${box.h * 0.13}" ${fill}/></g>`;
      } else {
        const rx = box.shape === "rectangle" ? 0 : 6;
        shapeEl = `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="${rx}" ${fill}/>`;
      }
      return `<g>${shapeEl}<text x="${cx}" y="${cy + 5}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13" fill="#0f172a">${escapeXml(box.label)}</text></g>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${maxX - minX} ${maxY - minY}" width="${maxX - minX}" height="${maxY - minY}"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b"/></marker></defs>${edgeSvg}${nodeSvg}</svg>`;
}

export function flowPreviewUri(data: Record<string, unknown>): string | null {
  const svg = flowPreviewSvg(data);
  return svg
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
    : null;
}
