# Scratch web deployment — architecture & command contract

Status: phase 1 — working in production behind a reverse proxy. A process manager (e.g. PM2)
runs `.build/scratch-server` on `127.0.0.1:8788`; any reverse proxy terminates TLS in front of it.
Data lives in `./data` (`scratch.db` + `assets/`). Verify with `node scripts/smoke-web.cjs`.

## Goal

Run Scratch in a normal browser (over HTTP or behind a TLS reverse proxy) with **Rust as the backend** and
**Tauri optional**. Notes are stored in a local **SQLite** database (FTS5 for search) instead of
markdown files, so there is no file watcher, no Tantivy index, no per-folder `.scratch/` metadata.

```
browser (React, src/)  ──HTTP JSON──▶  scratch-server (axum)  ──▶  scratch-core ──▶ SQLite
Tauri desktop (src-tauri, unchanged in phase 1) ──IPC──▶ markdown files (legacy, separate
storage; phase 2 will point it at scratch-core)
```

Phase 1 keeps `src-tauri/` untouched so the desktop app keeps working. The frontend gains a
transport layer: the same React code calls Tauri IPC when it runs inside Tauri, and HTTP when it
runs in a browser. Phase 2 (not now) will move the desktop commands onto `scratch-core`; it cannot
be compiled on this box (no WebKitGTK), so it is out of scope.

## Decisions

- **Storage**: one SQLite DB (`notes`, `folders`, `settings`, FTS5 `notes_fts`). Note `id` is an
  opaque UUID and **stable across title edits** (no file renames).
- **Transport API**: a *single* generic endpoint mirrors Tauri's `invoke` 1:1 so the existing
  frontend services keep working unchanged:
  `POST /api/invoke` with `{"cmd": "list_notes", "args": { ... }}` →
  `200 {"ok": true, "data": <serde_json::Value>}` or `{"ok": false, "error": "<string>"}`.
- **Auth**: optional bearer token (`--token` / `SCRATCH_TOKEN`). Server is expected to bind
  `127.0.0.1` behind Caddy; no CORS needed (same origin).
- **Static**: the server also serves `dist/` with SPA fallback, so one process replaces
  `vite preview` on :8788.
- **Assets** (pasted/uploaded images): stored under `<data-dir>/assets/`, served at
  `GET /api/asset/<name>`, referenced from note content as `assets/<name>`.
- **No filesystem surface**: unlike a file-backed web mode, the server only exposes its SQLite
  DB + assets dir, never arbitrary paths.

## Data model

```sql
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
PRAGMA busy_timeout=5000;

CREATE TABLE IF NOT EXISTS notes (
  id         TEXT PRIMARY KEY,           -- uuid v4, stable
  title      TEXT NOT NULL DEFAULT '',
  content    TEXT NOT NULL DEFAULT '',   -- markdown
  folder     TEXT NOT NULL DEFAULT '',   -- '' = root, else 'a' or 'a/b'
  created_at INTEGER NOT NULL,           -- unix seconds
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notes_folder  ON notes(folder);
CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes(updated_at DESC);

CREATE TABLE IF NOT EXISTS folders (
  path       TEXT PRIMARY KEY,           -- 'a', 'a/b' (no trailing slash)
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL                    -- JSON
);

CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
  title, content, content='notes', content_rowid='rowid'
);
-- keep FTS in sync with notes via AFTER INSERT/UPDATE/DELETE triggers (see core/db.rs)
```

`settings` holds one row `key='settings'` with the full `Settings` JSON (same shape as
`src/types/note.ts`). Folder existence is the union of `folders.path` and every note's parent
paths.

## Command contract (`POST /api/invoke`)

Argument/return shapes must match the existing Tauri commands exactly (camelCase keys as the
frontend already sends them). `src/services/*.ts` is the source of truth for names/args.

