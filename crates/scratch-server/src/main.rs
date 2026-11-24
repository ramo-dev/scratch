//! Scratch web server: serves the built frontend and exposes the JSON/SSE API
//! that the browser transport (`src/lib/bridge`) talks to.
//!
//! The process replaces `vite preview` on `:8788`: one axum application provides
//! `POST /api/invoke` (a 1:1 mirror of Tauri's `invoke`), assets, server-sent
//! events and the static `dist/` bundle with SPA fallback.

mod api;
mod assets;
mod auth;
mod events;
mod static_files;

use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use anyhow::Context;
use axum::extract::DefaultBodyLimit;
use axum::middleware;
use axum::routing::{any, get, post};
use axum::Router;
use clap::Parser;
use tracing_subscriber::EnvFilter;

/// Extra room on top of the upload cap so the upload handler can reject
/// oversized bodies itself with a JSON error instead of the layer's plain text.
const BODY_LIMIT_SLACK: usize = 1024 * 1024;

/// Shared state handed to every handler.
#[derive(Clone)]
pub struct AppState {
    /// SQLite store and asset directory.
    pub store: Arc<scratch_core::Store>,
    /// Fan-out channel for `/api/events`.
    pub events: events::EventBus,
    /// Bearer token required for the protected API routes, when configured.
    pub token: Option<Arc<str>>,
}

#[derive(Debug, Parser)]
#[command(
    name = "scratch-server",
    version,
    about = "HTTP backend and static host for the Scratch web app"
)]
struct Args {
    /// Address to bind.
    #[arg(long, env = "SCRATCH_HOST", default_value = "127.0.0.1")]
    host: String,

    /// TCP port to listen on.
    #[arg(long, env = "SCRATCH_PORT", default_value_t = 8788)]
    port: u16,

    /// Directory holding the SQLite database and uploaded assets.
    #[arg(long, env = "SCRATCH_DATA_DIR", default_value = "data")]
    data_dir: PathBuf,

    /// Directory containing the built frontend (`npm run build`).
    #[arg(long, env = "SCRATCH_DIST_DIR", default_value = "dist")]
    dist_dir: PathBuf,

    /// Optional bearer token required for `/api/invoke`, `/api/upload` and
    /// `/api/events` (`Authorization: Bearer <token>` or `?token=`).
    #[arg(long, env = "SCRATCH_TOKEN")]
    token: Option<String>,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    init_tracing();
    let args = Args::parse();

    let store = scratch_core::Store::open(&args.data_dir).with_context(|| {
        format!(
            "failed to open the data directory {}",
            args.data_dir.display()
        )
    })?;
    let auth_enabled = args.token.is_some();
    let state = AppState {
        store: Arc::new(store),
        events: events::EventBus::new(256),
        token: args.token.as_deref().map(Arc::from),
    };

    let app = router(state, &args.dist_dir);

    let bind_address = format!("{}:{}", args.host, args.port);
    let listener = tokio::net::TcpListener::bind(bind_address.as_str())
        .await
        .with_context(|| format!("failed to bind {bind_address}"))?;
    let local_address = listener
        .local_addr()
        .unwrap_or_else(|_| SocketAddr::from(([127, 0, 0, 1], args.port)));

    tracing::info!(
        %local_address,
        data_dir = %args.data_dir.display(),
        dist_dir = %args.dist_dir.display(),
        auth = auth_enabled,
        "scratch-server listening"
    );

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .context("server error")?;

    tracing::info!("scratch-server stopped");
    Ok(())
}

/// Build the application router.
///
/// Route layout:
/// - `/api/invoke`, `/api/upload`, `/api/events` are protected by optional auth.
/// - `/api/health` and `/api/asset/*` stay public (images cannot carry headers).
/// - Every other `/api/*` path returns JSON 404 and never the SPA shell.
/// - Everything else is served from `dist_dir` with `index.html` fallback.
fn router(state: AppState, dist_dir: &Path) -> Router {
    let protected = Router::new()
        .route("/invoke", post(api::invoke))
        .route("/upload", post(assets::upload))
        .route("/events", get(events::events))
        .layer(middleware::from_fn_with_state(
            state.clone(),
            auth::require_auth,
        ));

    let public = Router::new()
        .route("/health", get(api::health))
        .route("/asset/{*name}", get(assets::asset));

    let api = protected
        .merge(public)
        .fallback(api::not_found)
        .method_not_allowed_fallback(api::method_not_allowed);

    Router::new()
        .nest("/api", api)
        // `nest` leaves the bare trailing-slash path `/api/` unmatched, so map it
        // explicitly: API paths must never fall through to the SPA shell.
        .route("/api/", any(api::not_found))
        .merge(static_files::router(dist_dir))
        .layer(DefaultBodyLimit::max(
            assets::MAX_UPLOAD_BYTES + BODY_LIMIT_SLACK,
        ))
        .layer(tower_http::trace::TraceLayer::new_for_http())
        .with_state(state)
}

fn init_tracing() {
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("scratch_server=info,tower_http=info"));
    tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(false)
        .init();
}

/// Resolve on Ctrl-C or SIGTERM so `pm2 stop`/`systemctl stop` exit cleanly.
async fn shutdown_signal() {
    let ctrl_c = async {
        if let Err(error) = tokio::signal::ctrl_c().await {
            tracing::error!(%error, "failed to install Ctrl-C handler");
            std::future::pending::<()>().await;
        }
    };

    #[cfg(unix)]
    let terminate = async {
        match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            Ok(mut signal) => {
                signal.recv().await;
            }
            Err(error) => {
                tracing::error!(%error, "failed to install SIGTERM handler");
                std::future::pending::<()>().await;
            }
        }
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
    tracing::info!("shutdown signal received");
}
