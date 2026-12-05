import {
  RiCalendarLine,
  RiCloseLine,
  RiExternalLinkLine,
  RiFileTextLine,
  RiLoader4Line,
} from "@remixicon/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNotes } from "../../context/NotesContext";
import { renderCommentMarkdown } from "../../lib/renderCommentMarkdown";
import { formatDate } from "../../lib/formatDate";
import * as notesService from "../../services/notes";
import type { Note } from "../../types/note";
import { cn } from "../../lib/utils";
import { Button } from "../ui/Button";
import {
  CalendarBody,
  CalendarHeader,
  CalendarItem,
  CalendarProvider,
  CalendarToolbar,
  type Feature,
  type Status,
} from "../ui/calendar";
import { useCalendarStore } from "../../stores/calendarStore";

const NOTE_STATUS: Status = {
  id: "written",
  name: "Written",
  color: "var(--color-accent)",
};

interface NotesCalendarProps {
  className?: string;
}

export function NotesCalendar({ className }: NotesCalendarProps) {
  const { notes, selectNote } = useNotes();
  const month = useCalendarStore((state) => state.month);
  const year = useCalendarStore((state) => state.year);
  const previewNoteId = useCalendarStore((state) => state.previewNoteId);
  const closeNotePreview = useCalendarStore((state) => state.closeNotePreview);
  const openNotePreview = useCalendarStore((state) => state.openNotePreview);

  const features = useMemo<Feature[]>(
    () =>
      notes
        .map((note) => {
          const writtenAt = new Date(note.modified * 1000);
          if (Number.isNaN(writtenAt.getTime())) return null;
          return {
            id: note.id,
            name: note.title || "Untitled",
            startAt: writtenAt,
            endAt: writtenAt,
            status: NOTE_STATUS,
          } satisfies Feature;
        })
        .filter((feature): feature is Feature => feature !== null),
    [notes],
  );

  const writtenThisMonth = useMemo(
    () =>
      features.filter(
        (feature) =>
          feature.endAt.getMonth() === month &&
          feature.endAt.getFullYear() === year,
      ).length,
    [features, month, year],
  );

  return (
    <section
      aria-label="Notes calendar"
      className={cn(
        "w-full min-w-0 rounded-xl border border-border bg-bg p-4 shadow-sm",
        className,
      )}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-medium text-text">
            <RiCalendarLine
              aria-hidden="true"
              className="size-4 text-text-muted"
            />
            Your writing calendar
          </h2>
          <p className="mt-1 text-xs text-text-muted">
            {writtenThisMonth > 0
              ? `${writtenThisMonth} note${writtenThisMonth === 1 ? "" : "s"} written this month`
              : "Notes appear on the day you last edited them"}
          </p>
        </div>
        <CalendarProvider className="w-full sm:w-auto">
          <CalendarToolbar className="w-full" />
        </CalendarProvider>
      </div>

      <CalendarProvider>
        <CalendarHeader />
        <CalendarBody features={features}>
          {({ feature }) => (
            <CalendarItem
              feature={feature}
              key={feature.id}
              onClick={(item) => openNotePreview(item.id)}
            />
          )}
        </CalendarBody>
      </CalendarProvider>

      {features.length === 0 && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-text-muted">
          <RiFileTextLine aria-hidden="true" className="size-3.5" />
          No notes yet. Write one and it will show up here.
        </p>
      )}

      {previewNoteId && (
        <NoteCalendarPreview
          noteId={previewNoteId}
          onClose={closeNotePreview}
          onOpen={selectNote}
        />
      )}
    </section>
  );
}

interface NoteCalendarPreviewProps {
  noteId: string;
  onClose: () => void;
  onOpen: (noteId: string) => Promise<void>;
}

function NoteCalendarPreview({
  noteId,
  onClose,
  onOpen,
}: NoteCalendarPreviewProps) {
  const [note, setNote] = useState<Note | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setNote(null);
    setError(null);
    notesService
      .readNote(noteId)
      .then((loaded) => {
        if (!cancelled) setNote(loaded);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(
            reason instanceof Error ? reason.message : "Failed to load note",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [noteId]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleOpen = useCallback(async () => {
    setOpening(true);
    try {
      await onOpen(noteId);
      onClose();
    } finally {
      setOpening(false);
    }
  }, [noteId, onClose, onOpen]);

  const previewHtml = useMemo(() => {
    if (!note) return "";
    return renderCommentMarkdown(
      note.content.replace(/^#\s+.*(?:\r?\n)+/, ""),
    );
  }, [note]);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-4 backdrop-blur-md animate-fade-in"
      onClick={onClose}
    >
      <div
        aria-labelledby="calendar-note-preview-title"
        aria-modal="true"
        className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-border bg-bg shadow-2xl"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
      >
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2
              className="truncate text-base font-semibold text-text"
              id="calendar-note-preview-title"
            >
              {note?.title || "Note preview"}
            </h2>
            {note && (
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-text-muted">
                <span className="inline-flex items-center gap-1">
                  <RiCalendarLine aria-hidden="true" className="size-3.5" />
                  {formatDate(note.modified)}
                </span>
                {note.folder && (
                  <span className="truncate">· {note.folder}</span>
                )}
              </p>
            )}
          </div>
          <button
            aria-label="Close note preview"
            className="flex size-8 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-bg-muted hover:text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            onClick={onClose}
            type="button"
          >
            <RiCloseLine className="size-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          {!note && !error && (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-text-muted">
              <RiLoader4Line
                aria-hidden="true"
                className="size-4 animate-spin"
              />
              Loading note...
            </div>
          )}
          {error && (
            <p className="py-10 text-center text-sm text-text-muted">{error}</p>
          )}
          {note && (
            <div
              className="prose prose-sm max-w-none text-text"
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          )}
        </div>

        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-5 py-3">
          <Button onClick={onClose} size="md" variant="ghost">
            Close
          </Button>
          <Button
            disabled={!note || opening}
            onClick={handleOpen}
            size="md"
            variant="primary"
          >
            {opening ? "Opening…" : "Open note"}
            <RiExternalLinkLine aria-hidden="true" className="ml-1.5 size-4" />
          </Button>
        </footer>
      </div>
    </div>
  );
}
