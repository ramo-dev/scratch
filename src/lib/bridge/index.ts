/**
 * Transport bridge.
 *
 * The ONLY module in `src/` allowed to import `@tauri-apps/*`.
 * Everything else talks to this module so the same React app runs inside the
 * Tauri desktop shell (IPC) and in a normal browser (HTTP to scratch-server).
 */

import {
  invoke as tauriInvoke,
  convertFileSrc as tauriConvertFileSrc,
} from "@tauri-apps/api/core";
import { listen as tauriListen } from "@tauri-apps/api/event";
import { open as tauriOpen, save as tauriSave } from "@tauri-apps/plugin-dialog";
import { openUrl as tauriOpenUrl } from "@tauri-apps/plugin-opener";
import { join as tauriJoin } from "@tauri-apps/api/path";
import {
  Menu,
  MenuItem,
  PredefinedMenuItem,
} from "@tauri-apps/api/menu";
import { getVersion as tauriGetVersion } from "@tauri-apps/api/app";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { writeText as tauriWriteText } from "@tauri-apps/plugin-clipboard-manager";
import {
  check as tauriCheckForUpdate,
  type Update as TauriUpdate,
} from "@tauri-apps/plugin-updater";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
    __APP_VERSION__?: string;
  }
}

export const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const isWeb = !isTauri;

// ---------------------------------------------------------------------------
// API token (web only). Stored so a token-protected server is usable.
// ---------------------------------------------------------------------------

const TOKEN_STORAGE_KEY = "scratch.apiToken";

export function getApiToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setApiToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    /* storage unavailable — token stays unset */
  }
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  const token = getApiToken();
  if (token) headers["authorization"] = `Bearer ${token}`;
  return headers;
}

// ---------------------------------------------------------------------------
// invoke
// ---------------------------------------------------------------------------

export async function invoke<T>(
  cmd: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  if (isTauri) return tauriInvoke<T>(cmd, args);

  let response: Response;
  try {
    response = await fetch("/api/invoke", {
      method: "POST",
      headers: authHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ cmd, args }),
    });
  } catch (error) {
    throw new Error(
      `Cannot reach the Scratch server (${error instanceof Error ? error.message : "network error"})`,
    );
  }

  const payload = (await response.json().catch(() => null)) as
    | { ok: true; data: T }
    | { ok: false; error: string }
    | null;

  if (!response.ok || !payload || payload.ok !== true) {
    const message =
      payload && "error" in payload && payload.error
        ? payload.error
        : `${cmd} failed (HTTP ${response.status})`;
    throw new Error(message);
  }

  return payload.data;
}

// ---------------------------------------------------------------------------
// events
// ---------------------------------------------------------------------------

type EventHandler<T> = (event: { payload: T }) => void;

const webHandlers = new Map<string, Set<EventHandler<unknown>>>();
let eventSource: EventSource | null = null;

function ensureEventSource(): void {
  if (eventSource || typeof window === "undefined") return;

  const token = getApiToken();
  const url = token
    ? `/api/events?token=${encodeURIComponent(token)}`
    : "/api/events";
  eventSource = new EventSource(url);

  eventSource.onmessage = (message) => {
    try {
      const envelope = JSON.parse(message.data) as {
        event: string;
        payload: unknown;
      };
      const handlers = webHandlers.get(envelope.event);
      if (!handlers) return;
      for (const handler of handlers) handler({ payload: envelope.payload });
    } catch {
      /* ignore malformed frames */
    }
  };

  eventSource.onerror = () => {
    // Browser reconnects automatically; closing lets the next listen() retry.
    eventSource?.close();
    eventSource = null;
  };
}

export async function listen<T>(
  event: string,
  handler: EventHandler<T>,
): Promise<() => void> {
  if (isTauri) return tauriListen<T>(event, handler);

  let handlers = webHandlers.get(event);
  if (!handlers) {
    handlers = new Set();
    webHandlers.set(event, handlers);
  }
  handlers.add(handler as EventHandler<unknown>);
  ensureEventSource();

  return () => {
    handlers?.delete(handler as EventHandler<unknown>);
    if (handlers && handlers.size === 0) webHandlers.delete(event);
  };
}

// ---------------------------------------------------------------------------
// dialogs
// ---------------------------------------------------------------------------

export interface OpenDialogOptions {
  directory?: boolean;
  multiple?: boolean;
  title?: string;
  filters?: { name: string; extensions: string[] }[];
}

export async function openDialog(
  options: OpenDialogOptions = {},
): Promise<string | string[] | null> {
  if (!isTauri) {
    throw new Error("Native file dialogs are not available in the browser");
  }
  const result = await tauriOpen(options as never);
  if (result === null) return null;
  return result as string | string[];
}

