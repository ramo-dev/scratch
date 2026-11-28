/**
 * Capability flags derived from the active transport.
 *
 * Desktop-only features (native folder pickers, git, AI CLIs, updater, ...)
 * must be hidden or disabled in the browser instead of being called and failing.
 */

import { isTauri, isWeb } from "./bridge";

export const capabilities = {
  isTauri,
  isWeb,
  /** "Choose notes folder" flow + changing the folder in settings. */
  notesFolder: isTauri,
  /** Reveal the notes folder in Finder/Explorer. */
  revealNotesFolder: isTauri,
  /** Standalone canvas library (web backend storage only for now). */
  canvases: isWeb,
  /** Open a note in a separate native preview window. */
  previewWindow: isTauri,
  /** Import notes from a path on disk (CLI / drag-drop from OS). */
  importFromPath: isTauri,
  /** Native save dialogs for Markdown export. */
  nativeSaveDialog: isTauri,
  git: isTauri,
  ai: isTauri,
  cliInstall: isTauri,
  updater: isTauri,
  nativeContextMenu: isTauri,
} as const;

export type Capabilities = typeof capabilities;
