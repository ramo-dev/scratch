//! `POST /api/invoke`: the HTTP mirror of Tauri's `invoke`.
//!
//! Every command the frontend sends in the desktop build has an entry here.
//! Commands that only make sense on the desktop (git, AI CLIs, native dialogs,
//! filesystem access) return a clear error or the documented neutral value
//! instead of being silently ignored.
//!
//! JSON envelope: `{"ok":true,"data":...}` or `{"ok":false,"error":"..."}`.
//! Dispatch errors keep HTTP 200 (like a rejected Tauri promise); only a
//! malformed request envelope is a 400 and internal task failures are 500.

use axum::body::Bytes;
use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use base64::Engine as _;
use serde_json::{json, Map, Value};

use scratch_core::Store;

use crate::events::EventBus;
use crate::AppState;

/// Commands the desktop client implements through native OS APIs; the browser
/// transport either handles them client-side or hides the feature entirely.
const CLIENT_SIDE_COMMANDS: &[&str] = &[
    "write_file",
    "read_file_direct",
    "save_file_direct",
    "import_file_to_folder",
    "open_file_preview",
    "open_folder_dialog",
    "open_in_file_manager",
    "open_url_safe",
    "copy_to_clipboard",
    "copy_image_to_assets",
];

/// `GET /api/health`.
pub async fn health() -> Response {
    let version = env!("CARGO_PKG_VERSION");
    Json(json!({
        "ok": true,
        "version": version,
        "data": { "version": version },
    }))
    .into_response()
}

/// `POST /api/invoke`.
pub async fn invoke(State(state): State<AppState>, body: Bytes) -> Response {
    let request: Value = match serde_json::from_slice(&body) {
        Ok(request) => request,
        Err(error) => {
            return json_error(
                StatusCode::BAD_REQUEST,
                format!("invalid JSON body: {error}"),
            )
        }
    };
    let Some(object) = request.as_object() else {
        return json_error(
            StatusCode::BAD_REQUEST,
            "request body must be a JSON object",
        );
    };

    let cmd = match object.get("cmd") {
        Some(Value::String(cmd)) if !cmd.trim().is_empty() => cmd.clone(),
        _ => {
            return json_error(
                StatusCode::BAD_REQUEST,
                "request body must contain a non-empty string `cmd` field",
            )
        }
    };
    let args = match object.get("args") {
        None | Some(Value::Null) => Value::Object(Map::new()),
        Some(args @ Value::Object(_)) => args.clone(),
        Some(_) => {
            return json_error(
                StatusCode::BAD_REQUEST,
                "`args` must be a JSON object when present",
            )
        }
    };

    let store = state.store.clone();
    let events = state.events.clone();
    let dispatched =
        tokio::task::spawn_blocking(move || dispatch(&store, &cmd, &args, &events)).await;

    match dispatched {
        Ok(Ok(data)) => json_ok(data),
        Ok(Err(message)) => json_error(StatusCode::OK, message),
        Err(join_error) => {
            tracing::error!(%join_error, "invoke dispatch task failed");
            json_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "internal server error while handling the command",
            )
        }
    }
}

/// Unknown `/api/*` path: JSON 404, never the SPA shell.
pub async fn not_found() -> Response {
    json_error(StatusCode::NOT_FOUND, "unknown API route")
}

/// Wrong method on a known `/api/*` path.
pub async fn method_not_allowed() -> Response {
    json_error(StatusCode::METHOD_NOT_ALLOWED, "method not allowed")
}

/// Success envelope.
pub(crate) fn json_ok(data: Value) -> Response {
    (StatusCode::OK, Json(json!({ "ok": true, "data": data }))).into_response()
}

/// Error envelope.
pub(crate) fn json_error(status: StatusCode, message: impl Into<String>) -> Response {
    (
        status,
        Json(json!({ "ok": false, "error": message.into() })),
    )
        .into_response()
}

