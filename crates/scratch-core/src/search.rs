//! Full-text search over notes (SQLite FTS5 with a substring fallback).

use std::cmp::Ordering;

use anyhow::{Context, Result};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::db::Store;
use crate::notes::generate_preview;

/// Maximum number of search results returned to the UI.
const SEARCH_LIMIT: usize = 20;

/// A single search hit.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub id: String,
    pub title: String,
    pub preview: String,
    pub modified: i64,
    pub score: f32,
}

/// Turn free-form user input into a safe FTS5 MATCH expression.
///
/// Every alphanumeric token becomes a quoted prefix term joined with implicit
/// AND (`"foo"* "bar"*`), so punctuation and FTS operators in the query can never
/// break the statement.
fn fts_match_query(input: &str) -> Option<String> {
    let mut terms: Vec<String> = Vec::new();
    for raw in input.split_whitespace() {
        let cleaned: String = raw
            .chars()
            .filter(|c| c.is_alphanumeric() || *c == '_')
            .collect();
        if !cleaned.is_empty() {
            terms.push(format!("\"{cleaned}\"*"));
        }
    }
    if terms.is_empty() {
        None
    } else {
        Some(terms.join(" "))
    }
}

fn fts_search(conn: &Connection, query: &str) -> Result<Vec<SearchResult>> {
    let Some(match_query) = fts_match_query(query) else {
        return Ok(Vec::new());
    };

    let mut stmt = conn.prepare(
        "SELECT n.id, n.title, n.content, n.updated_at, bm25(notes_fts) AS rank
         FROM notes_fts
         JOIN notes n ON n.rowid = notes_fts.rowid
         WHERE notes_fts MATCH ?1
         ORDER BY rank
         LIMIT ?2",
    )?;
    let limit = i64::try_from(SEARCH_LIMIT).unwrap_or(20);
    let rows = stmt.query_map(params![match_query, limit], |row| {
        let content: String = row.get(2)?;
        let rank: f64 = row.get(4)?;
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            content,
            row.get::<_, i64>(3)?,
            rank,
        ))
    })?;

    let query_lower = query.to_lowercase();
    let mut results: Vec<SearchResult> = Vec::new();
    for row in rows {
        let (id, title, content, modified, rank) = row.context("failed to read search row")?;
        let mut score = (-rank as f32).max(0.0);
        if title.to_lowercase().contains(&query_lower) {
            score += 10.0;
        }
        results.push(SearchResult {
            id,
            title,
            preview: generate_preview(&content),
            modified,
            score,
        });
    }

    results.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(Ordering::Equal)
            .then_with(|| b.modified.cmp(&a.modified))
    });
    results.truncate(SEARCH_LIMIT);
    Ok(results)
}

/// Case-insensitive substring search used when FTS5 finds nothing (partial
/// matches inside a word) or fails. Scoring mirrors the desktop fallback:
/// title hits are worth 50, content hits 10 (or 5 next to a title hit).
fn fallback_search(conn: &Connection, query: &str) -> Result<Vec<SearchResult>> {
    let query_lower = query.to_lowercase();
    let mut stmt = conn.prepare("SELECT id, title, content, updated_at FROM notes")?;
    let rows = stmt.query_map([], |row| {
        let content: String = row.get(2)?;
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            content,
            row.get::<_, i64>(3)?,
        ))
    })?;

    let mut results: Vec<SearchResult> = Vec::new();
    for row in rows {
        let (id, title, content, modified) = row.context("failed to read note for search")?;
        let mut score = 0.0f32;
        if title.to_lowercase().contains(&query_lower) {
            score += 50.0;
        }
        if content.to_lowercase().contains(&query_lower) {
            if score == 0.0 {
                score += 10.0;
            } else {
                score += 5.0;
            }
        }
        if score > 0.0 {
            results.push(SearchResult {
                id,
                title,
                preview: generate_preview(&content),
                modified,
                score,
            });
        }
    }

    results.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(Ordering::Equal)
            .then_with(|| b.modified.cmp(&a.modified))
    });
    results.truncate(SEARCH_LIMIT);
    Ok(results)
}

impl Store {
    /// Search notes by title and content; empty queries return no results.
    pub fn search_notes(&self, query: &str) -> Result<Vec<SearchResult>> {
        let trimmed = query.trim();
        if trimmed.is_empty() {
            return Ok(Vec::new());
        }

        let conn = self.conn()?;
        match fts_search(&conn, trimmed) {
            Ok(results) if !results.is_empty() => Ok(results),
            Ok(_) => fallback_search(&conn, trimmed),
            Err(error) => {
                tracing::warn!(%error, "FTS search failed, falling back to substring search");
                fallback_search(&conn, trimmed)
            }
        }
    }
}
