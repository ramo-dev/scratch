//! Note and folder CRUD plus the user-visible text helpers.
//!
//! Title extraction, preview generation and note-name templating are ported
//! verbatim from `src-tauri/src/lib.rs` so the browser UI derives the same
//! titles/previews as the desktop app.

use std::cmp::Ordering;
use std::collections::HashSet;
use std::sync::OnceLock;

use anyhow::{anyhow, bail, Context, Result};
use chrono::{Datelike, Local};
use regex::Regex;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::db::{unix_now, Store};
use crate::settings;

/// Note metadata used by the sidebar / note list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteMetadata {
    pub id: String,
    pub title: String,
    pub preview: String,
    pub modified: i64,
    /// Folder path ("" = root). Explicit because ids are opaque UUIDs in the
    /// SQLite backend; the desktop app derives it from the path-like id.
    #[serde(default)]
    pub folder: String,
}

/// Full note content.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: String,
    pub title: String,
    pub content: String,
    /// Filesystem path; always empty for SQLite-backed notes.
    pub path: String,
    pub modified: i64,
    /// Folder path (`""` for the root, otherwise `a` or `a/b`).
    pub folder: String,
}

/// App-internal directories that are never valid note folders.
pub(crate) const EXCLUDED_DIRS: &[&str] = &[".git", ".scratch", ".obsidian", ".trash", "assets"];

/// Folder names that the desktop app reserves for internal use.
const RESERVED_FOLDER_NAMES: &[&str] = EXCLUDED_DIRS;

// ---------------------------------------------------------------------------
// Text helpers (ports from src-tauri/src/lib.rs)
// ---------------------------------------------------------------------------

/// Returns true when a string contains only whitespace / zero-width characters.
fn is_effectively_empty(value: &str) -> bool {
    value
        .chars()
        .all(|c| c.is_whitespace() || c == '\u{00A0}' || c == '\u{FEFF}')
}

/// Strip a leading YAML frontmatter block (`---` ... `---`).
fn strip_frontmatter(content: &str) -> &str {
    let trimmed = content.trim_start();
    if trimmed.starts_with("---") {
        if let Some(rest) = trimmed.strip_prefix("---") {
            if let Some(end) = rest.find("\n---") {
                let after_close = &rest[end + 4..];
                return after_close
                    .strip_prefix("\r\n")
                    .or_else(|| after_close.strip_prefix('\n'))
                    .unwrap_or(after_close);
            }
        }
    }
    content
}

/// Extract a display title from markdown content.
///
/// The first `# ` heading wins; otherwise the first non-empty line (truncated to
/// 50 characters) is used; otherwise `"Untitled"`.
pub fn extract_title(content: &str) -> String {
    let body = strip_frontmatter(content);
    for line in body.lines() {
        let trimmed = line.trim();
        if let Some(title) = trimmed.strip_prefix("# ") {
            let title = strip_markdown(title.trim());
            if !is_effectively_empty(&title) {
                return title.chars().take(120).collect();
            }
        }
        if !is_effectively_empty(trimmed) {
            let title = strip_markdown(trimmed);
            if !is_effectively_empty(&title) {
                return title.chars().take(50).collect();
            }
        }
    }
    "Untitled".to_string()
}

/// Generate a plain-text preview from markdown content.
///
/// Skips the first (title) line, strips common markdown formatting and returns
/// at most 100 characters.
pub fn generate_preview(content: &str) -> String {
    let body = strip_frontmatter(content);
    for line in body.lines().skip(1) {
        let trimmed = line.trim();
        if !trimmed.is_empty() {
            let stripped = strip_markdown(trimmed);
            if !stripped.is_empty() {
                return stripped.chars().take(100).collect();
            }
        }
    }
    String::new()
}

/// Remove inline HTML tags (`<u>`, `<span style="…">`, `<sup>`, …) that newer
/// editor formatting emits, so titles and previews stay plain text.
fn strip_inline_html(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut in_tag = false;
    for ch in text.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    out.trim().to_string()
}

