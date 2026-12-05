import { RiArrowLeftSLine, RiCalendarLine, RiAddLine } from "@remixicon/react";
import { useCallback } from "react";
import { useNotes } from "../../context/NotesContext";
import { Button } from "../ui/Button";
import { NotesCalendar } from "./NotesCalendar";

interface CalendarPageProps {
  onClose: () => void;
}

export function CalendarPage({ onClose }: CalendarPageProps) {
  const { createNote, selectNote } = useNotes();

  const handleCreateNote = useCallback(async () => {
    await createNote();
    onClose();
  }, [createNote, onClose]);

  const handleOpenNote = useCallback(
    async (noteId: string) => {
      await selectNote(noteId);
      onClose();
    },
    [onClose, selectNote],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-bg">
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-border px-3">
        <div className="flex min-w-0 items-center gap-2">
          <button
            aria-label="Back to notes"
            className="flex size-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-bg-muted hover:text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            onClick={onClose}
            type="button"
          >
            <RiArrowLeftSLine className="size-5" />
          </button>
          <span className="flex items-center gap-1.5 text-sm font-medium text-text">
            <RiCalendarLine className="size-4 text-text-muted" />
            Calendar
          </span>
          <span className="hidden text-xs text-text-muted sm:inline">
            Notes by the day you last edited them
          </span>
        </div>
        <Button onClick={handleCreateNote} size="sm" variant="secondary">
          <RiAddLine className="mr-1 size-4" />
          New note
        </Button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          <NotesCalendar onOpenNote={handleOpenNote} />
        </div>
      </div>
    </div>
  );
}
