# Bookmark manager — design options

Context: notes now live in SQLite behind the Rust server (`crates/scratch-core` +
`crates/scratch-server`), so bookmarks can be a first-class entity with their own table, API and UI
instead of being faked as notes. Desktop (Tauri) keeps its own backend for now, so the manager ships
in the web build first.

## What "bookmark manager" could mean here

**A. Dedicated bookmarks store + manager UI (recommended)**
A `bookmarks` table and a dedicated view: add by URL, edit title/description/tags, filter by tag,
search, open original, copy link, delete, import a browser export, and insert any bookmark into a
note as a card.

**B. Bookmarks as notes**
Each bookmark is a markdown note in a `Bookmarks/` folder with frontmatter (`url`, `tags`) and a
card renderer. Zero backend work; falls out of existing search and sync. But bookmarks pollute the
note list, bulk import is awkward, and there is no dedupe/favicon/reading state. Good escape hatch,
weak manager.

**C. Inline bookmark cards only**
A `/bookmark` slash command inserts a card block into a note (`:::bookmark {url=… title=…}`).
Great for notes-as-knowledge-base, but there is no global list, no search across bookmarks, no
dedupe — each bookmark lives wherever it was pasted.

**D. Read-it-later manager (A + reading workflow)**
Everything in A plus status (`inbox` / `reading` / `archived`), per-bookmark notes, collections,
and optional offline snapshots. Most useful if links pile up and you want to work through them.

Recommendation: **A now, C’s inline card for free (same table), D as a second step.** B only if you
want bookmarks readable from the plain-markdown desktop app.

## Recommended shape (A)

**Storage** (`crates/scratch-core`)

```sql
CREATE TABLE bookmarks (
  id          TEXT PRIMARY KEY,          -- uuid
  url         TEXT NOT NULL,
  url_key     TEXT NOT NULL UNIQUE,      -- normalized: lowercase host, strip fragment/tracking params
  title       TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  favicon     TEXT,                      -- remote URL or data: URI
  image       TEXT,                      -- og:image, for card thumbnails
  domain      TEXT NOT NULL DEFAULT '',
  tags        TEXT NOT NULL DEFAULT '[]',-- JSON array
  status      TEXT NOT NULL DEFAULT 'inbox', -- inbox | reading | archived (phase D)
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE VIRTUAL TABLE bookmarks_fts USING fts5(title, description, url, tags, content='bookmarks');
```

**API** (same `/api/invoke` dispatch, mirrored into the desktop command set later)

| cmd | purpose |
|---|---|
| `list_bookmarks {tag?, status?, sort?}` | manager list, paginated |
| `add_bookmark {url, title?, description?, tags?}` | dedupe via `url_key`, returns existing on conflict |
| `update_bookmark {id, ...}` / `delete_bookmark {id}` | edit/remove |
| `search_bookmarks {query}` | FTS5, same shape as `search_notes` |
| `list_bookmark_tags` | tag cloud / autocomplete |
| `import_bookmarks {html}` | parse a browser bookmark export (Netscape HTML bookmarks) |
| `fetch_bookmark_metadata {url}` | server-side title/description/favicon/og:image (optional enrichment) |

**UI**

- Sidebar: a `Notes | Bookmarks` segmented switch (or a Bookmarks entry under the search box).
  Reuses the existing list styling so it feels native.
- Bookmark row: favicon, title, domain, description (1 line), tags; hover actions open/copy/edit/delete.
- Toolbar: search box filters title/url/description/tags; tag chips filter.
- Add: paste URL → save immediately with the URL as title, then enrich asynchronously.
- Insert into note: drag a bookmark into the editor, or run `/bookmark` and pick one → inserts a
  card node with markdown `:::bookmark {url="…" title="…" description="…"}` (portable, no id needed).
- Import: paste-or-file the browsers' “Export bookmarks” HTML (Chrome/Firefox/Safari all emit the
  same Netscape format), dedupe against `url_key`.
- Command palette: “Add bookmark”, “Search bookmarks…”, “Bookmark this note” (turns the note title
  into a bookmark with the note as description).

**Server-side enrichment (optional but worth it)**

`fetch_bookmark_metadata` fetches the page with a 5s timeout, follows redirects, extracts
`<title>`, `og:description`, `og:image`, favicon. Must guard SSRF (reject localhost/private
IPs/link-local/metadata endpoints, validate scheme https/http, cap body size). Adds `reqwest` +
`scraper` (or regex) to the server crate. If you skip it, cards still work with the URL host as title.

## Suggested phasing

1. **Core manager (MVP)** — table + commands + sidebar view + add/edit/delete/search/tag filter,
   `url_key` dedupe. No network calls.
2. **Inline cards + import** — `/bookmark` node, drag-in, browser HTML import, command-palette entries.
3. **Enrichment** — server-side title/description/favicon/og:image with SSRF guard.
4. **Reading workflow (D)** — status, per-bookmark notes, collections, optional snapshot archive.

## Open questions for the owner

1. Do you want bookmarks visible from the desktop app too (would need the phase-2 core migration),
   or is web-only fine for now?
2. Should bookmark cards inside notes be *portable markdown* (`:::bookmark` block, as above) or a
   lightweight reference (`[[bookmark:id]]` that follows renames)?
3. Is a **read-it-later workflow** (inbox → reading → archive, per-bookmark notes) wanted, or is this
   mainly a link library you search?
4. Do you want browser-bookmark import, and would you rather paste a file in the UI or drop it on a
   local folder the server watches?
