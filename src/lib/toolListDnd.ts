import { useCallback, useEffect, useState } from "react";
import { moveTool, type LayoutSection } from "./editorLayout";
import {
  announce,
  getToolDragData,
  hasToolDrag,
  setToolDragData,
} from "./toolDrag";

/**
 * Native drag-and-drop reordering for any list of tools marked with
 * `data-tool-id`. Shared by the selection popover and the slash menu so every
 * surface reorders in place with the same marker/announcement behaviour.
 */
export function useToolListDnd(
  section: LayoutSection,
): (node: HTMLElement | null) => void {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const setRef = useCallback((node: HTMLElement | null) => {
    setContainer(node);
  }, []);

  useEffect(() => {
    if (!container) return;

    const markDraggable = () => {
      container
        .querySelectorAll<HTMLElement>("[data-tool-id]")
        .forEach((el) => {
          el.draggable = true;
          el.style.cursor = "grab";
        });
    };
    markDraggable();
    const observer = new MutationObserver(markDraggable);
    observer.observe(container, { childList: true, subtree: true });

    let draggedId: string | null = null;
    const clearMarkers = () => {
      container
        .querySelectorAll(".tool-drop-before, .tool-drop-after")
        .forEach((el) =>
          el.classList.remove("tool-drop-before", "tool-drop-after"),
        );
    };

    const onDragStart = (event: DragEvent) => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        "[data-tool-id]",
      );
      draggedId = target?.dataset.toolId ?? null;
      if (!draggedId) return;
      setToolDragData(event.dataTransfer, { section, id: draggedId });
      target?.style.setProperty("opacity", "0.45");
    };

    const onDragEnd = () => {
      draggedId = null;
      clearMarkers();
      container.querySelectorAll<HTMLElement>("[data-tool-id]").forEach((el) => {
        el.style.removeProperty("opacity");
      });
    };

    const onDragOver = (event: DragEvent) => {
      if (!hasToolDrag(event.dataTransfer)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      clearMarkers();
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        "[data-tool-id]",
      );
      if (!target || target.dataset.toolId === draggedId) return;
      const rect = target.getBoundingClientRect();
      const vertical = rect.height >= rect.width;
      const before = vertical
        ? event.clientY < rect.top + rect.height / 2
        : event.clientX < rect.left + rect.width / 2;
      target.classList.add(before ? "tool-drop-before" : "tool-drop-after");
    };

    const onDrop = (event: DragEvent) => {
      const payload = getToolDragData(event.dataTransfer);
      if (!payload || payload.section !== section) return;
      event.preventDefault();
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        "[data-tool-id]",
      );
      const after = target?.classList.contains("tool-drop-after");
      clearMarkers();
      if (target?.dataset.toolId === payload.id) return;
      let beforeId = target?.dataset.toolId ?? null;
      if (after && beforeId) {
        const targetEl = target;
        const siblings = Array.from(
          container.querySelectorAll<HTMLElement>("[data-tool-id]"),
        );
        const index = targetEl ? siblings.indexOf(targetEl) : -1;
        beforeId = siblings[index + 1]?.dataset.toolId ?? null;
      }
      moveTool(section, payload.id, beforeId);
      announce("Tool moved");
    };

    const onDragLeave = (event: DragEvent) => {
      const related = event.relatedTarget as Node | null;
      if (related && container.contains(related)) return;
      clearMarkers();
    };

    container.addEventListener("dragstart", onDragStart);
    container.addEventListener("dragend", onDragEnd);
    container.addEventListener("dragover", onDragOver);
    container.addEventListener("dragleave", onDragLeave);
    container.addEventListener("drop", onDrop);
    return () => {
      observer.disconnect();
      container.removeEventListener("dragstart", onDragStart);
      container.removeEventListener("dragend", onDragEnd);
      container.removeEventListener("dragover", onDragOver);
      container.removeEventListener("dragleave", onDragLeave);
      container.removeEventListener("drop", onDrop);
    };
  }, [section, container]);

  return setRef;
}