/// Command implementation, run on a blocking thread (SQLite + file IO).
fn dispatch(store: &Store, cmd: &str, args: &Value, events: &EventBus) -> Result<Value, String> {
    match cmd {
        // -- boot / notes folder -------------------------------------------------
        "get_notes_folder" => Ok(json!("Scratch")),
        "set_notes_folder" => Err("The notes folder is fixed on the web server".to_string()),

        // -- notes ---------------------------------------------------------------
        "list_notes" => to_value(store.list_notes().map_err(core_error)?),
        "read_note" => {
            let id = required_str(args, "id")?;
            to_value(store.read_note(id).map_err(core_error)?)
        }
        "save_note" => {
            let id = optional_str(args, "id")?;
            let content = required_str(args, "content")?;
            let note = store.save_note(id, content).map_err(core_error)?;
            let kind = if id.is_some() { "modified" } else { "created" };
            events.emit_file_change(kind, vec![note.id.clone()]);
            to_value(note)
        }
        "list_canvases" => to_value(store.list_canvases().map_err(core_error)?),
        "read_canvas" => {
            let id = required_str(args, "id")?;
            to_value(store.read_canvas(id).map_err(core_error)?)
        }
        "read_canvas_metadata" => {
            let id = required_str(args, "id")?;
            to_value(store.read_canvas_metadata(id).map_err(core_error)?)
        }
        "create_canvas" => {
            let kind = required_str(args, "kind")?;
            let title = optional_str(args, "title")?;
            let folder = optional_str(args, "folder")?;
            let scene = optional_str(args, "scene")?;
            to_value(
                store
                    .create_canvas(kind, title, folder, scene)
                    .map_err(core_error)?,
            )
        }
        "save_canvas" => {
            let id = required_str(args, "id")?;
            let scene = required_str(args, "scene")?;
            let preview = optional_str(args, "preview")?;
            let title = optional_str(args, "title")?;
            let folder = optional_str(args, "folder")?;
            to_value(
                store
                    .save_canvas(id, scene, preview, title, folder)
                    .map_err(core_error)?,
            )
        }
        "delete_canvas" => {
            let id = required_str(args, "id")?;
            store.delete_canvas(id).map_err(core_error)?;
            to_value(())
        }
        "create_note" => {
            let target_folder = optional_str(args, "targetFolder")?;
            let note = store.create_note(target_folder).map_err(core_error)?;
            events.emit_file_change("created", vec![note.id.clone()]);
            to_value(note)
        }
        "delete_note" => {
            let id = required_str(args, "id")?;
            store.delete_note(id).map_err(core_error)?;
            events.emit_file_change("deleted", vec![id.to_string()]);
            Ok(Value::Null)
        }

        // -- folders -------------------------------------------------------------
        "list_folders" => to_value(store.list_folders().map_err(core_error)?),
        "create_folder" => {
            store
                .create_folder(required_str(args, "path")?)
                .map_err(core_error)?;
            events.emit_file_change("folder", Vec::new());
            Ok(Value::Null)
        }
        "delete_folder" => {
            // Recursive delete, matching the desktop `remove_dir_all` behaviour:
            // contained notes are removed with their folder.
            store
                .delete_folder(required_str(args, "path")?)
                .map_err(core_error)?;
            events.emit_file_change("folder", Vec::new());
            Ok(Value::Null)
        }
        "rename_folder" => {
            store
                .rename_folder(
                    required_str(args, "oldPath")?,
                    required_str(args, "newName")?,
                )
                .map_err(core_error)?;
            events.emit_file_change("folder", Vec::new());
            Ok(Value::Null)
        }
        "move_note" => {
            let id = store
                .move_note(
                    required_str(args, "id")?,
                    required_str(args, "targetFolder")?,
                )
                .map_err(core_error)?;
            events.emit_file_change("moved", vec![id.clone()]);
            Ok(json!(id))
        }
        "move_folder" => {
            store
                .move_folder(
                    required_str(args, "path")?,
                    required_str(args, "targetParent")?,
                )
                .map_err(core_error)?;
            events.emit_file_change("folder", Vec::new());
            Ok(Value::Null)
        }

        // -- search --------------------------------------------------------------
        "search_notes" => to_value(
            store
                .search_notes(required_str(args, "query")?)
                .map_err(core_error)?,
        ),
        "rebuild_search_index" => Ok(Value::Null),

        // -- settings ------------------------------------------------------------
        "get_settings" => Ok(store.get_settings()),
        "update_settings" => {
            let new_settings = args
                .get("newSettings")
                .filter(|value| value.is_object())
                .ok_or_else(|| "`newSettings` is required and must be a JSON object".to_string())?;
            store.update_settings(new_settings).map_err(core_error)?;
            Ok(Value::Null)
        }
        // Accepted for compatibility: git is hidden in the browser build.
        "update_git_enabled" => Ok(Value::Null),

        // -- helpers -------------------------------------------------------------
        "preview_note_name" => Ok(json!(scratch_core::preview_note_name(required_str(
            args, "template"
        )?))),
        "get_default_ignored_patterns" => Ok(json!(scratch_core::default_ignored_patterns())),
        "save_clipboard_image" => save_clipboard_image(store, args),
        "get_cli_status" => Ok(json!({
            "supported": false,
            "installed": false,
            "path": Value::Null,
        })),

        // -- desktop-only no-ops -------------------------------------------------
        "start_file_watcher" => Ok(Value::Null),
        "set_title_bar_theme" => Ok(Value::Null),

        // -- desktop-only: reported as unsupported/false -------------------------
        "git_is_available" => Ok(json!(false)),
        "ai_check_claude_cli"
        | "ai_check_codex_cli"
        | "ai_check_opencode_cli"
        | "ai_check_ollama_cli" => Ok(json!(false)),
        "install_cli" | "uninstall_cli" => {
            Err("The CLI is not available in the web build".to_string())
        }

        // -- errors for everything else desktop-only -----------------------------
        _ if CLIENT_SIDE_COMMANDS.contains(&cmd) => Err(format!(
            "`{cmd}` is handled by the browser transport and has no server implementation"
        )),
        _ if cmd.starts_with("git_") => {
            Err(format!("Git is not available in the web build (`{cmd}`)"))
        }
        _ if cmd.starts_with("ai_") => Err(format!(
            "AI tools are not available in the web build (`{cmd}`)"
        )),
        _ => Err(format!("unknown command: `{cmd}`")),
    }
}

