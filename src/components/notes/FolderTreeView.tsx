import { useCallback, useMemo, useState, useEffect, useRef, memo } from "react";
import * as ContextMenu from "@radix-ui/react-context-menu";
import { useDroppable, useDraggable } from "@dnd-kit/core";
import { useNotes } from "../../context/NotesContext";
import {
  buildFolderTree,
  countNotesInFolder,
  getVisibleItems,
  type TreeItem,
} from "../../lib/folderTree";
import { FolderNameDialog } from "./FolderNameDialog";
import { cleanTitle } from "../../lib/utils";
import { formatDate } from "../../lib/formatDate";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../ui";
import { writeClipboardText } from "../../lib/bridge";
import { capabilities } from "../../lib/capabilities";
import {
  ChevronRightIcon,
  ChevronDownIcon,
  AddNoteIcon,
  FolderIcon,
  FolderPlusIcon,
  PencilIcon,
  TrashIcon,
  NoteIcon,
  PinIcon,
  CopyIcon,
  ArrowUpIcon,
} from "../icons";
import * as notesService from "../../services/notes";
import type { FolderNode, NoteMetadata, Settings } from "../../types/note";

const STORAGE_KEY = "scratch:collapsedFolders:v2";
const LEGACY_STORAGE_KEY = "scratch:collapsedFolders";

const menuItemClass =
  "px-3 py-1.5 text-sm text-text cursor-pointer outline-none hover:bg-bg-muted focus:bg-bg-muted flex items-center gap-2 rounded-sm";

const menuSeparatorClass = "h-px bg-border my-1";

// ---------------------------------------------------------------------------
// "Move to folder…" — shared by the folder-tree rows and the flat note list.
// ---------------------------------------------------------------------------

export interface MoveFolderOption {
  path: string;
  name: string;
  depth: number;
}

/** Flatten folder paths (e.g. `a`, `a/b`) into an indented pre-order list. */
export function flattenFolderOptions(paths: string[]): MoveFolderOption[] {
  return paths
    .filter((path) => path.length > 0)
    .map((path) => ({
      path,
      name: path.substring(path.lastIndexOf("/") + 1),
      depth: path.split("/").length - 1,
    }))
    .sort((a, b) => {
      const aParts = a.path.split("/");
      const bParts = b.path.split("/");
      for (let i = 0; i < Math.min(aParts.length, bParts.length); i++) {
        const diff = aParts[i].localeCompare(bParts[i]);
        if (diff !== 0) return diff;
      }
      return aParts.length - bParts.length;
    });
}

/** Move `noteId` into `targetFolder` ("" = root) and expand the destination. */
export type MoveNoteToFolder = (
  noteId: string,
  targetFolder: string,
  sourceFolder: string,
) => void;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Resolve the folder a note currently lives in: the tree gives the structural
 * folder, the SQLite backend also exposes it on the note (web), and desktop
 * falls back to the path-like id. Re-read on menu open so the current folder is
 * never offered as a destination.
 */
export function useNoteFolder(
  noteId: string,
  fallbackFolder: string,
  foldersEnabled: boolean,
): { folder: string; refreshFolder: () => void } {
  const [folder, setFolder] = useState(fallbackFolder);

  useEffect(() => {
    setFolder(fallbackFolder);
  }, [noteId, fallbackFolder]);

  const refreshFolder = useCallback(() => {
    if (!foldersEnabled) return;
    notesService
      .readNote(noteId)
      .then((note) => {
        if (note.folder != null) setFolder(note.folder);
      })
      .catch(() => {
        // Desktop changes the id when a note moves; a failed read is harmless.
      });
  }, [foldersEnabled, noteId]);

  return { folder, refreshFolder };
}

export function useMoveNoteToFolder(): MoveNoteToFolder {
  const { moveNote } = useNotes();

  return useCallback(
    async (noteId, targetFolder, sourceFolder) => {
      if (targetFolder === sourceFolder) return;

      try {
        await moveNote(noteId, targetFolder);
      } catch (error) {
        toast.error(`Failed to move note: ${errorText(error)}`);
        return;
      }

      // The SQLite backend keeps ids stable and reports the note's folder, so
      // confirm the move landed. Desktop renames the file on disk (the old id
      // stops resolving) and has no `folder` field — a failed read is expected.
      try {
        const moved = await notesService.readNote(noteId);
        if (moved.folder != null && moved.folder !== targetFolder) {
          toast.error(`Failed to move note to ${targetFolder || "Root"}`);
          return;
        }
      } catch (error) {
        // Ignored on desktop: the note was renamed to a new id.
        if (capabilities.isWeb) {
          toast.error(`Failed to move note: ${errorText(error)}`);
          return;
        }
      }

      if (targetFolder) {
        window.dispatchEvent(
          new CustomEvent("expand-folder", { detail: targetFolder }),
        );
      }
    },
    [moveNote],
  );
}

interface MoveToFolderSubmenuProps {
  folders: MoveFolderOption[];
  currentFolder: string;
  onMove: (targetFolder: string) => void;
}

