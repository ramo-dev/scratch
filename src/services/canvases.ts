import { invoke } from "../lib/bridge";
import type {
  CanvasDocument,
  CanvasKind,
  CanvasMetadata,
  CanvasWriteResult,
} from "../types/note";

export async function listCanvases(): Promise<CanvasMetadata[]> {
  return invoke("list_canvases");
}

export async function readCanvas(id: string): Promise<CanvasDocument> {
  return invoke("read_canvas", { id });
}

/** Lightweight lookup for previews/embeds: metadata only, never the scene. */
export async function readCanvasMetadata(id: string): Promise<CanvasMetadata> {
  return invoke("read_canvas_metadata", { id });
}

export async function createCanvas(input: {
  kind: CanvasKind;
  title?: string;
  folder?: string;
  scene?: string;
}): Promise<CanvasDocument> {
  return invoke("create_canvas", input);
}

export async function saveCanvas(input: {
  id: string;
  scene: string;
  preview?: string | null;
  title?: string;
  folder?: string;
}): Promise<CanvasWriteResult> {
  return invoke("save_canvas", input);
}

export async function deleteCanvas(id: string): Promise<void> {
  return invoke("delete_canvas", { id });
}