fn strip_markdown(text: &str) -> String {
    let mut result = text.to_string();

    // Remove heading markers (##, ###, etc.)
    let trimmed = result.trim_start();
    if trimmed.starts_with('#') {
        result = trimmed.trim_start_matches('#').trim_start().to_string();
    }

    // Remove strikethrough (~~text~~) - before other markers
    while let Some(start) = result.find("~~") {
        if let Some(end) = result[start + 2..].find("~~") {
            let inner = &result[start + 2..start + 2 + end];
            result = format!(
                "{}{}{}",
                &result[..start],
                inner,
                &result[start + 4 + end..]
            );
        } else {
            break;
        }
    }


    // Remove highlight markers (==text==)
    while let Some(start) = result.find("==") {
        if let Some(end) = result[start + 2..].find("==") {
            let inner = &result[start + 2..start + 2 + end];
            result = format!(
                "{}{}{}",
                &result[..start],
                inner,
                &result[start + 4 + end..]
            );
        } else {
            break;
        }
    }

    // Remove bold (**text** or __text__) - before italic
    while let Some(start) = result.find("**") {
        if let Some(end) = result[start + 2..].find("**") {
            let inner = &result[start + 2..start + 2 + end];
            result = format!(
                "{}{}{}",
                &result[..start],
                inner,
                &result[start + 4 + end..]
            );
        } else {
            break;
        }
    }
    while let Some(start) = result.find("__") {
        if let Some(end) = result[start + 2..].find("__") {
            let inner = &result[start + 2..start + 2 + end];
            result = format!(
                "{}{}{}",
                &result[..start],
                inner,
                &result[start + 4 + end..]
            );
        } else {
            break;
        }
    }

    // Remove inline code (`code`)
    while let Some(start) = result.find('`') {
        if let Some(end) = result[start + 1..].find('`') {
            let inner = &result[start + 1..start + 1 + end];
            result = format!(
                "{}{}{}",
                &result[..start],
                inner,
                &result[start + 2 + end..]
            );
        } else {
            break;
        }
    }

    // Remove images ![alt](url) - must come before links
    result = image_regex().replace_all(&result, "$1").to_string();

    // Remove links [text](url)
    result = link_regex().replace_all(&result, "$1").to_string();

    // Remove italic (*text* or _text_) after bold has been removed
    while let Some(start) = result.find('*') {
        if let Some(end) = result[start + 1..].find('*') {
            if end > 0 {
                let inner = &result[start + 1..start + 1 + end];
                result = format!(
                    "{}{}{}",
                    &result[..start],
                    inner,
                    &result[start + 2 + end..]
                );
            } else {
                break;
            }
        } else {
            break;
        }
    }
    while let Some(start) = result.find('_') {
        if let Some(end) = result[start + 1..].find('_') {
            if end > 0 {
                let inner = &result[start + 1..start + 1 + end];
                result = format!(
                    "{}{}{}",
                    &result[..start],
                    inner,
                    &result[start + 2 + end..]
                );
            } else {
                break;
            }
        } else {
            break;
        }
    }

    // Remove task list markers
    result = result
        .replace("- [ ] ", "")
        .replace("- [x] ", "")
        .replace("- [X] ", "");

    // Remove list markers at start (-, *, +, 1.)
    result = list_regex().replace(&result, "").to_string();

    strip_inline_html(result.trim())
}

fn image_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"!\[([^\]]*)\]\([^)]+\)").expect("static image regex is valid"))
}

fn link_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\[([^\]]+)\]\([^)]+\)").expect("static link regex is valid"))
}

fn list_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"^(\s*[-+*]|\s*\d+\.)\s+").expect("static list regex is valid"))
}

/// Sanitize a note/folder name into something safe to store.
fn sanitize_filename(title: &str) -> String {
    let sanitized: String = title
        .chars()
        .filter(|c| *c != '\u{00A0}' && *c != '\u{FEFF}')
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '-',
            _ => c,
        })
        .collect();

    let trimmed = sanitized.trim();
    if trimmed.is_empty() || is_effectively_empty(trimmed) {
        "Untitled".to_string()
    } else {
        trimmed.to_string()
    }
}

/// Sanitize a user-supplied folder *leaf* name (no separators allowed).
fn sanitize_folder_name(raw: &str) -> Result<String> {
    let sanitized: String = raw
        .chars()
        .filter(|c| *c != '\u{00A0}' && *c != '\u{FEFF}')
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '-',
            _ => c,
        })
        .collect();
    let trimmed = sanitized.trim();
    if trimmed.is_empty() || is_effectively_empty(trimmed) {
        bail!("Folder name cannot be empty");
    }
    Ok(trimmed.to_string())
}

