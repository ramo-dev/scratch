//! Serving the built frontend (`dist/`) with single-page-app fallback.
//!
//! Unknown non-API paths return `index.html` so client-side routing works.
//! `/api/*` never reaches this module: the nested API router handles (and 404s)
//! every API path itself. When `dist/index.html` is missing the server keeps
//! running and returns a plain-text page explaining how to build the frontend.

use std::path::Path;

use axum::body::Body;
use axum::http::{header, Request, StatusCode};
use axum::middleware::Next;
use axum::response::Response;
use axum::Router;
use tower_http::services::{ServeDir, ServeFile};

use crate::AppState;

/// Hashed Vite assets are immutable; the SPA shell must be revalidated so a
/// deploy is picked up on the next refresh instead of serving a stale bundle.
async fn cache_headers(request: Request<Body>, next: Next) -> Response<Body> {
    let is_asset = request.uri().path().starts_with("/assets/");
    let mut response = next.run(request).await;
    let value = if is_asset {
        "public, max-age=31536000, immutable"
    } else {
        "no-cache"
    };
    if let Ok(header_value) = header::HeaderValue::from_str(value) {
        response
            .headers_mut()
            .insert(header::CACHE_CONTROL, header_value);
    }
    response
}

/// Router fragment that serves the static bundle.
pub fn router(dist_dir: &Path) -> Router<AppState> {
    let index = dist_dir.join("index.html");
    if index.is_file() {
        // `fallback` (not `not_found_service`) keeps the SPA shell at HTTP 200.
        let service = ServeDir::new(dist_dir).fallback(ServeFile::new(index));
        Router::new()
            .fallback_service(service)
            .layer(axum::middleware::from_fn(cache_headers))
    } else {
        let message = format!(
            "Scratch server is running, but the frontend bundle was not found at {}.\n\n\
             Build it with `npm run build` and restart the server, or pass --dist-dir <dir>.\n\
             The HTTP API under /api is available regardless.\n",
            dist_dir.display()
        );
        let handler = move || {
            let message = message.clone();
            async move {
                (
                    StatusCode::SERVICE_UNAVAILABLE,
                    [(header::CONTENT_TYPE, "text/plain; charset=utf-8")],
                    message,
                )
            }
        };
        Router::new().fallback(handler)
    }
}
