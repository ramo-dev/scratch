import {
  Node,
  createAtomBlockMarkdownSpec,
  mergeAttributes,
  parseAttributes as parsePandocAttributes,
} from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { IframeView } from "../IframeView";

export interface IframeAttrs {
  src: string;
  title?: string;
  width?: number;
  height?: number;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    iframe: {
      /** Insert a sandboxed https embed node. */
      setIframe: (attrs: IframeAttrs) => ReturnType;
    };
  }
}

export const DEFAULT_IFRAME_WIDTH = 560;
export const DEFAULT_IFRAME_HEIGHT = 315;

const MIN_IFRAME_WIDTH = 160;
const MAX_IFRAME_WIDTH = 1920;
const MIN_IFRAME_HEIGHT = 90;
const MAX_IFRAME_HEIGHT = 1080;

const YOUTUBE_ID = /^[\w-]{11}$/;

const SANDBOX =
  "allow-scripts allow-same-origin allow-popups allow-presentation allow-forms";

function clampDimension(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed =
    typeof value === "number"
      ? value
      : Number.parseFloat(String(value ?? "").trim());
  if (!Number.isFinite(parsed)) return fallback;
  return Math.round(Math.min(max, Math.max(min, parsed)));
}

/** Embed URLs are restricted to https; this is the last line of defence. */
function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Normalize an embed URL. YouTube watch/short/live/youtu.be and Vimeo page URLs
 * become their canonical embed forms; any other https URL passes through.
 * http, javascript:, data: and malformed input return null.
 */
export function normalizeEmbedUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;

  const host = url.hostname.toLowerCase().replace(/^www\./, "");

  if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com"
  ) {
    if (url.pathname === "/watch") {
      const id = url.searchParams.get("v") ?? "";
      return YOUTUBE_ID.test(id)
        ? `https://www.youtube.com/embed/${id}`
        : null;
    }
    const pathMatch = /^\/(?:shorts|live|embed)\/([\w-]+)\/?$/.exec(
      url.pathname,
    );
    if (pathMatch && YOUTUBE_ID.test(pathMatch[1])) {
      return `https://www.youtube.com/embed/${pathMatch[1]}`;
    }
    // Unknown YouTube page URL (playlist, channel, …) is still a valid https
    // embed target; the sandboxed iframe decides whether it can be shown.
    return url.toString();
  }

  if (host === "youtu.be") {
    const id = url.pathname.replace(/^\/+/, "").replace(/\/+$/, "");
    return YOUTUBE_ID.test(id) ? `https://www.youtube.com/embed/${id}` : null;
  }

  if (host === "youtube-nocookie.com") {
    const embedMatch = /^\/embed\/([\w-]+)\/?$/.exec(url.pathname);
    return embedMatch && YOUTUBE_ID.test(embedMatch[1])
      ? url.toString()
      : null;
  }

  if (host === "vimeo.com") {
    const idMatch = /^\/(\d+)/.exec(url.pathname);
    return idMatch
      ? `https://player.vimeo.com/video/${idMatch[1]}`
      : url.toString();
  }

  if (host === "player.vimeo.com") return url.toString();

  return url.toString();
}

function quoteAttribute(value: string): string {
  const quote = value.includes('"') && !value.includes("'") ? "'" : '"';
  return `${quote}${value}${quote}`;
}

function parseIframeAttributes(
  attrString: string,
): Record<string, unknown> {
  const parsed = parsePandocAttributes(attrString);
  const src =
    typeof parsed.src === "string" ? normalizeEmbedUrl(parsed.src) : null;
  // Dropping src makes `requiredAttributes: ["src"]` reject the token, so a
  // hostile `:::iframe {src="javascript:…"}` stays inert text.
  if (!src) return {};

  const attrs: Record<string, unknown> = {
    src,
    width: clampDimension(
      parsed.width,
      DEFAULT_IFRAME_WIDTH,
      MIN_IFRAME_WIDTH,
      MAX_IFRAME_WIDTH,
    ),
    height: clampDimension(
      parsed.height,
      DEFAULT_IFRAME_HEIGHT,
      MIN_IFRAME_HEIGHT,
      MAX_IFRAME_HEIGHT,
    ),
  };
  if (typeof parsed.title === "string" && parsed.title.trim()) {
    attrs.title = parsed.title.trim();
  }
  return attrs;
}