fn ordinal_suffix(day: u32) -> &'static str {
    match (day % 100, day % 10) {
        (11..=13, _) => "th",
        (_, 1) => "st",
        (_, 2) => "nd",
        (_, 3) => "rd",
        _ => "th",
    }
}

/// Expand template tags in a note name template using the local timezone.
fn expand_note_name_template(template: &str) -> String {
    let mut result = template.to_string();
    let now = Local::now();

    // Timestamp tag (Unix timestamp)
    result = result.replace("{timestamp}", &now.timestamp().to_string());

    // Date tags
    result = result.replace("{date}", &now.format("%Y-%m-%d").to_string());
    result = result.replace("{year}", &now.format("%Y").to_string());
    result = result.replace("{month}", &now.format("%m").to_string());
    result = result.replace("{day}", &now.format("%d").to_string());

    // Text-based date tags (English, locale-independent)
    result = result.replace("{monthName}", &now.format("%B").to_string());
    result = result.replace("{monthShort}", &now.format("%b").to_string());
    result = result.replace("{weekday}", &now.format("%A").to_string());
    result = result.replace("{weekdayShort}", &now.format("%a").to_string());
    let day_num = now.day();
    result = result.replace(
        "{dayOrdinal}",
        &format!("{}{}", day_num, ordinal_suffix(day_num)),
    );

    // Time tags (use dash instead of colon for safety)
    result = result.replace("{time}", &now.format("%H-%M-%S").to_string());

    // Note: {counter} is expanded by the caller.
    result
}

