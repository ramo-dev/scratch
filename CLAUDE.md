# Scratch - Development Guide

## Project Overview

Scratch is a cross-platform markdown note-taking app for macOS, Windows, and Linux, built with Tauri v2 (Rust backend) + React/TypeScript/Tailwind (frontend) + TipTap (WYSIWYG editor) + Tantivy (full-text search).

The same frontend also runs as a **self-hosted web app** with Tauri optional: a Rust
`scratch-server` (axum) stores notes in **SQLite with FTS5** and serves the built `dist/`, while
the browser talks to it over HTTP. Architecture and the command contract live in
`docs/web-architecture.md`.

## Commands

```bash
npm run dev          # Start Vite dev server only
npm run build        # Build frontend (tsc + vite)
npm run tauri dev    # Run full app in development mode
npm run tauri build  # Build production app

npm run server:build # Build the Rust web server -> .build/scratch-server
npm run server:dev   # Run the web server locally (dist/ + ./data)
npm run server:test  # cargo test for scratch-core

node scripts/make-favicons.cjs  # regenerate favicon.ico/PNGs from app-icon.png
```

Rust commands need a writable Cargo home on this host:

```bash
export PATH=$HOME/.cargo/bin:$PATH
export CARGO_HOME=$PWD/.cargo-home
```

## Web deployment

- `scratch-server --host 127.0.0.1 --port 8788 --dist-dir ./dist --data-dir ./data`
- Notes live in `./data/scratch.db`; pasted/uploaded images live in `./data/assets/` and are
  served from `/api/asset/*`. Both are gitignored.
- A process manager (PM2 config provided as `ecosystem.config.cjs`) runs `:8788`; a reverse proxy
  terminates TLS in front of it.
- Set `SCRATCH_TOKEN` (or `--token`) in the PM2 env to require a bearer token for
  `/api/invoke`, `/api/upload` and `/api/events`. Health and assets stay public for `<img>` tags.
- Smoke test the deployment: `node scripts/smoke-web.cjs` (uses Playwright + headless Chromium).
- `index.html` is served `Cache-Control: no-cache` and hashed `/assets/*` are immutable, so a
  rebuilt `dist/` is picked up on the next refresh instead of running a stale bundle.
- Toolbar/slash/selection tool customisation + keyboard reorder: `node scripts/smoke-tools.cjs`.
- Drawings/diagrams insert/edit/reload: `node scripts/smoke-drawing.cjs`.
- Double-spaced AI/HTML clipboard paste (headings, GFM tables, task lists, code fences):
  `node scripts/smoke-paste.cjs`.
- Canvas library, sidebar toggle and shared refs: `node scripts/smoke-canvas.cjs`.
- Editor formatting round-trip: `node scripts/smoke-editor.cjs` against a local
  `scratch-server` on `:8793` (rebuild `dist/` first).
- Comment/mermaid/highlight flows: `node scripts/smoke-comments.cjs`,
  `node scripts/smoke-mermaid.cjs`, `node scripts/smoke-highlight.cjs` (same local server).
- Font size controls + markdown round-trip: `node scripts/smoke-font-size.cjs`.
- Heading anchors (hover/copy/internal scroll): `node scripts/smoke-heading-anchors.cjs`.
- Table picker custom sizes: `node scripts/smoke-table-picker.cjs`.
- Folder focus / creation targeting: `node scripts/smoke-folder-focus.cjs`.
- Folder collapse defaults/persistence/migration: `node scripts/smoke-folders.cjs`.
- Empty-view writing calendar + note preview popover: `node scripts/smoke-calendar.cjs`.
- Full formatting round-trip (nested marks, text colour, sup/sub, comments, callouts, tables):
  `node scripts/smoke-formats.cjs`.

## Editor content formats

Notes are stored as markdown, so every rich element must round-trip through
`MarkdownManager` (editor → `getMarkdown()` → DB → reload → editor). Formatting added on top of
standard markdown:

