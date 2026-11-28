import type { LayoutSection } from "./editorLayout";

/** Shared drag payload so every surface (toolbar, layout popover, slash menu) interoperates. */
export const TOOL_DRAG_MIME = "application/x-scratch-tool";

export interface ToolDragPayload {
  section: LayoutSection;
  id: string;
}

export function setToolDragData(
  dataTransfer: DataTransfer | null,
  payload: ToolDragPayload,
): void {
  dataTransfer?.setData(TOOL_DRAG_MIME, JSON.stringify(payload));
  dataTransfer?.setData("text/plain", payload.id);
  if (dataTransfer) dataTransfer.effectAllowed = "move";
}

export function getToolDragData(
  dataTransfer: DataTransfer | null,
): ToolDragPayload | null {
  const raw = dataTransfer?.getData(TOOL_DRAG_MIME);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ToolDragPayload>;
    if (
      typeof parsed.id === "string" &&
      (parsed.section === "toolbar" ||
        parsed.section === "bubble" ||
        parsed.section === "slash")
    ) {
      return { id: parsed.id, section: parsed.section };
    }
  } catch {
    // Ignore foreign drag payloads.
  }
  return null;
}


export function hasToolDrag(dataTransfer: DataTransfer | null): boolean {
  return (
    !!dataTransfer &&
    Array.from(dataTransfer.types ?? []).includes(TOOL_DRAG_MIME)
  );
}


let liveRegion: HTMLDivElement | null = null;

/** Announce a drag/reorder change to screen readers. */
export function announce(message: string): void {
  if (typeof document === "undefined") return;
  if (!liveRegion) {
    liveRegion = document.createElement("div");
    liveRegion.setAttribute("role", "status");
    liveRegion.setAttribute("aria-live", "polite");
    liveRegion.className = "sr-only";
    document.body.appendChild(liveRegion);
  }
  liveRegion.textContent = "";
  window.setTimeout(() => {
    if (liveRegion) liveRegion.textContent = message;
  }, 30);
}