/// Turn a note id/filename leaf into a display title (dashes/underscores become
/// spaces, words are title-cased).
fn extract_title_from_id(id: &str) -> String {
    let filename = id.rsplit('/').next().unwrap_or(id);
    let title = filename.replace(['-', '_'], " ");
    title
        .split_whitespace()
        .map(|word| {
            let mut chars = word.chars();
            match chars.next() {
                None => String::new(),
                Some(first) => first.to_uppercase().to_string() + chars.as_str(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

/// Preview a note name derived from a template (used by the settings UI).
pub fn preview_note_name(template: &str) -> String {
    let expanded = expand_note_name_template(template);
    let sanitized = sanitize_filename(&expanded);
    if template.contains("{counter}") {
        sanitized.replace("{counter}", "1")
    } else {
        sanitized
    }
}

// ---------------------------------------------------------------------------
// Folder path helpers
// ---------------------------------------------------------------------------

/// Validate and canonicalize a relative folder path (`""` is the root).
pub(crate) fn normalize_folder_path(raw: &str) -> Result<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        bail!("Folder path must not be empty");
    }
    if trimmed.contains('\\') {
        bail!("Folder path must not contain backslashes");
    }

    let mut parts: Vec<String> = Vec::new();
    for component in std::path::Path::new(trimmed).components() {
        match component {
            std::path::Component::Normal(name) => {
                let name = name
                    .to_str()
                    .ok_or_else(|| anyhow!("Folder path is not valid UTF-8"))?;
                if RESERVED_FOLDER_NAMES.contains(&name) {
                    bail!("'{name}' is a reserved folder name");
                }
                parts.push(name.to_string());
            }
            std::path::Component::ParentDir => bail!("Folder path must not contain '..'"),
            std::path::Component::CurDir => bail!("Folder path must not contain '.'"),
            std::path::Component::RootDir | std::path::Component::Prefix(_) => {
                bail!("Folder path must be relative")
            }
        }
    }

    if parts.is_empty() {
        bail!("Folder path must not be empty");
    }
    Ok(parts.join("/"))
}

/// Normalize an optional target folder (`None`/empty means the root).
pub(crate) fn normalize_optional_folder(raw: Option<&str>) -> Result<String> {
    match raw {
        None => Ok(String::new()),
        Some(value) if value.trim().is_empty() => Ok(String::new()),
        Some(value) => normalize_folder_path(value),
    }
}

fn parent_folder(path: &str) -> String {
    match path.rfind('/') {
        Some(index) => path[..index].to_string(),
        None => String::new(),
    }
}

fn ensure_folder_paths(conn: &Connection, path: &str, created_at: i64) -> Result<()> {
    if path.is_empty() {
        return Ok(());
    }
    let mut accumulated = String::new();
    for part in path.split('/') {
        if !accumulated.is_empty() {
            accumulated.push('/');
        }
        accumulated.push_str(part);
        conn.execute(
            "INSERT OR IGNORE INTO folders (path, created_at) VALUES (?1, ?2)",
            params![accumulated, created_at],
        )?;
    }
    Ok(())
}

fn query_note_folders(conn: &Connection) -> Result<Vec<(String, String)>> {
    let mut stmt = conn.prepare("SELECT id, folder FROM notes")?;
    let rows = stmt.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;
    let mut notes = Vec::new();
    for row in rows {
        notes.push(row.context("failed to read note folder")?);
    }
    Ok(notes)
}

fn query_folder_paths(conn: &Connection) -> Result<Vec<String>> {
    let mut stmt = conn.prepare("SELECT path FROM folders")?;
    let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;
    let mut folders = Vec::new();
    for row in rows {
        folders.push(row.context("failed to read folder path")?);
    }
    Ok(folders)
}

/// True when the folder exists as an explicit row or is implied by a note.
fn folder_exists(conn: &Connection, path: &str) -> Result<bool> {
    let stored: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM folders WHERE path = ?1)",
        params![path],
        |row| row.get(0),
    )?;
    if stored {
        return Ok(true);
    }
    let prefix = format!("{path}/");
    Ok(query_note_folders(conn)?
        .iter()
        .any(|(_, folder)| folder == path || folder.starts_with(&prefix)))
}

/// True when any folder or note already lives at `path` or below it.
fn path_conflict(conn: &Connection, path: &str) -> Result<bool> {
    let prefix = format!("{path}/");
    if query_folder_paths(conn)?
        .iter()
        .any(|existing| existing == path || existing.starts_with(&prefix))
    {
        return Ok(true);
    }
    Ok(query_note_folders(conn)?
        .iter()
        .any(|(_, folder)| folder == path || folder.starts_with(&prefix)))
}

fn note_title_exists(conn: &Connection, folder: &str, title: &str) -> Result<bool> {
    let exists: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM notes WHERE folder = ?1 AND title = ?2)",
        params![folder, title],
        |row| row.get(0),
    )?;
    Ok(exists)
}

fn read_note_with_conn(conn: &Connection, id: &str) -> Result<Note> {
    let note = conn
        .query_row(
            "SELECT id, title, content, folder, updated_at FROM notes WHERE id = ?1",
            params![id],
            |row| {
                Ok(Note {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    content: row.get(2)?,
                    path: String::new(),
                    modified: row.get(4)?,
                    folder: row.get(3)?,
                })
            },
        )
        .optional()?;
    note.ok_or_else(|| anyhow!("Note not found: {id}"))
}

// ---------------------------------------------------------------------------
// Store API
// ---------------------------------------------------------------------------

impl Store {
    /// All notes, pinned first and then newest-first.
    pub fn list_notes(&self) -> Result<Vec<NoteMetadata>> {
        let conn = self.conn()?;
        let settings = settings::load_settings(&conn)?;
        let pinned: HashSet<String> = settings
            .pinned_note_ids
            .unwrap_or_default()
            .into_iter()
            .collect();

        let mut stmt =
            conn.prepare("SELECT id, title, content, updated_at, folder FROM notes")?;
        let rows = stmt.query_map([], |row| {
            let content: String = row.get(2)?;
            // Derive the title from the content: rows saved before inline HTML was
            // stripped would otherwise keep showing `<u>…</u>` in the sidebar.
            let _stored_title: String = row.get(1)?;
            let title = extract_title(&content);
            Ok(NoteMetadata {
                id: row.get(0)?,
                title,
                preview: generate_preview(&content),
                modified: row.get(3)?,
                folder: row.get(4)?,
            })
        })?;

        let mut notes = Vec::new();
        for row in rows {
            notes.push(row.context("failed to read note")?);
        }

        notes.sort_by(
            |a, b| match (pinned.contains(&a.id), pinned.contains(&b.id)) {
                (true, false) => Ordering::Less,
                (false, true) => Ordering::Greater,
                _ => b.modified.cmp(&a.modified).then_with(|| a.id.cmp(&b.id)),
            },
        );
        Ok(notes)
    }