export const MoveToFolderSubmenu = memo(function MoveToFolderSubmenu({
  folders,
  currentFolder,
  onMove,
}: MoveToFolderSubmenuProps) {
  const destinations = folders.filter(
    (folder) => folder.path !== currentFolder,
  );
  const showRoot = currentFolder !== "";
  if (!showRoot && destinations.length === 0) return null;

  return (
    <ContextMenu.Sub>
      <ContextMenu.SubTrigger className={menuItemClass + " justify-between"}>
        <span className="flex items-center gap-2">
          <FolderIcon className="w-4 h-4 stroke-[1.6]" />
          Move to folder…
        </span>
        <ChevronRightIcon className="w-4 h-4 stroke-[1.6] opacity-50" />
      </ContextMenu.SubTrigger>
      <ContextMenu.Portal>
        <ContextMenu.SubContent className="min-w-44 bg-bg border border-border rounded-md shadow-lg py-1 z-50">
          {showRoot && (
            <ContextMenu.Item
              className={menuItemClass}
              onSelect={() => onMove("")}
            >
              <NoteIcon className="w-4 h-4 stroke-[1.6]" />
              Root
            </ContextMenu.Item>
          )}
          {destinations.map((folder) => (
            <ContextMenu.Item
              key={folder.path}
              className={menuItemClass}
              style={{ paddingLeft: `${12 + folder.depth * 12}px` }}
              onSelect={() => onMove(folder.path)}
            >
              <FolderIcon className="w-4 h-4 stroke-[1.6] shrink-0" />
              <span className="truncate">{folder.name}</span>
            </ContextMenu.Item>
          ))}
        </ContextMenu.SubContent>
      </ContextMenu.Portal>
    </ContextMenu.Sub>
  );
});

function parseCollapsedFolders(value: string | null): Set<string> | null {
  if (value === null) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return null;
    return new Set(
      parsed.filter((item): item is string => typeof item === "string"),
    );
  } catch {
    return null;
  }
}

function loadCollapsedFolders(): Set<string> | null {
  try {
    const current = parseCollapsedFolders(localStorage.getItem(STORAGE_KEY));
    if (current !== null) return current;

    // Migrate the old key. The previous build always wrote `[]` on first mount,
    // so an empty legacy value means "never configured" — let the new default
    // (collapsed) win. Preserve real legacy preferences if any were saved.
    const legacy = parseCollapsedFolders(
      localStorage.getItem(LEGACY_STORAGE_KEY),
    );
    return legacy && legacy.size > 0 ? legacy : null;
  } catch {
    return null;
  }
}

function saveCollapsedFolders(folders: Set<string>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...folders]));
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Ignore localStorage errors
  }
}

// Compact file item for folder tree (VS Code / Obsidian style)
interface FileItemProps {
  note: NoteMetadata;
  depth: number;
  /** Structural folder of the row ("" = root); used as the drag-drop target. */
  parentFolder: string;
  foldersEnabled: boolean;
  folderOptions: MoveFolderOption[];
  onMoveToFolder: MoveNoteToFolder;
  isSelected: boolean;
  isMultiSelected: boolean;
  isPinned: boolean;
  onNoteClick: (id: string, event: React.MouseEvent) => void;
  onPin: (id: string) => Promise<void>;
  onUnpin: (id: string) => Promise<void>;
  onDuplicate: (id: string) => Promise<void>;
  onDelete: (id: string) => void;
  onMoveToParent?: (id: string, targetFolder: string) => void;
  focusedItemKey?: string | null;
}

