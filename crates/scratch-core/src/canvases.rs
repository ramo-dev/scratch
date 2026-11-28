//! First-class canvas documents (Excalidraw scenes / React Flow diagrams).
//!
//! Canvases live beside notes in SQLite, so a note can embed the same canvas by
//! id and edits are shared. Markdown notes remain plain text; canvases are
//! independent visual documents.

use anyhow::{Context, Result};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::db::{unix_now, Store};

/// Canvas kind: a freehand Excalidraw scene or a node/edge React Flow diagram.
pub const CANVAS_KINDS: &[&str] = &["excalidraw", "flow"];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanvasMetadata {
    pub id: String,
    pub title: String,
    pub kind: String,
    pub folder: String,
    pub preview: Option<String>,
    pub created: i64,
    pub modified: i64,
}

impl Canvas {
    pub fn metadata(&self) -> CanvasMetadata {
        CanvasMetadata {
            id: self.id.clone(),
            title: self.title.clone(),
            kind: self.kind.clone(),
            folder: self.folder.clone(),
            preview: self.preview.clone(),
            created: self.created,
            modified: self.modified,
        }
    }
}

/// Small save response: never includes the scene or the (possibly large) preview.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanvasWriteResult {
    pub id: String,
    pub title: String,
    pub kind: String,
    pub folder: String,
    pub created: i64,
    pub modified: i64,
}

impl CanvasMetadata {
    pub fn write_result(&self) -> CanvasWriteResult {
        CanvasWriteResult {
            id: self.id.clone(),
            title: self.title.clone(),
            kind: self.kind.clone(),
            folder: self.folder.clone(),
            created: self.created,
            modified: self.modified,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Canvas {
    pub id: String,
    pub title: String,
    pub kind: String,
    pub folder: String,
    pub scene: String,
    pub preview: Option<String>,
    pub created: i64,
    pub modified: i64,
}

fn validate_kind(kind: &str) -> Result<String> {
    if CANVAS_KINDS.contains(&kind) {
        Ok(kind.to_string())
    } else {
        anyhow::bail!("Unsupported canvas kind: {kind}")
    }
}

fn normalize_folder(folder: Option<&str>) -> String {
    folder
        .unwrap_or_default()
        .trim_matches('/')
        .trim()
        .to_string()
}

fn default_title(kind: &str) -> String {
    if kind == "flow" {
        "Untitled diagram".to_string()
    } else {
        "Untitled drawing".to_string()
    }
}

impl Store {
    pub fn list_canvases(&self) -> Result<Vec<CanvasMetadata>> {
        let conn = self.conn()?;
        let mut statement = conn.prepare(
            "SELECT id, title, kind, folder, preview, created_at, updated_at
             FROM canvases
             ORDER BY updated_at DESC",
        )?;
        let rows = statement
            .query_map([], |row| {
                Ok(CanvasMetadata {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    kind: row.get(2)?,
                    folder: row.get(3)?,
                    preview: row.get(4)?,
                    created: row.get(5)?,
                    modified: row.get(6)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()
            .context("failed to read canvases")?;
        Ok(rows)
    }

    pub fn read_canvas_metadata(&self, id: &str) -> Result<CanvasMetadata> {
        Ok(self.read_canvas(id)?.metadata())
    }

    pub fn read_canvas(&self, id: &str) -> Result<Canvas> {
        let conn = self.conn()?;
        conn.query_row(
            "SELECT id, title, kind, folder, scene, preview, created_at, updated_at
             FROM canvases WHERE id = ?1",
            [id],
            |row| {
                Ok(Canvas {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    kind: row.get(2)?,
                    folder: row.get(3)?,
                    scene: row.get(4)?,
                    preview: row.get(5)?,
                    created: row.get(6)?,
                    modified: row.get(7)?,
                })
            },
        )
        .optional()?
        .ok_or_else(|| anyhow::anyhow!("Canvas not found: {id}"))
    }

    pub fn create_canvas(
        &self,
        kind: &str,
        title: Option<&str>,
        folder: Option<&str>,
        scene: Option<&str>,
    ) -> Result<Canvas> {
        let kind = validate_kind(kind)?;
        let title = title
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| default_title(&kind));
        let folder = normalize_folder(folder);
        let scene = scene.unwrap_or("{}").to_string();
        let preview: Option<String> = None;
        let id = Uuid::new_v4().to_string();
        let now = unix_now();
        let conn = self.conn()?;
        conn.execute(
            "INSERT INTO canvases (id, title, kind, folder, scene, preview, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
            params![id, title, kind, folder, scene, preview, now],
        )
        .context("failed to create canvas")?;
        drop(conn);
        self.read_canvas(&id)
    }

    pub fn save_canvas(
        &self,
        id: &str,
        scene: &str,
        preview: Option<&str>,
        title: Option<&str>,
        folder: Option<&str>,
    ) -> Result<CanvasWriteResult> {
        let now = unix_now();
        let conn = self.conn()?;
        let updated = conn
            .execute(
                "UPDATE canvases
                 SET scene = ?2,
                     preview = COALESCE(?3, preview),
                     title = COALESCE(?4, title),
                     folder = COALESCE(?5, folder),
                     updated_at = ?6
                 WHERE id = ?1",
                params![
                    id,
                    scene,
                    preview,
                    title.map(str::trim).filter(|value| !value.is_empty()),
                    folder.map(|value| normalize_folder(Some(value))),
                    now
                ],
            )
            .context("failed to save canvas")?;
        if updated == 0 {
            anyhow::bail!("Canvas not found: {id}");
        }
        drop(conn);
        Ok(self.read_canvas_metadata(id)?.write_result())
    }

    pub fn delete_canvas(&self, id: &str) -> Result<()> {
        let conn = self.conn()?;
        conn.execute("DELETE FROM canvases WHERE id = ?1", [id])
            .context("failed to delete canvas")?;
        Ok(())
    }
}
