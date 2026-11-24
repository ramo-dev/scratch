//! Server-sent events: a broadcast bus shared by the API and the
//! `/api/events` stream.
//!
//! Frames are unnamed (browser `EventSource.onmessage`) and carry one JSON
//! envelope: `{"event": "<name>", "payload": <json>}`. A keep-alive comment is
//! emitted every 15s to keep proxies and browsers from dropping idle streams.

use std::convert::Infallible;
use std::pin::Pin;
use std::task::{Context, Poll};
use std::time::Duration;

use axum::extract::State;
use axum::response::sse::{Event, KeepAlive, Sse};
use futures_core::Stream;
use serde_json::{json, Value};
use tokio::sync::{broadcast, mpsc};

use crate::AppState;

/// Keep-alive interval for idle SSE connections.
const KEEPALIVE_INTERVAL: Duration = Duration::from_secs(15);
/// Per-connection frame buffer; a widening lag drops the slowest frames.
const CLIENT_BUFFER: usize = 64;

/// One event delivered to browser clients.
#[derive(Clone, Debug)]
pub struct Envelope {
    pub event: String,
    pub payload: Value,
}

/// Fan-out handle. Cloning is cheap; every clone publishes to the same bus.
#[derive(Clone)]
pub struct EventBus {
    tx: broadcast::Sender<Envelope>,
}

impl EventBus {
    pub fn new(capacity: usize) -> Self {
        let (tx, _rx) = broadcast::channel(capacity.max(1));
        Self { tx }
    }

    fn subscribe(&self) -> broadcast::Receiver<Envelope> {
        self.tx.subscribe()
    }

    /// Publish an event to every connected client. No subscribers is fine.
    pub fn emit(&self, event: impl Into<String>, payload: Value) {
        let _ = self.tx.send(Envelope {
            event: event.into(),
            payload,
        });
    }

    /// Publish a `file-change` event shaped like the desktop watcher's payload.
    pub fn emit_file_change(&self, kind: &str, changed_ids: Vec<String>) {
        self.emit(
            "file-change",
            json!({ "kind": kind, "path": "", "changed_ids": changed_ids }),
        );
    }
}

/// `GET /api/events` — SSE stream of bus events.
pub async fn events(
    State(state): State<AppState>,
) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    // Bridge the broadcast bus to a per-connection mpsc channel. The extra task
    // keeps `poll_recv` (which `broadcast::Receiver` does not expose) out of the
    // stream implementation.
    let (tx, rx) = mpsc::channel::<Event>(CLIENT_BUFFER);
    let mut bus = state.events.subscribe();

    tokio::spawn(async move {
        loop {
            match bus.recv().await {
                Ok(envelope) => {
                    let data = json!({
                        "event": envelope.event,
                        "payload": envelope.payload,
                    })
                    .to_string();
                    if tx.send(Event::default().data(data)).await.is_err() {
                        // Client disconnected.
                        break;
                    }
                }
                Err(broadcast::error::RecvError::Lagged(skipped)) => {
                    tracing::debug!(skipped, "SSE subscriber lagged; skipping frames");
                }
                Err(broadcast::error::RecvError::Closed) => break,
            }
        }
    });

    Sse::new(ClientStream { rx }).keep_alive(
        KeepAlive::new()
            .interval(KEEPALIVE_INTERVAL)
            .text("keep-alive"),
    )
}

/// Stream adapter over the per-connection channel.
struct ClientStream {
    rx: mpsc::Receiver<Event>,
}

impl Stream for ClientStream {
    type Item = Result<Event, Infallible>;

    fn poll_next(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Option<Self::Item>> {
        let this = self.get_mut();
        this.rx.poll_recv(cx).map(|item| item.map(Ok))
    }
}