    /// Read a single note by id.
    pub fn read_note(&self, id: impl AsRef<str>) -> Result<Note> {
        let conn = self.conn()?;
        read_note_with_conn(&conn, id.as_ref())
    }

    /// Create (when `id` is `None`) or update a note.
    ///
    /// The id is stable across title edits; the title is always derived from the
    /// first `# ` heading of the content.
    pub fn save_note(&self, id: Option<&str>, content: &str) -> Result<Note> {
        let title = extract_title(content);
        let now = unix_now();
        let conn = self.conn()?;

        match id {
            Some(id) => {
                let updated = conn.execute(
                    "UPDATE notes SET title = ?1, content = ?2, updated_at = ?3 WHERE id = ?4",
                    params![title, content, now, id],
                )?;
                if updated == 0 {
                    return Err(anyhow!("Note not found: {id}"));
                }
                read_note_with_conn(&conn, id)
            }
            None => {
                let new_id = Uuid::new_v4().to_string();
                conn.execute(
                    "INSERT INTO notes (id, title, content, folder, created_at, updated_at)
                     VALUES (?1, ?2, ?3, '', ?4, ?4)",
                    params![new_id, title, content, now],
                )?;
                Ok(Note {
                    id: new_id,
                    title,
                    content: content.to_string(),
                    path: String::new(),
                    modified: now,
                    folder: String::new(),
                })
            }
        }
    }

    /// Create an empty note in `target_folder` (root when `None`/empty).
    ///
    /// The name comes from `settings.defaultNoteName` (`"Untitled"` by default),
    /// expanded exactly like the desktop app; collisions inside the folder get a
    /// `-1`, `-2`, ... suffix, and the content is `# <display title>\n\n`.
    pub fn create_note(&self, target_folder: Option<&str>) -> Result<Note> {
        let folder = normalize_optional_folder(target_folder)?;
        let now = unix_now();
        let mut conn = self.conn()?;
        let settings = settings::load_settings(&conn)?;
        let template = settings
            .default_note_name
            .unwrap_or_else(|| "Untitled".to_string());

        let expanded = expand_note_name_template(&template);
        let sanitized = sanitize_filename(&expanded);
        let has_counter = template.contains("{counter}");
        let base_id = if has_counter {
            sanitized.replace("{counter}", "1")
        } else {
            sanitized.clone()
        };

        let mut final_id = base_id.clone();
        let mut counter: u64 = if has_counter { 2 } else { 1 };
        loop {
            let display_title = extract_title_from_id(&final_id);
            if !note_title_exists(&conn, &folder, &display_title)? {
                break;
            }
            final_id = if has_counter {
                sanitized.replace("{counter}", &counter.to_string())
            } else {
                format!("{base_id}-{counter}")
            };
            counter += 1;
        }

        let display_title = extract_title_from_id(&final_id);
        let content = format!("# {display_title}\n\n");
        let id = Uuid::new_v4().to_string();

        let tx = conn.transaction()?;
        ensure_folder_paths(&tx, &folder, now)?;
        tx.execute(
            "INSERT INTO notes (id, title, content, folder, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
            params![id, display_title, content, folder, now],
        )?;
        tx.commit()?;

        Ok(Note {
            id,
            title: display_title,
            content,
            path: String::new(),
            modified: now,
            folder,
        })
    }

    /// Delete a note. Deleting a missing note is a no-op, like the desktop app.
    pub fn delete_note(&self, id: impl AsRef<str>) -> Result<()> {
        let conn = self.conn()?;
        conn.execute("DELETE FROM notes WHERE id = ?1", params![id.as_ref()])?;
        Ok(())
    }