/// Decode `base64Data` (bare base64 or a data URI) and persist it as an asset.
fn save_clipboard_image(store: &Store, args: &Value) -> Result<Value, String> {
    let raw = required_str(args, "base64Data")?;
    if raw.trim().is_empty() {
        return Err("Clipboard data is empty".to_string());
    }

    let (declared_extension, payload) = split_data_uri(raw);
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(payload.trim())
        .map_err(|_| "Failed to decode base64 image data".to_string())?;
    if bytes.is_empty() {
        return Err("Decoded image data is empty".to_string());
    }

    let extension = declared_extension.unwrap_or_else(|| sniff_image_extension(&bytes));
    let path = store
        .save_image_bytes(&bytes, extension)
        .map_err(core_error)?;
    Ok(json!(path))
}

/// Split an optional `data:<mime>;base64,` prefix off clipboard data.
fn split_data_uri(raw: &str) -> (Option<&'static str>, &str) {
    let Some(rest) = raw.trim().strip_prefix("data:") else {
        return (None, raw);
    };
    let Some((metadata, payload)) = rest.split_once(',') else {
        return (None, raw);
    };
    if !metadata.to_ascii_lowercase().contains(";base64") {
        return (None, raw);
    }
    let mime = metadata
        .split(';')
        .next()
        .unwrap_or(metadata)
        .to_ascii_lowercase();
    let extension = match mime.as_str() {
        "image/png" => Some("png"),
        "image/jpeg" | "image/jpg" => Some("jpg"),
        "image/gif" => Some("gif"),
        "image/webp" => Some("webp"),
        "image/svg+xml" => Some("svg"),
        "image/bmp" => Some("bmp"),
        "image/tiff" => Some("tiff"),
        "image/x-icon" | "image/vnd.microsoft.icon" => Some("ico"),
        "image/avif" => Some("avif"),
        _ => None,
    };
    (extension, payload)
}

/// Best-effort extension detection for bare base64 clipboard images.
fn sniff_image_extension(bytes: &[u8]) -> &'static str {
    if bytes.starts_with(&[0x89, b'P', b'N', b'G']) {
        "png"
    } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        "jpg"
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        "gif"
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        "webp"
    } else if bytes.starts_with(b"BM") {
        "bmp"
    } else if bytes.len() >= 12 && &bytes[4..8] == b"ftyp" {
        "avif"
    } else {
        "png"
    }
}

// ---------------------------------------------------------------------------
// argument / serialization helpers
// ---------------------------------------------------------------------------

fn core_error(error: impl std::fmt::Display) -> String {
    error.to_string()
}

fn to_value<T: serde::Serialize>(value: T) -> Result<Value, String> {
    serde_json::to_value(value).map_err(core_error)
}

fn required_str<'a>(args: &'a Value, key: &str) -> Result<&'a str, String> {
    args.get(key)
        .and_then(Value::as_str)
        .ok_or_else(|| format!("missing or invalid string argument `{key}`"))
}

fn optional_str<'a>(args: &'a Value, key: &str) -> Result<Option<&'a str>, String> {
    match args.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(value)) => Ok(Some(value.as_str())),
        Some(_) => Err(format!("argument `{key}` must be a string or null")),
    }
}
