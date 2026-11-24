//! Uploaded image assets: `POST /api/upload` and `GET /api/asset/{*name}`.
//!
//! Bytes are stored through `scratch_core::Store::save_image_bytes` under
//! `<data-dir>/assets/` and referenced from note content as `assets/<name>`.

use axum::body::Bytes;
use axum::extract::rejection::QueryRejection;
use axum::extract::{Path, Query, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use serde::Deserialize;
use serde_json::json;

use crate::api::{json_error, json_ok};
use crate::AppState;

/// Hard cap for a single upload body (20 MiB).
pub const MAX_UPLOAD_BYTES: usize = 20 * 1024 * 1024;

/// Image extensions accepted by `scratch-core::Store::save_image_bytes`.
const ALLOWED_EXTENSIONS: &[&str] = &[
    "jpg", "jpeg", "png", "gif", "webp", "svg", "bmp", "tiff", "tif", "ico", "avif",
];

#[derive(Debug, Deserialize)]
pub(crate) struct UploadQuery {
    #[serde(default)]
    ext: Option<String>,
}

/// `POST /api/upload?ext=png` — raw image bytes in, `{"path":"assets/<name>"}` out.
pub async fn upload(
    State(state): State<AppState>,
    query: Result<Query<UploadQuery>, QueryRejection>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let query = match query {
        Ok(Query(query)) => query,
        Err(rejection) => {
            return json_error(
                StatusCode::BAD_REQUEST,
                format!("invalid upload query: {rejection}"),
            )
        }
    };

    if body.is_empty() {
        return json_error(StatusCode::BAD_REQUEST, "request body is empty");
    }
    if body.len() > MAX_UPLOAD_BYTES {
        return json_error(
            StatusCode::PAYLOAD_TOO_LARGE,
            format!(
                "upload is too large ({} bytes); the limit is {MAX_UPLOAD_BYTES} bytes",
                body.len()
            ),
        );
    }

    let content_type = headers
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok());
    let extension = match resolve_extension(query.ext.as_deref(), content_type) {
        Ok(extension) => extension,
        Err(message) => return json_error(StatusCode::BAD_REQUEST, message),
    };

    let store = state.store.clone();
    let saved =
        tokio::task::spawn_blocking(move || store.save_image_bytes(&body, &extension)).await;

    match saved {
        Ok(Ok(path)) => json_ok(json!({ "path": path })),
        Ok(Err(error)) => json_error(
            StatusCode::BAD_REQUEST,
            format!("failed to store the uploaded image: {error}"),
        ),
        Err(join_error) => {
            tracing::error!(%join_error, "asset write task failed");
            json_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "internal server error while storing the upload",
            )
        }
    }
}

/// `GET /api/asset/{*name}` — image bytes from `<data-dir>/assets/`.
pub async fn asset(State(state): State<AppState>, Path(name): Path<String>) -> Response {
    let path = match state.store.asset_path(&name) {
        Ok(path) => path,
        Err(error) => {
            return json_error(
                StatusCode::BAD_REQUEST,
                format!("invalid asset name: {error}"),
            )
        }
    };

    let bytes = match tokio::fs::read(&path).await {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return json_error(StatusCode::NOT_FOUND, format!("asset not found: {name}"));
        }
        Err(error) => {
            tracing::error!(%error, asset = %name, "failed to read asset");
            return json_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "failed to read the asset",
            );
        }
    };

    let content_type = content_type_for(&name);
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, content_type),
            (header::CACHE_CONTROL, "public, max-age=31536000, immutable"),
        ],
        bytes,
    )
        .into_response()
}

/// Resolve the requested extension, falling back to the `Content-Type` header.
fn resolve_extension(
    query_ext: Option<&str>,
    content_type: Option<&str>,
) -> Result<String, String> {
    if let Some(raw) = query_ext.map(str::trim).filter(|raw| !raw.is_empty()) {
        return validate_extension(raw);
    }
    if let Some(content_type) = content_type {
        let mime = content_type
            .split(';')
            .next()
            .unwrap_or(content_type)
            .trim()
            .to_ascii_lowercase();
        if let Some(extension) = extension_for_mime(&mime) {
            return Ok(extension.to_string());
        }
    }
    Err("missing `ext` query parameter and no supported Content-Type header".to_string())
}

fn validate_extension(raw: &str) -> Result<String, String> {
    let extension = raw.trim().trim_start_matches('.').to_ascii_lowercase();
    if extension.is_empty()
        || extension.len() > 5
        || !extension.chars().all(|c| c.is_ascii_alphanumeric())
    {
        return Err(format!("invalid image extension: {raw}"));
    }
    if !ALLOWED_EXTENSIONS.contains(&extension.as_str()) {
        return Err(format!("unsupported image extension: {raw}"));
    }
    Ok(extension)
}

fn extension_for_mime(mime: &str) -> Option<&'static str> {
    match mime {
        "image/png" => Some("png"),
        "image/jpeg" | "image/jpg" => Some("jpg"),
        "image/gif" => Some("gif"),
        "image/webp" => Some("webp"),
        "image/svg+xml" => Some("svg"),
        "image/bmp" | "image/x-ms-bmp" => Some("bmp"),
        "image/tiff" => Some("tiff"),
        "image/x-icon" | "image/vnd.microsoft.icon" => Some("ico"),
        "image/avif" => Some("avif"),
        _ => None,
    }
}

fn content_type_for(name: &str) -> &'static str {
    let extension = name
        .rsplit_once('.')
        .map(|(_, extension)| extension.to_ascii_lowercase());
    match extension.as_deref() {
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("gif") => "image/gif",
        Some("webp") => "image/webp",
        Some("svg") => "image/svg+xml",
        Some("bmp") => "image/bmp",
        Some("tiff") | Some("tif") => "image/tiff",
        Some("ico") => "image/x-icon",
        Some("avif") => "image/avif",
        _ => "application/octet-stream",
    }
}