    /// Move a note into `target_folder` (root when empty). Returns the unchanged id.
    pub fn move_note(&self, id: impl AsRef<str>, target_folder: impl AsRef<str>) -> Result<String> {
        let id = id.as_ref();
        let folder = normalize_optional_folder(Some(target_folder.as_ref()))?;
        let mut conn = self.conn()?;
        let tx = conn.transaction()?;

        let exists: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM notes WHERE id = ?1)",
            params![id],
            |row| row.get(0),
        )?;
        if !exists {
            return Err(anyhow!("Note not found: {id}"));
        }

        ensure_folder_paths(&tx, &folder, unix_now())?;
        tx.execute(
            "UPDATE notes SET folder = ?1 WHERE id = ?2",
            params![folder, id],
        )?;
        tx.commit()?;
        Ok(id.to_string())
    }

    /// Every known folder path, sorted.
    pub fn list_folders(&self) -> Result<Vec<String>> {
        let conn = self.conn()?;
        let mut folders: HashSet<String> = query_folder_paths(&conn)?
            .into_iter()
            .filter(|path| !path.is_empty())
            .collect();

        for (_, note_folder) in query_note_folders(&conn)? {
            let mut accumulated = String::new();
            for part in note_folder.split('/') {
                if part.is_empty() {
                    continue;
                }
                if !accumulated.is_empty() {
                    accumulated.push('/');
                }
                accumulated.push_str(part);
                folders.insert(accumulated.clone());
            }
        }

        let mut folders: Vec<String> = folders.into_iter().collect();
        folders.sort();
        Ok(folders)
    }

    /// Create a folder, including any missing parents.
    pub fn create_folder(&self, path: impl AsRef<str>) -> Result<()> {
        let path = normalize_folder_path(path.as_ref())?;
        let now = unix_now();
        let conn = self.conn()?;
        ensure_folder_paths(&conn, &path, now)?;
        Ok(())
    }

    /// Delete a folder and everything inside it (notes and subfolders), matching
    /// the desktop app's recursive `remove_dir_all` behaviour.
    pub fn delete_folder(&self, path: impl AsRef<str>) -> Result<()> {
        let path = normalize_folder_path(path.as_ref())?;
        let mut conn = self.conn()?;

        if !folder_exists(&conn, &path)? {
            return Err(anyhow!("Folder not found: {path}"));
        }

        let prefix = format!("{path}/");
        let note_ids: Vec<String> = query_note_folders(&conn)?
            .into_iter()
            .filter(|(_, folder)| folder == &path || folder.starts_with(&prefix))
            .map(|(id, _)| id)
            .collect();
        let folder_paths: Vec<String> = query_folder_paths(&conn)?
            .into_iter()
            .filter(|folder| folder == &path || folder.starts_with(&prefix))
            .collect();

        let tx = conn.transaction()?;
        for id in note_ids {
            tx.execute("DELETE FROM notes WHERE id = ?1", params![id])?;
        }
        for folder in folder_paths {
            tx.execute("DELETE FROM folders WHERE path = ?1", params![folder])?;
        }
        tx.commit()?;
        Ok(())
    }

    /// Rename the leaf of a folder, re-prefixing every contained note and folder.
    pub fn rename_folder(
        &self,
        old_path: impl AsRef<str>,
        new_name: impl AsRef<str>,
    ) -> Result<()> {
        let old_path = normalize_folder_path(old_path.as_ref())?;
        let new_name = sanitize_folder_name(new_name.as_ref())?;

        let parent = parent_folder(&old_path);
        let new_path = if parent.is_empty() {
            new_name.clone()
        } else {
            format!("{parent}/{new_name}")
        };
        let new_path = normalize_folder_path(&new_path)?;
        if new_path == old_path {
            return Ok(());
        }

        let mut conn = self.conn()?;
        if !folder_exists(&conn, &old_path)? {
            return Err(anyhow!("Folder not found: {old_path}"));
        }
        if path_conflict(&conn, &new_path)? {
            return Err(anyhow!(
                "A folder named '{new_name}' already exists in that location"
            ));
        }

        let tx = conn.transaction()?;
        rekey_notes_in_transaction(&tx, &old_path, &new_path)?;
        rekey_folders_in_transaction(&tx, &old_path, &new_path)?;
        tx.commit()?;
        Ok(())
    }

    /// Move a folder (and its whole subtree) under `target_parent` (`""` = root).
    pub fn move_folder(&self, path: impl AsRef<str>, target_parent: impl AsRef<str>) -> Result<()> {
        let path = normalize_folder_path(path.as_ref())?;
        let target_parent = normalize_optional_folder(Some(target_parent.as_ref()))?;
        let name = path
            .rsplit('/')
            .next()
            .ok_or_else(|| anyhow!("Cannot determine folder name for {path}"))?
            .to_string();
        let new_path = if target_parent.is_empty() {
            name.clone()
        } else {
            format!("{target_parent}/{name}")
        };
        let new_path = normalize_folder_path(&new_path)?;

        if new_path == path {
            return Ok(());
        }
        if new_path.starts_with(&format!("{path}/")) {
            bail!("Cannot move a folder into itself or its subfolders");
        }

        let mut conn = self.conn()?;
        if !folder_exists(&conn, &path)? {
            return Err(anyhow!("Folder not found: {path}"));
        }
        if path_conflict(&conn, &new_path)? {
            return Err(anyhow!(
                "A folder named '{name}' already exists in the target location"
            ));
        }

        let tx = conn.transaction()?;
        if !target_parent.is_empty() {
            ensure_folder_paths(&tx, &target_parent, unix_now())?;
        }
        rekey_notes_in_transaction(&tx, &path, &new_path)?;
        rekey_folders_in_transaction(&tx, &path, &new_path)?;
        tx.commit()?;
        Ok(())
    }

    /// Insert a note during markdown import; folder must already be normalized.
    pub(crate) fn insert_imported_note(
        &self,
        folder: &str,
        content: &str,
        modified: i64,
    ) -> Result<Note> {
        let folder = if folder.is_empty() {
            String::new()
        } else {
            normalize_folder_path(folder)?
        };
        let title = extract_title(content);
        let id = Uuid::new_v4().to_string();
        let now = unix_now();
        let timestamp = if modified > 0 { modified } else { now };

        let mut conn = self.conn()?;
        let tx = conn.transaction()?;
        ensure_folder_paths(&tx, &folder, now)?;
        tx.execute(
            "INSERT INTO notes (id, title, content, folder, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
            params![id, title, content, folder, timestamp],
        )?;
        tx.commit()?;

        Ok(Note {
            id,
            title,
            content: content.to_string(),
            path: String::new(),
            modified: timestamp,
            folder,
        })
    }
}