export interface SaveDialogOptions {
  defaultPath?: string;
  filters?: { name: string; extensions: string[] }[];
}

export async function saveDialog(
  options: SaveDialogOptions = {},
): Promise<string | null> {
  if (!isTauri) return null;
  const result = await tauriSave(options as never);
  return (result as string | null) ?? null;
}

// ---------------------------------------------------------------------------
// misc desktop/browser shims
// ---------------------------------------------------------------------------

export async function openUrl(url: string): Promise<void> {
  if (isTauri) return tauriOpenUrl(url);
  window.open(url, "_blank", "noopener,noreferrer");
}

export async function joinPath(...parts: string[]): Promise<string> {
  if (isTauri) return tauriJoin(...parts);
  return parts
    .map((part, index) => (index === 0 ? part : part.replace(/^\/+/, "")))
    .filter((part) => part.length > 0)
    .join("/");
}

export function assetUrl(path: string): string {
  if (isTauri) return tauriConvertFileSrc(path);
  if (!path) return "";
  if (/^(https?:|data:|blob:)/i.test(path)) return path;

  const normalized = path.replace(/^\/+/, "").replace(/^\.\//, "");
  const assetsIndex = normalized.indexOf("assets/");
  const name =
    assetsIndex >= 0
      ? normalized.slice(assetsIndex + "assets/".length)
      : normalized;
  const encoded = name.split("/").map(encodeURIComponent).join("/");
  return `/api/asset/${encoded}`;
}

/**
 * Resolve a note-relative asset path (`assets/x.png`) to a displayable URL.
 * Tauri needs an absolute file path for the asset protocol; the browser needs
 * a server URL. Callers never have to know which transport is active.
 */
export async function notesAssetUrl(relativePath: string): Promise<string> {
  if (!isTauri) return assetUrl(relativePath);
  const notesFolder = await tauriInvoke<string | null>("get_notes_folder");
  if (!notesFolder) return assetUrl(relativePath);
  return assetUrl(await tauriJoin(notesFolder, relativePath));
}

// ---------------------------------------------------------------------------
// native context menus
// ---------------------------------------------------------------------------

export type ContextMenuItem =
  | { text: string; action: () => void }
  | { separator: true };

/**
 * Show a native context menu in Tauri. In the browser this is a no-op: the
 * browser's own context menu is used instead.
 */
export async function showContextMenu(items: ContextMenuItem[]): Promise<void> {
  if (!isTauri) return;
  const nativeItems = await Promise.all(
    items.map((item) =>
      "separator" in item
        ? PredefinedMenuItem.new({ item: "Separator" })
        : MenuItem.new({ text: item.text, action: item.action }),
    ),
  );
  const menu = await Menu.new({ items: nativeItems });
  await menu.popup();
}

export async function getAppVersion(): Promise<string> {
  if (isTauri) return tauriGetVersion();
  return window.__APP_VERSION__ ?? "web";
}

export async function closeCurrentWindow(): Promise<void> {
  if (isTauri) {
    await getCurrentWindow().close();
    return;
  }
  window.close();
}

export async function writeClipboardText(text: string): Promise<void> {
  if (isTauri) {
    await tauriWriteText(text);
    return;
  }
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

/**
 * Upload a browser `File` to the server asset store.
 * Only available in web mode; returns a path like `assets/<name>.<ext>`.
 */
export async function uploadFile(file: File): Promise<string> {
  if (isTauri) {
    throw new Error("uploadFile is only available in the browser");
  }
  const extension = (file.name.split(".").pop() || "bin").toLowerCase();
  const response = await fetch(`/api/upload?ext=${encodeURIComponent(extension)}`, {
    method: "POST",
    headers: authHeaders({ "content-type": file.type || "application/octet-stream" }),
    body: file,
  });
  const payload = (await response.json().catch(() => null)) as
    | { ok: true; data: { path: string } }
    | { ok: false; error: string }
    | null;
  if (!response.ok || !payload || payload.ok !== true) {
    throw new Error(
      payload && "error" in payload && payload.error
        ? payload.error
        : `Upload failed (HTTP ${response.status})`,
    );
  }
  return payload.data.path;
}

// ---------------------------------------------------------------------------
// updater
// ---------------------------------------------------------------------------

export interface UpdateInfo {
  version: string;
  body?: string;
  downloadAndInstall: () => Promise<void>;
}

export async function checkForUpdate(): Promise<UpdateInfo | null> {
  if (!isTauri) return null;
  const update: TauriUpdate | null = await tauriCheckForUpdate();
  if (!update) return null;
  return {
    version: update.version,
    body: update.body,
    downloadAndInstall: () => update.downloadAndInstall(),
  };
}
