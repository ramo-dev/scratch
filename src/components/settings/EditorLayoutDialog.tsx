import { useEffect, useState } from "react";
import {
  SECTION_ITEMS,
  SECTION_LABELS,
  moveTool,
  setToolHidden,
  useEditorLayout,
  type LayoutSection,
} from "../../lib/editorLayout";
import { getToolDragData, hasToolDrag, setToolDragData } from "../../lib/toolDrag";
import { CheckSquareIcon, CommentIcon, PilcrowIcon, PlusIcon, XIcon } from "../icons";
import { toolIcon } from "../editor/toolIcons";

const SECTIONS: LayoutSection[] = ["toolbar", "bubble", "slash"];

const TAB_ICONS: Record<LayoutSection, React.ReactNode> = {
  toolbar: <CheckSquareIcon className="w-3.5 h-3.5 stroke-[1.7]" />,
  bubble: <CommentIcon className="w-3.5 h-3.5 stroke-[1.7]" />,
  slash: <PilcrowIcon className="w-3.5 h-3.5 stroke-[1.7]" />,
};

export function EditorLayoutDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const layout = useEditorLayout();
  const [tab, setTab] = useState<LayoutSection>("toolbar");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  if (!open) return null;

  const section = layout[tab];
  const items = SECTION_ITEMS[tab];
  const hidden = new Set(section.hidden);
  const visibleItems = section.order.filter((id) => !hidden.has(id));
  const hiddenItems = items.filter((item) => hidden.has(item.id));

  const toolbarDrop = (
    event: React.DragEvent,
    beforeId: string | null,
  ) => {
    const payload = getToolDragData(event.dataTransfer);
    if (!payload || payload.section !== tab) return;
    event.preventDefault();
    event.stopPropagation();
    moveTool(tab, payload.id, beforeId);
  };

  return (
    <div className="fixed inset-0 z-50" role="presentation">
      <div className="absolute inset-0" onClick={() => onOpenChange(false)} />
      <div
        role="dialog"
        aria-label="Customize toolbars and slash menu"
        className="absolute right-4 top-14 z-10 w-[600px] max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-bg p-4 shadow-2xl"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-text">Customize tools</div>
            <div className="text-xs text-text-muted">
              Drag tools onto the toolbar, or arrange them here. Changes save
              automatically.
            </div>
          </div>
          <button
            type="button"
            aria-label="Close customize tools"
            className="rounded p-1 text-text-muted hover:bg-bg-muted hover:text-text"
            onClick={() => onOpenChange(false)}
          >
            <XIcon className="w-4 h-4 stroke-[1.8]" />
          </button>
        </div>

        <div className="mb-3 flex gap-1 rounded-md bg-bg-muted/60 p-1">
          {SECTIONS.map((sectionId) => (
            <button
              key={sectionId}
              type="button"
              className={`flex flex-1 items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs transition-colors ${
                tab === sectionId
                  ? "bg-bg text-text shadow-sm"
                  : "text-text-muted hover:text-text"
              }`}
              onClick={() => setTab(sectionId)}
            >
              {TAB_ICONS[sectionId]}
              {SECTION_LABELS[sectionId]}
            </button>
          ))}
        </div>

        <div
          className="grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto rounded-lg border border-border/60 p-2"
          onDragOver={(event) => {
            if (hasToolDrag(event.dataTransfer)) event.preventDefault();
          }}
          onDrop={(event) => toolbarDrop(event, null)}
        >
          {visibleItems.map((id) => {
            const item = items.find((candidate) => candidate.id === id);
            if (!item) return null;
            return (
              <div
                key={id}
                draggable
                onDragStart={(event) =>
                  setToolDragData(event.dataTransfer, { section: tab, id })
                }
                onDragOver={(event) => {
                  if (hasToolDrag(event.dataTransfer)) event.preventDefault();
                }}
                onDrop={(event) => toolbarDrop(event, id)}
                className="group flex cursor-grab items-center gap-2 rounded-md border border-border bg-bg-secondary px-2 py-1.5 active:cursor-grabbing"
              >
                <span className="text-text-muted">{toolIcon(id)}</span>
                <span className="flex-1 truncate text-xs text-text">
                  {item.label}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${item.label}`}
                  className="rounded p-0.5 text-text-muted opacity-0 transition-opacity hover:bg-bg-muted hover:text-text group-hover:opacity-100"
                  onClick={() => setToolHidden(tab, id, true)}
                >
                  <XIcon className="w-3.5 h-3.5 stroke-[1.8]" />
                </button>
              </div>
            );
          })}
          {visibleItems.length === 0 && (
            <div className="col-span-2 py-6 text-center text-xs text-text-muted">
              Everything is hidden — add a tool below.
            </div>
          )}
        </div>

        <div className="mt-3">
          <div className="mb-1.5 text-2xs font-medium uppercase tracking-wide text-text-muted">
            Available tools
          </div>
          <div className="flex flex-wrap gap-1.5">
            {hiddenItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="flex items-center gap-1.5 rounded-full border border-border bg-bg-secondary px-2.5 py-1 text-xs text-text-muted transition-colors hover:border-accent/50 hover:text-text"
                onClick={() => setToolHidden(tab, item.id, false)}
              >
                <PlusIcon className="w-3 h-3 stroke-[1.8]" />
                {toolIcon(item.id)}
                {item.label}
              </button>
            ))}
            {hiddenItems.length === 0 && (
              <span className="text-xs text-text-muted">
                All tools are already on this surface.
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