/// Rewrite the `folder` value of every note inside (or directly at) `old_path`.
fn rekey_notes_in_transaction(
    tx: &rusqlite::Transaction<'_>,
    old_path: &str,
    new_path: &str,
) -> Result<()> {
    let old_prefix = format!("{old_path}/");
    let new_prefix = format!("{new_path}/");
    let notes: Vec<(String, String)> = query_note_folders(tx)?;
    for (id, folder) in notes {
        let updated = if folder == old_path {
            new_path.to_string()
        } else if let Some(suffix) = folder.strip_prefix(&old_prefix) {
            format!("{new_prefix}{suffix}")
        } else {
            continue;
        };
        tx.execute(
            "UPDATE notes SET folder = ?1 WHERE id = ?2",
            params![updated, id],
        )?;
    }
    Ok(())
}

/// Rewrite every folder row at or below `old_path`.
fn rekey_folders_in_transaction(
    tx: &rusqlite::Transaction<'_>,
    old_path: &str,
    new_path: &str,
) -> Result<()> {
    let old_prefix = format!("{old_path}/");
    let new_prefix = format!("{new_path}/");
    let folders: Vec<String> = query_folder_paths(tx)?;
    // Deepest paths first so a parent rename never shadows a child that is still
    // pending an update (paths are unique, so the order only aids diagnostics).
    let mut paths: Vec<String> = folders
        .into_iter()
        .filter(|folder| folder == old_path || folder.starts_with(&old_prefix))
        .collect();
    paths.sort_by_key(|folder| std::cmp::Reverse(folder.len()));

    for folder in paths {
        let updated = if folder == old_path {
            new_path.to_string()
        } else if let Some(suffix) = folder.strip_prefix(&old_prefix) {
            format!("{new_prefix}{suffix}")
        } else {
            continue;
        };
        tx.execute(
            "UPDATE folders SET path = ?1 WHERE path = ?2",
            params![updated, folder],
        )?;
    }
    Ok(())
}