| cmd | args | returns | notes |
|---|---|---|---|
| `get_notes_folder` | — | `"Scratch"` | sentinel so the boot flow skips the folder picker |
| `list_notes` | — | `NoteMetadata[]` | pinned first, then `updated_at` DESC |
| `read_note` | `{id}` | `Note` | `path` may be `""` |
| `save_note` | `{id?, content}` | `Note` | title = first `# ` heading; keeps id |
| `create_note` | `{targetFolder?}` | `Note` | blank note in folder |
| `delete_note` | `{id}` | `null` | |
| `list_folders` | — | `string[]` | all folder paths, sorted |
| `create_folder` | `{path}` | `null` | creates missing parents |
| `delete_folder` | `{path}` | `null` | deletes the folder and every note/subfolder inside it (desktop `remove_dir_all` semantics) |
| `rename_folder` | `{oldPath,newName}` | `null` | re-prefixes notes |
| `move_note` | `{id,targetFolder}` | `string` | returns id (unchanged) |
| `move_folder` | `{path,targetParent}` | `null` | re-prefixes subtree |
| `search_notes` | `{query}` | `SearchResult[]` | FTS5 `MATCH`, fallback `LIKE`; `score` float |
| `get_settings` | — | `Settings` | |
| `update_settings` | `{newSettings}` | `null` | merges/replaces settings JSON |
| `update_git_enabled` | `{enabled,expectedFolder}` | `null` | no-op, accepted |
| `preview_note_name` | `{template}` | `string` | `{date}`/`{time}`/`{timestamp}` templates |
| `get_default_ignored_patterns` | — | `string[]` | static list from Rust constants |
| `save_clipboard_image` | `{base64Data}` | `string` | writes `assets/<uuid>.<ext>`, returns that path |
| `rebuild_search_index` | — | `null` | no-op (triggers keep FTS fresh) |
| `start_file_watcher` | — | `null` | no-op |
| `get_cli_status` | — | `{supported:false, installed:false, path:null}` | |
| `git_*`, `ai_*`, `install_cli`, `uninstall_cli` | — | error / false | desktop-only; UI hides them |
| `write_file`, `read_file_direct`, `save_file_direct`, `import_file_to_folder`, `open_file_preview`, `open_folder_dialog`, `open_in_file_manager`, `open_url_safe`, `copy_to_clipboard`, `copy_image_to_assets` | — | error | client-side bridge handles or hides these in web mode |

Additional HTTP routes:

- `GET /api/health` → `{"ok":true,"version":"<crate version>"}`
- `GET /api/events` → SSE, event names `file-change` (`{changed_ids: []}`), `select-note`
- `POST /api/upload` (raw bytes, `Content-Type` = mime, `?ext=png`) → `{"path":"assets/<name>"}`
- `GET /api/asset/{*name}` → image bytes from `<data-dir>/assets/`

## Crates

```
Cargo.toml                     workspace (members: crates/*; excludes src-tauri)
crates/scratch-core/           no Tauri, no axum. Pure library.
  src/lib.rs                   pub mod db, notes, settings, search, assets, exchange
  src/db.rs                    Migrations, struct Store { conn: Mutex<Connection> }
  src/notes.rs                 Note/Folder CRUD, title/plain-text extraction, previews
  src/settings.rs              get/update settings JSON
  src/search.rs                FTS5 query + fallback + score
  src/assets.rs                save base64 image, resolve asset path
  src/exchange.rs              import .md folder → DB (one-shot migration helper)
crates/scratch-server/         axum binary
  src/main.rs                  clap args, tracing, bind, serve dist + /api
  src/api.rs                   dispatch(cmd, args) → Value; /api/invoke, /api/health
  src/assets.rs                /api/upload, /api/asset/*
  src/events.rs                SSE broadcast channel
  src/static_files.rs          dist serving + SPA fallback
```

Environment for every cargo command on this host (the default `~/.cargo` is read-only):

```bash
export PATH=$HOME/.cargo/bin:$PATH
export CARGO_HOME=$PWD/.cargo-home
```

Build: `cargo build -p scratch-server --release`
Test: `cargo test -p scratch-core`
Run: `.build/release/scratch-server --dist-dir ./dist --data-dir ./data --port 8788 --host 127.0.0.1`

## Frontend transport layer

New `src/lib/bridge/` is the **only** module allowed to import `@tauri-apps/*`. Everything else
imports from `../../lib/bridge`. Exports:

```ts
isTauri(): boolean
invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T>
listen<T>(event: string, handler: (e: { payload: T }) => void): Promise<() => void>
openDialog(opts: { directory?: boolean; multiple?: boolean; filters?: {name:string;extensions:string[]}[]; title?: string }): Promise<string | string[] | null>
saveDialog(opts: { defaultPath?: string; filters?: {name:string;extensions:string[]}[] }): Promise<string | null>
openUrl(url: string): Promise<void>
joinPath(...parts: string[]): Promise<string>
assetUrl(path: string): string
getAppVersion(): Promise<string>
closeCurrentWindow(): Promise<void>
writeClipboardText(text: string): Promise<void>
uploadFile(file: File): Promise<string>          // web only → "assets/<name>"
showContextMenu(items: MenuItemDef[], pos: {x:number;y:number}): Promise<void>  // web: no-op / simple menu
checkForUpdate(): Promise<null>                  // web: null
```

`src/lib/capabilities.ts` exposes capability flags derived from the transport; UI hides
desktop-only features instead of calling them and showing errors.

## Non-goals (phase 1)

- Git integration in the browser (hidden).
- AI CLI runners in the browser (hidden).
- Desktop re-point to `scratch-core` (phase 2; needs WebKitGTK to verify).
- Multi-user auth/accounts. Single-user DB, optional bearer token.