function serializeIframeAttributes(attrs: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof attrs.src === "string" && attrs.src) {
    parts.push(`src=${quoteAttribute(attrs.src)}`);
  }
  if (attrs.width !== undefined && attrs.width !== null) {
    parts.push(`width=${quoteAttribute(String(attrs.width))}`);
  }
  if (attrs.height !== undefined && attrs.height !== null) {
    parts.push(`height=${quoteAttribute(String(attrs.height))}`);
  }
  if (typeof attrs.title === "string" && attrs.title.trim()) {
    parts.push(`title=${quoteAttribute(attrs.title.trim())}`);
  }
  return parts.join(" ");
}

export const Iframe = Node.create({
  name: "iframe",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      src: {
        default: "",
        parseHTML: (element: HTMLElement) =>
          normalizeEmbedUrl(element.getAttribute("src") ?? ""),
      },
      title: {
        default: "",
        parseHTML: (element: HTMLElement) =>
          element.getAttribute("title") ?? "",
      },
      width: {
        default: DEFAULT_IFRAME_WIDTH,
        parseHTML: (element: HTMLElement) =>
          clampDimension(
            element.getAttribute("width"),
            DEFAULT_IFRAME_WIDTH,
            MIN_IFRAME_WIDTH,
            MAX_IFRAME_WIDTH,
          ),
      },
      height: {
        default: DEFAULT_IFRAME_HEIGHT,
        parseHTML: (element: HTMLElement) =>
          clampDimension(
            element.getAttribute("height"),
            DEFAULT_IFRAME_HEIGHT,
            MIN_IFRAME_HEIGHT,
            MAX_IFRAME_HEIGHT,
          ),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "iframe[src]",
        getAttrs: (element: HTMLElement) => {
          const src = normalizeEmbedUrl(element.getAttribute("src") ?? "");
          return src ? { src } : false;
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const src = isHttpsUrl(HTMLAttributes.src) ? HTMLAttributes.src : null;
    const width = clampDimension(
      HTMLAttributes.width,
      DEFAULT_IFRAME_WIDTH,
      MIN_IFRAME_WIDTH,
      MAX_IFRAME_WIDTH,
    );
    const height = clampDimension(
      HTMLAttributes.height,
      DEFAULT_IFRAME_HEIGHT,
      MIN_IFRAME_HEIGHT,
      MAX_IFRAME_HEIGHT,
    );
    const title =
      typeof HTMLAttributes.title === "string" ? HTMLAttributes.title : "";
    return [
      "iframe",
      mergeAttributes({
        ...(src ? { src } : {}),
        ...(title ? { title } : {}),
        width: String(width),
        height: String(height),
        sandbox: SANDBOX,
        // YouTube's embedded player requires a Referer header (Error 153 otherwise).
        referrerpolicy: "strict-origin-when-cross-origin",
        loading: "lazy",
        allowfullscreen: "true",
        frameborder: "0",
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(IframeView);
  },

  addCommands() {
    return {
      setIframe:
        (attrs) =>
        ({ commands }) => {
          const src = normalizeEmbedUrl(attrs.src);
          if (!src) return false;
          return commands.insertContent({
            type: this.name,
            attrs: {
              src,
              title: attrs.title?.trim() ?? "",
              width: clampDimension(
                attrs.width,
                DEFAULT_IFRAME_WIDTH,
                MIN_IFRAME_WIDTH,
                MAX_IFRAME_WIDTH,
              ),
              height: clampDimension(
                attrs.height,
                DEFAULT_IFRAME_HEIGHT,
                MIN_IFRAME_HEIGHT,
                MAX_IFRAME_HEIGHT,
              ),
            },
          });
        },
    };
  },

  ...createAtomBlockMarkdownSpec({
    nodeName: "iframe",
    requiredAttributes: ["src"],
    allowedAttributes: ["src", "width", "height", "title"],
    parseAttributes: parseIframeAttributes,
    serializeAttributes: serializeIframeAttributes,
  }),
});
