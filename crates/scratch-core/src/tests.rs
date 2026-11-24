//! Unit tests for the core storage API.

use std::fs;

use serde_json::json;
use tempfile::TempDir;

use crate::{
    default_ignored_patterns, default_settings, exchange::import_markdown_folder, extract_title,
    generate_preview, preview_note_name, Store,
};

fn test_store() -> (TempDir, Store) {
    let dir = TempDir::new().expect("create temp dir");
    let store = Store::open(dir.path()).expect("open store");
    (dir, store)
}

// ---------------------------------------------------------------------------
// Helpers ported from the desktop app
// ---------------------------------------------------------------------------

#[test]
fn extract_title_matches_desktop_behaviour() {
    assert_eq!(extract_title("# Hello\n\nBody"), "Hello");
    assert_eq!(
        extract_title("#   Spaced heading   \nbody"),
        "Spaced heading"
    );
    assert_eq!(
        extract_title("---\ntitle: x\n---\n# Real title\n"),
        "Real title"
    );
    assert_eq!(
        extract_title("Just a plain first line"),
        "Just a plain first line"
    );
    assert_eq!(extract_title(""), "Untitled");
    assert_eq!(extract_title("   \n\t\n"), "Untitled");

    assert_eq!(
        extract_title("# ==Important== heading\nbody"),
        "Important heading"
    );

    let long = "x".repeat(120);
    assert_eq!(extract_title(&long), "x".repeat(50));
}

#[test]
fn generate_preview_strips_markdown() {
    assert_eq!(generate_preview("# Title\n\nplain body"), "plain body");
    assert_eq!(
        generate_preview("# Title\n\n**bold** and _italic_ text"),
        "bold and italic text"
    );
    assert_eq!(
        generate_preview("# Title\n\n[link](https://example.com) and `code`"),
        "link and code"
    );
    assert_eq!(
        generate_preview("# Title\n\n![alt](img.png) after image"),
        "alt after image"
    );
    assert_eq!(generate_preview("# Title\n\n- [ ] task item"), "task item");
    assert_eq!(generate_preview("# Title\n\n## Sub heading"), "Sub heading");
    assert_eq!(generate_preview("# Only a title"), "");

    let long = format!("# Title\n\n{}", "y".repeat(200));
    assert_eq!(generate_preview(&long), "y".repeat(100));
}

#[test]
fn preview_note_name_expands_templates() {
    assert_eq!(preview_note_name("Untitled"), "Untitled");
    assert_eq!(preview_note_name(""), "Untitled");
    assert_eq!(preview_note_name("Note {counter}"), "Note 1");
    assert_eq!(preview_note_name("A/B: {counter}"), "A-B- 1");
    let ordinal = preview_note_name("Day {dayOrdinal}");
    assert!(ordinal.starts_with("Day "), "{ordinal}");
    assert!(
        ["st", "nd", "rd", "th"]
            .iter()
            .any(|suffix| ordinal.ends_with(suffix)),
        "{ordinal}"
    );

    let date = preview_note_name("{date}");
    assert_eq!(date.len(), 10, "date preview should be YYYY-MM-DD: {date}");
    let timestamp = preview_note_name("{timestamp}");
    assert!(timestamp.chars().all(|c| c.is_ascii_digit()));
}

