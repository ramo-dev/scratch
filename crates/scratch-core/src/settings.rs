//! Settings storage.
//!
//! The desktop app keeps settings in `.scratch/settings.json`; here the whole
//! `Settings` object is stored as one JSON row (`key = 'settings'`). The shape is
//! deliberately identical to `src-tauri/src/lib.rs` so the frontend types in
//! `src/types/note.ts` keep working unchanged.

use std::collections::HashMap;

use anyhow::{bail, Context, Result};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::db::Store;

/// Default user-configurable directories to ignore (common build/dependency
/// folders), ported from `DEFAULT_IGNORED_DIRS` in `src-tauri/src/lib.rs`.
pub const DEFAULT_IGNORED_DIRS: &[&str] = &[
    "node_modules",
    ".next",
    ".nuxt",
    "dist",
    "build",
    "out",
    "target",
    "vendor",
    "__pycache__",
    ".venv",
    "venv",
    ".cache",
    "coverage",
    ".svn",
    ".hg",
    "bower_components",
    ".turbo",
    ".parcel-cache",
];

/// Effective ignored directories when the user has not customized them.
pub fn default_ignored_patterns() -> Vec<String> {
    DEFAULT_IGNORED_DIRS
        .iter()
        .map(|dir| (*dir).to_string())
        .collect()
}

/// Theme colour overrides (desktop compatibility; the web UI does not use them).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeColors {
    pub bg: Option<String>,
    pub bg_secondary: Option<String>,
    pub bg_muted: Option<String>,
    pub bg_emphasis: Option<String>,
    pub text: Option<String>,
    pub text_muted: Option<String>,
    pub text_inverse: Option<String>,
    pub border: Option<String>,
    pub accent: Option<String>,
}

/// Theme settings (`mode` is `light`, `dark` or `system`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeSettings {
    pub mode: String,
    pub custom_light_colors: Option<ThemeColors>,
    pub custom_dark_colors: Option<ThemeColors>,
}

impl Default for ThemeSettings {
    fn default() -> Self {
        Self {
            mode: "system".to_string(),
            custom_light_colors: None,
            custom_dark_colors: None,
        }
    }
}

/// Editor font settings.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EditorFontSettings {
    pub base_font_family: Option<String>,
    pub base_font_size: Option<f32>,
    pub bold_weight: Option<i32>,
    pub line_height: Option<f32>,
}

/// Text direction (`auto`, `ltr` or `rtl`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TextDirection {
    Auto,
    Ltr,
    Rtl,
}

/// Per-folder settings, with the same camelCase JSON shape as the desktop app.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub theme: ThemeSettings,
    pub editor_font: Option<EditorFontSettings>,
    pub git_enabled: Option<bool>,
    pub folders_enabled: Option<bool>,
    pub pinned_note_ids: Option<Vec<String>>,
    pub text_direction: Option<TextDirection>,
    pub editor_width: Option<String>,
    pub custom_editor_width_px: Option<u32>,
    pub sidebar_width_px: Option<u32>,
    pub default_note_name: Option<String>,
    pub interface_zoom: Option<f32>,
    pub ollama_model: Option<String>,
    pub ignored_patterns: Option<Vec<String>>,
    pub custom_colors_light: Option<HashMap<String, String>>,
    pub custom_colors_dark: Option<HashMap<String, String>>,
    /// Pasted shadcn/tweakcn theme tokens (web UI). Opaque JSON so new tokens
    /// never require a backend change.
    #[serde(default)]
    pub theme_tokens: Option<serde_json::Value>,
    #[serde(default)]
    pub theme_token_preset_id: Option<String>,
    #[serde(default)]
    pub theme_token_presets: Option<Vec<serde_json::Value>>,
    /// Toolbar/slash-menu layout (web + desktop UI). Opaque JSON on purpose.
    #[serde(default)]
    pub editor_layout: Option<serde_json::Value>,
    /// Editable workspace label in the sidebar header.
    #[serde(default)]
    pub workspace_name: Option<String>,
}

/// Default settings, matching `Settings::default()` in the desktop app.
pub fn default_settings() -> serde_json::Value {
    serde_json::to_value(Settings::default()).expect("default Settings always serializes")
}

/// Load settings from the database, falling back to defaults on missing or
/// unreadable JSON (same behaviour as `load_settings` in the desktop app).
pub(crate) fn load_settings(conn: &Connection) -> Result<Settings> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = 'settings'",
            [],
            |row| row.get(0),
        )
        .optional()?;

    Ok(match raw {
        Some(text) => serde_json::from_str(&text).unwrap_or_default(),
        None => Settings::default(),
    })
}

fn merge_objects(base: &mut serde_json::Value, patch: &serde_json::Value) -> Result<()> {
    match (base, patch) {
        (serde_json::Value::Object(base_map), serde_json::Value::Object(patch_map)) => {
            for (key, value) in patch_map {
                base_map.insert(key.clone(), value.clone());
            }
            Ok(())
        }
        _ => bail!("Settings must be a JSON object"),
    }
}

impl Store {
    /// Current settings as JSON (defaults when nothing has been saved yet).
    pub fn get_settings(&self) -> serde_json::Value {
        match self.try_get_settings() {
            Ok(value) => value,
            Err(error) => {
                tracing::warn!(%error, "failed to load settings, returning defaults");
                default_settings()
            }
        }
    }

    fn try_get_settings(&self) -> Result<serde_json::Value> {
        let conn = self.conn()?;
        let settings = load_settings(&conn)?;
        serde_json::to_value(settings).context("failed to serialize settings")
    }

    /// Replace the stored settings.
    ///
    /// A payload that deserializes into the full `Settings` shape replaces the
    /// settings (desktop behaviour); a partial object is merged on top of the
    /// current settings so small updates stay useful.
    pub fn update_settings(&self, new_settings: &serde_json::Value) -> Result<()> {
        if !new_settings.is_object() {
            bail!("Settings must be a JSON object");
        }

        let conn = self.conn()?;
        let value = match serde_json::from_value::<Settings>(new_settings.clone()) {
            Ok(settings) => {
                serde_json::to_value(settings).context("failed to serialize settings")?
            }
            Err(_) => {
                let mut current = serde_json::to_value(load_settings(&conn)?)
                    .context("failed to serialize settings")?;
                merge_objects(&mut current, new_settings)?;
                current
            }
        };

        conn.execute(
            "INSERT INTO settings (key, value) VALUES ('settings', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![value.to_string()],
        )?;
        Ok(())
    }

    /// Ids of notes pinned in the sidebar.
    pub fn pinned_note_ids(&self) -> Vec<String> {
        match self.try_pinned_note_ids() {
            Ok(ids) => ids,
            Err(error) => {
                tracing::warn!(%error, "failed to load pinned note ids");
                Vec::new()
            }
        }
    }

    fn try_pinned_note_ids(&self) -> Result<Vec<String>> {
        let conn = self.conn()?;
        Ok(load_settings(&conn)?.pinned_note_ids.unwrap_or_default())
    }
}