const FileItem = memo(function FileItem({
  note,
  depth,
  parentFolder,
  foldersEnabled,
  folderOptions,
  onMoveToFolder,
  isSelected,
  isMultiSelected,
  isPinned,
  onNoteClick,
  onPin,
  onUnpin,
  onDuplicate,
  onDelete,
  onMoveToParent,
  focusedItemKey,
}: FileItemProps) {
  const itemRef = useRef<HTMLDivElement>(null);
  const handleClick = useCallback(
    (e: React.MouseEvent) => onNoteClick(note.id, e),
    [onNoteClick, note.id],
  );

  // The folder this note lives in — refreshed from the backend when the row's
  // context menu opens, so "Move to folder…" never offers the current folder.
  const { folder: noteParentFolder, refreshFolder } = useNoteFolder(
    note.id,
    parentFolder,
    foldersEnabled,
  );

  const handleMenuOpenChange = useCallback(
    (open: boolean) => {
      if (open) refreshFolder();
    },
    [refreshFolder],
  );

  const handleMoveToFolder = useCallback(
    (targetFolder: string) => {
      onMoveToFolder(note.id, targetFolder, noteParentFolder);
    },
    [note.id, noteParentFolder, onMoveToFolder],
  );

  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    isDragging,
  } = useDraggable({
    id: `note:${note.id}`,
    data: { type: "note", id: note.id, title: cleanTitle(note.title) },
  });

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `drop-note:${note.id}`,
    data: { type: "folder", path: parentFolder },
  });

  useEffect(() => {
    if (isSelected) {
      itemRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [isSelected]);

  const handlePin = useCallback(async () => {
    try {
      await (isPinned ? onUnpin(note.id) : onPin(note.id));
    } catch (error) {
      console.error("Failed to pin/unpin note:", error);
    }
  }, [note.id, isPinned, onPin, onUnpin]);

  const handleCopyFilepath = useCallback(async () => {
    try {
      const folder = await notesService.getNotesFolder();
      if (folder) {
        await writeClipboardText(`${folder}/${note.id}.md`);
      }
    } catch (error) {
      console.error("Failed to copy filepath:", error);
    }
  }, [note.id]);

  return (
    <ContextMenu.Root onOpenChange={handleMenuOpenChange}>
      <ContextMenu.Trigger asChild>
        <div
          ref={(el) => {
            setDragRef(el);
            setDropRef(el);
            (itemRef as React.MutableRefObject<HTMLDivElement | null>).current =
              el;
          }}
          {...attributes}
          {...listeners}
          className={`flex items-start gap-1.5 py-1.5 cursor-pointer rounded-md select-none transition-colors ${
            isDragging
              ? "opacity-40"
              : isOver
                ? "bg-accent/10 ring-1 ring-accent"
                : isSelected &&
                    (!focusedItemKey || focusedItemKey === `note:${note.id}`)
                  ? "bg-bg-muted group-focus/notelist:ring-1 group-focus/notelist:ring-text-muted"
                  : isMultiSelected
                    ? "bg-bg-muted"
                    : "hover:bg-bg-muted"
          }`}
          style={{ paddingLeft: `${depth * 12 + 8}px`, paddingRight: "8px" }}
          onClick={handleClick}
          role="button"
          tabIndex={-1}
        >
          {isPinned ? (
            <PinIcon className="mt-0.5 w-4 h-4 stroke-[1.6] fill-current text-text-muted shrink-0" />
          ) : (
            <NoteIcon className="mt-0.5 w-4 h-4 stroke-[1.6] opacity-50 shrink-0" />
          )}
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm text-text truncate">
              {cleanTitle(note.title)}
            </span>
            <span className="text-xs text-text-muted truncate">
              {formatDate(note.modified)}
              {note.preview ? ` · ${note.preview}` : ""}
            </span>
          </div>
        </div>
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className="min-w-44 bg-bg border border-border rounded-md shadow-lg py-1 z-50">
          <ContextMenu.Item className={menuItemClass} onSelect={handlePin}>
            <PinIcon className="w-4 h-4 stroke-[1.6]" />
            {isPinned ? "Unpin" : "Pin"}
          </ContextMenu.Item>
          <ContextMenu.Item
            className={menuItemClass}
            onSelect={() =>
              void onDuplicate(note.id).catch((err) =>
                toast.error(`Failed to duplicate: ${err?.message || err}`),
              )
            }
          >
            <CopyIcon className="w-4 h-4 stroke-[1.6]" />
            Duplicate
          </ContextMenu.Item>
          {foldersEnabled && (
            <MoveToFolderSubmenu
              folders={folderOptions}
              currentFolder={noteParentFolder}
              onMove={handleMoveToFolder}
            />
          )}
          {capabilities.notesFolder && (
            <ContextMenu.Item
              className={menuItemClass}
              onSelect={handleCopyFilepath}
            >
              <CopyIcon className="w-4 h-4 stroke-[1.6]" />
              Copy Filepath
            </ContextMenu.Item>
          )}
          {noteParentFolder && onMoveToParent && (
            <>
              <ContextMenu.Separator className={menuSeparatorClass} />
              <ContextMenu.Item
                className={menuItemClass}
                onSelect={() => {
                  const parentOfParent = noteParentFolder.includes("/")
                    ? noteParentFolder.substring(
                        0,
                        noteParentFolder.lastIndexOf("/"),
                      )
                    : "";
                  void Promise.resolve(
                    onMoveToParent(note.id, parentOfParent),
                  ).catch((err) =>
                    toast.error(`Failed to move: ${err?.message || err}`),
                  );
                }}
              >
                <ArrowUpIcon className="w-4 h-4 stroke-[1.6]" />
                Move to Parent Folder
              </ContextMenu.Item>
            </>
          )}
          <ContextMenu.Separator className={menuSeparatorClass} />
          <ContextMenu.Item
            className={
              menuItemClass +
              " text-red-500 hover:text-red-500 focus:text-red-500"
            }
            onSelect={() => onDelete(note.id)}
          >
            <TrashIcon className="w-4 h-4 stroke-[1.6]" />
            Delete
          </ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
});

interface FolderItemProps {
  folder: FolderNode;
  depth: number;
  collapsedFolders: Set<string>;
  onToggleCollapse: (path: string) => void;
  selectedNoteId: string | null;
  pinnedIds: Set<string>;
  multiSelectedNoteIds: Set<string>;
  onNoteClick: (id: string, event: React.MouseEvent) => void;
  focusedItemKey: string | null;
  focusedFolder: string | null;
  onFolderFocus: (path: string) => void;
  foldersEnabled: boolean;
  folderOptions: MoveFolderOption[];
  onCreateNoteHere: (path: string) => void;
  onNewSubfolder: (parentPath: string) => void;
  onRenameFolder: (path: string, currentName: string) => void;
  onDeleteFolder: (path: string) => void;
  onPinNote: (id: string) => Promise<void>;
  onUnpinNote: (id: string) => Promise<void>;
  onDuplicateNote: (id: string) => Promise<void>;
  onDeleteNote: (id: string) => void;
  onMoveNoteToFolder: MoveNoteToFolder;
  onMoveNoteToParent: (id: string, targetFolder: string) => void;
  onMoveFolderToParent: (path: string, targetParent: string) => void;
}

const FolderItemComponent = memo(function FolderItem({
  folder,
  depth,
  collapsedFolders,
  onToggleCollapse,
  selectedNoteId,
  pinnedIds,
  multiSelectedNoteIds,
  onNoteClick,
  focusedItemKey,
  focusedFolder,
  onFolderFocus,
  foldersEnabled,
  folderOptions,
  onCreateNoteHere,
  onNewSubfolder,
  onRenameFolder,
  onDeleteFolder,
  onPinNote,
  onUnpinNote,
  onDuplicateNote,
  onDeleteNote,
  onMoveNoteToFolder,
  onMoveNoteToParent,
  onMoveFolderToParent,
}: FolderItemProps) {
  const isCollapsed = collapsedFolders.has(folder.path);
  const noteCount = countNotesInFolder(folder);
  const isEmpty = noteCount === 0 && folder.children.length === 0;
  const isFocused = focusedItemKey === `folder:${folder.path}`;

  // A focused folder is a creation target, not a selection. When a note inside
  // it is selected, the selection owns the accent so the two do not overlap.
  const containsSelectedNote = (node: typeof folder): boolean => {
    if (!selectedNoteId) return false;
    if (node.notes.some((note) => note.id === selectedNoteId)) return true;
    return node.children.some((child) => containsSelectedNote(child));
  };
  const isFolderFocused =
    focusedFolder === folder.path && !containsSelectedNote(folder);

  // A single click both focuses the folder (so new notes/folders land inside)
  // and opens/closes it — no separate chevron hit target.
  const handleRowClick = useCallback(() => {
    onFolderFocus(folder.path);
    onToggleCollapse(folder.path);
  }, [folder.path, onFolderFocus, onToggleCollapse]);

  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    isDragging,
  } = useDraggable({
    id: `folder:${folder.path}`,
    data: { type: "folder", path: folder.path },
  });

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `drop-folder:${folder.path}`,
    data: { type: "folder", path: folder.path },
  });

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>
        <div
          ref={setDragRef}
          {...attributes}
          {...listeners}
          className={isDragging ? "opacity-40" : ""}
        >
          <div
            ref={setDropRef}
            className={`flex items-center gap-1.5 py-1.5 cursor-pointer rounded-md select-none transition-colors ${
              isOver
                ? "bg-accent/10 ring-1 ring-accent"
                : isFolderFocused
                  ? "bg-accent/8 ring-1 ring-inset ring-accent/30"
                  : isFocused
                    ? "bg-bg-muted/50 ring-1 ring-inset ring-text-muted/30"
                    : "hover:bg-bg-muted"
            }`}
            style={{ paddingLeft: `${depth * 12 + 8}px`, paddingRight: "8px" }}
            onClick={handleRowClick}
            role="button"
            tabIndex={-1}
          >
            <span
              aria-hidden="true"
              className="-ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center text-text-muted/60"
            >
              {isCollapsed ? (
                <ChevronRightIcon className="w-4 h-4 stroke-[1.6]" />
              ) : (
                <ChevronDownIcon className="w-4 h-4 stroke-[1.6]" />
              )}
            </span>
            <span className="text-sm text-text-muted truncate">
              {folder.name}
            </span>
          </div>

          {!isCollapsed && (
            <div className="flex flex-col gap-0.5">
              {folder.children.map((child) => (
                <FolderItemComponent
                  key={child.path}
                  folder={child}
                  depth={depth + 1}
                  collapsedFolders={collapsedFolders}
                  onToggleCollapse={onToggleCollapse}
                  selectedNoteId={selectedNoteId}
                  focusedItemKey={focusedItemKey}
                  focusedFolder={focusedFolder}
                  onFolderFocus={onFolderFocus}
                  pinnedIds={pinnedIds}
                  multiSelectedNoteIds={multiSelectedNoteIds}
                  onNoteClick={onNoteClick}
                  onCreateNoteHere={onCreateNoteHere}
                  onNewSubfolder={onNewSubfolder}
                  onRenameFolder={onRenameFolder}
                  onDeleteFolder={onDeleteFolder}
                  onPinNote={onPinNote}
                  onUnpinNote={onUnpinNote}
                  onDuplicateNote={onDuplicateNote}
                  onDeleteNote={onDeleteNote}
                  foldersEnabled={foldersEnabled}
                  folderOptions={folderOptions}
                  onMoveNoteToFolder={onMoveNoteToFolder}
                  onMoveNoteToParent={onMoveNoteToParent}
                  onMoveFolderToParent={onMoveFolderToParent}
                />
              ))}
              {folder.notes.map((note) => (
                <FileItem
                  key={note.id}
                  note={note}
                  depth={depth + 1}
                  parentFolder={folder.path}
                  foldersEnabled={foldersEnabled}
                  folderOptions={folderOptions}
                  onMoveToFolder={onMoveNoteToFolder}
                  isSelected={selectedNoteId === note.id}
                  isMultiSelected={multiSelectedNoteIds.has(note.id)}
                  isPinned={pinnedIds.has(note.id)}
                  onNoteClick={onNoteClick}
                  onPin={onPinNote}
                  onUnpin={onUnpinNote}
                  onDuplicate={onDuplicateNote}
                  onDelete={onDeleteNote}
                  onMoveToParent={onMoveNoteToParent}
                  focusedItemKey={focusedItemKey}
                />
              ))}
              {isEmpty && (
                <div
                  className="text-sm text-text-muted/50 py-1 select-none"
                  style={{ paddingLeft: `${(depth + 1) * 12 + 24}px` }}
                >
                  Empty
                </div>
              )}
            </div>
          )}
        </div>
      </ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className="min-w-44 bg-bg border border-border rounded-md shadow-lg py-1 z-50">
          <ContextMenu.Item
            className={menuItemClass}
            onSelect={() => onCreateNoteHere(folder.path)}
          >
            <AddNoteIcon className="w-4 h-4 stroke-[1.6]" />
            New Note
          </ContextMenu.Item>
          <ContextMenu.Item
            className={menuItemClass}
            onSelect={() => onNewSubfolder(folder.path)}
          >
            <FolderPlusIcon className="w-4 h-4 stroke-[1.6]" />
            New Subfolder
          </ContextMenu.Item>
          <ContextMenu.Separator className={menuSeparatorClass} />
          <ContextMenu.Item
            className={menuItemClass}
            onSelect={() => {
              const parts = folder.path.split("/");
              onRenameFolder(folder.path, parts[parts.length - 1]);
            }}
          >
            <PencilIcon className="w-4 h-4 stroke-[1.6]" />
            Rename
          </ContextMenu.Item>
          {folder.path.includes("/") && (
            <>
              <ContextMenu.Separator className={menuSeparatorClass} />
              <ContextMenu.Item
                className={menuItemClass}
                onSelect={() => {
                  const parentOfParent = folder.path.includes("/")
                    ? folder.path.substring(0, folder.path.lastIndexOf("/"))
                    : "";
                  const grandparent = parentOfParent.includes("/")
                    ? parentOfParent.substring(
                        0,
                        parentOfParent.lastIndexOf("/"),
                      )
                    : "";
                  void Promise.resolve(
                    onMoveFolderToParent(folder.path, grandparent),
                  ).catch((err) =>
                    toast.error(`Failed to move: ${err?.message || err}`),
                  );
                }}
              >
                <ArrowUpIcon className="w-4 h-4 stroke-[1.6]" />
                Move to Parent Folder
              </ContextMenu.Item>
            </>
          )}
          <ContextMenu.Separator className={menuSeparatorClass} />
          <ContextMenu.Item
            className={
              menuItemClass +
              " text-red-500 hover:text-red-500 focus:text-red-500"
            }
            onSelect={() => onDeleteFolder(folder.path)}
          >
            <TrashIcon className="w-4 h-4 stroke-[1.6]" />
            Delete Folder
          </ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
});