#[test]
fn default_settings_and_patterns_match_contract() {
    let settings = default_settings();
    assert_eq!(settings["theme"]["mode"], "system");
    assert!(settings["theme"]["customLightColors"].is_null());
    assert!(settings["pinnedNoteIds"].is_null());
    assert!(settings["foldersEnabled"].is_null());
    assert!(settings["editorFont"].is_null());
    assert!(settings["ignoredPatterns"].is_null());

    let patterns = default_ignored_patterns();
    assert_eq!(patterns.len(), 18);
    assert!(patterns.contains(&"node_modules".to_string()));
    assert!(patterns.contains(&".parcel-cache".to_string()));
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

#[test]
fn note_crud_roundtrip() {
    let (_dir, store) = test_store();

    let created = store
        .save_note(None, "# First title\n\nSome body text")
        .expect("save new note");
    assert!(!created.id.is_empty());
    assert_eq!(created.title, "First title");
    assert_eq!(created.folder, "");
    assert_eq!(created.path, "");
    assert_eq!(created.content, "# First title\n\nSome body text");

    let read = store.read_note(&created.id).expect("read note");
    assert_eq!(read, created);

    let list = store.list_notes().expect("list notes");
    assert_eq!(list.len(), 1);
    assert_eq!(list[0].id, created.id);
    assert_eq!(list[0].title, "First title");
    assert_eq!(list[0].preview, "Some body text");
    assert_eq!(list[0].modified, created.modified);

    // Editing the title keeps the id stable.
    let updated = store
        .save_note(Some(&created.id), "# Renamed\n\nNew body")
        .expect("update note");
    assert_eq!(updated.id, created.id);
    assert_eq!(updated.title, "Renamed");
    assert_eq!(store.list_notes().expect("list")[0].title, "Renamed");

    store.delete_note(&created.id).expect("delete note");
    assert!(store.read_note(&created.id).is_err());
    assert!(store.list_notes().expect("list").is_empty());

    // Deleting a missing note is a no-op, like the desktop app.
    store
        .delete_note("does-not-exist")
        .expect("delete missing note");
}

#[test]
fn save_note_without_id_creates_note() {
    let (_dir, store) = test_store();
    let note = store
        .save_note(None, "First line only")
        .expect("save new note");
    assert_eq!(note.title, "First line only");
    assert_eq!(store.list_notes().expect("list").len(), 1);

    let second = store
        .save_note(None, "# Another\n\nbody")
        .expect("save another");
    assert_ne!(second.id, note.id);
    assert_eq!(store.list_notes().expect("list").len(), 2);
}

#[test]
fn create_note_uses_default_name_and_unique_titles() {
    let (_dir, store) = test_store();

    let first = store.create_note(None).expect("create note");
    assert_eq!(first.title, "Untitled");
    assert_eq!(first.content, "# Untitled\n\n");
    assert_eq!(first.folder, "");

    let second = store.create_note(None).expect("create note");
    assert_eq!(second.title, "Untitled 1");
    assert_eq!(second.content, "# Untitled 1\n\n");

    let third = store.create_note(None).expect("create note");
    assert_eq!(third.title, "Untitled 2");
}

#[test]
fn create_note_honours_template_and_folder() {
    let (_dir, store) = test_store();
    store
        .update_settings(&json!({
            "theme": { "mode": "system" },
            "defaultNoteName": "Note {counter}"
        }))
        .expect("update settings");
    store.create_folder("a/b").expect("create folder");

    let first = store.create_note(Some("a/b")).expect("create note");
    assert_eq!(first.title, "Note 1");
    assert_eq!(first.folder, "a/b");

    let second = store.create_note(Some("a/b")).expect("create note");
    assert_eq!(second.title, "Note 2");

    store
        .update_settings(&json!({
            "theme": { "mode": "system" },
            "defaultNoteName": "Meeting {date}"
        }))
        .expect("update settings");
    let dated = store.create_note(None).expect("create dated note");
    assert!(dated.title.starts_with("Meeting "), "{}", dated.title);
    assert!(!dated.title.contains('{'));
    assert!(dated.content.starts_with("# Meeting "));
}

#[test]
fn move_note_keeps_id_and_changes_folder() {
    let (_dir, store) = test_store();
    let note = store.save_note(None, "# Movable\n\nbody").expect("note");
    store.create_folder("dest").expect("folder");

    let returned = store.move_note(&note.id, "dest").expect("move note");
    assert_eq!(returned, note.id);
    assert_eq!(store.read_note(&note.id).expect("read").folder, "dest");

    let back = store.move_note(&note.id, "").expect("move to root");
    assert_eq!(back, note.id);
    assert_eq!(store.read_note(&note.id).expect("read").folder, "");
}

#[test]
fn list_notes_sorts_pinned_first_then_newest() {
    let (_dir, store) = test_store();
    let a = store.save_note(None, "# A\n\na").expect("a");
    let b = store.save_note(None, "# B\n\nb").expect("b");
    let c = store.save_note(None, "# C\n\nc").expect("c");

    {
        let conn = store.conn().expect("lock");
        conn.execute(
            "UPDATE notes SET updated_at = 10 WHERE id = ?1",
            rusqlite::params![a.id],
        )
        .expect("set a");
        conn.execute(
            "UPDATE notes SET updated_at = 30 WHERE id = ?1",
            rusqlite::params![b.id],
        )
        .expect("set b");
        conn.execute(
            "UPDATE notes SET updated_at = 20 WHERE id = ?1",
            rusqlite::params![c.id],
        )
        .expect("set c");
    }

    // No pins yet: newest first.
    let ids: Vec<String> = store
        .list_notes()
        .expect("list")
        .into_iter()
        .map(|note| note.id)
        .collect();
    assert_eq!(ids, vec![b.id.clone(), c.id.clone(), a.id.clone()]);

    store
        .update_settings(&json!({
            "theme": { "mode": "system" },
            "pinnedNoteIds": [a.id]
        }))
        .expect("pin a");

    let ids: Vec<String> = store
        .list_notes()
        .expect("list")
        .into_iter()
        .map(|note| note.id)
        .collect();
    assert_eq!(ids, vec![a.id.clone(), b.id, c.id]);
    assert_eq!(store.pinned_note_ids(), vec![a.id]);
}

// ---------------------------------------------------------------------------
// Folders
// ---------------------------------------------------------------------------

#[test]
fn folder_crud_and_parent_creation() {
    let (_dir, store) = test_store();
    store.create_folder("a/b/c").expect("create nested folder");
    assert_eq!(
        store.list_folders().expect("list folders"),
        vec!["a".to_string(), "a/b".to_string(), "a/b/c".to_string()]
    );

    store.delete_folder("a/b").expect("delete folder");
    assert_eq!(
        store.list_folders().expect("list folders"),
        vec!["a".to_string()]
    );

    assert!(store.delete_folder("a/b").is_err(), "missing folder errors");
}

#[test]
fn rename_folder_reprefixes_notes_and_subfolders() {
    let (_dir, store) = test_store();
    store.create_folder("a/b").expect("folder");
    let nested = store.create_note(Some("a/b")).expect("nested note");
    let at_top = store.create_note(Some("a")).expect("top note");
    let id = nested.id.clone();

    store.rename_folder("a", "renamed").expect("rename folder");
    assert_eq!(
        store.list_folders().expect("folders"),
        vec!["renamed".to_string(), "renamed/b".to_string()]
    );
    assert_eq!(store.read_note(&id).expect("read").folder, "renamed/b");
    assert_eq!(store.read_note(&at_top.id).expect("read").folder, "renamed");
    assert_eq!(store.read_note(&id).expect("read").id, id);

    // Renaming onto an existing folder is rejected.
    store.create_folder("other").expect("folder");
    assert!(store.rename_folder("renamed", "other").is_err());
    // Renaming a missing folder is rejected.
    assert!(store.rename_folder("missing", "x").is_err());
}

#[test]
fn move_folder_reprefixes_subtree() {
    let (_dir, store) = test_store();
    store.create_folder("a/x").expect("folder");
    store.create_folder("b").expect("folder");
    let note = store.create_note(Some("a/x")).expect("note");

    store.move_folder("a", "b").expect("move folder");
    assert_eq!(
        store.list_folders().expect("folders"),
        vec!["b".to_string(), "b/a".to_string(), "b/a/x".to_string()]
    );
    assert_eq!(store.read_note(&note.id).expect("read").folder, "b/a/x");

    store.move_folder("b/a", "").expect("move to root");
    assert_eq!(
        store.list_folders().expect("folders"),
        vec!["a".to_string(), "a/x".to_string(), "b".to_string()]
    );
    assert_eq!(store.read_note(&note.id).expect("read").folder, "a/x");

    // Moving a folder into itself is rejected.
    assert!(store.move_folder("a", "a").is_err());
    assert!(store.move_folder("a", "a/x").is_err());
    // Collision with an existing folder is rejected.
    store.create_folder("b/a").expect("folder");
    assert!(store.move_folder("a", "b").is_err());
}

#[test]
fn delete_folder_is_recursive() {
    let (_dir, store) = test_store();
    store.create_folder("a/b").expect("folder");
    let nested = store.create_note(Some("a/b")).expect("nested");
    let direct = store.create_note(Some("a")).expect("direct");
    let root = store.create_note(None).expect("root");

    store.delete_folder("a").expect("delete folder");

    let remaining: Vec<String> = store
        .list_notes()
        .expect("list")
        .into_iter()
        .map(|note| note.id)
        .collect();
    assert_eq!(remaining, vec![root.id]);
    assert!(store.read_note(&nested.id).is_err());
    assert!(store.read_note(&direct.id).is_err());
    assert!(store.list_folders().expect("folders").is_empty());
}

#[test]
fn folder_paths_reject_traversal() {
    let (_dir, store) = test_store();
    assert!(store.create_folder("../escape").is_err());
    assert!(store.create_folder("/absolute").is_err());
    assert!(store.create_folder("a/../b").is_err());
    // A leading `./` is a CurDir component (mid-path `./` is normalized away by
    // `Path::components`, exactly like the desktop validator).
    assert!(store.create_folder("./a").is_err());
    assert!(store.create_folder("").is_err());
    assert!(store.create_folder("back\\slash").is_err());
    assert!(store.create_folder("assets").is_err());

    assert!(store.create_note(Some("../escape")).is_err());
    let note = store.save_note(None, "# Safe\n\nbody").expect("note");
    assert!(store.move_note(&note.id, "../escape").is_err());

    store.create_folder("a").expect("folder");
    assert!(store.rename_folder("a", "..").is_err());
    assert!(store.rename_folder("a", "assets").is_err());
    assert!(store.move_folder("a", "../escape").is_err());
    assert!(store.delete_folder("../escape").is_err());
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

#[test]
fn settings_defaults_and_roundtrip() {
    let (_dir, store) = test_store();

    let defaults = store.get_settings();
    assert_eq!(defaults["theme"]["mode"], "system");
    assert!(store.pinned_note_ids().is_empty());

    let payload = json!({
        "theme": { "mode": "dark" },
        "pinnedNoteIds": ["note-1", "note-2"],
        "foldersEnabled": true,
        "defaultNoteName": "Journal {date}",
        "ignoredPatterns": ["node_modules", "dist"]
    });
    store.update_settings(&payload).expect("update settings");

    let settings = store.get_settings();
    assert_eq!(settings["theme"]["mode"], "dark");
    assert_eq!(settings["pinnedNoteIds"], json!(["note-1", "note-2"]));
    assert_eq!(settings["foldersEnabled"], true);
    assert_eq!(settings["defaultNoteName"], "Journal {date}");
    assert_eq!(settings["ignoredPatterns"], json!(["node_modules", "dist"]));
    assert_eq!(
        store.pinned_note_ids(),
        vec!["note-1".to_string(), "note-2".to_string()]
    );

    // Unknown/partial payloads are merged instead of wiping the settings.
    store
        .update_settings(&json!({ "gitEnabled": true }))
        .expect("partial update");
    let settings = store.get_settings();
    assert_eq!(settings["gitEnabled"], true);
    assert_eq!(settings["theme"]["mode"], "dark");
    assert_eq!(settings["defaultNoteName"], "Journal {date}");

    // Non-object payloads are rejected.
    assert!(store.update_settings(&json!("nope")).is_err());
    assert!(store.update_settings(&json!([1, 2, 3])).is_err());
}

#[test]
fn corrupt_settings_fall_back_to_defaults() {
    let (_dir, store) = test_store();
    store
        .update_settings(&json!({ "theme": { "mode": "dark" } }))
        .expect("update");
    {
        let conn = store.conn().expect("lock");
        conn.execute(
            "UPDATE settings SET value = 'not json' WHERE key = 'settings'",
            [],
        )
        .expect("corrupt settings");
    }
    assert_eq!(store.get_settings()["theme"]["mode"], "system");
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

#[test]
fn fts_search_finds_title_and_content() {
    let (_dir, store) = test_store();
    let alpha = store
        .save_note(None, "# Alpha guide\n\nthe quick brown fox")
        .expect("alpha");
    let beta = store
        .save_note(None, "# Beta\n\nlazy dog sleeps")
        .expect("beta");

    let by_content = store.search_notes("brown").expect("search");
    assert_eq!(by_content.len(), 1);
    assert_eq!(by_content[0].id, alpha.id);
    assert_eq!(by_content[0].preview, "the quick brown fox");
    assert!(by_content[0].score > 0.0);

    // Prefix matches and case-insensitive queries work.
    assert_eq!(store.search_notes("brow").expect("search")[0].id, alpha.id);
    assert_eq!(store.search_notes("BROWN").expect("search")[0].id, alpha.id);
    // Multi-word queries are AND-ed.
    assert_eq!(
        store.search_notes("quick brown").expect("search")[0].id,
        alpha.id
    );
    // Title matches.
    assert_eq!(store.search_notes("beta").expect("search")[0].id, beta.id);

    assert!(store
        .search_notes("no-such-term")
        .expect("search")
        .is_empty());
    assert!(store.search_notes("   ").expect("search").is_empty());
    // Punctuation / FTS operators must never cause an error.
    assert!(store.search_notes("\"unbalanced ( paren :").is_ok());
    assert!(store.search_notes("!!!").is_ok());
}

#[test]
fn fts_stays_in_sync_with_notes() {
    let (_dir, store) = test_store();
    let note = store
        .save_note(None, "# Sync\n\nuniqueword here")
        .expect("note");
    assert_eq!(store.search_notes("uniqueword").expect("search").len(), 1);

    store
        .save_note(Some(&note.id), "# Sync\n\nreplaced content")
        .expect("update");
    assert!(store.search_notes("uniqueword").expect("search").is_empty());
    assert_eq!(store.search_notes("replaced").expect("search").len(), 1);

    store.delete_note(&note.id).expect("delete");
    assert!(store.search_notes("replaced").expect("search").is_empty());
}

#[test]
fn search_falls_back_to_substring_matches() {
    let (_dir, store) = test_store();
    let note = store.save_note(None, "# Weird\n\nxxzebraxx").expect("note");
    // "zebr" is inside a token, so FTS5 prefix search misses it and the
    // substring fallback has to find it.
    let results = store.search_notes("zebr").expect("search");
    assert_eq!(results.len(), 1);
    assert_eq!(results[0].id, note.id);
    assert!(results[0].score > 0.0);
}

#[test]
fn search_index_survives_reopen() {
    let dir = TempDir::new().expect("temp dir");
    {
        let store = Store::open(dir.path()).expect("open");
        store
            .save_note(None, "# Persisted\n\nsearchable content")
            .expect("note");
    }
    let store = Store::open(dir.path()).expect("reopen");
    assert_eq!(store.list_notes().expect("list").len(), 1);
    assert_eq!(store.search_notes("searchable").expect("search").len(), 1);
}

// ---------------------------------------------------------------------------
// Assets
// ---------------------------------------------------------------------------

#[test]
fn save_and_resolve_image_assets() {
    let (_dir, store) = test_store();
    let relative = store
        .save_image_bytes(b"fake-png-bytes", "PNG")
        .expect("save image");
    assert!(relative.starts_with("assets/"), "{relative}");
    assert!(relative.ends_with(".png"), "{relative}");

    let resolved = store.asset_path(&relative).expect("resolve asset");
    assert_eq!(fs::read(&resolved).expect("read asset"), b"fake-png-bytes");
    assert!(resolved.starts_with(store.assets_dir()));

    // Bare names also resolve.
    let bare = relative.trim_start_matches("assets/");
    assert_eq!(store.asset_path(bare).expect("bare name"), resolved);

    assert!(store.save_image_bytes(b"", "png").is_err());
    assert!(store.save_image_bytes(b"x", "exe").is_err());
    assert!(store.save_image_bytes(b"x", "../png").is_err());
    assert!(store.save_image_bytes(b"x", "").is_err());
}

#[test]
fn asset_path_rejects_traversal() {
    let (_dir, store) = test_store();
    assert!(store.asset_path("../secret").is_err());
    assert!(store.asset_path("assets/../../etc/passwd").is_err());
    assert!(store.asset_path("a/b.png").is_err());
    assert!(store.asset_path("").is_err());
    assert!(store.asset_path(".").is_err());
    assert!(store.asset_path("..").is_err());
    assert!(store.asset_path("/etc/passwd").is_err());
    assert!(store.asset_path("bad\0name.png").is_err());
}

// ---------------------------------------------------------------------------
// Markdown import
// ---------------------------------------------------------------------------

#[test]
fn import_markdown_folder_populates_notes_and_folders() {
    let dir = TempDir::new().expect("temp dir");
    let source = dir.path().join("legacy");
    fs::create_dir_all(source.join("sub")).expect("mkdir");
    fs::create_dir_all(source.join("node_modules")).expect("mkdir");
    fs::write(source.join("root.md"), "# Root\n\nroot body").expect("write");
    fs::write(source.join("sub/child.md"), "# Child\n\nchild body").expect("write");
    fs::write(source.join("node_modules/skip.md"), "# Skip\n\nskip").expect("write");

    let (_store_dir, store) = test_store();
    let summary = import_markdown_folder(&store, &source).expect("import");
    assert_eq!(summary.imported, 2);
    assert_eq!(summary.skipped, 0);

    let notes = store.list_notes().expect("list");
    assert_eq!(notes.len(), 2);
    assert!(notes.iter().any(|note| note.title == "Root"));
    assert!(notes.iter().any(|note| note.title == "Child"));
    assert_eq!(
        store.list_folders().expect("folders"),
        vec!["sub".to_string()]
    );

    let child = notes
        .iter()
        .find(|note| note.title == "Child")
        .expect("child note");
    assert_eq!(store.read_note(&child.id).expect("read").folder, "sub");

    // The imported notes are searchable.
    assert_eq!(store.search_notes("child body").expect("search").len(), 1);
    assert!(import_markdown_folder(&store, &source.join("missing")).is_err());
}

// ---------------------------------------------------------------------------
// Misc
// ---------------------------------------------------------------------------

#[test]
fn store_is_send_and_sync() {
    fn assert_send_sync<T: Send + Sync>() {}
    assert_send_sync::<Store>();
}

#[test]
fn open_creates_data_directories() {
    let dir = TempDir::new().expect("temp dir");
    let data_dir = dir.path().join("nested/data");
    let store = Store::open(&data_dir).expect("open");
    assert_eq!(store.data_dir(), data_dir.as_path());
    assert!(data_dir.join("assets").is_dir());
    assert_eq!(store.assets_dir(), data_dir.join("assets"));
}
