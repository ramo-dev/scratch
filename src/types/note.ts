export interface NoteMetadata {
  id: string;
  title: string;
  preview: string;
  modified: number;
  /** Folder path ("" = root). Sent by the SQLite backend; desktop derives it from `id`. */
  folder?: string;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  path: string;
  modified: number;
  /** Folder path ("" = root). Set by the SQLite backend; desktop derives it from `id`. */
  folder?: string;
}

export interface ThemeSettings {
  mode: "light" | "dark" | "system";
}

export type FontFamily = "system-sans" | "serif" | "monospace";
export type TextDirection = "auto" | "ltr" | "rtl";
export type EditorWidth = "narrow" | "normal" | "wide" | "full" | "custom";

export interface EditorFontSettings {
  baseFontFamily?: FontFamily;
  baseFontSize?: number; // in px, default 16
  boldWeight?: number; // 600, 700, 800 for headings and bold text
  lineHeight?: number; // default 1.6
}

// Customizable theme color keys (maps to CSS --color-* variables)
export type ThemeColorKey =
  | "bg"
  | "bg-secondary"
  | "bg-muted"
  | "bg-emphasis"
  | "text"
  | "text-muted"
  | "border"
  | "accent"
  | "selection";

// Partial map of color overrides (hex strings)
export type CustomColors = Partial<Record<ThemeColorKey, string>>;

/** Raw CSS custom properties for one mode, e.g. { "--background": "oklch(0.98 0 0)" }. */
export interface ThemeTokenSet {
  light: Record<string, string>;
  dark: Record<string, string>;
}

/** A saved theme-token preset (shadcn/tweakcn block the user pasted). */
export interface ThemeTokenPreset extends ThemeTokenSet {
  id: string;
  name: string;
}

// Per-folder settings (stored in .scratch/settings.json)
export interface Settings {
  theme: ThemeSettings;
  editorFont?: EditorFontSettings;
  gitEnabled?: boolean;
  foldersEnabled?: boolean;
  pinnedNoteIds?: string[];
  textDirection?: TextDirection;
  editorWidth?: EditorWidth;
  customEditorWidthPx?: number;
  sidebarWidthPx?: number;
  defaultNoteName?: string;
  interfaceZoom?: number;
  ollamaModel?: string;
  ignoredPatterns?: string[];
  customColorsLight?: CustomColors;
  customColorsDark?: CustomColors;
  /** Active pasted theme tokens (null/undefined = built-in Scratch theme). */
  themeTokens?: ThemeTokenSet | null;
  /** Id of the applied saved preset, if any. */
  themeTokenPresetId?: string | null;
  /** Saved theme-token presets. */
  themeTokenPresets?: ThemeTokenPreset[];
  /** Custom order/visibility for the toolbar, selection toolbar and slash menu. */
  editorLayout?: unknown;
  /** Sidebar workspace label shown next to the note count. */
  workspaceName?: string;
}

export interface FolderNode {
  name: string;
  path: string;
  children: FolderNode[];
  notes: NoteMetadata[];
}

export type CanvasKind = "excalidraw" | "flow";

/** Save/rename result — intentionally excludes scene and preview. */
export interface CanvasWriteResult {
  id: string;
  title: string;
  kind: CanvasKind;
  folder: string;
  created: number;
  modified: number;
}

export interface CanvasMetadata {
  id: string;
  title: string;
  kind: CanvasKind;
  folder: string;
  /** Cached SVG preview (Excalidraw export or generated flow SVG). */
  preview?: string | null;
  created: number;
  modified: number;
}

export interface CanvasDocument extends CanvasMetadata {
  scene: string;
}