| Element | Markdown |
|---|---|
| underline | `<u>text</u>` |
| highlight | `==text==` (default) or `<mark data-highlight-color="#rrggbb">text</mark>` (palette colour) |
| text colour | `<span style="color:#rrggbb">text</span>` |
| font size | `<span style="font-size:1.25em">text</span>` (combines with colour: `<span style="color:#rrggbb;font-size:1.1em">text</span>`) |
| superscript / subscript | `<sup>…</sup>` / `<sub>…</sub>` |
| embed (YouTube/Vimeo/generic https) | `:::iframe {src="…" width=… height=… title="…"} :::` |
| callout | `:::callout {type="info|tip|warning|danger" title="…"}` … `:::` |
| task list | `- [ ]` / `- [x]` (rendered with the shadcn `Checkbox` node view; `/task` or the Task List button) |
| comment annotation | `<mark data-comment-id="…" data-comment-color="#f2c94c" data-comment="URI-encoded markdown">text</mark>` (see `extensions/Comment.ts`) |
| alignment | raw HTML `<p style="text-align: center;">…</p>` (left is plain) |
| Excalidraw drawing | fenced ` ```excalidraw ` JSON (Excalidraw scene + cached `scratchPreview` SVG) |
| flow diagram | fenced ` ```flow ` JSON (`{ nodes, edges }`, React Flow) |
| standalone canvas reference | `:::canvas {#id} :::` (shared with the canvas library) |
| mermaid diagram | standard fenced block ` ```mermaid ` (rendered theme-aware via `beautiful-mermaid`; bare diagrams pasted from the clipboard are auto-wrapped) |

Paste: rendered AI/HTML copies often arrive with a blank line between every visual line. That
breaks GFM tables, task lists and fenced code because Markdown sees the blanks as block
separators. `editor/helpers/markdownPaste.ts` detects that shape and tightens only those
constructs before parsing (also applied when toggling from source mode). Normal single-spaced
markdown is left untouched.

Keep the `@tiptap/*` package versions aligned (they are all `^3.35.0`). A mismatched
`@tiptap/markdown` (3.20 with core 3.35) mis-parsed an ordered list followed by a bullet list,
turning the bullets' inline markdown into literal text — pasted markdown and reloads then showed
raw `**`/`<u>`.

New TipTap nodes/marks **must** define a markdown spec (`renderMarkdown`/`parseMarkdown`, or the
`createAtomBlockMarkdownSpec` / `createBlockMarkdownSpec` helpers from `@tiptap/core`); markdown with
no spec is preserved as literal text, which silently drops the formatting. Inline-HTML marks need a
high `priority` so they serialize *inside* markdown delimiters (`**<u>x</u>**`, not `<u>**x**</u>`),
and a `markdownTokenizer` that re-runs inline tokenization on the element's content — without it,
nested markdown (`==x==` inside `<span style="color:…">`, `<sup>**x**</sup>`, …) reloads as literal
text. Underline, superscript, subscript, text colour, comments and highlights all own tokenizers.

## CI

Runs on every push to `main` and on PRs. Validates frontend build (`tsc` + Vite), the Tauri
crate (`cargo check` + `cargo clippy`), and the web backend (`cargo test -p scratch-core`,
`cargo check -p scratch-server`, clippy).

## Notes, folders and theme tokens

- Note references: `[[Note Title]]` and `@Note Title` both open the note picker and insert the same
  wikilink node, so the saved markdown is always `[[Title]]` (single-tenant, no user mentions).
- Folder moves: when `foldersEnabled` is on, drag a note (or multi-selection) onto a folder/root row,
  or use the note context menu → **Move to folder…**. When it is off there is no movement UI.
- Theme accents: links (external solid underline, wikilinks dashed), the caret, blockquote rail,
  horizontal rules, table header wash and the active toolbar button all use `--color-accent`, which
  the theme-token bridge maps from `--primary`. Default (monochrome) themes keep links text-coloured
  with an underline; a coloured primary turns them into the accent.
- Theme tokens: Appearance → **Theme tokens** → **Import tokens…** accepts a shadcn/tweakcn block
  (`:root` + `.dark` custom properties); at-rules are ignored. Tokens persist as presets in
  `settings.themeTokens` / `themeTokenPresets`, are injected via `<style id="scratch-theme-tokens">`,
  and bridge onto Scratch's `--color-*` (including a dedicated `--color-sidebar`), `--radius-*` and
  `--shadow-*` variables, so the whole token block (colours, radius, elevation) is embedded. Applying
  a preset clears conflicting custom colours first and renders immediately (no reset needed); after
  that custom colours remain editable as an override layer. The dialog has a persistent footer
  **Reset/Apply/Done** row inside the panel, a resizable token textarea, and live Radius/Shadow
  fields in its Colours tab. The last applied mode/tokens/custom colours are cached in localStorage
  and applied before React mounts (no first-paint theme flash). Font tokens are a later step.
  `src/lib/themeTokens.ts` owns parsing/serialising.
- Note titles are derived from the first markdown heading/preview with inline HTML and markdown
  formatting stripped (`extract_title`/`strip_markdown` in `crates/scratch-core`), so underlined or
  coloured headings never leak `<u>`/`<span>` into the sidebar.
- Deleting a folder deletes its whole subtree (desktop `remove_dir_all` semantics); the confirmation
  dialog shows how many notes will be deleted.
- Font size: toolbar A−/A+ buttons (and the same two buttons in the selection bubble menu)
  step the selection through `0.7em … 2.5em`; `Mod+Shift+.` / `Mod+Shift+,` do the same from the
  keyboard. A caret keeps a stored size for the next typed text, 1em removes the span, and colour +
  size merge into one `<span>` per run instead of overwriting each other.
- Tables: the toolbar table picker keeps the 5×5 quick grid and adds Rows/Columns fields
  (1–20, insert with the button or Enter) for custom sizes; hovering the grid previews the size,
  and a quick cell click still inserts immediately. Tables round-trip as standard markdown pipe
  tables with a header row.
- Canvases library (web backend): the sidebar has a **Notes / Canvases** toggle above the
  workspace title. Canvases are first-class records in SQLite (`canvases` table: title, kind,
  folder, scene JSON, cached SVG preview). Selecting one opens the live Excalidraw/React Flow
  canvas directly in the studio (rename/delete in the header) and edits autosave with a debounce;
  there is no preview/edit dialog. The `+` menu creates a Drawing or Diagram; note refs
  `:::canvas {#id} :::` embed a canvas **by reference**, so edits update every note that embeds it.
  Canvas commands (`list_canvases`, `read_canvas`, `create_canvas`, `save_canvas`,
  `delete_canvas`) live in the web backend; the desktop build hides the mode until parity.
- Drawings: use Insert → **Drawing** / **Diagram** or `/drawing` / `/flow`. Drawings are
  fenced code blocks (`excalidraw`, `flow`) containing editable JSON, so they stay portable and
  round-trip through markdown. The block renders the **live Excalidraw/React Flow canvas inline**
  (no preview or edit dialog); edits debounce back into that fence, and each block is an
  individual canvas. Every drawing/diagram block has a **Remove** control (top-right of the
  live canvas) that deletes the whole fence from the note; shared canvas reference cards have the
  same remove action. Deletions are confirmed with the app’s `AlertDialog` (never
  `window.confirm`). Flow diagrams offer node shapes (Rounded, Rectangle, Ellipse, Decision,
  Hexagon, Database/cylinder, Data I/O/parallelogram), connection styles (Smooth, Straight, Step,
  Curve), arrowheads (End, Both, None), edge labels, extra top/bottom connection handles, keyboard
  focus (Enter/F2 renames, Delete removes), a **Focus** action that fits selected shapes, and a
  themed minimap. Choosing a style restyles selected edges, or all edges when nothing is selected,
  and becomes the default for new connections. Diagrams open with `fitView` capped at 1× so a small
  starter graph never fills the viewport at 150% zoom. Both libraries are MIT; see
  `THIRD_PARTY_NOTICES.md`; Excalidraw fonts/assets
  are self-hosted under `public/excalidraw-assets/` (no CDN or account dependency).
- Canvas theming: Excalidraw's primary/selected/brand colours map to `--color-accent` (so theme
  tokens/custom accent retheme its toolbar instead of the upstream violet), its canvas background
  follows `--color-bg`, and the dark/light theme is applied/updated through the Excalidraw API.
  React Flow's canvas, dot grid, edges, controls and attribution use the Scratch `--color-*`
  tokens, so diagrams no longer stay white in dark mode.
- Canvas performance: inline surfaces mount lazily once they approach the viewport; scene autosaves
  debounce at 1 s without exporting SVG previews; the canvas-library thumbnail is generated **once
  when the surface unmounts** (leaving the canvas), never while the user is drawing. Scene saves
  return only a small `CanvasWriteResult` (no scene/preview), update the one sidebar row locally and
  do **not** re-fetch `list_canvases`, so thumbnails no longer move with every stroke or hammer the
  API. Canvas embeds fetch metadata only (`read_canvas_metadata`) instead of the full scene, and
  thumbnails use `loading="lazy"`. React Flow only renders visible nodes; Excalidraw/React Flow
  chunks stay lazy so notes without drawings don't pay for them.
- Editor structure: `Editor.tsx` owns the TipTap lifecycle; the formatting markdown specs live in
  `editor/formatting.ts`, the toolbar/selection popover in `editor/components/`, search/heading
  range helpers in `editor/helpers/`, and drawing surfaces in `editor/CanvasSurface.tsx`. Shared
  tool registry/layout stays in `src/lib/editorLayout.ts`. A pre-refactor copy of the old
  monolith is kept at `.build/backups/components/editor/Editor.tsx.bak` (not shipped).
- Toolbars: the settings icon at the right end of the toolbar opens **Customize tools** — a grouped
  popover (Text / Headings / Blocks / Insert / Align) with icons and markers for the current surface.
  Click a tile to add/remove (drag it to the toolbar for a position, drag a toolbar tool onto the
  popover to remove), Esc/outside click closes it. Tab memberships are independent and persist in
  `settings.editorLayout` (opaque JSON on both backends). Toolbar tools reorder by dragging in place
  (insertion marker + dimmed item), and keyboard users get roving focus plus Alt+←/→ reorders that
  are announced. New tools added by a release appear at the end of saved layouts.
- Split colour tools: Highlight and Text colour each have a main button (applies the last-used colour,
  shown as an indicator bar) and a chevron that opens the swatch palette; the last-used highlight and
  text colours persist in `settings.editorLayout.colors`. Alignment tools are available in the popover
  and start outside the toolbar (`DEFAULT_HIDDEN`) so adding them is discoverable.
- Selection popover: shows bold, italic, underline, strikethrough, highlight, text colour, link and H1
  by default; highlight is a split control (last colour + palette chevron using the same swatch
  palette as the toolbar). Tools drag-reorder in place. **More** opens an in-popover list to add/remove
  tools live (Comment and font sizes are opt-in). Tools keep the selection, Esc collapses it and hides
  the popover.
- Slash menu: listbox with a focused **search field**, filtered results, active option and
  result-count announcements; commands drag-reorder in place. **More tools** expands an icon checklist
  with per-command add/remove and a **Done** button, and the list updates live. It closes when no
  editor-query match remains; Esc closes it.
- Workspace title: hover the sidebar header and click the pencil to rename the workspace; it
  persists as `settings.workspaceName` and sits before the focused-folder breadcrumb.
- Dialog overlays use a dark translucent scrim (`bg-black/70`) so light theme no longer washes out.
- Motion: tool popovers/menus fade+scale in ~140ms and tiles/reorders animate only opacity/transform;
  `prefers-reduced-motion` disables the movement. Drag markers are inset accent rules, not layout shifts.
- Folder focus: a single click on a folder row both focuses it (subtle inset accent ring, breadcrumb
  in the sidebar header) and opens/closes it — there is no separate chevron hit target. When a note
  inside the folder is selected the selection owns the accent so highlights never overlap. New notes
  and folders are created inside the focused folder; clicking the header/root breadcrumb focuses the
  root again. The focus is tri-state (`null` = follow the selected note, `""` = root).
- Empty view: when no note is selected, the mascot page is the dedicated starter page with the
  **New Note** shortcut. The calendar is a separate page, opened by the calendar icon in the sidebar
  footer next to Settings; it is not shown side-by-side with the mascot. Notes are placed on the day
  of their `modified` timestamp (the app stores Unix seconds). Clicking a note opens an anchored,
  scrollable popover with a blurred backdrop and **Open note**; the card is positioned next to the
  clicked day rather than as a centered dialog. Month/year state lives in
  `src/stores/calendarStore.ts` (zustand); calendar chrome uses `@remixicon/react` icons and
  Scratch `--color-*` tokens so it follows the theme system.
- Folder expansion: a fresh mount starts with folders **collapsed**, except ancestors of the focused
  folder or selected note (so the active context stays visible). Expansion/collapse persists in
  `scratch:collapsedFolders:v2`; a legacy empty `scratch:collapsedFolders` value (written by the old
  build on every first mount) is migrated to the collapsed default, while non-empty legacy
  preferences are preserved. Explicitly expanded state (`v2` = `[]`) is respected.
- Heading anchors: hovering a heading fades in a subtle right-side `#` (smooth opacity/translate
  transition); clicking copies `[Heading](#slug)` and flips the glyph to a check. Internal `#slug`
  markdown links smooth-scroll to the matching heading and flash it. The ids/classes are DOM
  decorations only (built from heading text, duplicates get `-1`, `-2`), never written to markdown.
- Highlights: the toolbar split tool has a main button that applies the last-used colour (indicator
  bar under the icon) and a chevron that opens the palette popover (five colours, hex field, native
  picker); the selection popover's highlight button applies the last-used colour directly. The
  default yellow keeps portable `==text==`; other colours serialize as
  `<mark data-highlight-color="#rrggbb">text</mark>`. Opening the palette with the caret inside an
  existing highlight targets that whole run so it can be recoloured or removed.
- Mermaid: ` ```mermaid ` code blocks render an SVG preview with an Edit/Preview toggle (the copy
  button and language selector stay available). Pasting a bare diagram body (e.g. from a ticket)
  auto-wraps it in a mermaid block via `isMermaidDiagram` (`src/lib/mermaid.ts`), and `/mermaid`
  inserts an empty block whose pasted content renders automatically.
- Slash commands trigger after whitespace anywhere in a line (not only at line start), so `… /note`
  and `… /comment` work inline; paths like `https://` do not trigger the menu.
- Comments: select text → floating bubble menu → **More** → enable **Comment** (it is opt-in in the
  selection popover) → Comment, or use the toolbar button (always available), `Mod+Alt+M`, or
  `/comment` for the current block. The popover composes markdown with a preview toggle and a
  **highlight colour** row (five presets + hex field + native picker); each annotation keeps its own
  colour so different comments are distinguishable. A comment always covers whole words: a caret
  snaps to the word under it and a selection expands its edges to word boundaries. The yellow
  `==highlight==` CSS is scoped with `mark:not(.scratch-comment)` so annotations never inherit it. Clicking annotated text reopens it to
  read/edit/delete. The quote inside the popover is a colour-tinted chip (no left-border quote bar),
  and callouts are soft tinted panels with icon badges instead of the generic left bar. Comments live
  on the mark itself (URI-encoded body + hex colour), so they survive markdown round-trips and
  exported notes, and are rendered via `src/lib/renderCommentMarkdown.ts` (marked + sanitising).
  Colour presets live in `src/lib/markColors.ts` (shared with the highlight palette).

## Key Patterns

- **Transport bridge**: only `src/lib/bridge/` may import `@tauri-apps/*`. It calls Tauri IPC
  inside the desktop shell and `POST /api/invoke` in a browser. All other frontend code imports
  `invoke`, `listen`, dialogs, clipboard, etc. from `src/lib/bridge`.
- **Capabilities**: `src/lib/capabilities.ts` flags desktop-only features (git, AI CLIs, updater,
  folder picker, preview window). Hide them in the browser instead of calling and failing.
- **Web backend**: `crates/scratch-core` (SQLite storage/search, no Tauri) and
  `crates/scratch-server` (axum HTTP + static host). The server implements the same command names
  and JSON shapes as the Tauri commands, so `src/services/*` is transport-agnostic.
- Desktop-only backend operations still go through Tauri commands in `src-tauri/src/lib.rs`
  (markdown files + git + AI CLIs); phase 2 will point the desktop shell at `scratch-core`.
- `NotesContext` uses a dual context pattern (data/actions separated) for performance.
- Desktop settings live at `{APP_DATA}/config.json` and `{NOTES_FOLDER}/.scratch/settings.json`;
  web settings live in the `settings` table of `scratch.db`.
- Tauri v2 permissions go in `src-tauri/capabilities/default.json`.

## Coding Conventions

- Clean, minimal code with low technical debt
- Proper React patterns (contexts, hooks, memoization)
- Type-safe with TypeScript throughout
- No commented-out code or TODOs in production code
- Use `React.memo` for expensive list-item components
- Use `useCallback`/`useMemo` for performance-critical paths
- Debounce user-triggered operations (auto-save 300ms, search 150ms, file watcher 500ms, git status 1000ms)
- All operations should be non-blocking (async)
- Error handling with user-friendly messages

## Releasing

1. Bump version in `package.json` and `src-tauri/tauri.conf.json`
2. Commit to `main`, then tag and push: `git tag v0.5.0 && git push origin v0.5.0`
3. The release workflow builds all platforms and creates a draft GitHub release
4. Update the description in `latest.json` from GitHub after the action finishes
5. Review, edit notes, and publish
