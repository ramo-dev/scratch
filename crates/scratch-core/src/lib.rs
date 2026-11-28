//! Scratch core storage library.
//!
//! SQLite-backed notes, folders, settings and FTS5 search shared by the browser
//! backend (`scratch-server`) and, in phase 2, the desktop shell. No Tauri and no
//! HTTP types live here: this crate is a pure library with no global state.
//!
//! The user-visible semantics (title extraction, previews, note-name templates,
//! default settings and ignored patterns) are ported verbatim from
//! `src-tauri/src/lib.rs` so the browser and desktop builds behave the same.

#![forbid(unsafe_code)]

pub mod assets;
pub mod db;
pub mod exchange;
pub mod canvases;
pub mod notes;
pub mod search;
pub mod settings;

pub use db::Store;
pub use canvases::{Canvas, CanvasMetadata, CanvasWriteResult};
pub use notes::{extract_title, generate_preview, preview_note_name, Note, NoteMetadata};
pub use search::SearchResult;
pub use settings::{default_ignored_patterns, default_settings, Settings, DEFAULT_IGNORED_DIRS};

/// Crate version, exposed through `GET /api/health`.
pub fn version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

#[cfg(test)]
mod tests;
