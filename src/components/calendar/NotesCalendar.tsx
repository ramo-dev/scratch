import {
  RiCalendarLine,
  RiCloseLine,
  RiExternalLinkLine,
  RiFileTextLine,
  RiLoader4Line,
} from "@remixicon/react";
import {
  type MouseEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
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

const POPOVER_WIDTH = 380;
const POPOVER_GAP = 8;
const POPOVER_ESTIMATED_HEIGHT = 420;

interface NotesCalendarProps {
  className?: string;
  onOpenNote?: (noteId: string) => Promise<void> | void;
}

interface PreviewAnchor {
  noteId: string;
  rect: DOMRect;
}

export function NotesCalendar({ className, onOpenNote }: NotesCalendarProps) {
  const { notes, selectNote } = useNotes();
  const month = useCalendarStore((state) => state.month);
  const year = useCalendarStore((state) => state.year);
  const [preview, setPreview] = useState<PreviewAnchor | null>(null);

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

  const openNote = useCallback(
    async (noteId: string) => {
      if (onOpenNote) await onOpenNote(noteId);
      else await selectNote(noteId);
      setPreview(null);
    },
    [onOpenNote, selectNote],
  );

  return (
    <section
      aria-label="Notes calendar"
      className={cn(
        "w-full min-w-0 rounded-xl border border-border bg-bg p-4 shadow-sm sm:p-5",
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
              onClick={(item: Feature, event: MouseEvent<HTMLButtonElement>) =>
                setPreview({
                  noteId: item.id,
                  rect: event.currentTarget.getBoundingClientRect(),
                })
              }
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

      {preview && (
        <NoteCalendarPopover
          anchor={preview.rect}
          noteId={preview.noteId}
          onClose={() => setPreview(null)}
          onOpen={openNote}
        />
      )}
    </section>
  );
}

interface NoteCalendarPopoverProps {
  noteId: string;
  anchor: DOMRect;
  onClose: () => void;
  onOpen: (noteId: string) => Promise<void>;
}

function NoteCalendarPopover({
  noteId,
  anchor,
  onClose,
  onOpen,
}: NoteCalendarPopoverProps) {
  const [note, setNote] = useState<Note | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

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
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const position = useMemo(() => {
    const width = Math.min(POPOVER_WIDTH, window.innerWidth - 16);
    const left = Math.min(
      Math.max(POPOVER_GAP, anchor.left + anchor.width / 2 - width / 2),
      window.innerWidth - width - POPOVER_GAP,
    );
    const below = anchor.bottom + POPOVER_GAP;
    const top =
      below + POPOVER_ESTIMATED_HEIGHT > window.innerHeight - POPOVER_GAP
        ? Math.max(POPOVER_GAP, anchor.top - POPOVER_ESTIMATED_HEIGHT - POPOVER_GAP)
        : below;
    return { left, top, width };
  }, [anchor]);

  const handleOpen = useCallback(async () => {
    setOpening(true);
    try {
      await onOpen(noteId);
    } finally {
      setOpening(false);
    }
  }, [noteId, onOpen]);

  const previewHtml = useMemo(() => {
    if (!note) return "";
    return renderCommentMarkdown(
      note.content.replace(/^#\s+.*(?:\r?\n)+/, ""),
    );
  }, [note]);

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[70] bg-black/30 backdrop-blur-sm animate-fade-in"
        onClick={onClose}
      />
      <div
        aria-labelledby="calendar-note-popover-title"
        className="fixed z-[71] flex max-h-[70vh] flex-col overflow-hidden rounded-xl border border-border bg-bg shadow-2xl animate-in fade-in slide-in-from-top-1 duration-150"
        ref={cardRef}
        role="dialog"
        style={{
          left: position.left,
          top: position.top,
          width: position.width,
        }}
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <h2
              className="truncate text-sm font-semibold text-text"
              id="calendar-note-popover-title"
            >
              {note?.title || "Note preview"}
            </h2>
            {note && (
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-text-muted">
                <span className="inline-flex items-center gap-1">
                  <RiCalendarLine aria-hidden="true" className="size-3.5" />
                  {formatDate(note.modified)}
                </span>
                {note.folder && <span className="truncate">· {note.folder}</span>}
              </p>
            )}
          </div>
          <button
            aria-label="Close note preview"
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-bg-muted hover:text-text focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            onClick={onClose}
            type="button"
          >
            <RiCloseLine className="size-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
          {!note && !error && (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-text-muted">
              <RiLoader4Line aria-hidden="true" className="size-4 animate-spin" />
              Loading note...
            </div>
          )}
          {error && (
            <p className="py-8 text-center text-sm text-text-muted">{error}</p>
          )}
          {note && (
            <div
              className="prose prose-sm max-w-none text-text"
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          )}
        </div>

        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-4 py-2.5">
          <Button onClick={onClose} size="sm" variant="ghost">
            Close
          </Button>
          <Button
            disabled={!note || opening}
            onClick={handleOpen}
            size="sm"
            variant="primary"
          >
            {opening ? "Opening…" : "Open note"}
            <RiExternalLinkLine aria-hidden="true" className="ml-1 size-3.5" />
          </Button>
        </footer>
      </div>
    </>,
    document.body,
  );
}
