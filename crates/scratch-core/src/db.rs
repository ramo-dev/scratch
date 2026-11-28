//! SQLite connection management and schema migrations.

use std::fmt;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};

use anyhow::{anyhow, Context, Result};
use rusqlite::Connection;

/// Name of the SQLite database file inside the data directory.
const DB_FILE: &str = "scratch.db";

/// A handle to the Scratch database and its data directory.
///
/// The store is shareable across threads (`Send + Sync`); the single SQLite
/// connection is guarded by a mutex, which is fine for a single-user local
/// database and keeps transaction handling simple.
pub struct Store {
    conn: Mutex<Connection>,
    data_dir: PathBuf,
}

impl fmt::Debug for Store {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Store")
            .field("data_dir", &self.data_dir)
            .finish_non_exhaustive()
    }
}

impl Store {
    /// Open (or create) the database under `data_dir`, run migrations and make
    /// sure the `assets/` directory exists.
    pub fn open(data_dir: &Path) -> Result<Store> {
        std::fs::create_dir_all(data_dir)
            .with_context(|| format!("failed to create data directory {}", data_dir.display()))?;

        let assets_dir = data_dir.join("assets");
        std::fs::create_dir_all(&assets_dir).with_context(|| {
            format!("failed to create assets directory {}", assets_dir.display())
        })?;

        let db_path = data_dir.join(DB_FILE);
        let conn = Connection::open(&db_path)
            .with_context(|| format!("failed to open database {}", db_path.display()))?;
        migrate(&conn)
            .with_context(|| format!("failed to migrate database {}", db_path.display()))?;

        Ok(Store {
            conn: Mutex::new(conn),
            data_dir: data_dir.to_path_buf(),
        })
    }

    /// Directory holding the database and `assets/`.
    pub fn data_dir(&self) -> &Path {
        &self.data_dir
    }

    /// Absolute path of the assets directory.
    pub fn assets_dir(&self) -> PathBuf {
        self.data_dir.join("assets")
    }

    /// Lock the database connection.
    ///
    /// Lock poisoning is surfaced as a readable error instead of a panic.
    pub(crate) fn conn(&self) -> Result<MutexGuard<'_, Connection>> {
        self.conn
            .lock()
            .map_err(|_| anyhow!("scratch database lock was poisoned by a previous panic"))
    }
}

/// Current unix time in whole seconds.
pub(crate) fn unix_now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| elapsed.as_secs() as i64)
        .unwrap_or(0)
}

/// Create the schema if needed and make sure the FTS table mirrors `notes`.
fn migrate(conn: &Connection) -> Result<()> {
    let journal_mode: String = conn
        .query_row("PRAGMA journal_mode = WAL", [], |row| row.get(0))
        .context("failed to enable WAL journal mode")?;
    if !journal_mode.eq_ignore_ascii_case("wal") {
        tracing::warn!(mode = %journal_mode, "SQLite did not switch to WAL journal mode");
    }

    conn.execute_batch(
        r#"
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS notes (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL DEFAULT '',
  content    TEXT NOT NULL DEFAULT '',
  folder     TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notes_folder  ON notes(folder);
CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes(updated_at DESC);

CREATE TABLE IF NOT EXISTS folders (
  path       TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS canvases (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL DEFAULT '',
  kind       TEXT NOT NULL,
  folder     TEXT NOT NULL DEFAULT '',
  scene      TEXT NOT NULL DEFAULT '{}',
  preview    TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_canvases_updated ON canvases(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_canvases_folder  ON canvases(folder);

CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
  title,
  content,
  content='notes',
  content_rowid='rowid'
);

CREATE TRIGGER IF NOT EXISTS notes_fts_ai AFTER INSERT ON notes BEGIN
  INSERT INTO notes_fts(rowid, title, content) VALUES (new.rowid, new.title, new.content);
END;

CREATE TRIGGER IF NOT EXISTS notes_fts_ad AFTER DELETE ON notes BEGIN
  INSERT INTO notes_fts(notes_fts, rowid, title, content)
  VALUES ('delete', old.rowid, old.title, old.content);
END;

CREATE TRIGGER IF NOT EXISTS notes_fts_au AFTER UPDATE ON notes BEGIN
  INSERT INTO notes_fts(notes_fts, rowid, title, content)
  VALUES ('delete', old.rowid, old.title, old.content);
  INSERT INTO notes_fts(rowid, title, content) VALUES (new.rowid, new.title, new.content);
END;
"#,
    )
    .context("failed to create the SQLite schema")?;

    // Rebuild once at startup so `notes_fts` always mirrors `notes`, including
    // rows that were written before the sync triggers existed (or after a crash).
    conn.execute("INSERT INTO notes_fts(notes_fts) VALUES ('rebuild')", [])
        .context("failed to rebuild the notes full-text index")?;

    Ok(())
}
