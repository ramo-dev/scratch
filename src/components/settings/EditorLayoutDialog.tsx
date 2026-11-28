import { useEffect, useMemo, useState } from "react";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useTheme } from "../../context/ThemeContext";
import {
  SECTION_ITEMS,
  SECTION_LABELS,
  defaultEditorLayout,
  getEditorLayout,
  normalizeEditorLayout,
  type EditorLayout,
  type LayoutSection,
} from "../../lib/editorLayout";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Checkbox,
} from "../ui";

const SECTIONS: LayoutSection[] = ["toolbar", "bubble", "slash"];

interface SortableRowProps {
  id: string;
  label: string;
  visible: boolean;
  onToggle: (visible: boolean) => void;
}

function SortableRow({ id, label, visible, onToggle }: SortableRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-2 rounded-md border border-border bg-bg-secondary px-2 py-1.5 ${
        isDragging ? "opacity-60 shadow-lg" : ""
      } ${visible ? "" : "opacity-50"}`}
    >
      <button
        type="button"
        className="cursor-grab touch-none px-0.5 text-text-muted hover:text-text active:cursor-grabbing"
        aria-label={`Drag ${label}`}
        {...attributes}
        {...listeners}
      >
        ⠿
      </button>
      <span className="flex-1 truncate text-xs text-text">{label}</span>
      <Checkbox
        checked={visible}
        onCheckedChange={(checked) => onToggle(checked === true)}
        aria-label={`Show ${label}`}
      />
    </div>
  );
}

export function EditorLayoutDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { setEditorLayout } = useTheme();
  const [tab, setTab] = useState<LayoutSection>("toolbar");
  const [layout, setLayout] = useState<EditorLayout>(() =>
    normalizeEditorLayout(getEditorLayout()),
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setLayout(normalizeEditorLayout(getEditorLayout()));
  }, [open]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );

  const section = layout[tab];
  const items = SECTION_ITEMS[tab];
  const hidden = useMemo(() => new Set(section.hidden), [section.hidden]);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setLayout((prev) => {
      const currentOrder = prev[tab].order;
      const oldIndex = currentOrder.indexOf(String(active.id));
      const newIndex = currentOrder.indexOf(String(over.id));
      if (oldIndex < 0 || newIndex < 0) return prev;
      return {
        ...prev,
        [tab]: {
          ...prev[tab],
          order: arrayMove(currentOrder, oldIndex, newIndex),
        },
      };
    });
  };

  const toggleVisible = (id: string, visible: boolean) => {
    setLayout((prev) => {
      const hiddenIds = new Set(prev[tab].hidden);
      if (visible) hiddenIds.delete(id);
      else hiddenIds.add(id);
      return {
        ...prev,
        [tab]: { ...prev[tab], hidden: [...hiddenIds] },
      };
    });
  };

  const resetSection = () => {
    setLayout((prev) => ({ ...prev, [tab]: defaultEditorLayout()[tab] }));
  };

  const save = async () => {
    setSaving(true);
    try {
      await setEditorLayout(layout);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>Toolbars &amp; slash menu</AlertDialogTitle>
          <AlertDialogDescription className="-mt-1">
            Drag items to reorder them, uncheck to hide. Changes apply to the
            editor and persist in your settings.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="flex gap-1 rounded-md bg-bg-muted/60 p-1">
          {SECTIONS.map((sectionId) => (
            <button
              key={sectionId}
              type="button"
              className={`flex-1 rounded px-2 py-1 text-xs transition-colors ${
                tab === sectionId
                  ? "bg-bg text-text shadow-sm"
                  : "text-text-muted hover:text-text"
              }`}
              onClick={() => setTab(sectionId)}
            >
              {SECTION_LABELS[sectionId]}
            </button>
          ))}
        </div>

        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={section.order} strategy={verticalListSortingStrategy}>
            <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
              {section.order.map((id) => {
                const item = items.find((candidate) => candidate.id === id);
                if (!item) return null;
                return (
                  <SortableRow
                    key={id}
                    id={id}
                    label={item.label}
                    visible={!hidden.has(id)}
                    onToggle={(visible) => toggleVisible(id, visible)}
                  />
                );
              })}
            </div>
          </SortableContext>
        </DndContext>

        <AlertDialogFooter>
          <Button
            size="sm"
            variant="ghost"
            className="mr-auto"
            onClick={resetSection}
          >
            Reset section
          </Button>
          <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
          <Button size="sm" variant="primary" disabled={saving} onClick={save}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
