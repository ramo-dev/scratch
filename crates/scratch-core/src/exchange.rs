//! One-shot migration helper: import a folder of markdown files into the
//! database (used when moving an existing Scratch notes folder to the web app).

use std::path::{Path, PathBuf};

use anyhow::{bail, Context, Result};

use crate::db::Store;
use crate::notes::EXCLUDED_DIRS;
use crate::settings::DEFAULT_IGNORED_DIRS;

/// Result of a markdown import run.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ImportSummary {
    /// Notes written to the database.
    pub imported: usize,
    /// Markdown files that could not be read or mapped to a folder.
    pub skipped: usize,
}

/// Recursively import every `.md`/`.markdown` file under `source`.
///
/// The file's directory (relative to `source`) becomes the note folder; filenames
/// are only used as a fallback title source (the title comes from the content).
/// Hidden/internal directories and the default ignored patterns are skipped, just
/// like the desktop note discovery.
pub fn import_markdown_folder(store: &Store, source: &Path) -> Result<ImportSummary> {
    if !source.is_dir() {
        bail!("Import source is not a directory: {}", source.display());
    }
    let mut summary = ImportSummary::default();
    import_directory(store, source, source, &mut summary)?;
    Ok(summary)
}

fn import_directory(
    store: &Store,
    root: &Path,
    current: &Path,
    summary: &mut ImportSummary,
) -> Result<()> {
    let entries = std::fs::read_dir(current)
        .with_context(|| format!("failed to read directory {}", current.display()))?;

    let mut paths: Vec<PathBuf> = Vec::new();
    for entry in entries {
        match entry {
            Ok(entry) => paths.push(entry.path()),
            Err(error) => {
                tracing::warn!(%error, dir = %current.display(), "skipping unreadable directory entry");
            }
        }
    }
    paths.sort();

    for path in paths {
        let file_type = match std::fs::metadata(&path) {
            Ok(metadata) => metadata.file_type(),
            Err(error) => {
                tracing::warn!(%error, path = %path.display(), "skipping unreadable import entry");
                summary.skipped += 1;
                continue;
            }
        };

        if file_type.is_dir() {
            let name = path
                .file_name()
                .and_then(|value| value.to_str())
                .unwrap_or_default();
            if EXCLUDED_DIRS.contains(&name) || DEFAULT_IGNORED_DIRS.contains(&name) {
                continue;
            }
            import_directory(store, root, &path, summary)?;
            continue;
        }

        if !file_type.is_file() || !is_markdown(&path) {
            continue;
        }

        match import_file(store, root, &path, summary) {
            Ok(()) => summary.imported += 1,
            Err(error) => {
                tracing::warn!(%error, path = %path.display(), "skipping markdown file during import");
                summary.skipped += 1;
            }
        }
    }

    Ok(())
}

fn import_file(
    store: &Store,
    root: &Path,
    path: &Path,
    _summary: &mut ImportSummary,
) -> Result<()> {
    let content = std::fs::read_to_string(path)
        .with_context(|| format!("failed to read markdown file {}", path.display()))?;

    let folder = folder_for_path(root, path)?;
    let modified = std::fs::metadata(path)
        .ok()
        .and_then(|metadata| metadata.modified().ok())
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|elapsed| elapsed.as_secs() as i64)
        .unwrap_or(0);

    store
        .insert_imported_note(&folder, &content, modified)
        .with_context(|| format!("failed to import {}", path.display()))?;
    Ok(())
}

fn is_markdown(path: &Path) -> bool {
    match path.extension().and_then(|ext| ext.to_str()) {
        Some(ext) => ext.eq_ignore_ascii_case("md") || ext.eq_ignore_ascii_case("markdown"),
        None => false,
    }
}

/// Map a markdown file to its DB folder (`''` for the import root).
fn folder_for_path(root: &Path, path: &Path) -> Result<String> {
    let relative = path
        .strip_prefix(root)
        .with_context(|| format!("{} is outside the import root", path.display()))?;
    let parent = relative.parent().unwrap_or_else(|| Path::new(""));

    let mut parts: Vec<String> = Vec::new();
    for component in parent.components() {
        if let std::path::Component::Normal(name) = component {
            let name = name
                .to_str()
                .ok_or_else(|| anyhow::anyhow!("import path is not valid UTF-8"))?;
            parts.push(sanitize_import_component(name));
        }
    }
    Ok(parts.join("/"))
}

/// Sanitize a directory name from disk so it is a valid DB folder component.
fn sanitize_import_component(name: &str) -> String {
    name.chars()
        .filter(|c| *c != '\u{00A0}' && *c != '\u{FEFF}')
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '-',
            _ => c,
        })
        .collect()
}