interface FolderTreeViewProps {
  pinnedIds: Set<string>;
  settings: Settings | null;
  multiSelectedNoteIds: Set<string>;
  setMultiSelectedNoteIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  lastClickedNoteId: string | null;
  setLastClickedNoteId: React.Dispatch<React.SetStateAction<string | null>>;
}

export function FolderTreeView({
  pinnedIds,
  settings,
  multiSelectedNoteIds,
  setMultiSelectedNoteIds,
  lastClickedNoteId,
  setLastClickedNoteId,
}: FolderTreeViewProps) {
  const {
    notes,
    selectedNoteId,
    selectNote,
    createNoteInFolder,
    createFolder,
    deleteFolder,
    renameFolder,
    pinNote,
    unpinNote,
    duplicateNote,
    deleteNote,
    moveNote,
    moveFolder,
    focusedFolder,
    setFocusedFolder,
  } = useNotes();
  const moveNoteToFolder = useMoveNoteToFolder();
  const foldersEnabled = settings?.foldersEnabled === true;

  const initialCollapsedFolders = useMemo(loadCollapsedFolders, []);
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(
    () => initialCollapsedFolders ?? new Set(),
  );
  const hadSavedCollapsedState = useRef(initialCollapsedFolders !== null);
  const didInitializeCollapsedState = useRef(false);
  const [foldersLoaded, setFoldersLoaded] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [folderToDelete, setFolderToDelete] = useState<string | null>(null);
  const [renameDialogOpen, setRenameDialogOpen] = useState(false);
  const [folderToRename, setFolderToRename] = useState<string | null>(null);
  const [renameDefaultValue, setRenameDefaultValue] = useState("");
  const [subfolderDialogOpen, setSubfolderDialogOpen] = useState(false);
  const [subfolderParent, setSubfolderParent] = useState("");
  const [noteDeleteDialogOpen, setNoteDeleteDialogOpen] = useState(false);
  const [noteToDelete, setNoteToDelete] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [knownFolders, setKnownFolders] = useState<string[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  // Load known folders from disk (includes empty folders)
  useEffect(() => {
    let cancelled = false;
    notesService
      .listFolders()
      .then((folders) => {
        if (cancelled) return;
        setKnownFolders(folders);
        setFoldersLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setKnownFolders([]);
        setFoldersLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [notes]);

  // First mount with no saved preference: folders start collapsed, except the
  // path to the current focus/selection so the active context stays visible.
  useEffect(() => {
    if (!foldersLoaded || didInitializeCollapsedState.current) return;
    didInitializeCollapsedState.current = true;
    if (hadSavedCollapsedState.current) return;

    const collapsed = new Set(knownFolders);
    const selectedNote = notes.find((note) => note.id === selectedNoteId);
    const selectedFolder = selectedNote
      ? typeof selectedNote.folder === "string"
        ? selectedNote.folder
        : selectedNote.id.includes("/")
          ? selectedNote.id.substring(0, selectedNote.id.lastIndexOf("/"))
          : ""
      : "";
    for (const path of [focusedFolder, selectedFolder]) {
      if (!path) continue;
      const parts = path.split("/");
      for (let i = 1; i <= parts.length; i += 1) {
        collapsed.delete(parts.slice(0, i).join("/"));
      }
    }
    setCollapsedFolders(collapsed);
  }, [foldersLoaded, focusedFolder, knownFolders, notes, selectedNoteId]);

  // Persist collapsed state, but not before the first-run default is derived.
  useEffect(() => {
    if (!foldersLoaded || !didInitializeCollapsedState.current) return;
    saveCollapsedFolders(collapsedFolders);
  }, [collapsedFolders, foldersLoaded]);

  const tree = useMemo(
    () => buildFolderTree(notes, pinnedIds, knownFolders),
    [notes, pinnedIds, knownFolders],
  );

  // How many notes the pending folder deletion will take with it (the backend
  // deletes the whole subtree, so be explicit in the confirmation).
  const deleteNoteCount = useMemo(() => {
    if (!folderToDelete) return 0;
    const prefix = `${folderToDelete}/`;
    return notes.filter((note) => {
      const folder =
        typeof note.folder === "string"
          ? note.folder
          : note.id.includes("/")
            ? note.id.substring(0, note.id.lastIndexOf("/"))
            : "";
      return folder === folderToDelete || folder.startsWith(prefix);
    }).length;
  }, [folderToDelete, notes]);

  const folderOptions = useMemo(
    () => flattenFolderOptions(knownFolders),
    [knownFolders],
  );

  const handleToggleCollapse = useCallback((path: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }, []);

  // Expand a folder and all its ancestors
  const expandFolder = useCallback((folderPath: string) => {
    if (!folderPath) return;
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      // Expand this folder and every ancestor
      const parts = folderPath.split("/");
      for (let i = 1; i <= parts.length; i++) {
        next.delete(parts.slice(0, i).join("/"));
      }
      return next;
    });
  }, []);

  // Listen for expand-folder events (from drag-drop in Sidebar, or search navigation)
  useEffect(() => {
    const handler = (e: Event) => {
      const path = (e as CustomEvent<string>).detail;
      if (path) expandFolder(path);
    };
    window.addEventListener("expand-folder", handler);
    return () => window.removeEventListener("expand-folder", handler);
  }, [expandFolder]);

  const handleNewSubfolder = useCallback((parentPath: string) => {
    setSubfolderParent(parentPath);
    setSubfolderDialogOpen(true);
  }, []);

  const handleRenameFolder = useCallback(
    (path: string, currentName: string) => {
      setFolderToRename(path);
      setRenameDefaultValue(currentName);
      setRenameDialogOpen(true);
    },
    [],
  );

  const handleDeleteFolder = useCallback((path: string) => {
    setFolderToDelete(path);
    setDeleteDialogOpen(true);
  }, []);

  const handleDeleteConfirm = useCallback(async () => {
    if (folderToDelete && !isDeleting) {
      setIsDeleting(true);
      try {
        await deleteFolder(folderToDelete);
        setFolderToDelete(null);
        setDeleteDialogOpen(false);
      } catch (error) {
        console.error("Failed to delete folder:", error);
        toast.error("Failed to delete folder");
      } finally {
        setIsDeleting(false);
      }
    }
  }, [folderToDelete, deleteFolder, isDeleting]);

  const openDeleteNoteDialog = useCallback((noteId: string) => {
    setNoteToDelete(noteId);
    setNoteDeleteDialogOpen(true);
  }, []);

  const handleNoteDeleteConfirm = useCallback(async () => {
    if (noteToDelete && !isDeleting) {
      setIsDeleting(true);
      try {
        await deleteNote(noteToDelete);
        setNoteToDelete(null);
        setNoteDeleteDialogOpen(false);
      } catch (error) {
        console.error("Failed to delete note:", error);
        toast.error("Failed to delete note");
      } finally {
        setIsDeleting(false);
      }
    }
  }, [noteToDelete, deleteNote, isDeleting]);

  const handleRenameConfirm = useCallback(
    async (newName: string) => {
      if (folderToRename) {
        try {
          await renameFolder(folderToRename, newName);
          setFolderToRename(null);
          setRenameDialogOpen(false);
        } catch (error) {
          console.error("Failed to rename folder:", error);
          toast.error("Failed to rename folder");
        }
      }
    },
    [folderToRename, renameFolder],
  );

  const handleSubfolderConfirm = useCallback(
    async (name: string) => {
      try {
        await createFolder(subfolderParent, name);
        expandFolder(subfolderParent);
        setSubfolderDialogOpen(false);
      } catch (error) {
        console.error("Failed to create subfolder:", error);
        toast.error("Failed to create subfolder");
      }
    },
    [subfolderParent, createFolder, expandFolder],
  );

  // Flat list of visible items for keyboard navigation
  const visibleItems = useMemo(
    () => getVisibleItems(tree, pinnedIds, collapsedFolders),
    [tree, pinnedIds, collapsedFolders],
  );

  // Visible note IDs in order (for Shift+Click range computation)
  const visibleNoteIds = useMemo(
    () =>
      visibleItems
        .filter(
          (item): item is { type: "note"; id: string } => item.type === "note",
        )
        .map((item) => item.id),
    [visibleItems],
  );

  const handleNoteClick = useCallback(
    (noteId: string, event: React.MouseEvent) => {
      const isMeta = event.metaKey || event.ctrlKey;
      const isShift = event.shiftKey;

      if (isShift) {
        // Range select from anchor to target
        const anchor = lastClickedNoteId ?? selectedNoteId;
        if (anchor) {
          let anchorIdx = visibleNoteIds.indexOf(anchor);
          // Fallback to selectedNoteId if anchor is no longer visible
          if (anchorIdx === -1 && selectedNoteId) {
            anchorIdx = visibleNoteIds.indexOf(selectedNoteId);
          }
          const targetIdx = visibleNoteIds.indexOf(noteId);
          if (anchorIdx !== -1 && targetIdx !== -1) {
            const start = Math.min(anchorIdx, targetIdx);
            const end = Math.max(anchorIdx, targetIdx);
            const range = new Set(visibleNoteIds.slice(start, end + 1));
            // Ensure the active note is part of the selection
            if (selectedNoteId) range.add(selectedNoteId);
            setMultiSelectedNoteIds(range);
          }
        }
        // Don't change editor note on Shift+Click
      } else if (isMeta) {
        // Toggle individual note in selection
        setMultiSelectedNoteIds((prev) => {
          const next = new Set(prev);
          // Ensure the active note joins the selection
          if (selectedNoteId && !next.has(selectedNoteId)) {
            next.add(selectedNoteId);
          }
          if (next.has(noteId)) {
            next.delete(noteId);
          } else {
            next.add(noteId);
          }
          return next;
        });
        setLastClickedNoteId(noteId);
        // Don't change editor note on Cmd+Click
      } else {
        // Plain click: reset selection, open in editor
        setMultiSelectedNoteIds(new Set([noteId]));
        setLastClickedNoteId(noteId);
        selectNote(noteId);
      }
    },
    [
      lastClickedNoteId,
      visibleNoteIds,
      selectedNoteId,
      setMultiSelectedNoteIds,
      setLastClickedNoteId,
      selectNote,
      setFocusedFolder,
    ],
  );

  // Track which item is focused for keyboard nav (separate from note selection)
  const [focusedItemKey, setFocusedItemKey] = useState<string | null>(null);

  // Sync focused item when note selection changes
  useEffect(() => {
    if (selectedNoteId) {
      setFocusedItemKey(`note:${selectedNoteId}`);
    }
  }, [selectedNoteId]);

  const itemKey = (item: TreeItem) =>
    item.type === "note" ? `note:${item.id}` : `folder:${item.path}`;

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (
        e.key !== "ArrowDown" &&
        e.key !== "ArrowUp" &&
        e.key !== "Enter" &&
        e.key !== "Escape"
      ) {
        return;
      }

      if (e.key === "Escape") {
        if (multiSelectedNoteIds.size > 1) {
          // First Escape: clear multi-selection and reset range anchor
          setMultiSelectedNoteIds(new Set());
          setLastClickedNoteId(null);
        } else {
          // Second Escape: blur and let App.tsx handle
          containerRef.current?.blur();
        }
        return;
      }

      if (visibleItems.length === 0) return;
      e.preventDefault();
      e.stopPropagation();

      const currentIndex = visibleItems.findIndex(
        (item) => itemKey(item) === focusedItemKey,
      );

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        let newIndex: number;
        if (e.key === "ArrowDown") {
          newIndex =
            currentIndex < visibleItems.length - 1 ? currentIndex + 1 : 0;
        } else {
          newIndex =
            currentIndex > 0 ? currentIndex - 1 : visibleItems.length - 1;
        }
        const item = visibleItems[newIndex];
        setFocusedItemKey(itemKey(item));
        if (item.type === "note") {
          selectNote(item.id);
        } else {
          setFocusedFolder(item.path);
        }
      } else if (e.key === "Enter") {
        if (currentIndex < 0) return;
        const item = visibleItems[currentIndex];
        if (item.type === "folder") {
          setFocusedFolder(item.path);
          handleToggleCollapse(item.path);
        } else {
          // Focus the editor
          const editor = document.querySelector(".ProseMirror") as HTMLElement;
          if (editor) editor.focus();
        }
      }
    },
    [
      visibleItems,
      focusedItemKey,
      selectNote,
      handleToggleCollapse,
      multiSelectedNoteIds,
      setMultiSelectedNoteIds,
      setLastClickedNoteId,
    ],
  );

  // Listen for focus requests
  useEffect(() => {
    const handleFocus = () => {
      containerRef.current?.focus();
      // If nothing focused yet, focus the selected note or first item
      if (!focusedItemKey && visibleItems.length > 0) {
        const selected = visibleItems.find(
          (item) => item.type === "note" && item.id === selectedNoteId,
        );
        setFocusedItemKey(
          selected ? itemKey(selected) : itemKey(visibleItems[0]),
        );
      }
    };
    window.addEventListener("focus-note-list", handleFocus);
    return () => window.removeEventListener("focus-note-list", handleFocus);
  }, [focusedItemKey, visibleItems, selectedNoteId]);

  // Separate pinned and unpinned root notes
  const pinnedRootNotes = useMemo(
    () => tree.rootNotes.filter((n) => pinnedIds.has(n.id)),
    [tree.rootNotes, pinnedIds],
  );
  const unpinnedRootNotes = useMemo(
    () => tree.rootNotes.filter((n) => !pinnedIds.has(n.id)),
    [tree.rootNotes, pinnedIds],
  );

  return (
    <>
      <div
        ref={containerRef}
        tabIndex={0}
        data-note-list
        data-folder-tree
        className="group/notelist flex flex-col gap-0.5 p-1.5 outline-none"
        onKeyDown={handleKeyDown}
      >
        {/* Pinned root notes */}
        {pinnedRootNotes.map((note) => (
          <FileItem
            key={note.id}
            note={note}
            depth={0}
            parentFolder=""
            foldersEnabled={foldersEnabled}
            folderOptions={folderOptions}
            onMoveToFolder={moveNoteToFolder}
            isSelected={selectedNoteId === note.id}
            isMultiSelected={multiSelectedNoteIds.has(note.id)}
            isPinned={true}
            onNoteClick={handleNoteClick}
            onPin={pinNote}
            onUnpin={unpinNote}
            onDuplicate={duplicateNote}
            onDelete={openDeleteNoteDialog}
            focusedItemKey={focusedItemKey}
          />
        ))}

        {/* Folders */}
        {tree.folders.map((folder) => (
          <FolderItemComponent
            key={folder.path}
            folder={folder}
            depth={0}
            collapsedFolders={collapsedFolders}
            onToggleCollapse={handleToggleCollapse}
            selectedNoteId={selectedNoteId}
            focusedItemKey={focusedItemKey}
            focusedFolder={focusedFolder}
            onFolderFocus={setFocusedFolder}
            pinnedIds={pinnedIds}
            multiSelectedNoteIds={multiSelectedNoteIds}
            onNoteClick={handleNoteClick}
            foldersEnabled={foldersEnabled}
            folderOptions={folderOptions}
            onCreateNoteHere={createNoteInFolder}
            onNewSubfolder={handleNewSubfolder}
            onRenameFolder={handleRenameFolder}
            onDeleteFolder={handleDeleteFolder}
            onPinNote={pinNote}
            onUnpinNote={unpinNote}
            onDuplicateNote={duplicateNote}
            onDeleteNote={openDeleteNoteDialog}
            onMoveNoteToFolder={moveNoteToFolder}
            onMoveNoteToParent={moveNote}
            onMoveFolderToParent={moveFolder}
          />
        ))}

        {/* Unpinned root notes */}
        {unpinnedRootNotes.map((note) => (
          <FileItem
            key={note.id}
            note={note}
            depth={0}
            parentFolder=""
            foldersEnabled={foldersEnabled}
            folderOptions={folderOptions}
            onMoveToFolder={moveNoteToFolder}
            isSelected={selectedNoteId === note.id}
            isMultiSelected={multiSelectedNoteIds.has(note.id)}
            isPinned={false}
            onNoteClick={handleNoteClick}
            onPin={pinNote}
            onUnpin={unpinNote}
            onDuplicate={duplicateNote}
            onDelete={openDeleteNoteDialog}
            focusedItemKey={focusedItemKey}
          />
        ))}
      </div>

      {/* Delete folder confirmation dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete folder?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the folder, its subfolders and{" "}
              {deleteNoteCount === 1
                ? "1 note"
                : `${deleteNoteCount} notes`}{" "}
              inside it. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeleting}
              onClick={(e) => {
                e.preventDefault();
                handleDeleteConfirm();
              }}
            >
              {isDeleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Rename folder dialog */}
      <FolderNameDialog
        open={renameDialogOpen}
        onOpenChange={setRenameDialogOpen}
        onConfirm={handleRenameConfirm}
        title="Rename Folder"
        description="Enter a new name for the folder"
        confirmLabel="Rename"
        defaultValue={renameDefaultValue}
      />

      {/* New subfolder dialog */}
      <FolderNameDialog
        open={subfolderDialogOpen}
        onOpenChange={setSubfolderDialogOpen}
        onConfirm={handleSubfolderConfirm}
        title="Create new subfolder"
        description="Enter a name for your new subfolder"
        confirmLabel="Create"
      />

      {/* Delete note confirmation dialog */}
      <AlertDialog
        open={noteDeleteDialogOpen}
        onOpenChange={setNoteDeleteDialogOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete note?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the note and all its content. This
              action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeleting}
              onClick={(e) => {
                e.preventDefault();
                handleNoteDeleteConfirm();
              }}
            >
              {isDeleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
