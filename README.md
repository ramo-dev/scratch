# Scratch

<img src="docs/app-icon.png" alt="Scratch" width="128" height="128" style="border-radius: 22px; margin-bottom: 8px;">

A minimalist, offline-first markdown note-taking app. Runs as a self-hosted web app in any modern
browser, with optional native desktop builds for macOS, Windows, and Linux.

![Web](https://img.shields.io/badge/platform-web-2ea44f) ![macOS](https://img.shields.io/badge/platform-macOS-lightgrey) ![Windows](https://img.shields.io/badge/platform-Windows-blue) ![Linux](https://img.shields.io/badge/platform-Linux-orange)

[Releases](https://github.com/ramo-dev/scratch/releases) · [Upstream project](https://github.com/erictli/scratch)

> **This is a web-first fork of Scratch.** The upstream project is built around the native desktop
> app; this fork keeps the same markdown-first editing experience but makes the browser the primary
> target — a self-hosted Rust server with SQLite storage, no Tauri required. Tauri remains an
> optional desktop shell.

## What this fork adds

- **Self-hosted web app** — one Rust binary serves the frontend and a JSON API, stores notes in
  SQLite with FTS5 full-text search, and streams live updates over SSE
- **Browser assets & auth** — image uploads served by the server, optional bearer-token API auth
- **Comment annotations** — Google-Docs-style comments on highlighted text with per-comment
  colours, markdown comment bodies, and a clean popover to read, edit, or delete them
- **Callouts** — `:::callout` blocks (note / tip / warning / danger) rendered as tinted panels
- **More inline formatting** — underline, text colour, font sizing, superscript/subscript, and `==highlight==` with a colour palette
- **Embeds** — YouTube/Vimeo/generic iframe embeds and a Mermaid diagram block (with paste
  auto-detection and an Edit/Preview toggle)
- **Task lists** — real checkboxes in the editor, stored as portable `- [ ]` markdown
- **Full-width tables** — readable grid with column dividers; the insert popover takes custom
  row/column counts, not just the quick 5×5 grid
- **Heading anchors** — hover a heading for a subtle right-side anchor that copies a portable
  markdown link to that section; pasted `#slug` links scroll within the note
- **Theme tokens** — import shadcn/tweakcn token blocks, save presets, and customise colours
- **Folders & navigation** — drag-and-drop or menu-based moves when folders are enabled, plus
  `@Note` references alongside `[[wikilinks]]`
- **Reliable markdown round-trips** — pasted markdown and stored notes survive reloads intact

## Features

- **Offline-first** - No cloud, no account, no internet required
- **Markdown-based** - Notes stored as plain markdown you own (SQLite on the self-hosted server, `.md` files on desktop)
- **WYSIWYG editing** - Rich text editing that saves as markdown
- **Preview mode** - Open any `.md` file via drag-and-drop or "Open With" without a notes folder
- **Markdown source mode** - Toggle to view and edit raw markdown (`Cmd+Shift+M`)
- **Syntax highlighting** - 20 languages with GitHub-inspired color scheme
- **Mermaid diagrams** - Render flowcharts, sequence diagrams, and more in fenced code blocks
- **KaTeX math** - Render block `$$...$$` math equations
- **Wikilinks** - Type `[[` to link between notes with autocomplete
- **Slash commands** - Type `/` to quickly insert headings, lists, code blocks, diagrams, and more
- **Focus mode** - Distraction-free writing with animated sidebar/toolbar fade (`Cmd+Shift+Enter`)
- **Edit with Claude Code, OpenAI Codex, OpenCode, or Ollama** - Use your local CLI to edit notes with AI (including fully offline via Ollama; desktop only)
- **Works with other AI agents** - Detects external file changes (desktop only)
- **Folders** - Opt-in collapsible folder tree with drag-and-drop to organize notes
- **Keyboard optimized** - Lots of shortcuts and a command palette
- **Customizable** - Theme, typography, page width, and RTL text direction
- **Git integration** - Optional version control with push/pull for multi-device sync (desktop only)
- **Lightweight** - 5-10x smaller than Obsidian or Notion

## Screenshot

![Screenshot](docs/screenshot.png)

## Installation

### Web app (recommended for this fork)

The browser app is the primary target. See [Self-hosted web app](#self-hosted-web-app) to build and
run it, then deploy the Rust server behind any reverse proxy. Desktop binaries are distributed by
the upstream project; this fork focuses on the web experience.

### Desktop app (optional)

Tauri remains supported as an optional desktop shell. Build it from source:

**Prerequisites:** Node.js 18+, Rust 1.70+

**macOS:** Xcode Command Line Tools · **Windows:** WebView2 Runtime (pre-installed on Windows 11)

```bash
git clone https://github.com/ramo-dev/scratch.git
cd scratch
npm install
npm run tauri dev      # Development
npm run tauri build    # Production build
```

### Self-hosted web app

The same frontend runs in a browser with Tauri optional: a Rust server (`scratch-server`) stores
notes in SQLite with FTS5, serves the built frontend, and exposes the same command API over HTTP.

```bash
npm install
npm run build          # frontend -> dist/
npm run server:build   # Rust   -> .build/scratch-server

./.build/scratch-server --host 127.0.0.1 --port 8788 \
  --dist-dir ./dist --data-dir ./data
```

Open `http://127.0.0.1:8788`. Notes live in `data/scratch.db` and uploaded images in
`data/assets/`. Pass `--token <secret>` (or `SCRATCH_TOKEN`) to require a bearer token for the API;
`/api/health` and `/api/asset/*` stay public. Git on the folder, AI CLI runners and the auto-updater
are desktop-only and hidden in the browser.

## Keyboard Shortcuts

Scratch is designed to be usable without a mouse. Here are the essentials to get started:

| Shortcut          | Action                 |
| ----------------- | ---------------------- |
| `Cmd+N`           | New note               |
| `Cmd+D`           | Duplicate note         |
| `Delete`          | Delete note            |
| `Cmd+Backspace`   | Delete note            |
| `Cmd+P`           | Command palette        |
| `Cmd+K`           | Add/edit link          |
| `Cmd+F`           | Find in note           |
| `Cmd+Shift+C`     | Copy & Export menu     |
| `Cmd+Shift+M`     | Toggle Markdown source |
| `Cmd+Shift+Enter` | Toggle Focus mode      |
| `Cmd+Shift+F`     | Search notes           |
| `Cmd+R`           | Reload current note    |
| `Cmd+,`           | Open settings          |
| `Cmd+\`           | Toggle sidebar         |
| `Cmd+B/I`         | Bold/Italic            |
| `Cmd+=/-/0`       | Zoom in/out/reset      |
| `↑/↓`             | Navigate notes         |

**Note:** On Windows, use `Ctrl` instead of `Cmd` for all shortcuts.

Many more shortcuts and features are available in the app—explore via the command palette (`Cmd+P` / `Ctrl+P`) or view the full reference in Settings → Shortcuts.

## Built With

[Tauri](https://tauri.app/) · [React](https://react.dev/) · [TipTap](https://tiptap.dev/) · [Tailwind CSS](https://tailwindcss.com/) · [Tantivy](https://github.com/quickwit-oss/tantivy)

## Contributing

This fork tracks the web-first direction: the self-hosted server, browser feature parity, and
markdown round-trip reliability. Keep the minimal, markdown-first spirit of upstream Scratch in
mind — not every feature will be a fit.

**If you open a PR:** keep it small and focused. Web/server changes should keep the desktop shell
working, and stored notes must remain portable plain markdown.

## License

MIT
