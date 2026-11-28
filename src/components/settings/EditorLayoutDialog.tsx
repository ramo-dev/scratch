import { useEffect, useMemo, useRef, useState } from "react";
import {
  SECTION_ITEMS,
  SECTION_LABELS,
  categoryOf,
  defaultEditorLayout,
  persistEditorLayout,
  setToolHidden,
  useEditorLayout,
  type LayoutItem,
  type LayoutSection,
  type ToolCategory,
} from "../../lib/editorLayout";
import {
  announce,
  getToolDragData,
  hasToolDrag,
  setToolDragData,
} from "../../lib/toolDrag";
import { CheckIcon, PlusIcon, SettingsIcon, XIcon } from "../icons";
import { toolIcon } from "../editor/toolIcons";

const SECTIONS: LayoutSection[] = ["toolbar", "bubble", "slash"];
const CATEGORY_ORDER: ToolCategory[] = ["Text", "Headings", "Blocks", "Insert", "Align"];

export function EditorLayoutDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const layout = useEditorLayout();
  const [tab, setTab] = useState<LayoutSection>("toolbar");
  const panelRef = useRef<HTMLDivElement>(null);

  // Move focus in on open, and back to the customize button on close.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const first = panelRef.current?.querySelector<HTMLElement>(
      "[data-tool-tile]",
    );
    first?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onOpenChange(false);
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target || panelRef.current?.contains(target)) return;
      // Keep the popover open while a toolbar tool is being dragged onto it.
      if (target.closest('[data-tool-id], [role="toolbar"]')) return;
      onOpenChange(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown, true);
      previous?.focus?.();
    };
  }, [open, onOpenChange]);

  const section = layout[tab];
  const hidden = useMemo(() => new Set(section.hidden), [section.hidden]);
  const visible = useMemo(
    () => new Set(section.order.filter((id) => !hidden.has(id))),
    [section.order, hidden],
  );

  const grouped = useMemo(() => {
    const groups = new Map<ToolCategory, LayoutItem[]>();
    for (const item of SECTION_ITEMS[tab]) {
      const category = categoryOf(item.id);
      const bucket = groups.get(category) ?? [];
      bucket.push(item);
      groups.set(category, bucket);
    }
    return CATEGORY_ORDER.map((category) => ({
      category,
      items: groups.get(category) ?? [],
    })).filter((group) => group.items.length > 0);
  }, [tab]);

  if (!open) return null;

  const toggle = (item: LayoutItem) => {
    const remove = visible.has(item.id);
    setToolHidden(tab, item.id, remove);
    announce(
      `${item.label} ${remove ? "removed from" : "added to"} ${SECTION_LABELS[tab]}`,
    );
  };

  return (
    <div className="fixed inset-0 z-50 pointer-events-none" role="presentation">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="false"
        aria-label="Customize tools"
        className="tool-popover pointer-events-auto absolute right-4 top-[4.5rem] z-10 flex max-h-[calc(100vh-6rem)] w-[680px] max-w-[calc(100vw-2rem)] flex-col rounded-xl border border-border bg-bg p-4 shadow-2xl"
        onDragOver={(event) => {
          if (hasToolDrag(event.dataTransfer)) event.preventDefault();
        }}
        onDrop={(event) => {
          const payload = getToolDragData(event.dataTransfer);
          if (!payload) return;
          event.preventDefault();
          const target =
            payload.section === "toolbar" ? "toolbar" : payload.section;
          setToolHidden(target, payload.id, true);
          announce("Tool removed");
        }}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-sm font-medium text-text">
              <SettingsIcon className="w-4 h-4 stroke-[1.6]" />
              Customize tools
            </div>
            <div className="mt-0.5 text-xs text-text-muted">
              Click a tool to add or remove it. Drag tools onto the toolbar to
              place them, or drag a toolbar tool here to remove it.
            </div>
          </div>
          <button
            type="button"
            aria-label="Close customize tools"
            className="rounded p-1 text-text-muted transition-colors hover:bg-bg-muted hover:text-text"
            onClick={() => onOpenChange(false)}
          >
            <XIcon className="w-4 h-4 stroke-[1.8]" />
          </button>
        </div>

        <div
          className="mb-3 flex gap-1 rounded-md bg-bg-muted/60 p-1"
          role="tablist"
          aria-label="Tool surfaces"
        >
          {SECTIONS.map((sectionId) => (
            <button
              key={sectionId}
              type="button"
              role="tab"
              aria-selected={tab === sectionId}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs transition-colors ${
                tab === sectionId
                  ? "bg-bg text-text shadow-sm"
                  : "text-text-muted hover:text-text"
              }`}
              onClick={() => setTab(sectionId)}
            >
              {toolIcon(
                sectionId === "toolbar"
                  ? "bold"
                  : sectionId === "bubble"
                    ? "comment"
                    : "text",
              )}
              {SECTION_LABELS[sectionId]}
              <span className="text-2xs text-text-muted">
                {
                  layout[sectionId].order.filter(
                    (id) => !layout[sectionId].hidden.includes(id),
                  ).length
                }
              </span>
            </button>
          ))}
        </div>

        <div className="-mr-1 flex-1 space-y-3 overflow-y-auto pr-1">
          {grouped.map(({ category, items }) => (
            <div key={category}>
              <div className="mb-1 text-2xs font-medium uppercase tracking-wide text-text-muted">
                {category}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {items.map((item) => {
                  const isActive = visible.has(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-tool-tile
                      draggable
                      aria-pressed={isActive}
                      aria-label={`${isActive ? "Remove" : "Add"} ${item.label}`}
                      title={`${isActive ? "Remove" : "Add"} ${item.label}`}
                      onDragStart={(event) =>
                        setToolDragData(event.dataTransfer, {
                          section: tab,
                          id: item.id,
                        })
                      }
                      onClick={() => toggle(item)}
                      className={`tool-tile group flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition-colors ${
                        isActive
                          ? "border-accent/40 bg-accent/10 text-text"
                          : "border-border bg-bg-secondary text-text-muted hover:border-accent/30 hover:text-text"
                      }`}
                    >
                      <span
                        className={
                          isActive ? "text-accent" : "text-text-muted"
                        }
                      >
                        {toolIcon(item.id)}
                      </span>
                      <span className="max-w-28 truncate">{item.label}</span>
                      <span className="ml-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full">
                        {isActive ? (
                          <CheckIcon className="w-3.5 h-3.5 text-accent" />
                        ) : (
                          <PlusIcon className="w-3 h-3 text-text-muted/60" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 flex items-center justify-between border-t border-border pt-2">
          <span className="text-2xs text-text-muted">
            {visible.size} of {SECTION_ITEMS[tab].length} shown · changes save
            automatically
          </span>
          <button
            type="button"
            className="rounded px-2 py-1 text-xs text-text-muted transition-colors hover:bg-bg-muted hover:text-text"
            onClick={() => {
              void persistEditorLayout(defaultEditorLayout());
              announce("Toolbars and colours reset to defaults");
            }}
          >
            Reset all
          </button>
        </div>
      </div>
    </div>
  );
}
