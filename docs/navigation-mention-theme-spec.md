# Spec — folder moves, @-mentions, theme tokens

Three independent features for the Scratch web app. Notes are markdown in SQLite; the app runs in
browsers and inside Tauri. Keep desktop behaviour intact. Dependencies already installed.

---

## 1. Move a note to a folder (agent: folders-dev)

Current state: `Sidebar.tsx` already wraps the tree in `@dnd-kit` `DndContext` with note/folder drag →
`moveNote` / `moveFolder` (`handleDragStart`/`handleDragEnd`); `FolderTreeView.tsx` has draggable +
droppable rows. `settings.foldersEnabled` gates the folder UI.

What to add / verify:

1. **"Move to folder" dropdown — the requested feature.** Add a `Move to folder…` submenu to:
   - the note row context menu / overflow menu in `NoteList.tsx`, and
   - the note row context menu in `FolderTreeView.tsx`.
   Submenu lists `Root` (`""`) + every folder from `listFolders()` (flattened, indented by depth),
   excludes the note's current folder, calls `moveNote(id, path)`, toasts on failure and expands the
   target. Render **only when `settings.foldersEnabled === true`** (read via `getSettings()` like the
   sidebar does). If the note list is the flat/search view, still show it when folders are enabled.
2. **Drag & drop correctness (only when folders enabled):**
   - root/"All Notes" area must be a droppable target so notes can be dragged back to the root;
   - empty folders must be droppable;
   - dragging a note over a folder row must highlight it (existing `isOver` styling);
   - dragging from the search-results/flat list should also work when folders are enabled (wrap the
     rows in `useDraggable` if they're not already);
   - multi-select drag keeps working.
3. Do not regress: note/folder DnD when folders enabled, no drag handles in flat mode when folders are
   disabled, `foldersEnabled` toggle in Settings still switches the sidebar view.
4. Web mode: everything goes through the existing `moveNote` service → `move_note` command (already
   implemented server-side). No new API.

Files you own: `src/components/notes/NoteList.tsx`, `src/components/notes/FolderTreeView.tsx`,
`src/components/layout/Sidebar.tsx`. Reuse existing UI primitives (`DropdownMenu`, `Tooltip`, toast,
icons). No new dependencies.

Acceptance: with `foldersEnabled=true`, (a) right-click a note → Move to folder → pick folder → note
moves and appears there; (b) pointer-drag a note row onto a folder row moves it; (c) drag onto "All
Notes" moves it back to root; (d) with `foldersEnabled=false` no move menu and no dragging.

---

## 2. `@` note references (agent: mention-dev)

Wikilinks already work: `Wikilink.ts` (node with `noteTitle` attr, markdown `[[Title]]`) and
`WikilinkSuggestion.tsx` (TipTap `Suggestion` with `char: "[[", allowSpaces: true`, inserts the
wikilink node). Notes are single-tenant, so `@` is just a second trigger for the same reference.

Deliver:

1. A new suggestion extension (e.g. `src/components/editor/NoteMentionSuggestion.ts`) with
   `char: "@"` and its own `PluginKey`, reusing the same note source
   (`editor.storage.wikilink.notes`) and the same `WikilinkSuggestionList` popup component.
   Refactor the shared bits of `WikilinkSuggestion.tsx` into a small factory if that keeps both
   triggers consistent — but keep `[[` behaviour byte-identical.
2. On select, insert the **same wikilink node** (`{ type: "wikilink", attrs: { noteTitle } }`), so the
   saved markdown stays `[[Title]]` and there is one storage format. No new node type.
3. Guard exactly like the `[[` trigger: no popup inside code blocks/inline code/frontmatter; Escape
   closes; arrow keys + Enter work in the list; max 10 matches; case-insensitive substring.
4. Register the extension in `Editor.tsx`.
5. Small discoverability touches: mention `@` in the wikilink placeholder context if there is one,
   and in the Keyboard Shortcuts modal if it lists wikilinks.

Files you own: `src/components/editor/Editor.tsx`, `src/components/editor/WikilinkSuggestion.tsx`,
`src/components/editor/WikilinkSuggestionList.tsx`, new
`src/components/editor/NoteMentionSuggestion.ts`.

Acceptance: typing `@` in a normal paragraph opens the note picker; filtering + Enter inserts a
wikilink chip; saved markdown is `[[Title]]`; reload renders the same chip; clicking it navigates like
a `[[` link; no popup inside code blocks; `[[` still behaves exactly as before.

---

## 3. Theme tokens: paste, presets, customize (agent: theme-dev)

The owner wants to paste a shadcn/tweakcn-style token block into Appearance settings and have the app
adopt it (light + dark), keep several presets, and edit individual colours in a dialog.

### Storage (add to `Settings` in `src/types/note.ts`)

```ts
export interface ThemeTokenSet {
  light: Record<string, string>;
  dark: Record<string, string>;
}
export interface ThemeTokenPreset extends ThemeTokenSet {
  id: string;
  name: string;
}
// Settings:
themeTokens?: ThemeTokenSet | null;       // active pasted tokens
themeTokenPresetId?: string | null;       // null/undefined = built-in Scratch theme
themeTokenPresets?: ThemeTokenPreset[];   // saved presets
```

Persist through the existing `updateSettings` (server + Tauri both already store arbitrary settings
JSON). Defaults: absent = current built-in theme.

### Parser — new `src/lib/themeTokens.ts`

- `parseTokenCss(css): { light, dark, ignoredAtRules: string[] }` — extract custom properties from
  `:root { … }` and `.dark { … }` blocks. The input may also contain `@import`, `@custom-variant`,
  `@theme inline { … }` and `@layer base { … }` (as in the owner's sample) — ignore those non-variable
  constructs, don't fail. Accept any CSS value (`oklch()`, `hsl()`, `#hex`, `rgb()`, `var()`),
  keep values verbatim. Return a readable error for input with no `--var` declarations.
- `SHADCN_TO_SCRATCH` bridge so the app actually changes colour. Inject, for both themes, the raw
  tokens **and** mapped Scratch variables (Scratch uses `--color-bg`, `--color-bg-secondary`,
  `--color-bg-muted`, `--color-bg-emphasis`, `--color-text`, `--color-text-muted`,
  `--color-text-inverse`, `--color-border`, `--color-accent`, `--color-selection`):
  `--background→--color-bg`, `--foreground→--color-text`, `--card→--color-bg-secondary`,
  `--sidebar→--color-bg-secondary`, `--muted→--color-bg-muted`, `--accent→--color-bg-emphasis`,
  `--muted-foreground→--color-text-muted`, `--border→--color-border`, `--primary→--color-accent`,
  `--primary-foreground→--color-text-inverse`, `--sidebar-border→--color-border`,
  `--selection: color-mix(in oklab, var(--primary) 35%, transparent)`.
  Also map `--radius` → runtime `--radius-sm/md/lg/xl` (`calc(var(--radius) ± 2px…)`),
  `--font-sans/--font-serif/--font-mono` → same names, and `--shadow-*` → same names, because
  Tailwind v4 utilities resolve those at runtime.
- `tokensToCss(set, id): string` returning a `<style>` body with `:root{…}` and `.dark{…}`.
- `themeTokensEqual`, `serialize`/`deserialize` helpers for presets.

### Apply — `src/context/ThemeContext.tsx`

- Keep a `<style id="scratch-theme-tokens">` in `document.head` (create once, update content) with
  the active token CSS whenever `themeTokens` changes; remove it when tokens are cleared.
- Must override `App.css` defaults but still let the existing per-colour overrides (inline
  `root.style.setProperty` from `customColorsLight/Dark`) win — inline styles have higher priority,
  that's the intended escape hatch.
- Re-apply on `reloadSettings()` and after settings updates; work in both light and dark (`.dark`
  class is toggled on `<html>`; verify the selector matches how the app sets it).
- Expose via `useTheme()`: `themeTokens`, `themeTokenPresets`, `themeTokenPresetId`,
  `applyThemeTokens(set, presetId?)`, `saveThemeTokenPreset(name, set)`, `deleteThemeTokenPreset(id)`,
  `updateThemeToken(theme, name, value)`, `clearThemeTokens()`.

### UI

- Appearance settings (`EditorSettingsSection.tsx`, right after the theme mode picker): a
  "Theme tokens" card — active preset dropdown (built-in + saved presets), `Import tokens…` button,
  `Customize…` button, `Clear` action.
- New `src/components/settings/ThemeTokensDialog.tsx`:
  - **Paste tab**: textarea (monospace), "Import" validates with `parseTokenCss` and shows
    light/dark counts + ignored at-rules; name field (default e.g. "Custom theme"); saves a preset
    and applies it. Include a helper line: “Paste the block from tweakcn / shadcn theme editor”.
  - **Colours tab**: light/dark switch; rows for the mapped semantic tokens (Background, Secondary,
    Muted, Emphasis, Text, Muted text, Border, Accent, Selection) showing a swatch, the raw value and
    a text input (accepts any CSS colour) + a native colour input for hex values; edits update the
    active token set live (Apply persists). Values that the browser can't parse are flagged.
  - **Presets tab**: list saved presets with Apply / Rename / Delete, and "Built-in Scratch" entry.
  - Dialog styling consistent with the app (`bg-bg border-border rounded-md z-50`), Escape closes,
    focus trap is not required.
- Applying a preset should not reload the page; changes appear immediately.

Files you own: `src/types/note.ts`, `src/lib/themeTokens.ts` (new),
`src/context/ThemeContext.tsx`, `src/components/settings/EditorSettingsSection.tsx`,
`src/components/settings/ThemeTokensDialog.tsx` (new), `src/App.css` (only if a base variable is
missing).

Acceptance: pasting the owner's sample token block imports successfully (the `@import`,
`@custom-variant`, `@theme inline` and `@layer base` parts are ignored, no error) → app background,
text, border and accent change in light **and** dark; the preset survives a page reload; switching
presets switches colours instantly; editing a colour in the Colours tab changes the app live; “Clear”
restores the built-in theme.

---

## Verification (Lead)

Browser tests (headless Chromium) for: folder move via dropdown + drag, `@` mention insert/round-trip,
token import/apply/persist/preset switch, plus the existing `scripts/smoke-web.cjs` and
`scripts/smoke-editor.cjs`. `npm run build` must stay green; Tauri code untouched.
