import {
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
  useState,
  type ChangeEvent,
} from "react";
import {
  useEditor,
  EditorContent,
  ReactRenderer,
  ReactNodeViewRenderer,
  type Editor as TiptapEditor,
} from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import { AlignedParagraph } from "./AlignedParagraph";
import Placeholder from "@tiptap/extension-placeholder";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import Underline from "@tiptap/extension-underline";
import { Color, TextStyle } from "@tiptap/extension-text-style";
import { FontSize } from "@tiptap/extension-text-style/font-size";
import Superscript from "@tiptap/extension-superscript";
import Subscript from "@tiptap/extension-subscript";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import { TableKit } from "@tiptap/extension-table";
import { Markdown } from "@tiptap/markdown";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import { lowlight } from "./lowlight";
import { CodeBlockView } from "./CodeBlockView";
import { TaskItemView } from "./TaskItemView";
import { Iframe, normalizeEmbedUrl } from "./extensions/Iframe";
import { Callout, type CalloutType } from "./extensions/Callout";
import { Comment } from "./extensions/Comment";
import { ColoredHighlight } from "./extensions/Highlight";
import { HeadingAnchor, flashHeading } from "./extensions/HeadingAnchor";
import { IframeDialog } from "./IframeDialog";
import { EditorLayoutDialog } from "../settings/EditorLayoutDialog";
import { CanvasRef } from "./extensions/Canvas";
import { CanvasPicker } from "../canvas/CanvasPicker";
import { CommentPopover, type CommentAnchor } from "./CommentPopover";
import { HighlightPopover } from "./HighlightPopover";
import {
  DEFAULT_MARK_COLOR,
  normalizeMarkColor,
  normalizeOptionalMarkColor,
} from "../../lib/markColors";
import { isMermaidDiagram } from "../../lib/mermaid";
import { makeExcalidrawJson, makeFlowJson } from "../../lib/drawings";
import {
  BUBBLE_ITEMS,
  applyFormatBarLayout,
  rememberLastColor,
  sectionOrder,
  setToolHidden,
  useEditorLayout,
} from "../../lib/editorLayout";
import { useToolListDnd } from "../../lib/toolListDnd";
import {
  Extension,
  InputRule,
  getMarkRange,
  type JSONContent,
  type MarkdownToken,
} from "@tiptap/core";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import {
  NodeSelection,
  Plugin,
  PluginKey,
  TextSelection,
} from "@tiptap/pm/state";
import tippy, { type Instance as TippyInstance } from "tippy.js";
import {
  invoke,
  openDialog,
  openUrl,
  notesAssetUrl,
  uploadFile,
  writeClipboardText,
  showContextMenu,
  type ContextMenuItem,
} from "../../lib/bridge";
import { capabilities } from "../../lib/capabilities";
import { toast } from "sonner";
import { mod, alt, shift, isMac, isWindows } from "../../lib/platform";

// Prepend https:// if no protocol is present
function normalizeUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return trimmed;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

// Validate URL scheme for safe opening
function isAllowedUrlScheme(url: string): boolean {
  try {
    const parsed = new URL(url);
    return ["http:", "https:", "mailto:"].includes(parsed.protocol);
  } catch {
    return false;
  }
}
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useOptionalNotes } from "../../context/NotesContext";
import { useTheme } from "../../context/ThemeContext";
import { Frontmatter } from "./Frontmatter";
import { BlockMathEditor } from "./BlockMathEditor";
import { LinkEditor } from "./LinkEditor";
import { SearchToolbar } from "./SearchToolbar";
import { SlashCommand } from "./SlashCommand";
import { Wikilink, type WikilinkStorage } from "./Wikilink";
import { WikilinkSuggestion } from "./WikilinkSuggestion";
import { NoteMentionSuggestion } from "./NoteMentionSuggestion";
import { EditorWidthHandles } from "./EditorWidthHandle";
import { ScratchBlockMath, normalizeBlockMath } from "./MathExtensions";
import { cn } from "../../lib/utils";
import { plainTextFromMarkdown } from "../../lib/plainText";
import { Button, Checkbox, IconButton, ToolbarButton, Tooltip } from "../ui";
import * as notesService from "../../services/notes";
import { downloadPdf, downloadMarkdown } from "../../services/pdf";
import type { Settings } from "../../types/note";
import {
  BoldIcon,
  ItalicIcon,
  UnderlineIcon,
  StrikethroughIcon,
  HighlightIcon,
  FontIncreaseIcon,
  FontDecreaseIcon,
  TextColorIcon,
  SuperscriptIcon,
  SubscriptIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  Heading4Icon,
  ListIcon,
  ListOrderedIcon,
  CheckSquareIcon,
  QuoteIcon,
  CalloutIcon,
  CommentIcon,
  CodeIcon,
  InlineCodeIcon,
  BlockMathIcon,
  SeparatorIcon,
  LinkIcon,
  BracketsIcon,
  ImageIcon,
  EmbedIcon,
  TableIcon,
  SpinnerIcon,
  CircleCheckIcon,
  CopyIcon,
  DownloadIcon,
  ShareIcon,
  PanelLeftIcon,
  RefreshCwIcon,
  PinIcon,
  SearchIcon,
  MarkdownIcon,
  MarkdownOffIcon,
  FolderPlusIcon,
  XIcon,
  SettingsIcon,
  ChevronDownIcon,
  AlignLeftIcon,
  AlignCenterIcon,
  AlignRightIcon,
  AlignJustifyIcon,
  PencilIcon,
  WorkflowIcon,
} from "../icons";
import "./editor-extras.css";

function formatDateTime(timestamp: number): string {
  const date = new Date(timestamp * 1000);
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function focusAndSelectTitle(editor: TiptapEditor): boolean {
  let titleFrom = -1;
  let titleTo = -1;

  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== "heading" || node.attrs.level !== 1) {
      return true;
    }
    titleFrom = pos + 1;
    titleTo = pos + node.nodeSize - 1;
    return false;
  });

  if (titleFrom < 0 || titleTo < 0) return false;

  editor
    .chain()
    .focus()
    .setTextSelection(
      titleFrom === titleTo ? titleFrom : { from: titleFrom, to: titleTo },
    )
    .run();

  return true;
}

// Standard number-field shortcuts for KaTeX (shared between inline and block math)
const katexMacros: Record<string, string> = {
  "\\R": "\\mathbb{R}",
  "\\N": "\\mathbb{N}",
  "\\Z": "\\mathbb{Z}",
  "\\Q": "\\mathbb{Q}",
  "\\C": "\\mathbb{C}",
};

// Search highlight extension - adds yellow backgrounds to search matches
const searchHighlightPluginKey = new PluginKey("searchHighlight");

interface HighlightPopoverState {
  anchor: CommentAnchor;
  from: number;
  to: number;
  color: string | null;
}

interface CommentPopoverState {
  mode: "compose" | "view";
  anchor: CommentAnchor;
  body: string;
  color: string;
  quote?: string;
  from: number;
  to: number;
  id: string | null;
}


// A "word" character for comment range expansion (Unicode letters, digits,
// underscores and inner apostrophes/hyphens, so "well-known" stays whole).
const WORD_CHAR = /[\p{L}\p{N}_'\u2019-]/u;

/**
 * Google-Docs style: a comment always covers whole words. An empty cursor
 * expands to the word under it; a selection expands its edges to word
 * boundaries (within the same text block).
 */
function expandRangeToWords(
  editor: TiptapEditor,
  from: number,
  to: number,
): { from: number; to: number } | null {
  const { doc } = editor.state;
  const $from = doc.resolve(from);
  const $to = doc.resolve(to);
  if (!$from.parent.isTextblock || $from.parent !== $to.parent) {
    return from === to ? null : { from, to };
  }
  const text = $from.parent.textContent;
  const blockStart = $from.start();
  let start = from - blockStart;
  let end = to - blockStart;

  while (start > 0 && WORD_CHAR.test(text[start - 1])) start -= 1;
  while (end < text.length && WORD_CHAR.test(text[end])) end += 1;

  if (end <= start) return null;
  return { from: blockStart + start, to: blockStart + end };
}

interface SearchHighlightOptions {
  matches: Array<{ from: number; to: number }>;
  currentIndex: number;
}

const SearchHighlight = Extension.create<SearchHighlightOptions>({
  name: "searchHighlight",

  addOptions() {
    return {
      matches: [],
      currentIndex: 0,
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: searchHighlightPluginKey,
        state: {
          init: () => DecorationSet.empty,
          apply: (tr, oldSet) => {
            // Map decorations through document changes
            const set = oldSet.map(tr.mapping, tr.doc);

            // Check if we need to update decorations (from transaction meta)
            const meta = tr.getMeta(searchHighlightPluginKey);
            if (meta !== undefined) {
              return meta.decorationSet;
            }

            return set;
          },
        },
        props: {
          decorations: (state) => {
            return searchHighlightPluginKey.getState(state);
          },
        },
      }),
    ];
  },
});

// GridPicker component for table insertion
interface GridPickerProps {
  onSelect: (rows: number, cols: number) => void;
}

const TABLE_MIN_SIZE = 1;
const TABLE_MAX_SIZE = 20;

function clampTableSize(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(TABLE_MAX_SIZE, Math.max(TABLE_MIN_SIZE, Math.round(value)));
}

function GridPicker({ onSelect }: GridPickerProps) {
  const [hovered, setHovered] = useState({ row: 3, col: 3 });
  const [rows, setRows] = useState("3");
  const [cols, setCols] = useState("3");
  // Once the user edits a field, hover previews no longer overwrite it.
  const [customEdited, setCustomEdited] = useState(false);

  const previewRows = customEdited
    ? clampTableSize(Number(rows))
    : hovered.row;
  const previewCols = customEdited
    ? clampTableSize(Number(cols))
    : hovered.col;

  const insert = (tableRows: number, tableCols: number) => {
    onSelect(clampTableSize(tableRows), clampTableSize(tableCols));
  };

  const handleFieldChange = (
    setter: (value: string) => void,
    raw: string,
  ) => {
    setCustomEdited(true);
    setter(raw);
  };

  const handleFieldBlur = (raw: string, setter: (value: string) => void) => {
    setter(String(clampTableSize(Number(raw))));
  };

  const handleFieldKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    // Keep typing (and Enter) out of the dropdown menu's keyboard handling.
    event.stopPropagation();
    if (event.key === "Enter") {
      event.preventDefault();
      insert(Number(rows), Number(cols));
    }
  };

  return (
    <>
      <div className="grid grid-cols-5 gap-1">
        {Array.from({ length: 25 }).map((_, i) => {
          const row = Math.floor(i / 5) + 1;
          const col = (i % 5) + 1;
          const isHighlighted = row <= previewRows && col <= previewCols;

          return (
            <div
              key={i}
              className={cn(
                "w-5.5 h-5.5 border rounded cursor-pointer transition-colors",
                isHighlighted
                  ? "bg-accent/20 border-accent/50"
                  : "border-border hover:border-accent/50",
              )}
              onMouseEnter={() => {
                setHovered({ row, col });
                if (!customEdited) {
                  setRows(String(row));
                  setCols(String(col));
                }
              }}
              onClick={() => insert(row, col)}
            />
          );
        })}
      </div>

      <div
        className="mt-2 flex items-end gap-1.5"
        onKeyDown={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <label className="flex flex-col gap-0.5">
          <span className="text-[10px] leading-none text-text-muted">Rows</span>
          <input
            aria-label="Table rows"
            type="number"
            min={TABLE_MIN_SIZE}
            max={TABLE_MAX_SIZE}
            value={rows}
            onChange={(event) => handleFieldChange(setRows, event.target.value)}
            onBlur={() => handleFieldBlur(rows, setRows)}
            onKeyDown={handleFieldKeyDown}
            className="h-6 w-11 rounded border border-border bg-bg-secondary px-1.5 text-xs text-text outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
        </label>
        <span className="pb-1.5 text-[11px] text-text-muted">×</span>
        <label className="flex flex-col gap-0.5">
          <span className="text-[10px] leading-none text-text-muted">Columns</span>
          <input
            aria-label="Table columns"
            type="number"
            min={TABLE_MIN_SIZE}
            max={TABLE_MAX_SIZE}
            value={cols}
            onChange={(event) => handleFieldChange(setCols, event.target.value)}
            onBlur={() => handleFieldBlur(cols, setCols)}
            onKeyDown={handleFieldKeyDown}
            className="h-6 w-11 rounded border border-border bg-bg-secondary px-1.5 text-xs text-text outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
        </label>
        <button
          type="button"
          className="ml-1 h-6 rounded bg-accent px-2 text-[11px] font-medium text-text-inverse transition-opacity hover:opacity-90"
          onClick={() => insert(Number(rows), Number(cols))}
        >
          Insert
        </button>
      </div>
      <p className="mt-1.5 text-[11px] text-center text-text-muted/80">
        {previewRows} × {previewCols} table · click a cell or enter a custom size
      </p>
    </>
  );
}

interface FormatBarProps {
  editor: TiptapEditor | null;
  onAddLink: () => void;
  onAddBlockMath: () => void;
  onAddImage: () => void;
  onEmbed: () => void;
  onAddComment: () => void;
  onHighlight: (anchor: CommentAnchor) => void;
  onFontSizeIncrease: () => void;
  onFontSizeDecrease: () => void;
}

// Markdown serializers for marks without an official spec.
//
// The markdown serializer nests marks in schema order (last mark in the set
// wraps the others), so the inline-HTML marks are given a high extension
// priority: they then sort before the markdown-native marks (bold, italic,
// strike, link, highlight) and end up *inside* them — `**<u>text</u>**` parses
// back cleanly, whereas `<u>**text**</u>` would not. TextStyle has to sort
// before Link (priority 1000) so links wrap colour spans: `[<span>…</span>](url)`.
const UnderlineMarkdown = Underline.extend({ priority: 1100 });

const SAFE_CSS_COLOR =
  /^(?:#[0-9a-f]{3,8}|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(?:,\s*[\d.]+)?\)|[a-z]+)$/i;

/** Keep stored markdown canonical: `rgb(r, g, b)` -> `#rrggbb` when opaque. */
function normalizeMarkdownColor(color: string): string | null {
  const trimmed = color.trim();
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(
    trimmed,
  );
  if (rgb) {
    const alpha = rgb[4];
    if (alpha !== undefined && Number(alpha) < 1) {
      return SAFE_CSS_COLOR.test(trimmed) ? trimmed : null;
    }
    const toHex = (value: string) =>
      Math.min(255, Number(value)).toString(16).padStart(2, "0");
    return `#${toHex(rgb[1])}${toHex(rgb[2])}${toHex(rgb[3])}`;
  }
  return SAFE_CSS_COLOR.test(trimmed) ? trimmed : null;
}

interface MarkdownParseHelpers {
  parseInline: (tokens: MarkdownToken[]) => JSONContent[];
  applyMark: (
    markType: string,
    content: JSONContent[],
    attrs?: Record<string, unknown>,
  ) => JSONContent;
}

interface MarkdownTokenizerHelpers {
  inlineTokens: (text: string) => MarkdownToken[];
}

interface HtmlMarkToken extends MarkdownToken {
  text: string;
  tokens?: MarkdownToken[];
  attrs?: { color?: string; fontSize?: string };
}

/**
 * Inline-HTML marks are parsed from raw tags, so without a tokenizer their inner
 * text stays literal (`<span>==x==</span>` would show the `==`). These tokenizers
 * re-run inline parsing on the element's content, mirroring the underline one.
 */
function htmlInlineMarkTokenizer(name: string, tagName: string) {
  const openTag = `<${tagName}>`;
  const closeTag = `</${tagName}>`;
  return {
    name,
    level: "inline" as const,
    start(src: string) {
      return src.toLowerCase().indexOf(openTag);
    },
    tokenize(
      src: string,
      _tokens: MarkdownToken[],
      lexer: MarkdownTokenizerHelpers,
    ) {
      if (!src.toLowerCase().startsWith(openTag)) return undefined;
      const closeIndex = src.toLowerCase().indexOf(closeTag, openTag.length);
      if (closeIndex < 0) return undefined;
      const text = src.slice(openTag.length, closeIndex);
      if (!text) return undefined;
      return {
        type: name,
        raw: src.slice(0, closeIndex + closeTag.length),
        text,
        tokens: lexer.inlineTokens(text),
      };
    },
  };
}

const FONT_SIZE_VALUE =
  /^(\d+(?:\.\d+)?)(em|rem|%|px|pt)$/i;

/** Keep stored sizes canonical and sane: relative units, 6-96px equivalent. */
function normalizeMarkdownFontSize(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = FONT_SIZE_VALUE.exec(value.trim());
  if (!match) return null;
  const number = Number(match[1]);
  const unit = match[2].toLowerCase();
  const px = unit === "em" || unit === "rem"
    ? number * 16
    : unit === "%"
      ? number * 0.16
      : unit === "pt"
        ? (number * 96) / 72
        : number;
  if (!Number.isFinite(px) || px < 6 || px > 96) return null;
  return `${Number(number.toFixed(2))}${unit}`;
}

const TextStyleMarkdown = TextStyle.extend({
  priority: 1001,

  renderMarkdown(node, helpers) {
    const rawColor =
      typeof node.attrs?.color === "string" ? node.attrs.color : "";
    const color = rawColor ? normalizeMarkdownColor(rawColor) : null;
    const fontSize = normalizeMarkdownFontSize(node.attrs?.fontSize);
    const content = helpers.renderChildren(node);
    if (!color && !fontSize) return content;
    const styles: string[] = [];
    if (color) styles.push(`color:${color}`);
    if (fontSize) styles.push(`font-size:${fontSize}`);
    return `<span style="${styles.join(";")}">${content}</span>`;
  },

  markdownTokenizer: {
    name: "textStyle",
    level: "inline" as const,
    start(src: string) {
      return src.toLowerCase().indexOf("<span");
    },
    tokenize(
      src: string,
      _tokens: MarkdownToken[],
      lexer: MarkdownTokenizerHelpers,
    ) {
      const open = /^<span\s+style="([^"]*)"\s*>/i.exec(src);
      if (!open) return undefined;
      const colorMatch = /(?:^|;)\s*color:\s*([^;"]+)/i.exec(open[1]);
      const sizeMatch = /(?:^|;)\s*font-size:\s*([^;"]+)/i.exec(open[1]);
      const closeIndex = src.toLowerCase().indexOf("</span>", open[0].length);
      if (closeIndex < 0) return undefined;
      const text = src.slice(open[0].length, closeIndex);
      if (!text) return undefined;
      const color = colorMatch
        ? normalizeMarkdownColor(colorMatch[1].trim())
        : null;
      const fontSize = sizeMatch
        ? normalizeMarkdownFontSize(sizeMatch[1].trim())
        : null;
      if (!color && !fontSize) return undefined;
      const attrs: Record<string, string> = {};
      if (color) attrs.color = color;
      if (fontSize) attrs.fontSize = fontSize;
      return {
        type: "textStyle",
        raw: src.slice(0, closeIndex + "</span>".length),
        text,
        tokens: lexer.inlineTokens(text),
        attrs,
      };
    },
  },

  parseMarkdown(rawToken: MarkdownToken, helpers: MarkdownParseHelpers) {
    const token = rawToken as HtmlMarkToken;
    const attrs: Record<string, string> = {};
    if (token.attrs?.color) attrs.color = token.attrs.color;
    if (token.attrs?.fontSize) attrs.fontSize = token.attrs.fontSize;
    return helpers.applyMark(
      "textStyle",
      helpers.parseInline(token.tokens ?? []),
      Object.keys(attrs).length > 0 ? attrs : undefined,
    );
  },
});

const SuperscriptMarkdown = Superscript.extend({
  priority: 1100,
  renderMarkdown: (node, helpers) =>
    `<sup>${helpers.renderChildren(node)}</sup>`,
  markdownTokenizer: htmlInlineMarkTokenizer("superscript", "sup"),
  parseMarkdown(rawToken: MarkdownToken, helpers: MarkdownParseHelpers) {
    const token = rawToken as HtmlMarkToken;
    return helpers.applyMark(
      "superscript",
      helpers.parseInline(token.tokens ?? []),
    );
  },
});

const SubscriptMarkdown = Subscript.extend({
  priority: 1100,
  renderMarkdown: (node, helpers) =>
    `<sub>${helpers.renderChildren(node)}</sub>`,
  markdownTokenizer: htmlInlineMarkTokenizer("subscript", "sub"),
  parseMarkdown(rawToken: MarkdownToken, helpers: MarkdownParseHelpers) {
    const token = rawToken as HtmlMarkToken;
    return helpers.applyMark(
      "subscript",
      helpers.parseInline(token.tokens ?? []),
    );
  },
});

// Toolbar text-colour presets (the palette also offers a reset to the default).
const TEXT_COLORS: Array<{ name: string; value: string }> = [
  { name: "Gray", value: "#78716c" },
  { name: "Red", value: "#dc2626" },
  { name: "Orange", value: "#ea580c" },
  { name: "Amber", value: "#ca8a04" },
  { name: "Green", value: "#16a34a" },
  { name: "Teal", value: "#0d9488" },
  { name: "Blue", value: "#2563eb" },
  { name: "Violet", value: "#7c3aed" },
];

// Unwrap the callout containing the cursor, keeping its content. `toggleWrap`
// cannot lift content out of an isolating callout, so replace the node with its
// own block content instead.
function unwrapCallout(editor: TiptapEditor): void {
  editor
    .chain()
    .focus()
    .command(({ tr, state }) => {
      const { $from } = state.selection;
      let depth = -1;
      for (let d = $from.depth; d > 0; d -= 1) {
        if ($from.node(d).type.name === "callout") {
          depth = d;
          break;
        }
      }
      if (depth < 0) return false;
      const pos = $from.before(depth);
      const callout = $from.node(depth);
      tr.replaceWith(pos, pos + callout.nodeSize, callout.content);
      tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1)));
      tr.scrollIntoView();
      return true;
    })
    .run();
}

// Font-size steps (em, relative to the editor's base size). The default 1em is
// omitted from the markdown span so plain text stays clean.
const FONT_SIZE_STEPS = [0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6, 1.8, 2, 2.25, 2.5];

function fontSizeToEm(value: unknown): number {
  if (typeof value !== "string") return 1;
  const match = /^(\d+(?:\.\d+)?)\s*(em|rem|%|px|pt)?$/i.exec(value.trim());
  if (!match) return 1;
  const amount = Number(match[1]);
  const unit = (match[2] ?? "em").toLowerCase();
  const em =
    unit === "em" || unit === "rem"
      ? amount
      : unit === "%"
        ? amount / 100
        : unit === "px"
          ? amount / 16
          : (amount * 96) / 72 / 16;
  return Number.isFinite(em) && em > 0 ? em : 1;
}

/** Next step in the requested direction; null = reset to default, undefined = no-op. */
function nextFontSize(currentEm: number, direction: 1 | -1): string | null | undefined {
  const epsilon = 0.001;
  if (direction > 0) {
    const next = FONT_SIZE_STEPS.find((step) => step > currentEm + epsilon);
    if (next === undefined) return undefined;
    return Math.abs(next - 1) < epsilon ? null : `${next}em`;
  }
  const smaller = [...FONT_SIZE_STEPS]
    .reverse()
    .find((step) => step < currentEm - epsilon);
  if (smaller === undefined) return undefined;
  return Math.abs(smaller - 1) < epsilon ? null : `${smaller}em`;
}

/**
 * Merge textStyle attributes (colour / font-size) across a selection without
 * dropping the other attribute on each run, and keep stored marks in sync for a
 * collapsed caret so the next typed text inherits the size.
 */
function mergeTextStyleAttrs(
  editor: TiptapEditor,
  patch: Record<string, string | null>,
): void {
  editor
    .chain()
    .focus()
    .command(({ tr, state }) => {
      const markType = state.schema.marks.textStyle;
      if (!markType) return false;
      const clean = (attrs: Record<string, unknown>) =>
        Object.fromEntries(
          Object.entries(attrs).filter(
            ([, value]) => value !== null && value !== undefined && value !== "",
          ),
        );
      const { from, to, empty } = state.selection;

      if (empty) {
        const current = editor.getAttributes("textStyle") as Record<string, unknown>;
        const attrs = clean({ ...current, ...patch });
        const others = (state.storedMarks ?? []).filter((mark) => mark.type !== markType);
        tr.setStoredMarks(
          Object.keys(attrs).length > 0
            ? [...others, markType.create(attrs)]
            : others.length > 0
              ? others
              : null,
        );
        return true;
      }

      const runs: Array<{
        from: number;
        to: number;
        attrs: Record<string, unknown>;
      }> = [];
      tr.doc.nodesBetween(from, to, (node, pos) => {
        if (!node.isText) return;
        const start = Math.max(pos, from);
        const end = Math.min(pos + node.nodeSize, to);
        if (start >= end) return;
        const existing = node.marks.find((mark) => mark.type === markType);
        runs.push({
          from: start,
          to: end,
          attrs: clean({ ...(existing?.attrs ?? {}), ...patch }),
        });
      });
      tr.removeMark(from, to, markType);
      for (const run of runs) {
        if (Object.keys(run.attrs).length > 0) {
          tr.addMark(run.from, run.to, markType.create(run.attrs));
        }
      }
      return true;
    })
    .run();
}

// FormatBar must re-render with parent to reflect editor.isActive() state changes
// (editor instance is mutable, so memo would cause stale active states)
function FormatBar({
  editor,
  onAddLink,
  onAddBlockMath,
  onAddImage,
  onEmbed,
  onAddComment,
  onHighlight,
  onFontSizeIncrease,
  onFontSizeDecrease,
}: FormatBarProps) {
  const [tableMenuOpen, setTableMenuOpen] = useState(false);
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const [calloutMenuOpen, setCalloutMenuOpen] = useState(false);
  const editorLayout = useEditorLayout();
  const formatBarRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    applyFormatBarLayout(formatBarRef.current, editorLayout);
  }, [editorLayout, editor]);

  if (!editor) return null;

  const activeColor =
    typeof editor.getAttributes("textStyle").color === "string"
      ? (editor.getAttributes("textStyle").color as string)
      : null;

  const calloutItems: Array<{ type: CalloutType; label: string }> = [
    { type: "info", label: "Note" },
    { type: "tip", label: "Tip" },
    { type: "warning", label: "Warning" },
    { type: "danger", label: "Danger" },
  ];

  return (
    <div
      ref={formatBarRef}
      data-format-bar-items
      className="flex items-center gap-1 px-3 pb-2 border-b border-border overflow-x-auto scrollbar-none"
    >
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleBold().run()}
        isActive={editor.isActive("bold")}
        title={`Bold (${mod}${isMac ? "" : "+"}B)`}
      >
        <BoldIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleItalic().run()}
        isActive={editor.isActive("italic")}
        title={`Italic (${mod}${isMac ? "" : "+"}I)`}
      >
        <ItalicIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleUnderline().run()}
        isActive={editor.isActive("underline")}
        title={`Underline (${mod}${isMac ? "" : "+"}U)`}
      >
        <UnderlineIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleStrike().run()}
        isActive={editor.isActive("strike")}
        title={`Strikethrough (${mod}${isMac ? "" : "+"}${shift}${isMac ? "" : "+"}S)`}
      >
        <StrikethroughIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <div className="flex items-center" data-split="highlight">
        <ToolbarButton
          onClick={() => {
            if (editor.isActive("highlight")) {
              editor.chain().focus().unsetMark("highlight").run();
            } else if (editorLayout.colors.highlight === "#f2c94c") {
              editor.chain().focus().toggleHighlight().run();
            } else {
              editor.chain().focus().setMark("highlight", { color: editorLayout.colors.highlight }).run();
            }
          }}
          isActive={editor.isActive("highlight")}
          title={`Highlight (${mod}${isMac ? "" : "+"}${shift}${isMac ? "" : "+"}H) — applies last colour`}
        >
          <span className="relative flex items-center justify-center">
            <HighlightIcon className="w-4.5 h-4.5 stroke-[1.5]" />
            <span
              className="absolute -bottom-0.5 h-[3px] w-3 rounded-full"
              style={{ backgroundColor: editorLayout.colors.highlight }}
            />
          </span>
        </ToolbarButton>
        <button
          type="button"
          aria-label="Choose highlight colour"
          title="Choose highlight colour"
          className="flex h-7 w-4 items-center justify-center rounded text-text-muted transition-colors hover:bg-bg-muted hover:text-text"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            onHighlight({ x: rect.left, y: rect.bottom });
          }}
        >
          <ChevronDownIcon className="w-3 h-3 stroke-[1.8]" />
        </button>
      </div>

      <ToolbarButton
        onClick={onAddComment}
        isActive={editor.isActive("comment")}
        title={`Comment on selection (${mod}${isMac ? "" : "+"}${alt}${isMac ? "" : "+"}M)`}
      >
        <CommentIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <div className="flex items-center" data-split="text-color">
        <ToolbarButton
          onClick={() => mergeTextStyleAttrs(editor, { color: editorLayout.colors.text })}
          isActive={editor.isActive("textStyle")}
          aria-label="Text Colour"
          title="Text colour — applies last colour"
        >
          <span className="relative flex items-center justify-center">
            <TextColorIcon className="w-4.5 h-4.5 stroke-[1.5]" />
            <span
              className="absolute -bottom-0.5 h-[3px] w-3 rounded-full"
              style={{ backgroundColor: activeColor ?? editorLayout.colors.text }}
            />
          </span>
        </ToolbarButton>
        <DropdownMenu.Root open={colorMenuOpen} onOpenChange={setColorMenuOpen}>
          <Tooltip content="Choose text colour">
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                aria-label="Choose text colour"
                className="flex h-7 w-4 items-center justify-center rounded text-text-muted transition-colors hover:bg-bg-muted hover:text-text"
              >
                <ChevronDownIcon className="w-3 h-3 stroke-[1.8]" />
              </button>
            </DropdownMenu.Trigger>
          </Tooltip>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="p-2 bg-bg border border-border rounded-md shadow-lg z-50"
            onCloseAutoFocus={(e) => e.preventDefault()}
          >
            <div className="grid grid-cols-4 gap-1">
              {TEXT_COLORS.map((color) => (
                <Tooltip key={color.value} content={color.name}>
                  <button
                    type="button"
                    aria-label={color.name}
                    className={cn(
                      "h-6 w-6 rounded border transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                      activeColor?.toLowerCase() === color.value
                        ? "border-accent ring-1 ring-accent"
                        : "border-border",
                    )}
                    style={{ backgroundColor: color.value }}
                    onClick={() => {
                      mergeTextStyleAttrs(editor, { color: color.value });
                      rememberLastColor("text", color.value);
                      setColorMenuOpen(false);
                    }}
                  />
                </Tooltip>
              ))}
            </div>
            <DropdownMenu.Item
              className="mt-2 px-1.5 py-1 text-xs text-text-muted rounded cursor-pointer outline-none hover:bg-bg-muted focus:bg-bg-muted flex items-center gap-1.5"
              onSelect={() => mergeTextStyleAttrs(editor, { color: null })}
            >
              <XIcon className="w-3.5 h-3.5 stroke-[1.6]" />
              Reset colour
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
      <ToolbarButton
        onClick={onFontSizeDecrease}
        title={`Decrease font size (${mod}${isMac ? "" : "+"}${shift}${isMac ? "" : "+"}},)`}
      >
        <FontDecreaseIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={onFontSizeIncrease}
        title={`Increase font size (${mod}${isMac ? "" : "+"}${shift}${isMac ? "" : "+"}.)`}
      >
        <FontIncreaseIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleSuperscript().run()}
        isActive={editor.isActive("superscript")}
        title={`Superscript (${mod}${isMac ? "" : "+"}.)`}
      >
        <SuperscriptIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleSubscript().run()}
        isActive={editor.isActive("subscript")}
        title={`Subscript (${mod}${isMac ? "" : "+"},)`}
      >
        <SubscriptIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>

      <div className="w-px h-4.5 border-l border-border mx-2" />

      <ToolbarButton
        onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        isActive={editor.isActive("heading", { level: 1 })}
        title={`Heading 1 (${mod}${isMac ? "" : "+"}${alt}${isMac ? "" : "+"}1)`}
      >
        <Heading1Icon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        isActive={editor.isActive("heading", { level: 2 })}
        title={`Heading 2 (${mod}${isMac ? "" : "+"}${alt}${isMac ? "" : "+"}2)`}
      >
        <Heading2Icon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        isActive={editor.isActive("heading", { level: 3 })}
        title={`Heading 3 (${mod}${isMac ? "" : "+"}${alt}${isMac ? "" : "+"}3)`}
      >
        <Heading3Icon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleHeading({ level: 4 }).run()}
        isActive={editor.isActive("heading", { level: 4 })}
        title={`Heading 4 (${mod}${isMac ? "" : "+"}${alt}${isMac ? "" : "+"}4)`}
      >
        <Heading4Icon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>

      <div className="w-px h-4.5 border-l border-border mx-2" />

      <ToolbarButton
        onClick={() => editor.chain().focus().toggleBulletList().run()}
        isActive={editor.isActive("bulletList")}
        title={`Bullet List (${mod}${isMac ? "" : "+"}${shift}${isMac ? "" : "+"}8)`}
      >
        <ListIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
        isActive={editor.isActive("orderedList")}
        title={`Numbered List (${mod}${isMac ? "" : "+"}${shift}${isMac ? "" : "+"}7)`}
      >
        <ListOrderedIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleTaskList().run()}
        isActive={editor.isActive("taskList")}
        title="Task List"
      >
        <CheckSquareIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
        isActive={editor.isActive("blockquote")}
        title={`Blockquote (${mod}${isMac ? "" : "+"}${shift}${isMac ? "" : "+"}B)`}
      >
        <QuoteIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleCode().run()}
        isActive={editor.isActive("code")}
        title={`Inline Code (${mod}${isMac ? "" : "+"}E)`}
      >
        <InlineCodeIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleCodeBlock().run()}
        isActive={editor.isActive("codeBlock")}
        title={`Code Block (${mod}${isMac ? "" : "+"}${alt}${isMac ? "" : "+"}C)`}
      >
        <CodeIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={onAddBlockMath}
        isActive={editor.isActive("blockMath")}
        title="Block Math"
      >
        <BlockMathIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().setHorizontalRule().run()}
        isActive={false}
        title="Horizontal Rule"
      >
        <SeparatorIcon />
      </ToolbarButton>

      <div className="w-px h-4.5 border-l border-border mx-2" />

      <ToolbarButton
        onClick={onAddLink}
        isActive={editor.isActive("link")}
        title={`Add Link (${mod}${isMac ? "" : "+"}K)`}
      >
        <LinkIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().insertContent("[[").run()}
        isActive={false}
        title="Insert Wikilink ([[ or @)"
      >
        <BracketsIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton onClick={onAddImage} isActive={false} title="Add Image">
        <ImageIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton onClick={onEmbed} isActive={false} title="Embed Video">
        <EmbedIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <DropdownMenu.Root
        open={calloutMenuOpen}
        onOpenChange={setCalloutMenuOpen}
      >
        <Tooltip content="Insert Callout">
          <DropdownMenu.Trigger asChild>
            <ToolbarButton
              isActive={editor.isActive("callout")}
              aria-label="Insert Callout"
            >
              <CalloutIcon className="w-4.5 h-4.5 stroke-[1.5]" />
            </ToolbarButton>
          </DropdownMenu.Trigger>
        </Tooltip>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="min-w-32 bg-bg border border-border rounded-md shadow-lg py-1 z-50"
            onCloseAutoFocus={(e) => e.preventDefault()}
          >
            {calloutItems.map((item) => (
              <DropdownMenu.Item
                key={item.type}
                className="px-3 py-1.5 text-sm text-text cursor-pointer outline-none hover:bg-bg-muted focus:bg-bg-muted flex items-center gap-2"
                onSelect={() => {
                  if (editor.isActive("callout", { type: item.type })) {
                    unwrapCallout(editor);
                    return;
                  }
                  editor.chain().focus().toggleCallout(item.type).run();
                }}
              >
                <CalloutIcon className="w-4 h-4 stroke-[1.6] text-text-muted" />
                {item.label}
              </DropdownMenu.Item>
            ))}
            {editor.isActive("callout") && (
              <>
                <DropdownMenu.Separator className="h-px bg-border my-1" />
                <DropdownMenu.Item
                  className="px-3 py-1.5 text-sm text-text cursor-pointer outline-none hover:bg-bg-muted focus:bg-bg-muted flex items-center gap-2"
                  onSelect={() => unwrapCallout(editor)}
                >
                  Remove callout
                </DropdownMenu.Item>
              </>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <DropdownMenu.Root open={tableMenuOpen} onOpenChange={setTableMenuOpen}>
        <Tooltip content="Insert Table">
          <DropdownMenu.Trigger asChild>
            <ToolbarButton
              isActive={editor.isActive("table")}
              aria-label="Insert Table"
            >
              <TableIcon className="w-4.5 h-4.5 stroke-[1.5]" />
            </ToolbarButton>
          </DropdownMenu.Trigger>
        </Tooltip>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="p-2.5 bg-bg border border-border rounded-md shadow-lg z-50"
            onCloseAutoFocus={(e) => e.preventDefault()}
          >
            <GridPicker
              onSelect={(rows, cols) => {
                editor
                  .chain()
                  .focus()
                  .insertTable({
                    rows,
                    cols,
                    withHeaderRow: true,
                  })
                  .run();
                setTableMenuOpen(false);
              }}
            />
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <ToolbarButton
        onClick={() => editor.chain().focus().setTextAlign("left").run()}
        isActive={editor.isActive({ textAlign: "left" })}
        title="Align Left"
      >
        <AlignLeftIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().setTextAlign("center").run()}
        isActive={editor.isActive({ textAlign: "center" })}
        title="Align Centre"
      >
        <AlignCenterIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().setTextAlign("right").run()}
        isActive={editor.isActive({ textAlign: "right" })}
        title="Align Right"
      >
        <AlignRightIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().setTextAlign("justify").run()}
        isActive={editor.isActive({ textAlign: "justify" })}
        title="Justify"
      >
        <AlignJustifyIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => window.dispatchEvent(new Event("insert-drawing-block"))}
        title="Insert Drawing"
      >
        <PencilIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => window.dispatchEvent(new Event("insert-flow-block"))}
        title="Insert Diagram"
      >
        <WorkflowIcon className="w-4.5 h-4.5 stroke-[1.5]" />
      </ToolbarButton>
      <button
        type="button"
        data-layout-control
        title="Customize toolbar"
        aria-label="Customize toolbar"
        style={{ order: 10000 }}
        className="ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded text-text-muted transition-colors hover:bg-bg-muted hover:text-text"
        onClick={() => window.dispatchEvent(new Event("open-editor-layout"))}
      >
        <SettingsIcon className="w-4 h-4 stroke-[1.6]" />
      </button>
    </div>
  );
}

// Data source for preview mode — bypasses NotesContext
export interface PreviewModeData {
  content: string | null;
  title: string;
  filePath: string;
  modified: number;
  hasExternalChanges: boolean;
  reloadVersion: number;
  save: (content: string) => Promise<void>;
  reload: () => Promise<void>;
}

interface EditorProps {
  onToggleSidebar?: () => void;
  sidebarVisible?: boolean;
  focusMode?: boolean;
  previewMode?: PreviewModeData;
  onEditorReady?: (editor: TiptapEditor | null) => void;
  onSaveToFolder?: () => void;
  saveToFolderDisabled?: boolean;
}

/**
 * Get character offsets where each top-level block starts in markdown.
 * Blocks are separated by blank lines, with awareness of code fences
 * and ATX headings.
 */
function getMarkdownBlockOffsets(md: string): number[] {
  const offsets: number[] = [];
  const lines = md.split("\n");
  let pos = 0;
  let prevBlank = true; // treat doc start as preceded by blank
  let inCodeFence = false;

  for (const line of lines) {
    const trimmed = line.trimStart();

    if (inCodeFence) {
      // Only look for closing fence; don't start new blocks inside code
      if (trimmed.startsWith("```")) {
        inCodeFence = false;
      }
    } else if (trimmed.startsWith("```")) {
      // Opening fence is always a block start
      offsets.push(pos);
      inCodeFence = true;
      prevBlank = false;
    } else {
      const isBlank = trimmed === "";
      // Start a new block after a blank line, or for ATX headings
      if (!isBlank && (prevBlank || trimmed.startsWith("#"))) {
        offsets.push(pos);
      }
      prevBlank = isBlank;
    }

    pos += line.length + 1;
  }

  return offsets;
}

/** ProseMirror position at the start of the Nth top-level block. */
function blockIndexToPos(
  doc: { childCount: number; child: (i: number) => { nodeSize: number } },
  blockIndex: number,
): number {
  const idx = Math.max(0, Math.min(blockIndex, doc.childCount - 1));
  let pos = 1; // 1 for doc opening token
  for (let i = 0; i < idx; i++) {
    pos += doc.child(i).nodeSize;
  }
  return pos;
}

export function Editor({
  onToggleSidebar,
  sidebarVisible,
  focusMode,
  onEditorReady,
  previewMode,
  onSaveToFolder,
  saveToFolderDisabled,
}: EditorProps) {
  // Always call the hook (rules of hooks), but it returns null outside NotesProvider
  const notesCtx = useOptionalNotes();
  const bubbleLayout = useEditorLayout();
  const [layoutDialogOpen, setLayoutDialogOpen] = useState(false);
  const [canvasPickerOpen, setCanvasPickerOpen] = useState(false);
  const [bubblePanel, setBubblePanel] = useState<"more" | "text-color" | null>(
    null,
  );
  const bubbleToolsRef = useToolListDnd("bubble");

  const currentNote = previewMode
    ? previewMode.content !== null
      ? {
          id: previewMode.filePath,
          title: previewMode.title,
          content: previewMode.content,
          path: previewMode.filePath,
          modified: previewMode.modified,
        }
      : null
    : (notesCtx?.currentNote ?? null);

  const saveNote = previewMode
    ? async (content: string, _noteId?: string) => {
        await previewMode.save(content);
      }
    : notesCtx!.saveNote;

  const createNote = notesCtx?.createNote;
  const consumePendingNewNote = notesCtx?.consumePendingNewNote;
  const hasExternalChanges = previewMode
    ? previewMode.hasExternalChanges
    : notesCtx!.hasExternalChanges;
  const reloadCurrentNote = previewMode
    ? previewMode.reload
    : notesCtx!.reloadCurrentNote;
  const reloadVersion = previewMode
    ? previewMode.reloadVersion
    : notesCtx!.reloadVersion;
  const pinNote = notesCtx?.pinNote;
  const unpinNote = notesCtx?.unpinNote;
  const notes = notesCtx?.notes;
  const { textDirection } = useTheme();
  const [isSaving, setIsSaving] = useState(false);
  // Force re-render when selection changes to update toolbar active states
  const [, setSelectionKey] = useState(0);
  const [copyMenuOpen, setCopyMenuOpen] = useState(false);
  const [iframeDialogOpen, setIframeDialogOpen] = useState(false);
  // -------------------------------------------------------------------------
  // Comments: Google-Docs style annotations anchored to a text range. The
  // comment body is stored (URI-encoded) on the mark itself, see
  // extensions/Comment.ts, so comments round-trip through plain markdown.
  // -------------------------------------------------------------------------
  const [commentPopover, setCommentPopover] = useState<CommentPopoverState | null>(null);
  const commentPopoverOpenRef = useRef(false);
  commentPopoverOpenRef.current = commentPopover !== null;
  const openCommentByIdRef = useRef<
    ((
      id: string,
      body: string,
      anchor: CommentAnchor,
      color?: string,
    ) => void) | null
  >(null);
  const openCommentFromSelectionRef = useRef<(() => void) | null>(null);
  const openCommentForBlockRef = useRef<(() => void) | null>(null);

  const getCommentRanges = useCallback(
    (instance: TiptapEditor, id: string) => {
      const ranges: Array<{ from: number; to: number }> = [];
      instance.state.doc.descendants((node, pos) => {
        if (!node.isText) return;
        const mark = node.marks.find(
          (candidate) =>
            candidate.type.name === "comment" && candidate.attrs.id === id,
        );
        if (!mark) return;
        const from = pos;
        const to = pos + node.nodeSize;
        const last = ranges[ranges.length - 1];
        if (last && last.to === from) last.to = to;
        else ranges.push({ from, to });
      });
      return ranges;
    },
    [],
  );

  const openCommentComposerForRange = useCallback(
    (
      from: number,
      to: number,
      quote: string,
      anchor: CommentAnchor,
      color: string = DEFAULT_MARK_COLOR,
    ) => {
      setCommentPopover({
        mode: "compose",
        anchor,
        body: "",
        color,
        quote,
        from,
        to,
        id: null,
      });
    },
    [],
  );

  const openCommentFromSelection = useCallback(() => {
    const instance = editorRef.current;
    if (!instance) return;
    const { from, to } = instance.state.selection;
    const expanded = expandRangeToWords(instance, from, to);
    if (!expanded) {
      toast.error("Put the cursor on a word or select some text to comment on");
      return;
    }
    const quote = instance.state.doc
      .textBetween(expanded.from, expanded.to, " ")
      .slice(0, 140);
    const coords = instance.view.coordsAtPos(expanded.from);
    openCommentComposerForRange(expanded.from, expanded.to, quote, {
      x: coords.left,
      y: coords.bottom,
    });
  }, [openCommentComposerForRange]);

  const openCommentById = useCallback(
    (id: string, body: string, anchor: CommentAnchor, color?: string) => {
      const instance = editorRef.current;
      if (!instance) return;
      const ranges = getCommentRanges(instance, id);
      if (ranges.length === 0) return;
      const quote = instance.state.doc
        .textBetween(ranges[0].from, ranges[0].to, " ")
        .slice(0, 140);
      setCommentPopover({
        mode: "view",
        anchor,
        body,
        color: normalizeMarkColor(color),
        quote,
        from: ranges[0].from,
        to: ranges[0].to,
        id,
      });
    },
    [getCommentRanges],
  );

  const openCommentForBlock = useCallback(() => {
    const instance = editorRef.current;
    if (!instance) return;
    const { $from } = instance.state.selection;
    if (!$from.parent.isTextblock || $from.parent.textContent.trim().length === 0) {
      toast.error("Write some text first");
      return;
    }
    const from = $from.start();
    const to = $from.end();
    const coords = instance.view.coordsAtPos(from);
    openCommentComposerForRange(from, to, $from.parent.textContent.slice(0, 140), {
      x: coords.left,
      y: coords.bottom,
    });
  }, [openCommentComposerForRange]);

  const handleCommentSave = useCallback(
    (body: string, color: string) => {
      const instance = editorRef.current;
      if (!instance || !commentPopover) return;
      const normalizedColor = normalizeMarkColor(color);
      if (commentPopover.mode === "compose") {
        const id = crypto.randomUUID();
        instance
          .chain()
          .focus()
          .setTextSelection({ from: commentPopover.from, to: commentPopover.to })
          .unsetHighlight()
          .setMark("comment", { id, body, color: normalizedColor })
          .run();
      } else if (commentPopover.id) {
        const id = commentPopover.id;
        const ranges = getCommentRanges(instance, id);
        ranges.forEach((range) => {
          instance
            .chain()
            .setTextSelection({ from: range.from, to: range.to })
            .unsetMark("comment")
            .run();
        });
        ranges.forEach((range) => {
          instance
            .chain()
            .setTextSelection({ from: range.from, to: range.to })
            .setMark("comment", { id, body, color: normalizedColor })
            .run();
        });
        instance.chain().focus().run();
      }
      setCommentPopover(null);
    },
    [commentPopover, getCommentRanges],
  );

  const handleCommentDelete = useCallback(() => {
    const instance = editorRef.current;
    if (!instance || !commentPopover?.id) return;
    getCommentRanges(instance, commentPopover.id).forEach((range) => {
      instance
        .chain()
        .setTextSelection({ from: range.from, to: range.to })
        .unsetMark("comment")
        .run();
    });
    instance.chain().focus().run();
    setCommentPopover(null);
  }, [commentPopover, getCommentRanges]);

  openCommentByIdRef.current = openCommentById;
  openCommentFromSelectionRef.current = openCommentFromSelection;
  openCommentForBlockRef.current = openCommentForBlock;

  // -------------------------------------------------------------------------
  // Coloured highlights: palette popover for the toolbar and bubble menu.
  // -------------------------------------------------------------------------
  const [highlightPopover, setHighlightPopover] =
    useState<HighlightPopoverState | null>(null);
  const highlightPopoverOpenRef = useRef(false);
  highlightPopoverOpenRef.current = highlightPopover !== null;
  const openHighlightPopoverRef = useRef<
    ((anchor: CommentAnchor) => void) | null
  >(null);
  const adjustFontSizeRef = useRef<((direction: 1 | -1) => void) | null>(null);
  const copyHeadingLinkRef = useRef<
    ((heading: string, slug: string) => void) | null
  >(null);

  const openHighlightPopover = useCallback((anchor: CommentAnchor) => {
    const instance = editorRef.current;
    if (!instance) return;
    const { from, to, empty } = instance.state.selection;
    const attributes = instance.getAttributes("highlight");
    let range = { from, to };

    // A caret inside an existing highlight targets that whole run, so the
    // palette can recolour or remove it without re-selecting the text.
    if (empty && instance.isActive("highlight")) {
      const markRange = getMarkRange(
        instance.state.doc.resolve(from),
        instance.schema.marks.highlight,
      );
      if (markRange) range = { from: markRange.from, to: markRange.to };
    }

    setCommentPopover(null);
    setHighlightPopover({
      anchor,
      from: range.from,
      to: range.to,
      color: normalizeOptionalMarkColor(attributes.color),
    });
  }, []);

  const applyHighlight = useCallback(
    (color: string | null) => {
      const instance = editorRef.current;
      if (!instance || !highlightPopover) return;
      const chain = instance
        .chain()
        .focus()
        .setTextSelection({
          from: highlightPopover.from,
          to: highlightPopover.to,
        })
        .unsetMark("highlight");
      if (color) chain.setMark("highlight", { color });
      else chain.setMark("highlight");
      chain.run();
      if (color) rememberLastColor("highlight", color);
      setHighlightPopover(null);
    },
    [highlightPopover],
  );

  const removeHighlight = useCallback(() => {
    const instance = editorRef.current;
    if (!instance || !highlightPopover) return;
    instance
      .chain()
      .focus()
      .setTextSelection({
        from: highlightPopover.from,
        to: highlightPopover.to,
      })
      .unsetMark("highlight")
      .run();
    setHighlightPopover(null);
  }, [highlightPopover]);

  openHighlightPopoverRef.current = openHighlightPopover;

  // -------------------------------------------------------------------------
  // Font size: step the selected text (or the stored mark at a caret) up/down.
  // -------------------------------------------------------------------------
  const adjustFontSize = useCallback((direction: 1 | -1) => {
    const instance = editorRef.current;
    if (!instance) return;
    const current = fontSizeToEm(instance.getAttributes("textStyle").fontSize);
    const next = nextFontSize(current, direction);
    if (next === undefined) return;
    mergeTextStyleAttrs(instance, { fontSize: next });
  }, []);

  adjustFontSizeRef.current = adjustFontSize;

  // Right-side heading anchors copy a portable markdown link to the heading.
  const copyHeadingLink = useCallback(async (heading: string, slug: string) => {
    try {
      await writeClipboardText(`[${heading}](#${slug})`);
      toast.success("Heading link copied");
    } catch {
      toast.error("Couldn't copy heading link");
    }
  }, []);

  copyHeadingLinkRef.current = copyHeadingLink;

  useEffect(() => {
    const handler = () => openCommentForBlockRef.current?.();
    window.addEventListener("open-comment-for-block", handler);
    return () => window.removeEventListener("open-comment-for-block", handler);
  }, []);

  const [settings, setSettings] = useState<Settings | null>(null);
  // Delay transition classes until after initial mount to avoid format bar height animation on note load
  const [hasTransitioned, setHasTransitioned] = useState(false);
  useEffect(() => {
    if (!hasTransitioned && currentNote) {
      const id = requestAnimationFrame(() => setHasTransitioned(true));
      return () => cancelAnimationFrame(id);
    }
  }, [hasTransitioned, currentNote]);

  // Delay format bar / header transitions only when the sidebar needs to animate closed
  const needsSidebarDelay = focusMode && sidebarVisible;
  const isSidebarActive = sidebarVisible && !focusMode;
  // Source mode state
  const [sourceMode, setSourceMode] = useState(false);
  const [sourceContent, setSourceContent] = useState("");
  const sourceTimeoutRef = useRef<number | null>(null);
  const sourceModeTransitionRef = useRef<{
    topBlockIndex: number;
    cursorBlockIndex: number;
    md?: string;
  } | null>(null);
  // Search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [replaceQuery, setReplaceQuery] = useState("");
  const [isReplaceOpen, setIsReplaceOpen] = useState(false);
  const [searchMatches, setSearchMatches] = useState<
    Array<{ from: number; to: number }>
  >([]);
  const [currentMatchIndex, setCurrentMatchIndex] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // Hidden file picker used for image insertion in the browser (no native dialogs).
  const webImageInputRef = useRef<HTMLInputElement>(null);
  const saveTimeoutRef = useRef<number | null>(null);
  const linkPopupRef = useRef<TippyInstance | null>(null);
  const blockMathPopupRef = useRef<TippyInstance | null>(null);
  const isLoadingRef = useRef(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<TiptapEditor | null>(null);
  const currentNoteIdRef = useRef<string | null>(null);
  // Track if we need to save (use ref to avoid computing markdown on every keystroke)
  const needsSaveRef = useRef(false);
  // Stable refs for wikilink click handler (avoids re-registering listener on every notes change)
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const notesCtxRef = useRef(notesCtx);
  notesCtxRef.current = notesCtx;

  // Keep ref in sync with current note ID
  currentNoteIdRef.current = currentNote?.id ?? null;

  // Get markdown from editor
  const getMarkdown = useCallback(
    (editorInstance: ReturnType<typeof useEditor>) => {
      if (!editorInstance) return "";
      const manager = editorInstance.storage.markdown?.manager;
      if (manager) {
        let markdown = manager.serialize(editorInstance.getJSON());
        // Clean up nbsp entities that TipTap inserts (especially in table cells)
        markdown = markdown.replace(/&nbsp;|&#160;/g, " ");
        return markdown;
      }
      // Fallback to plain text
      return editorInstance.getText();
    },
    [],
  );

  // Load settings when note changes or notes are refreshed (e.g., after pin/unpin)
  useEffect(() => {
    if (currentNote?.id && !previewMode) {
      notesService
        .getSettings()
        .then(setSettings)
        .catch((error) => {
          console.error("Failed to load settings:", error);
        });
    }
  }, [currentNote?.id, notes, previewMode]);

  // Calculate if current note is pinned
  const isPinned =
    settings?.pinnedNoteIds?.includes(currentNote?.id || "") || false;

  // Find all matches for search query (case-insensitive)
  const findMatches = useCallback(
    (query: string, editorInstance: TiptapEditor | null) => {
      if (!editorInstance || !query.trim()) return [];

      const doc = editorInstance.state.doc;
      const lowerQuery = query.toLowerCase();
      const matches: Array<{ from: number; to: number }> = [];

      // Search through each text node
      doc.descendants((node, nodePos) => {
        if (node.isText && node.text) {
          const text = node.text;
          const lowerText = text.toLowerCase();

          let searchPos = 0;
          while (searchPos < lowerText.length && matches.length < 500) {
            const index = lowerText.indexOf(lowerQuery, searchPos);
            if (index === -1) break;

            const matchFrom = nodePos + index;
            const matchTo = matchFrom + query.length;

            // Make sure the match doesn't extend beyond valid document bounds
            if (matchTo <= doc.content.size) {
              matches.push({
                from: matchFrom,
                to: matchTo,
              });
            }

            searchPos = index + 1;
          }
        }
      });

      return matches;
    },
    [],
  );

  // Update search decorations - applies yellow backgrounds to all matches
  const updateSearchDecorations = useCallback(
    (
      matches: Array<{ from: number; to: number }>,
      currentIndex: number,
      editorInstance: TiptapEditor | null,
    ) => {
      if (!editorInstance) return;

      try {
        const { state } = editorInstance;
        const decorations: Decoration[] = [];

        // Add decorations for all matches
        matches.forEach((match, index) => {
          const isActive = index === currentIndex;
          decorations.push(
            Decoration.inline(match.from, match.to, {
              class: isActive ? "search-match-active" : "search-match",
            }),
          );
        });

        const decorationSet = DecorationSet.create(state.doc, decorations);

        // Update decorations via transaction
        const tr = state.tr.setMeta(searchHighlightPluginKey, {
          decorationSet,
        });

        editorInstance.view.dispatch(tr);

        // Scroll to current match
        if (matches[currentIndex]) {
          const match = matches[currentIndex];
          const { node } = editorInstance.view.domAtPos(match.from);
          const element =
            node.nodeType === Node.ELEMENT_NODE
              ? (node as HTMLElement)
              : node.parentElement;

          if (element) {
            element.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        }
      } catch (error) {
        console.error("Failed to update search decorations:", error);
      }
    },
    [],
  );

  // Immediate save function (used for flushing)
  const saveImmediately = useCallback(
    async (noteId: string, content: string) => {
      setIsSaving(true);
      try {
        lastSaveRef.current = { noteId, content };
        await saveNote(content, noteId);
      } finally {
        setIsSaving(false);
      }
    },
    [saveNote],
  );

  // Flush any pending save immediately (saves to the note currently loaded in editor)
  const flushPendingSave = useCallback(async () => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }

    // Use loadedNoteIdRef (the note in the editor) not currentNoteIdRef (which may have changed)
    if (needsSaveRef.current && editorRef.current && loadedNoteIdRef.current) {
      needsSaveRef.current = false;
      const markdown = getMarkdown(editorRef.current);
      await saveImmediately(loadedNoteIdRef.current, markdown);
    }
  }, [saveImmediately, getMarkdown]);

  // Schedule a debounced save (markdown computed only when timer fires)
  const scheduleSave = useCallback(() => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    const savingNoteId = currentNote?.id;
    if (!savingNoteId) return;

    needsSaveRef.current = true;

    saveTimeoutRef.current = window.setTimeout(async () => {
      if (currentNoteIdRef.current !== savingNoteId || !needsSaveRef.current) {
        return;
      }

      // Compute markdown only now, when we actually save
      if (editorRef.current) {
        needsSaveRef.current = false;
        const markdown = getMarkdown(editorRef.current);
        await saveImmediately(savingNoteId, markdown);
      }
    }, 500);
  }, [saveImmediately, getMarkdown, currentNote?.id]);

  const closeBlockMathPopup = useCallback(() => {
    if (blockMathPopupRef.current) {
      blockMathPopupRef.current.destroy();
      blockMathPopupRef.current = null;
    }
  }, []);

  const handleEditBlockMath = useCallback(
    (pos: number) => {
      const currentEditor = editorRef.current;
      if (!currentEditor) return;

      if (linkPopupRef.current) {
        linkPopupRef.current.destroy();
        linkPopupRef.current = null;
      }
      closeBlockMathPopup();

      const node = currentEditor.state.doc.nodeAt(pos);
      if (!node || node.type.name !== "blockMath") {
        return;
      }

      const virtualElement = {
        getBoundingClientRect: () => {
          const nodeDom = currentEditor.view.nodeDOM(pos);
          if (nodeDom instanceof HTMLElement) {
            return nodeDom.getBoundingClientRect();
          }

          const start = currentEditor.view.coordsAtPos(pos);
          const end = currentEditor.view.coordsAtPos(pos + node.nodeSize);
          const left = Math.min(start.left, end.left);
          const top = Math.min(start.top, end.top);
          const right = Math.max(start.right, end.right);
          const bottom = Math.max(start.bottom, end.bottom);

          return {
            width: Math.max(2, right - left),
            height: Math.max(20, bottom - top),
            top,
            left,
            right,
            bottom,
            x: left,
            y: top,
            toJSON: () => ({}),
          } as DOMRect;
        },
      };

      const component = new ReactRenderer(BlockMathEditor, {
        props: {
          initialLatex: String(node.attrs.latex ?? ""),
          onSubmit: (latex: string) => {
            const trimmed = latex.trim();
            if (!trimmed) {
              toast.error("Please enter a formula.");
              return;
            }
            currentEditor
              .chain()
              .focus()
              .updateBlockMath({ pos, latex: trimmed })
              .setTextSelection(pos + node.nodeSize)
              .run();
            closeBlockMathPopup();
          },
          onCancel: () => {
            // Move cursor after the node instead of restoring the NodeSelection,
            // which would re-trigger native DOM selection highlight bleed
            currentEditor
              .chain()
              .focus()
              .setTextSelection(pos + node.nodeSize)
              .run();
            closeBlockMathPopup();
          },
        },
        editor: currentEditor,
      });

      blockMathPopupRef.current = tippy(document.body, {
        getReferenceClientRect: () =>
          virtualElement.getBoundingClientRect() as DOMRect,
        appendTo: () => document.body,
        content: component.element,
        showOnCreate: true,
        interactive: true,
        trigger: "manual",
        placement: "bottom-start",
        offset: [0, 8],
        onDestroy: () => {
          component.destroy();
        },
      });
    },
    [closeBlockMathPopup],
  );

  const handleAddBlockMath = useCallback(() => {
    const currentEditor = editorRef.current;
    if (!currentEditor) return;

    closeBlockMathPopup();
    if (linkPopupRef.current) {
      linkPopupRef.current.destroy();
      linkPopupRef.current = null;
    }
    const { selection, doc } = currentEditor.state;
    const { from, to, empty, $from } = selection;

    if (
      selection instanceof NodeSelection &&
      selection.node.type.name === "blockMath"
    ) {
      handleEditBlockMath(from);
      return;
    }

    if (!empty) {
      const selectedNode = doc.nodeAt(from);
      if (
        selectedNode?.type.name === "blockMath" &&
        from + selectedNode.nodeSize === to
      ) {
        handleEditBlockMath(from);
        return;
      }
    }

    if (empty) {
      const nodeBefore = $from.nodeBefore;
      if (nodeBefore?.type.name === "blockMath") {
        handleEditBlockMath(from - nodeBefore.nodeSize);
        return;
      }
      const nodeAfter = $from.nodeAfter;
      if (nodeAfter?.type.name === "blockMath") {
        handleEditBlockMath(from);
        return;
      }
    }

    const selectedText = empty ? "" : doc.textBetween(from, to, "\n");
    const initialLatex = normalizeBlockMath(selectedText);
    const targetRange = { from, to };
    const hasSelection = from !== to;

    const virtualElement = {
      getBoundingClientRect: () => {
        if (hasSelection) {
          const startPos = currentEditor.view.domAtPos(from);
          const endPos = currentEditor.view.domAtPos(to);

          if (startPos && endPos) {
            try {
              const range = document.createRange();
              range.setStart(startPos.node, startPos.offset);
              range.setEnd(endPos.node, endPos.offset);
              return range.getBoundingClientRect();
            } catch (error) {
              console.error("Block math range creation failed:", error);
            }
          }
        }

        const coords = currentEditor.view.coordsAtPos(from);
        return {
          width: 2,
          height: 20,
          top: coords.top,
          left: coords.left,
          right: coords.right,
          bottom: coords.bottom,
          x: coords.left,
          y: coords.top,
          toJSON: () => ({}),
        } as DOMRect;
      },
    };

    const component = new ReactRenderer(BlockMathEditor, {
      props: {
        initialLatex,
        onSubmit: (latex: string) => {
          const normalizedLatex = latex.trim();
          if (!normalizedLatex) {
            toast.error("Please enter a formula.");
            return;
          }

          const inserted = currentEditor
            .chain()
            .focus()
            .insertContentAt(targetRange, {
              type: "blockMath",
              attrs: { latex: normalizedLatex },
            })
            .command(({ state, tr, dispatch }) => {
              if (!dispatch) return true;

              const { $to } = tr.selection;
              if ($to.nodeAfter?.isTextblock) {
                tr.setSelection(TextSelection.create(tr.doc, $to.pos + 1));
                tr.scrollIntoView();
                return true;
              }

              const paragraphType =
                state.schema.nodes.paragraph ??
                $to.parent.type.contentMatch.defaultType;
              const paragraphNode = paragraphType?.create();
              const insertPos = $to.nodeAfter ? $to.pos : $to.end();

              if (paragraphNode) {
                const $insertPos = tr.doc.resolve(insertPos);
                if (
                  $insertPos.parent.canReplaceWith(
                    $insertPos.index(),
                    $insertPos.index(),
                    paragraphNode.type,
                  )
                ) {
                  tr.insert(insertPos, paragraphNode);
                  tr.setSelection(TextSelection.create(tr.doc, insertPos + 1));
                  tr.scrollIntoView();
                  return true;
                }
              }

              tr.scrollIntoView();
              return true;
            })
            .run();

          if (inserted) {
            closeBlockMathPopup();
          }
        },
        onCancel: () => {
          currentEditor.commands.focus();
          closeBlockMathPopup();
        },
      },
      editor: currentEditor,
    });

    blockMathPopupRef.current = tippy(document.body, {
      getReferenceClientRect: () =>
        virtualElement.getBoundingClientRect() as DOMRect,
      appendTo: () => document.body,
      content: component.element,
      showOnCreate: true,
      interactive: true,
      trigger: "manual",
      placement: "bottom-start",
      offset: [0, 8],
      onDestroy: () => {
        component.destroy();
      },
    });
  }, [closeBlockMathPopup, handleEditBlockMath]);

  const editor = useEditor({
    textDirection,
    extensions: [
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      AlignedParagraph,
      CanvasRef,
      StarterKit.configure({
        paragraph: false,
        heading: {
          levels: [1, 2, 3, 4, 5, 6],
        },
        codeBlock: false,
        // Link is configured explicitly below with app HTML attributes.
        link: false,
        // Replaced below by an Underline instance with a tuned markdown order.
        underline: false,
      }),
      CodeBlockLowlight.extend({
        addNodeView() {
          return ReactNodeViewRenderer(CodeBlockView);
        },
      }).configure({
        lowlight,
        defaultLanguage: null,
      }),
      Placeholder.configure({
        placeholder: "Start writing... Type [[ or @ to link a note",
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: "underline cursor-pointer",
        },
      }),
      // Convert markdown link syntax [text](url) into real links when typed
      Extension.create({
        name: "markdownLinkInputRule",
        addInputRules() {
          return [
            new InputRule({
              find: /\[([^\]]+)\]\(([^)]+)\)$/,
              handler: ({ state, range, match, commands }) => {
                const [, text, rawUrl] = match;
                const url = normalizeUrl(rawUrl);
                commands.command(({ tr }) => {
                  const linkMark = state.schema.marks.link.create({
                    href: url,
                  });
                  const textNode = state.schema.text(text, [linkMark]);
                  tr.replaceWith(range.from, range.to, textNode);
                  return true;
                });
              },
            }),
          ];
        },
      }),
      Image.configure({
        inline: false,
        allowBase64: false,
      }),
      UnderlineMarkdown,
      ColoredHighlight,
      HeadingAnchor.configure({
        onCopy: (heading, slug) => copyHeadingLinkRef.current?.(heading, slug),
      }),
      TextStyleMarkdown,
      Color,
      FontSize,
      SuperscriptMarkdown,
      SubscriptMarkdown,
      Iframe,
      Callout,
      TaskList,
      TaskItem.extend({
        addNodeView() {
          return ReactNodeViewRenderer(TaskItemView);
        },
      }).configure({
        nested: true,
      }),
      TableKit.configure({
        table: {
          resizable: false,
          HTMLAttributes: {
            class: "not-prose",
          },
        },
      }),
      Frontmatter,
      Markdown.configure({}),
      SearchHighlight.configure({
        matches: [],
        currentIndex: 0,
      }),
      SlashCommand,
      Wikilink,
      WikilinkSuggestion,
      NoteMentionSuggestion,
      Comment,
      ScratchBlockMath.configure({
        katexOptions: {
          throwOnError: false,
          displayMode: true,
          macros: katexMacros,
        },
        onClick: (_node, pos) => {
          handleEditBlockMath(pos);
        },
      }),
    ],
    editorProps: {
      attributes: {
        class:
          "prose prose-lg dark:prose-invert max-w-3xl mx-auto focus:outline-none min-h-full px-6 pt-8 pb-24",
        spellcheck: "true",
        autocorrect: "on",
        autocapitalize: "sentences",
      },
      // Serialize copied text as markdown instead of plain text
      clipboardTextSerializer: (slice) => {
        const fallback = slice.content.textBetween(
          0,
          slice.content.size,
          "\n\n",
        );
        const currentEditor = editorRef.current;
        const manager = currentEditor?.storage.markdown?.manager;
        if (!currentEditor || !manager) return fallback;
        try {
          const doc = currentEditor.schema.topNodeType.create(
            null,
            slice.content,
          );
          return manager.serialize(doc.toJSON());
        } catch {
          return fallback;
        }
      },
      // Trap Tab key inside the editor
      handleKeyDown: (_view, event) => {
        // Mod+Alt+M: comment on the current selection (Google Docs style).
        if (
          (event.metaKey || event.ctrlKey) &&
          event.altKey &&
          event.key.toLowerCase() === "m"
        ) {
          event.preventDefault();
          openCommentFromSelectionRef.current?.();
          return true;
        }
        // Mod+Shift+. / Mod+Shift+, step the font size (Google Docs style).
        if ((event.metaKey || event.ctrlKey) && event.shiftKey) {
          const key = event.key;
          if (key === "." || key === ">") {
            event.preventDefault();
            adjustFontSizeRef.current?.(1);
            return true;
          }
          if (key === "," || key === "<") {
            event.preventDefault();
            adjustFontSizeRef.current?.(-1);
            return true;
          }
        }
        if (event.key === "Tab") {
          // Allow default tab behavior (indent in lists, etc.)
          // but prevent focus from leaving the editor
          return false;
        }
        return false;
      },
      // Clicking commented text opens its comment popover.
      handleClick: (_view, _pos, event) => {
        const target = event.target as HTMLElement | null;
        const markElement = target?.closest?.(
          "mark[data-comment-id]",
        ) as HTMLElement | null;
        if (!markElement) return false;
        const id = markElement.getAttribute("data-comment-id");
        if (!id) return false;
        let body = "";
        try {
          body = decodeURIComponent(markElement.getAttribute("data-comment") ?? "");
        } catch {
          body = markElement.getAttribute("data-comment") ?? "";
        }
        openCommentByIdRef.current?.(
          id,
          body,
          { x: event.clientX, y: event.clientY },
          markElement.getAttribute("data-comment-color") ?? undefined,
        );
        return true;
      },
      // Handle markdown and image paste
      handlePaste: (_view, event) => {
        const clipboardData = event.clipboardData;
        if (!clipboardData) return false;

        // Check for images first
        const items = Array.from(clipboardData.items);
        const imageItem = items.find((item) => item.type.startsWith("image/"));

        if (imageItem) {
          const blob = imageItem.getAsFile();
          if (blob) {
            // Convert blob to base64 and handle async operations
            const reader = new FileReader();
            reader.onload = async () => {
              const base64 = (reader.result as string).split(",")[1]; // Remove data:image/...;base64, prefix

              try {
                // Persist the image (notes folder in Tauri, asset store on the server)
                const relativePath = await invoke<string>(
                  "save_clipboard_image",
                  { base64Data: base64 },
                );
                const src = await notesAssetUrl(relativePath);

                // Insert image
                editorRef.current?.chain().focus().setImage({ src }).run();
              } catch (error) {
                console.error("Failed to paste image:", error);
                toast.error("Failed to paste image");
              }
            };
            reader.onerror = () => {
              console.error("Failed to read clipboard image:", reader.error);
              toast.error("Failed to read clipboard image");
            };
            reader.readAsDataURL(blob);
            return true; // Handled
          }
        }

        // Handle markdown text paste
        const text = clipboardData.getData("text/plain");
        if (!text) return false;

        // Bare Mermaid diagram (copied body without ``` fences) → wrap it in a
        // mermaid code block so it renders. Inside an existing code block the
        // default paste is correct (inserts the text).
        if (isMermaidDiagram(text)) {
          const currentEditor = editorRef.current;
          if (currentEditor && !currentEditor.isActive("codeBlock")) {
            currentEditor.commands.insertContent({
              type: "codeBlock",
              attrs: { language: "mermaid" },
              content: [{ type: "text", text: text.trim() }],
            });
            return true;
          }
        }

        // Check if text looks like markdown (has common markdown patterns)
        const markdownPatterns =
          /^#{1,6}\s|^\s*[-*+]\s|^\s*\d+\.\s|^\s*>\s|```|^\s*\[.*\]\(.*\)|^\s*!\[|\*\*.*\*\*|__.*__|~~.*~~|^\s*[-*_]{3,}\s*$|^\|.+\||\$\$[\s\S]+?\$\$/m;
        if (!markdownPatterns.test(text)) {
          // Not markdown, let TipTap handle it normally
          return false;
        }

        // Parse markdown and insert using editor ref
        const currentEditor = editorRef.current;
        if (!currentEditor) return false;

        const manager = currentEditor.storage.markdown?.manager;
        if (manager && typeof manager.parse === "function") {
          try {
            const parsed = manager.parse(text);
            if (parsed) {
              currentEditor.commands.insertContent(parsed);
              return true;
            }
          } catch {
            // Fall back to default paste behavior
          }
        }

        return false;
      },
    },
    onCreate: ({ editor: editorInstance }) => {
      editorRef.current = editorInstance;
    },
    onUpdate: () => {
      if (isLoadingRef.current) return;
      scheduleSave();
    },
    onSelectionUpdate: () => {
      // Trigger re-render to update toolbar active states
      setSelectionKey((k) => k + 1);
    },
    // Prevent flash of unstyled content during initial render
    immediatelyRender: false,
  });

  // Embed dialog is opened from the toolbar button or the /embed slash command.
  const openEmbedDialog = useCallback(() => {
    setIframeDialogOpen(true);
  }, []);

  const handleEmbedSubmit = useCallback(
    (rawUrl: string, title?: string) => {
      const src = normalizeEmbedUrl(rawUrl);
      if (!src) {
        toast.error("Enter a valid https embed URL");
        return;
      }
      if (!editor) return;
      editor
        .chain()
        .focus()
        .setIframe({ src, title, width: 560, height: 315 })
        .run();
      setIframeDialogOpen(false);
    },
    [editor],
  );

  // Listen for the /embed slash command (the dialog state lives in this component).
  useEffect(() => {
    const handler = () => setIframeDialogOpen(true);
    window.addEventListener("slash-command-embed", handler);
    return () => window.removeEventListener("slash-command-embed", handler);
  }, []);

  // Track which note's content is currently loaded in the editor
  const loadedNoteIdRef = useRef<string | null>(null);
  // Track the modified timestamp of the loaded content
  const loadedModifiedRef = useRef<number | null>(null);
  // Track the last save (note ID and content) to detect our own saves vs external changes
  const lastSaveRef = useRef<{ noteId: string; content: string } | null>(null);
  // Track reloadVersion to detect manual refreshes
  const lastReloadVersionRef = useRef(0);

  // Notify parent component when editor is ready
  useEffect(() => {
    onEditorReady?.(editor);
  }, [editor, onEditorReady]);

  // Sync notes list into editor storage for wikilink autocomplete
  useEffect(() => {
    if (!editor || !notes) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const storage = (editor.storage as any).wikilink as
      | WikilinkStorage
      | undefined;
    if (storage) storage.notes = notes;
  }, [editor, notes]);

  // Search navigation functions (defined after editor is created)
  const goToNextMatch = useCallback(() => {
    if (searchMatches.length === 0 || !editor) return;
    const nextIndex = (currentMatchIndex + 1) % searchMatches.length;
    setCurrentMatchIndex(nextIndex);
    updateSearchDecorations(searchMatches, nextIndex, editor);
  }, [searchMatches, currentMatchIndex, editor, updateSearchDecorations]);

  const goToPreviousMatch = useCallback(() => {
    if (searchMatches.length === 0 || !editor) return;
    const prevIndex =
      (currentMatchIndex - 1 + searchMatches.length) % searchMatches.length;
    setCurrentMatchIndex(prevIndex);
    updateSearchDecorations(searchMatches, prevIndex, editor);
  }, [searchMatches, currentMatchIndex, editor, updateSearchDecorations]);

  // Handle search query change
  const handleSearchChange = useCallback((query: string) => {
    setSearchQuery(query);
  }, []);

  const replaceCurrent = useCallback((replaceText: string) => {
    if (!editor || !searchQuery.trim()) return;

    // Recompute from current doc state to avoid stale debounced matches.
    const currentMatches = findMatches(searchQuery, editor);
    if (currentMatches.length === 0) return;

    const safeIndex = Math.min(currentMatchIndex, currentMatches.length - 1);
    const match = currentMatches[safeIndex];
    if (!match) return;

    editor.view.dispatch(
      editor.state.tr.insertText(replaceText, match.from, match.to)
    );

    const newMatches = findMatches(searchQuery, editor);
    setSearchMatches(newMatches);

    if (newMatches.length > 0) {
      // Move to the first match after the replaced range.
      const nextPos = match.from + replaceText.length;
      const nextIndex = newMatches.findIndex((m) => m.from >= nextPos);
      const resolvedIndex = nextIndex === -1 ? 0 : nextIndex;
      setCurrentMatchIndex(resolvedIndex);
      updateSearchDecorations(newMatches, resolvedIndex, editor);
    } else {
      setCurrentMatchIndex(0);
      updateSearchDecorations([], 0, editor);
    }
  }, [editor, searchQuery, currentMatchIndex, findMatches, updateSearchDecorations]);

  const replaceAll = useCallback((replaceText: string) => {
    if (!editor || !searchQuery) return;
    const currentMatches = findMatches(searchQuery, editor);
    if (currentMatches.length === 0) return;

    const tr = editor.state.tr;
    for (let i = currentMatches.length - 1; i >= 0; i--) {
      const match = currentMatches[i];
      tr.insertText(replaceText, match.from, match.to);
    }
    editor.view.dispatch(tr);

    const newMatches = findMatches(searchQuery, editor);
    setSearchMatches(newMatches);
    setCurrentMatchIndex(0);
    updateSearchDecorations(newMatches, 0, editor);
  }, [editor, searchQuery, findMatches, updateSearchDecorations]);

  // Debounced search effect
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchMatches([]);
      setCurrentMatchIndex(0);
      // Clear decorations when search is empty
      if (editor) {
        updateSearchDecorations([], 0, editor);
      }
      return;
    }

    const timer = setTimeout(() => {
      if (!editor) return;
      const matches = findMatches(searchQuery, editor);
      setSearchMatches(matches);
      setCurrentMatchIndex(0);
      // Always update decorations (clears old highlights when no matches)
      updateSearchDecorations(matches, 0, editor);
    }, 150);

    return () => clearTimeout(timer);
  }, [searchQuery, editor, findMatches, updateSearchDecorations]);

  // Handle clicks on wikilinks and external links
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (!document.querySelector('.tool-popover.relative')) return;
      if (document.querySelector('[role="alertdialog"], [role="dialog"]')) return;
      editor?.commands.setTextSelection(editor.state.selection.to);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editor]);

  useEffect(() => {
    const openCanvasPicker = () => setCanvasPickerOpen(true);
    window.addEventListener("open-canvas-picker", openCanvasPicker);
    return () =>
      window.removeEventListener("open-canvas-picker", openCanvasPicker);
  }, []);

  useEffect(() => {
    const insertDrawing = (language: "excalidraw" | "flow") => {
      if (!editor) return;
      const text =
        language === "excalidraw" ? makeExcalidrawJson() : makeFlowJson();
      editor
        .chain()
        .focus()
        .insertContent({
          type: "codeBlock",
          attrs: { language },
          content: [{ type: "text", text }],
        })
        .run();
    };
    const onDrawing = () => insertDrawing("excalidraw");
    const onFlow = () => insertDrawing("flow");
    window.addEventListener("insert-drawing-block", onDrawing);
    window.addEventListener("insert-flow-block", onFlow);
    return () => {
      window.removeEventListener("insert-drawing-block", onDrawing);
      window.removeEventListener("insert-flow-block", onFlow);
    };
  }, [editor]);

  useEffect(() => {
    const openLayout = () => setLayoutDialogOpen(true);
    window.addEventListener("open-editor-layout", openLayout);
    return () => window.removeEventListener("open-editor-layout", openLayout);
  }, []);

  useEffect(() => {
    if (!editor) return;

    const handleEditorClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;

      // Check for wikilink click first (no modifier key required)
      const wikilinkEl = target.closest("[data-wikilink]");
      if (wikilinkEl) {
        e.preventDefault();
        const noteTitle = wikilinkEl.getAttribute("data-note-title");
        const currentNotes = notesRef.current;
        if (noteTitle && currentNotes) {
          const note = currentNotes.find(
            (n) => n.title.toLowerCase() === noteTitle.toLowerCase(),
          );
          if (note) {
            notesCtxRef.current?.selectNote(note.id);
          } else {
            toast.info(`Note "${noteTitle}" does not exist yet`);
          }
        }
        return;
      }

      // Internal heading links (#slug) smooth-scroll to the heading instead of
      // opening a URL; the anchor button copies links in this same format.
      const link = target.closest("a");
      if (link) {
        const rawHref = link.getAttribute("href") ?? "";
        if (rawHref.startsWith("#")) {
          e.preventDefault();
          const slug = decodeURIComponent(rawHref.slice(1));
          const heading = editor.view.dom.querySelector<HTMLElement>(
            `[id="${CSS.escape(slug)}"]`,
          );
          const container = scrollContainerRef.current;
          if (heading && container) {
            const top =
              heading.getBoundingClientRect().top -
              container.getBoundingClientRect().top +
              container.scrollTop -
              24;
            container.scrollTo({ top, behavior: "smooth" });
            flashHeading(editor.view, slug);
          }
          return;
        }
        e.preventDefault();
        if ((e.metaKey || e.ctrlKey) && link.href) {
          // Use raw href attribute and normalize to handle protocol-less URLs
          const rawHref = link.getAttribute("href") ?? "";
          const normalizedHref = normalizeUrl(rawHref);
          if (isAllowedUrlScheme(normalizedHref)) {
            openUrl(normalizedHref).catch((error) =>
              console.error("Failed to open link:", error),
            );
          } else {
            toast.error("Cannot open links with this URL scheme");
          }
        }
      }
    };

    const editorElement = editor.view.dom;
    editorElement.addEventListener("click", handleEditorClick);

    return () => {
      editorElement.removeEventListener("click", handleEditorClick);
    };
  }, [editor]);

  // Load note content when the current note changes
  useEffect(() => {
    // Skip if no note or editor
    if (!currentNote || !editor) {
      return;
    }

    const isSameNote = currentNote.id === loadedNoteIdRef.current;

    // Detect rename BEFORE flush to prevent stale-ID saves from creating duplicates.
    // When a save renames the file (title changed), the ID changes but we're still
    // editing the same note. Update loadedNoteIdRef first so any flush uses the new ID.
    if (!isSameNote) {
      const lastSave = lastSaveRef.current;
      if (
        lastSave?.noteId === loadedNoteIdRef.current &&
        lastSave?.content === currentNote.content
      ) {
        loadedNoteIdRef.current = currentNote.id;
        loadedModifiedRef.current = currentNote.modified;
        lastSaveRef.current = null;
        // If user typed during the rename, flush with the now-correct ID
        if (needsSaveRef.current) {
          flushPendingSave();
        }
        return;
      }
    }

    // Flush any pending save before switching to a different note
    if (!isSameNote && needsSaveRef.current) {
      flushPendingSave();
    }
    // Reset source mode when genuinely switching notes (renames return early above)
    if (!isSameNote) {
      setSourceMode(false);
      if (sourceTimeoutRef.current) {
        clearTimeout(sourceTimeoutRef.current);
        sourceTimeoutRef.current = null;
      }
    }
    // Check if this is a manual reload (user clicked Refresh button or pressed Cmd+R)
    const isManualReload = reloadVersion !== lastReloadVersionRef.current;

    if (isSameNote) {
      if (isManualReload) {
        // Manual reload - update the editor content
        lastReloadVersionRef.current = reloadVersion;
        loadedModifiedRef.current = currentNote.modified;
        isLoadingRef.current = true;
        const manager = editor.storage.markdown?.manager;
        if (manager) {
          try {
            const parsed = manager.parse(currentNote.content);
            editor.commands.setContent(parsed);
          } catch {
            editor.commands.setContent(currentNote.content);
          }
        } else {
          editor.commands.setContent(currentNote.content);
        }
        isLoadingRef.current = false;
        return;
      }
      // Just a save - update refs but don't reload content
      loadedModifiedRef.current = currentNote.modified;
      return;
    }

    const isNewNote = loadedNoteIdRef.current === null;
    const wasEmpty = !isNewNote && currentNote.content?.trim() === "";
    const loadingNoteId = currentNote.id;

    loadedNoteIdRef.current = loadingNoteId;
    loadedModifiedRef.current = currentNote.modified;

    isLoadingRef.current = true;

    // Blur editor before setting content to prevent ghost cursor
    editor.commands.blur();

    // Parse markdown and set content
    const manager = editor.storage.markdown?.manager;
    if (manager) {
      try {
        const parsed = manager.parse(currentNote.content);
        editor.commands.setContent(parsed);
      } catch {
        // Fallback to plain text if parsing fails
        editor.commands.setContent(currentNote.content);
      }
    } else {
      editor.commands.setContent(currentNote.content);
    }

    // Scroll to top after content is set (must be after setContent to work reliably)
    scrollContainerRef.current?.scrollTo(0, 0);

    // Capture note ID to check in RAF callback - prevents race condition
    // if user switches notes quickly before RAF fires
    requestAnimationFrame(() => {
      // Bail if a different note started loading
      if (loadedNoteIdRef.current !== loadingNoteId) {
        return;
      }

      // Scroll again in RAF to ensure it takes effect after DOM updates
      scrollContainerRef.current?.scrollTo(0, 0);

      isLoadingRef.current = false;

      if (consumePendingNewNote?.(loadingNoteId)) {
        if (!focusAndSelectTitle(editor)) {
          editor.commands.focus("start");
        }
        return;
      }

      // For brand new empty notes, focus and select all so user can start typing
      // Skip if the note list has focus (e.g. keyboard navigation with arrow keys)
      if ((isNewNote || wasEmpty) && currentNote.content.trim() === "") {
        const noteListFocused =
          document.activeElement?.closest("[data-note-list]");
        if (!noteListFocused) {
          editor.commands.focus("start");
          editor.commands.selectAll();
        }
      }
      // For existing notes, don't auto-focus - let user click where they want
    });
  }, [
    currentNote,
    editor,
    flushPendingSave,
    reloadVersion,
    consumePendingNewNote,
  ]);

  // Scroll to top on mount (e.g., when returning from settings)
  useEffect(() => {
    scrollContainerRef.current?.scrollTo(0, 0);
  }, []);

  // Cleanup on unmount - flush pending saves
  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
      // Flush any pending save before unmounting
      if (needsSaveRef.current && editorRef.current) {
        needsSaveRef.current = false;
        const manager = editorRef.current.storage.markdown?.manager;
        const markdown = manager
          ? manager.serialize(editorRef.current.getJSON())
          : editorRef.current.getText();
        // Fire and forget - save will complete in background
        saveNote(markdown);
      }
      if (linkPopupRef.current) {
        linkPopupRef.current.destroy();
      }
      if (blockMathPopupRef.current) {
        blockMathPopupRef.current.destroy();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only run cleanup on unmount, not when saveNote changes

  // Link handlers - show inline popup at cursor position
  const handleAddLink = useCallback(() => {
    if (!editor) return;

    // Close block math popup if open (popups are mutually exclusive)
    closeBlockMathPopup();

    // Destroy existing popup if any
    if (linkPopupRef.current) {
      linkPopupRef.current.destroy();
      linkPopupRef.current = null;
    }

    // Get existing link URL if cursor is on a link
    const existingUrl = editor.getAttributes("link").href || "";

    // Get selection bounds for popup placement using DOM Range for accurate multi-line support
    const { from, to } = editor.state.selection;
    const hasSelection = from !== to;

    // Create a virtual element at the selection for tippy to anchor to
    const virtualElement = {
      getBoundingClientRect: () => {
        // For selections with text, use DOM Range for accurate bounds
        if (hasSelection) {
          const startPos = editor.view.domAtPos(from);
          const endPos = editor.view.domAtPos(to);

          if (startPos && endPos) {
            try {
              const range = document.createRange();
              range.setStart(startPos.node, startPos.offset);
              range.setEnd(endPos.node, endPos.offset);
              return range.getBoundingClientRect();
            } catch (e) {
              // Fallback if range creation fails
              console.error("Range creation failed:", e);
            }
          }
        }

        // For collapsed cursor, use coordsAtPos with proper viewport positioning
        const coords = editor.view.coordsAtPos(from);

        // Create a DOMRect-like object with proper positioning
        return {
          width: 2,
          height: 20,
          top: coords.top,
          left: coords.left,
          right: coords.right,
          bottom: coords.bottom,
          x: coords.left,
          y: coords.top,
          toJSON: () => ({}),
        } as DOMRect;
      },
    };

    // Create the link editor component
    const component = new ReactRenderer(LinkEditor, {
      props: {
        initialUrl: existingUrl,
        // Only show text input if there's no selection AND not editing an existing link
        initialText: hasSelection || existingUrl ? undefined : "",
        onSubmit: (url: string, text?: string) => {
          const normalizedUrl = normalizeUrl(url);
          if (normalizedUrl) {
            if (text !== undefined) {
              // No selection case - insert new link with text
              if (text.trim()) {
                editor
                  .chain()
                  .focus()
                  .insertContent({
                    type: "text",
                    text: text.trim(),
                    marks: [{ type: "link", attrs: { href: normalizedUrl } }],
                  })
                  .run();
              }
            } else {
              // Has selection - apply link to selection
              editor
                .chain()
                .focus()
                .extendMarkRange("link")
                .setLink({ href: normalizedUrl })
                .run();
            }
          } else {
            editor.chain().focus().extendMarkRange("link").unsetLink().run();
          }
          linkPopupRef.current?.destroy();
          linkPopupRef.current = null;
        },
        onRemove: () => {
          editor.chain().focus().extendMarkRange("link").unsetLink().run();
          linkPopupRef.current?.destroy();
          linkPopupRef.current = null;
        },
        onCancel: () => {
          editor.commands.focus();
          linkPopupRef.current?.destroy();
          linkPopupRef.current = null;
        },
      },
      editor,
    });

    // Create tippy popup
    linkPopupRef.current = tippy(document.body, {
      getReferenceClientRect: () =>
        virtualElement.getBoundingClientRect() as DOMRect,
      appendTo: () => document.body,
      content: component.element,
      showOnCreate: true,
      interactive: true,
      trigger: "manual",
      placement: "bottom-start",
      offset: [0, 8],
      onDestroy: () => {
        component.destroy();
      },
    });
  }, [editor, closeBlockMathPopup]);

  // Image handler
  const handleAddImage = useCallback(async () => {
    if (!editor) return;
    // Browser: use a hidden file input and upload to the server asset store.
    if (capabilities.isWeb) {
      webImageInputRef.current?.click();
      return;
    }
    const selected = await openDialog({
      multiple: false,
      filters: [
        {
          name: "Images",
          extensions: ["png", "jpg", "jpeg", "gif", "webp", "svg"],
        },
      ],
    });
    if (!selected) return;
    try {
      // Copy image to assets folder and get relative path (assets/filename.ext)
      const relativePath = await invoke<string>("copy_image_to_assets", {
        sourcePath: selected as string,
      });
      const src = await notesAssetUrl(relativePath);
      editor.chain().focus().setImage({ src }).run();
    } catch (error) {
      console.error("Failed to add image:", error);
    }
  }, [editor]);

  // Browser-only: insert an image picked through the hidden file input.
  const handleWebImageSelected = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      // Reset so picking the same file again still fires onChange
      event.target.value = "";
      if (!file || !editor) return;
      try {
        const relativePath = await uploadFile(file);
        const src = await notesAssetUrl(relativePath);
        editor.chain().focus().setImage({ src }).run();
      } catch (error) {
        console.error("Failed to add image:", error);
        toast.error("Failed to add image");
      }
    },
    [editor],
  );

  // Listen for slash command image insertion
  useEffect(() => {
    const handler = () => handleAddImage();
    window.addEventListener("slash-command-image", handler);
    return () => window.removeEventListener("slash-command-image", handler);
  }, [handleAddImage]);

  // Listen for slash command block math insertion
  useEffect(() => {
    const handler = () => handleAddBlockMath();
    window.addEventListener("slash-command-block-math", handler);
    return () =>
      window.removeEventListener("slash-command-block-math", handler);
  }, [handleAddBlockMath]);

  // Keyboard shortcut for Cmd+K to add link (only when editor is focused)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        // Only handle if we're in the editor
        const target = e.target as HTMLElement;
        const isInEditor = target.closest(".ProseMirror");
        if (isInEditor && editor) {
          e.preventDefault();
          handleAddLink();
        }
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [handleAddLink, editor]);

  // Keyboard shortcut for Cmd+Shift+C to open copy menu
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === "c") {
        e.preventDefault();
        setCopyMenuOpen(true);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Open and focus editor search (supports repeated Cmd/Ctrl+F)
  const openEditorSearch = useCallback(() => {
    setSearchOpen(true);
    requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
  }, []);

  // Cmd/Ctrl+F to open search, ⌥⌘F (macOS) / Ctrl+H to open replace
  // (works when document/editor area is focused)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const openFind =
        (e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "f";
      // Cmd+H is reserved by macOS (Hide), so replace uses the platform
      // convention: ⌥⌘F on macOS, Ctrl+H elsewhere. e.code is checked on
      // macOS because ⌥ changes e.key to a special character ("ƒ").
      const openReplace = isMac
        ? e.metaKey && e.altKey && !e.shiftKey && e.code === "KeyF"
        : e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "h";
      if (openFind || openReplace) {
        if (!currentNote || !editor) return;

        const target = e.target as HTMLElement;
        const tagName = target.tagName.toLowerCase();

        // Don't intercept if user is in an input/textarea (except the editor itself or search toolbar)
        if (
          (tagName === "input" || tagName === "textarea") &&
          !target.closest(".ProseMirror") &&
          !target.closest(".search-toolbar-container")
        ) {
          return;
        }

        // Don't intercept if in sidebar
        if (target.closest('[class*="sidebar"]')) {
          return;
        }

        // Open search for the editor
        e.preventDefault();
        if (openReplace) {
          setIsReplaceOpen(true);
        }
        openEditorSearch();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [editor, currentNote, openEditorSearch]);

  // Clear search on note switch
  useEffect(() => {
    if (currentNote?.id) {
      setSearchOpen(false);
      setSearchQuery("");
      setReplaceQuery("");
      setIsReplaceOpen(false);
      setSearchMatches([]);
      setCurrentMatchIndex(0);
      // Clear decorations
      if (editor) {
        updateSearchDecorations([], 0, editor);
      }
    }
  }, [currentNote?.id, editor, updateSearchDecorations]);

  // Copy handlers
  const handleCopyMarkdown = useCallback(async () => {
    if (!editor) return;
    try {
      const markdown = getMarkdown(editor);
      await writeClipboardText(markdown);
      toast.success("Copied as Markdown");
    } catch (error) {
      console.error("Failed to copy markdown:", error);
      toast.error("Failed to copy");
    }
  }, [editor, getMarkdown]);

  const handleCopyPlainText = useCallback(async () => {
    if (!editor) return;
    try {
      const markdown = getMarkdown(editor);
      const plainText = plainTextFromMarkdown(markdown);
      await writeClipboardText(plainText);
      toast.success("Copied as plain text");
    } catch (error) {
      console.error("Failed to copy plain text:", error);
      toast.error("Failed to copy");
    }
  }, [editor, getMarkdown]);

  const handleCopyHtml = useCallback(async () => {
    if (!editor) return;
    try {
      const html = editor.getHTML();
      await writeClipboardText(html);
      toast.success("Copied as HTML");
    } catch (error) {
      console.error("Failed to copy HTML:", error);
      toast.error("Failed to copy");
    }
  }, [editor]);

  // Download handlers
  const handleDownloadPdf = useCallback(async () => {
    if (!editor || !currentNote) return;
    try {
      await downloadPdf(editor, currentNote.title);
    } catch (error) {
      console.error("Failed to open print dialog:", error);
      toast.error("Failed to open print dialog");
    }
  }, [editor, currentNote]);

  // Listen for Cmd+P print shortcut
  useEffect(() => {
    const handler = () => handleDownloadPdf();
    window.addEventListener("print-note", handler);
    return () => window.removeEventListener("print-note", handler);
  }, [handleDownloadPdf]);

  const handleDownloadMarkdown = useCallback(async () => {
    if (!editor || !currentNote) return;
    try {
      const markdown = getMarkdown(editor);
      const saved = await downloadMarkdown(markdown, currentNote.title);
      if (saved) {
        toast.success("Markdown saved successfully");
      }
    } catch (error) {
      console.error("Failed to download markdown:", error);
      toast.error("Failed to save markdown");
    }
  }, [editor, currentNote, getMarkdown]);

  // Toggle source mode — computes anchor data and toggles state;
  // focus/scroll restoration happens in the useLayoutEffect below.
  const toggleSourceMode = useCallback(() => {
    if (!editor) return;
    const container = scrollContainerRef.current;

    if (!sourceMode) {
      // === Entering source mode (TipTap → textarea) ===
      const md = getMarkdown(editor);

      // Find which top-level block is at the viewport top
      let topBlockIndex = 0;
      if (container) {
        const rect = container.getBoundingClientRect();
        try {
          const topPos = editor.view.posAtCoords({
            left: rect.left + rect.width / 2,
            top: rect.top + 10,
          });
          if (topPos) {
            const resolved = editor.state.doc.resolve(
              Math.min(topPos.pos, editor.state.doc.content.size),
            );
            topBlockIndex = resolved.index(0);
          }
        } catch {
          // posAtCoords can fail at edges
        }
      }

      // Find which block the cursor is in
      let cursorBlockIndex = 0;
      try {
        const { from } = editor.state.selection;
        const resolved = editor.state.doc.resolve(
          Math.min(from, editor.state.doc.content.size),
        );
        cursorBlockIndex = resolved.index(0);
      } catch {
        // resolve can fail at edges
      }

      sourceModeTransitionRef.current = { topBlockIndex, cursorBlockIndex, md };
      setSourceContent(md);
      setSourceMode(true);
    } else {
      // === Exiting source mode (textarea → TipTap) ===
      const textarea = container?.querySelector(
        "textarea",
      ) as HTMLTextAreaElement | null;

      // Find which block is at the top of the textarea and which has the cursor
      let topBlockIndex = 0;
      let cursorBlockIndex = 0;
      if (textarea) {
        const blockOffsets = getMarkdownBlockOffsets(sourceContent);
        const lineHeight =
          parseFloat(getComputedStyle(textarea).lineHeight) || 20;
        const topLine = Math.floor(textarea.scrollTop / lineHeight);
        const lines = sourceContent.split("\n");
        let charOffset = 0;
        for (let i = 0; i < Math.min(topLine, lines.length); i++) {
          charOffset += lines[i].length + 1;
        }
        for (let i = 0; i < blockOffsets.length; i++) {
          if (blockOffsets[i] <= charOffset) topBlockIndex = i;
          if (blockOffsets[i] <= textarea.selectionStart) cursorBlockIndex = i;
        }
      }

      sourceModeTransitionRef.current = { topBlockIndex, cursorBlockIndex };

      // Parse and set content
      const manager = editor.storage.markdown?.manager;
      if (manager) {
        try {
          const parsed = manager.parse(sourceContent);
          editor.commands.setContent(parsed);
        } catch {
          editor.commands.setContent(sourceContent);
        }
      } else {
        editor.commands.setContent(sourceContent);
      }
      setSourceMode(false);
    }
  }, [editor, sourceMode, sourceContent, getMarkdown]);

  // Restore focus and scroll position after source mode transitions.
  // useLayoutEffect runs synchronously after React commits DOM changes,
  // guaranteeing the new textarea / EditorContent is mounted.
  useLayoutEffect(() => {
    let rafId: number | undefined;
    const transition = sourceModeTransitionRef.current;
    if (!transition) {
      return () => {};
    }
    sourceModeTransitionRef.current = null;

    const container = scrollContainerRef.current;

    if (sourceMode) {
      // Just entered source mode — focus textarea and scroll to anchor block
      const textarea = container?.querySelector(
        "textarea",
      ) as HTMLTextAreaElement | null;
      if (!textarea) return () => {};

      const md = transition.md || "";

      // Place cursor at the start of the same block in markdown
      const blockOffsets = getMarkdownBlockOffsets(md);
      const cursorPos =
        transition.cursorBlockIndex < blockOffsets.length
          ? blockOffsets[transition.cursorBlockIndex]
          : md.length;
      textarea.setSelectionRange(cursorPos, cursorPos);
      textarea.focus();

      if (transition.topBlockIndex < blockOffsets.length) {
        const charOffset = blockOffsets[transition.topBlockIndex];
        const linesBefore = md.slice(0, charOffset).split("\n").length - 1;
        const lineHeight =
          parseFloat(getComputedStyle(textarea).lineHeight) || 20;
        textarea.scrollTop = linesBefore * lineHeight;
      }
    } else if (editor) {
      // Just exited source mode — focus editor and scroll to anchor block.
      // Use rAF because EditorContent reattaches the ProseMirror view in
      // its own useEffect, which hasn't run yet during useLayoutEffect.
      rafId = requestAnimationFrame(() => {
        if (!editor.view?.dom?.isConnected) return;
        const doc = editor.state.doc;
        editor.commands.focus(
          blockIndexToPos(doc, transition.cursorBlockIndex),
        );

        // Scroll to anchor block
        const el = scrollContainerRef.current;
        if (el) {
          try {
            el.scrollTop = 0;
            const coords = editor.view.coordsAtPos(
              blockIndexToPos(doc, transition.topBlockIndex),
            );
            const containerRect = el.getBoundingClientRect();
            el.scrollTop = coords.top - containerRect.top;
          } catch {
            // coordsAtPos can fail if view isn't fully rendered
          }
        }
      });
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [sourceMode, editor]);

  // Listen for toggle-source-mode custom event (from App.tsx shortcut / command palette)
  useEffect(() => {
    const handler = () => toggleSourceMode();
    window.addEventListener("toggle-source-mode", handler);
    return () => window.removeEventListener("toggle-source-mode", handler);
  }, [toggleSourceMode]);

  // Auto-save in source mode with debounce
  const handleSourceChange = useCallback(
    (value: string) => {
      setSourceContent(value);
      if (sourceTimeoutRef.current) {
        clearTimeout(sourceTimeoutRef.current);
      }
      sourceTimeoutRef.current = window.setTimeout(async () => {
        if (currentNote) {
          setIsSaving(true);
          try {
            lastSaveRef.current = { noteId: currentNote.id, content: value };
            await saveNote(value, currentNote.id);
          } catch (error) {
            console.error("Failed to save note:", error);
            toast.error("Failed to save note");
          } finally {
            setIsSaving(false);
          }
        }
      }, 300);
    },
    [currentNote, saveNote],
  );

  if (!currentNote) {
    // Preview mode: show loading state (content not yet loaded)
    if (previewMode) {
      return (
        <div className="flex-1 flex flex-col bg-bg">
          {!isWindows && (
            <div
              className="h-10 shrink-0 flex items-end px-4 pb-1"
              data-tauri-drag-region
            ></div>
          )}
          <div className="flex-1 flex items-center justify-center">
            <SpinnerIcon className="w-6 h-6 text-text-muted animate-spin" />
          </div>
        </div>
      );
    }

    // A note is selected but not yet loaded — show loading spinner to avoid empty state flash
    if (notesCtx?.selectedNoteId) {
      return (
        <div className="flex-1 flex flex-col bg-bg">
          {!isWindows && (
            <div
              className="h-10 shrink-0 flex items-end px-4 pb-1"
              data-tauri-drag-region
            ></div>
          )}
          <div className="flex-1 flex items-center justify-center">
            <SpinnerIcon className="w-6 h-6 text-text-muted animate-spin" />
          </div>
        </div>
      );
    }

    // Folder mode: show empty state with "New Note" button
    return (
      <div className="flex-1 flex flex-col bg-bg">
        {/* Drag region */}
        {!isWindows && (
          <div
            className="h-10 shrink-0 flex items-end px-4 pb-1"
            data-tauri-drag-region
          ></div>
        )}
        <div className="flex-1 flex items-center justify-center pb-8">
          <div className="text-center text-text-muted select-none">
            <div
              role="img"
              aria-label="Note"
              className="w-42 aspect-square mx-auto mb-1"
              style={{
                backgroundColor: "var(--color-text)",
                WebkitMaskImage: "url(/note-dark.png)",
                WebkitMaskSize: "contain",
                WebkitMaskRepeat: "no-repeat",
                WebkitMaskPosition: "center",
                maskImage: "url(/note-dark.png)",
                maskSize: "contain",
                maskRepeat: "no-repeat",
                maskPosition: "center",
              }}
            />
            <h1 className="text-2xl text-text font-serif mb-1 tracking-[-0.01em] ">
              What's on your mind?
            </h1>
            <p className="text-sm">
              Pick up where you left off, or start something new
            </p>
            {createNote && (
              <Button
                onClick={createNote}
                variant="secondary"
                size="md"
                className="mt-4"
              >
                New Note{" "}
                <span className="text-text-muted ml-1">
                  {mod}
                  {isMac ? "" : "+"}N
                </span>
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-bg overflow-hidden">
      {/* Drag region with sidebar toggle, date and save status */}
      <div
        className={cn(
          "h-11 shrink-0 flex items-center justify-between px-3",
          !isSidebarActive && !isWindows && "pl-22",
        )}
        data-tauri-drag-region
      >
        <div
          className={`titlebar-no-drag flex items-center gap-1 min-w-0 transition-opacity duration-400 ${needsSidebarDelay ? "delay-200" : ""} ${focusMode ? "opacity-0 pointer-events-none" : "opacity-100"}`}
        >
          {onToggleSidebar && (
            <IconButton
              onClick={onToggleSidebar}
              title={
                isSidebarActive
                  ? `Hide sidebar (${mod}${isMac ? "" : "+"}\\)`
                  : `Show sidebar (${mod}${isMac ? "" : "+"}\\)`
              }
              className="shrink-0"
            >
              <PanelLeftIcon className="w-4.5 h-4.5 stroke-[1.5]" />
            </IconButton>
          )}
          <span className="text-xs text-text-muted mb-px truncate">
            {formatDateTime(currentNote.modified)}
          </span>
        </div>
        <div
          className={`titlebar-no-drag flex items-center gap-px shrink-0 transition-opacity duration-400 ${needsSidebarDelay ? "delay-200" : ""} ${focusMode ? "opacity-0 pointer-events-none" : "opacity-100"}`}
        >
          {hasExternalChanges ? (
            <Tooltip
              content={`External changes detected (${mod}${isMac ? "" : "+"}R to refresh)`}
            >
              <button
                onClick={reloadCurrentNote}
                className="h-7 px-2 flex items-center gap-1 text-xs text-text-muted hover:bg-bg-emphasis rounded transition-colors font-medium"
              >
                <RefreshCwIcon className="w-4 h-4 stroke-[1.6]" />
                <span>Refresh</span>
              </button>
            </Tooltip>
          ) : isSaving ? (
            <Tooltip content="Saving...">
              <div className="h-7 w-7 flex items-center justify-center">
                <SpinnerIcon className="w-4.5 h-4.5 text-text-muted/40 stroke-[1.5] animate-spin" />
              </div>
            </Tooltip>
          ) : (
            <Tooltip content="All changes saved">
              <div className="h-7 w-7 flex items-center justify-center rounded-full">
                <CircleCheckIcon className="w-4.5 h-4.5 mt-px stroke-[1.5] text-text-muted/40" />
              </div>
            </Tooltip>
          )}
          {currentNote && pinNote && unpinNote && (
            <Tooltip content={isPinned ? "Unpin note" : "Pin note"}>
              <IconButton
                onClick={async () => {
                  if (!currentNote) return;
                  try {
                    if (isPinned) {
                      await unpinNote(currentNote.id);
                      toast.success("Note unpinned");
                    } else {
                      await pinNote(currentNote.id);
                      toast.success("Note pinned");
                    }
                    // Reload settings to update isPinned state
                    const updatedSettings = await notesService.getSettings();
                    setSettings(updatedSettings);
                  } catch (error) {
                    console.error("Failed to pin/unpin note:", error);
                    toast.error(
                      `Failed to ${isPinned ? "unpin" : "pin"} note: ${
                        error instanceof Error ? error.message : "Unknown error"
                      }`,
                    );
                  }
                }}
              >
                <PinIcon
                  className={cn(
                    "w-5 h-5 stroke-[1.3]",
                    isPinned && "fill-current",
                  )}
                />
              </IconButton>
            </Tooltip>
          )}
          {currentNote && (
            <Tooltip content={`Find in note (${mod}${isMac ? "" : "+"}F)`}>
              <IconButton onClick={openEditorSearch}>
                <SearchIcon className="w-4.25 h-4.25 stroke-[1.6]" />
              </IconButton>
            </Tooltip>
          )}
          {currentNote && (
            <Tooltip
              content={
                sourceMode
                  ? `View Formatted (${mod}${isMac ? "" : "+"}${shift}${isMac ? "" : "+"}M)`
                  : `View Markdown Source (${mod}${isMac ? "" : "+"}${shift}${isMac ? "" : "+"}M)`
              }
            >
              <IconButton onClick={toggleSourceMode}>
                {sourceMode ? (
                  <MarkdownOffIcon className="w-4.75 h-4.75 stroke-[1.4]" />
                ) : (
                  <MarkdownIcon className="w-4.75 h-4.75 stroke-[1.4]" />
                )}
              </IconButton>
            </Tooltip>
          )}
          <DropdownMenu.Root open={copyMenuOpen} onOpenChange={setCopyMenuOpen}>
            <Tooltip
              content={`Export (${mod}${isMac ? "" : "+"}${shift}${isMac ? "" : "+"}C)`}
            >
              <DropdownMenu.Trigger asChild>
                <IconButton>
                  <ShareIcon className="w-4.25 h-4.25 stroke-[1.6]" />
                </IconButton>
              </DropdownMenu.Trigger>
            </Tooltip>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                className="min-w-35 bg-bg border border-border rounded-md shadow-lg py-1 z-50"
                sideOffset={5}
                align="end"
                onCloseAutoFocus={(e) => {
                  // Prevent focus returning to trigger button
                  e.preventDefault();
                }}
                onKeyDown={(e) => {
                  // Stop arrow keys from bubbling to note list navigation
                  if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                    e.stopPropagation();
                  }
                }}
              >
                <DropdownMenu.Item
                  className="px-3 py-1.5 text-sm text-text cursor-pointer outline-none hover:bg-bg-muted focus:bg-bg-muted flex items-center gap-2"
                  onSelect={handleCopyMarkdown}
                >
                  <CopyIcon className="w-4 h-4 stroke-[1.6]" />
                  Copy Markdown
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="px-3 py-1.5 text-sm text-text cursor-pointer outline-none hover:bg-bg-muted focus:bg-bg-muted flex items-center gap-2"
                  onSelect={handleCopyPlainText}
                >
                  <CopyIcon className="w-4 h-4 stroke-[1.6]" />
                  Copy Plain Text
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="px-3 py-1.5 text-sm text-text cursor-pointer outline-none hover:bg-bg-muted focus:bg-bg-muted flex items-center gap-2"
                  onSelect={handleCopyHtml}
                >
                  <CopyIcon className="w-4 h-4 stroke-[1.6]" />
                  Copy HTML
                </DropdownMenu.Item>
                <DropdownMenu.Separator className="h-px bg-border my-1" />
                <DropdownMenu.Item
                  className="px-3 py-1.5 text-sm text-text cursor-pointer outline-none hover:bg-bg-muted focus:bg-bg-muted flex items-center gap-2"
                  onSelect={handleDownloadPdf}
                >
                  <DownloadIcon className="w-4 h-4 stroke-[1.6]" />
                  Print as PDF
                </DropdownMenu.Item>
                <DropdownMenu.Item
                  className="px-3 py-1.5 text-sm text-text cursor-pointer outline-none hover:bg-bg-muted focus:bg-bg-muted flex items-center gap-2"
                  onSelect={handleDownloadMarkdown}
                >
                  <DownloadIcon className="w-4 h-4 stroke-[1.6]" />
                  Export Markdown
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
          {onSaveToFolder && (
            <Tooltip content="Save in Folder">
              <IconButton
                onClick={onSaveToFolder}
                aria-label="Save in Folder"
                disabled={saveToFolderDisabled}
              >
                {saveToFolderDisabled ? (
                  <SpinnerIcon className="w-4.25 h-4.25 animate-spin" />
                ) : (
                  <FolderPlusIcon className="w-4.25 h-4.25 stroke-[1.6]" />
                )}
              </IconButton>
            </Tooltip>
          )}
        </div>
      </div>

      {/* Format Bar – transition only after initial mount to avoid height animation on note load */}
      <div
        data-format-bar
        className={`${focusMode || sourceMode ? "opacity-0 max-h-0 overflow-hidden pointer-events-none" : "opacity-100 max-h-20"} ${hasTransitioned ? `transition-all duration-400 ${needsSidebarDelay ? "delay-200" : ""}` : ""}`}
      >
        <FormatBar
          editor={editor}
          onAddLink={handleAddLink}
          onAddBlockMath={handleAddBlockMath}
          onAddImage={handleAddImage}
          onEmbed={openEmbedDialog}
          onAddComment={() => openCommentFromSelectionRef.current?.()}
          onHighlight={(anchor) => openHighlightPopoverRef.current?.(anchor)}
          onFontSizeIncrease={() => adjustFontSizeRef.current?.(1)}
          onFontSizeDecrease={() => adjustFontSizeRef.current?.(-1)}
        />
      </div>

      {/* Editor content area with resize handles overlay */}
      <div data-editor-content-area className="flex-1 relative overflow-hidden">
        {!focusMode && !sourceMode && (
          <EditorWidthHandles containerRef={scrollContainerRef} />
        )}
        {/* Browser-only image picker (Tauri uses the native dialog) */}
        {capabilities.isWeb && (
          <input
            ref={webImageInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleWebImageSelected}
          />
        )}
        <div
          data-editor-scroll
          ref={scrollContainerRef}
          className="absolute inset-0 overflow-y-auto overflow-x-hidden"
          dir={textDirection}
        >
          {sourceMode ? (
            /* Markdown source textarea */
            <div className="h-full">
              <textarea
                value={sourceContent}
                onChange={(e) => handleSourceChange(e.target.value)}
                wrap="off"
                dir={textDirection}
                className="w-full h-full bg-transparent text-text focus:outline-none resize-none px-6 pt-8 pb-24 mx-auto block"
                style={{
                  maxWidth: "var(--editor-max-width, 48rem)",
                  fontFamily:
                    "ui-monospace, 'SF Mono', SFMono-Regular, Menlo, Monaco, 'Courier New', monospace",
                  fontSize: "0.875em",
                  lineHeight: "var(--editor-line-height)",
                  tabSize: 2,
                }}
                spellCheck={false}
              />
            </div>
          ) : (
            <>
              {searchOpen && (
                <div className="sticky top-2 z-10 animate-in fade-in slide-in-from-top-4 duration-200 pointer-events-none pr-2 flex justify-end">
                  <div className="pointer-events-auto">
                    <SearchToolbar
                      inputRef={searchInputRef}
                      query={searchQuery}
                      onChange={handleSearchChange}
                      onNext={goToNextMatch}
                      onPrevious={goToPreviousMatch}
                      onClose={() => {
                        setSearchOpen(false);
                        setSearchQuery("");
                        setReplaceQuery("");
                        setIsReplaceOpen(false);
                        setSearchMatches([]);
                        setCurrentMatchIndex(0);
                        // Clear decorations and refocus editor
                        if (editor) {
                          updateSearchDecorations([], 0, editor);
                          editor.commands.focus();
                        }
                      }}
                      currentMatch={
                        searchMatches.length === 0 ? 0 : currentMatchIndex + 1
                      }
                      totalMatches={searchMatches.length}
                      replaceQuery={replaceQuery}
                      onReplaceChange={setReplaceQuery}
                      onReplace={() => replaceCurrent(replaceQuery)}
                      onReplaceAll={() => replaceAll(replaceQuery)}
                      isReplaceOpen={isReplaceOpen}
                      onToggleReplace={() => setIsReplaceOpen(!isReplaceOpen)}
                    />
                  </div>
                </div>
              )}
              <div
                className="h-full"
                onContextMenu={async (e) => {
                  if (!editor) return;
                  // Native table context menu is desktop-only; the browser keeps its own menu.
                  if (!capabilities.isTauri) return;

                  // Get the position at the click coordinates
                  const clickPos = editor.view.posAtCoords({
                    left: e.clientX,
                    top: e.clientY,
                  });

                  if (!clickPos) return;

                  // Set the selection to the clicked position
                  editor.chain().focus().setTextSelection(clickPos.pos).run();

                  // Check if we're in a table after updating selection
                  if (!editor.isActive("table")) return;

                  e.preventDefault();

                  try {
                    // Work with the updated selection
                    const { state } = editor;
                    const { selection } = state;
                    const { $anchor } = selection;

                    // Find the table cell/header node
                    let cellDepth = $anchor.depth;
                    while (
                      cellDepth > 0 &&
                      state.doc.resolve($anchor.pos).node(cellDepth).type
                        .name !== "tableCell" &&
                      state.doc.resolve($anchor.pos).node(cellDepth).type
                        .name !== "tableHeader"
                    ) {
                      cellDepth--;
                    }

                    // Guard: if we didn't find a table cell, bail out
                    if (cellDepth <= 0) return;

                    const resolvedNode = state.doc
                      .resolve($anchor.pos)
                      .node(cellDepth);
                    if (
                      resolvedNode.type.name !== "tableCell" &&
                      resolvedNode.type.name !== "tableHeader"
                    ) {
                      return;
                    }

                    // Get the cell position
                    const cellPos = $anchor.before(cellDepth);

                    // Check if we're in the first column (index 0 in parent row)
                    const rowNode = state.doc
                      .resolve(cellPos)
                      .node(cellDepth - 1);
                    let cellIndex = 0;
                    rowNode.forEach((_node, offset) => {
                      if (
                        offset <
                        cellPos - $anchor.before(cellDepth - 1) - 1
                      ) {
                        cellIndex++;
                      }
                    });
                    const isFirstColumn = cellIndex === 0;

                    // Check if we're in the first row (index 0 in parent table)
                    const tableNode = state.doc
                      .resolve(cellPos)
                      .node(cellDepth - 2);
                    let rowIndex = 0;
                    tableNode.forEach((_node, offset) => {
                      if (
                        offset <
                        $anchor.before(cellDepth - 1) -
                          $anchor.before(cellDepth - 2) -
                          1
                      ) {
                        rowIndex++;
                      }
                    });
                    const isFirstRow = rowIndex === 0;

                    const menuItems: ContextMenuItem[] = [];

                    // Only show "Add Column Before" if not in first column
                    if (!isFirstColumn) {
                      menuItems.push({
                        text: "Add Column Before",
                        action: () =>
                          editor.chain().focus().addColumnBefore().run(),
                      });
                    }
                    menuItems.push({
                      text: "Add Column After",
                      action: () => editor.chain().focus().addColumnAfter().run(),
                    });
                    menuItems.push({
                      text: "Delete Column",
                      action: () => editor.chain().focus().deleteColumn().run(),
                    });
                    menuItems.push({ separator: true });

                    // Only show "Add Row Above" if not in first row
                    if (!isFirstRow) {
                      menuItems.push({
                        text: "Add Row Above",
                        action: () =>
                          editor.chain().focus().addRowBefore().run(),
                      });
                    }
                    menuItems.push({
                      text: "Add Row Below",
                      action: () => editor.chain().focus().addRowAfter().run(),
                    });
                    menuItems.push({
                      text: "Delete Row",
                      action: () => editor.chain().focus().deleteRow().run(),
                    });
                    menuItems.push({ separator: true });
                    menuItems.push({
                      text: "Toggle Header Row",
                      action: () =>
                        editor.chain().focus().toggleHeaderRow().run(),
                    });
                    menuItems.push({
                      text: "Toggle Header Column",
                      action: () =>
                        editor.chain().focus().toggleHeaderColumn().run(),
                    });
                    menuItems.push({ separator: true });
                    menuItems.push({
                      text: "Delete Table",
                      action: () => editor.chain().focus().deleteTable().run(),
                    });

                    await showContextMenu(menuItems);
                  } catch (err) {
                    console.error("Table context menu error:", err);
                  }
                }}
              >
                <EditorContent editor={editor} className="h-full text-text" />
                {editor && (
                  <BubbleMenu
                    editor={editor}
                    options={{ placement: "top", offset: 8 }}
                    shouldShow={({ editor: current, state }) =>
                      !state.selection.empty &&
                      !commentPopoverOpenRef.current &&
                      !highlightPopoverOpenRef.current &&
                      !current.isActive("codeBlock") &&
                      !current.isActive("code") &&
                      !current.isActive("frontmatter")
                    }
                    className="tool-popover relative flex items-center gap-0.5 rounded-lg border border-border bg-bg p-1 shadow-lg"
                  >
                    <div ref={bubbleToolsRef} className="flex items-center">
{sectionOrder(bubbleLayout, "bubble").map((id) => {
                      const buttonClass =
                        "flex h-7 w-7 items-center justify-center rounded transition-colors hover:bg-bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
                      const activeClass = (active: boolean) =>
                        cn(buttonClass, active && "text-accent");
                      switch (id) {
                        case "bold":
                          return (
                            <button key="bold" data-tool-id="bold" type="button" aria-label="Bold" aria-pressed={editor.isActive("bold")} className={activeClass(editor.isActive("bold"))} onClick={() => editor.chain().focus().toggleBold().run()}>
                              <BoldIcon className="w-4 h-4 stroke-[1.7]" />
                            </button>
                          );
                        case "italic":
                          return (
                            <button key="italic" data-tool-id="italic" type="button" aria-label="Italic" aria-pressed={editor.isActive("italic")} className={activeClass(editor.isActive("italic"))} onClick={() => editor.chain().focus().toggleItalic().run()}>
                              <ItalicIcon className="w-4 h-4 stroke-[1.7]" />
                            </button>
                          );
                        case "underline":
                          return (
                            <button key="underline" data-tool-id="underline" type="button" aria-label="Underline" aria-pressed={editor.isActive("underline")} className={activeClass(editor.isActive("underline"))} onClick={() => editor.chain().focus().toggleUnderline().run()}>
                              <UnderlineIcon className="w-4 h-4 stroke-[1.7]" />
                            </button>
                          );
                        case "strike":
                          return (
                            <button key="strike" data-tool-id="strike" type="button" aria-label="Strikethrough" aria-pressed={editor.isActive("strike")} className={activeClass(editor.isActive("strike"))} onClick={() => editor.chain().focus().toggleStrike().run()}>
                              <StrikethroughIcon className="w-4 h-4 stroke-[1.7]" />
                            </button>
                          );
                        case "highlight":
                          return (
                            <div key="highlight" data-tool-id="highlight" className="flex items-center">
                              <button
                                type="button"
                                aria-label="Highlight"
                                title="Highlight with last colour"
                                aria-pressed={editor.isActive("highlight")}
                                className={activeClass(editor.isActive("highlight"))}
                                onClick={() => {
                                  if (editor.isActive("highlight")) {
                                    editor.chain().focus().unsetMark("highlight").run();
                                  } else if (bubbleLayout.colors.highlight === "#f2c94c") {
                                    editor.chain().focus().toggleHighlight().run();
                                  } else {
                                    editor.chain().focus().setMark("highlight", { color: bubbleLayout.colors.highlight }).run();
                                  }
                                }}
                              >
                                <span className="relative">
                                  <HighlightIcon className="w-4 h-4 stroke-[1.7]" />
                                  <span className="absolute -bottom-1 left-1/2 h-[3px] w-3 -translate-x-1/2 rounded-full" style={{ backgroundColor: bubbleLayout.colors.highlight }} />
                                </span>
                              </button>
                              <button
                                type="button"
                                aria-label="Choose highlight colour"
                                title="Choose highlight colour"
                                className="flex h-7 w-4 items-center justify-center rounded text-text-muted transition-colors hover:bg-bg-muted hover:text-text"
                                onClick={(event) => {
                                  const rect = event.currentTarget.getBoundingClientRect();
                                  openHighlightPopoverRef.current?.({ x: rect.left, y: rect.bottom });
                                }}
                              >
                                <ChevronDownIcon className="w-3 h-3 stroke-[1.8]" />
                              </button>
                            </div>
                          );
                        case "text-color":
                          return (
                            <button key="text-color" data-tool-id="text-color" type="button" aria-label="Text colour" aria-expanded={bubblePanel === "text-color"} className={activeClass(editor.isActive("textStyle"))} onClick={() => setBubblePanel((value) => value === "text-color" ? null : "text-color")}>
                              <span className="relative">
                                <TextColorIcon className="w-4 h-4 stroke-[1.7]" />
                                <span className="absolute -bottom-1 left-1/2 h-[3px] w-3 -translate-x-1/2 rounded-full" style={{ backgroundColor: editor.getAttributes("textStyle").color ?? bubbleLayout.colors.text }} />
                              </span>
                            </button>
                          );
                        case "link":
                          return (
                            <button key="link" data-tool-id="link" type="button" aria-label="Link" className={activeClass(editor.isActive("link"))} onClick={() => handleAddLink()}>
                              <LinkIcon className="w-4 h-4 stroke-[1.7]" />
                            </button>
                          );
                        case "h1":
                          return (
                            <button key="h1" data-tool-id="h1" type="button" aria-label="Heading 1" aria-pressed={editor.isActive("heading", { level: 1 })} className={cn(buttonClass, "text-[11px] font-semibold", editor.isActive("heading", { level: 1 }) && "text-accent")} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}>
                              H1
                            </button>
                          );
                        case "comment":
                          return (
                            <button key="comment" data-tool-id="comment" type="button" aria-label="Comment on selection" className="flex h-7 items-center gap-1 rounded px-2 text-xs font-medium text-text transition-colors hover:bg-bg-muted" onClick={() => openCommentFromSelectionRef.current?.()}>
                              <CommentIcon className="w-3.5 h-3.5 stroke-[1.8]" />
                              Comment
                            </button>
                          );
                        case "font-decrease":
                          return (
                            <button key="font-decrease" data-tool-id="font-decrease" type="button" aria-label="Decrease font size" title="Decrease font size" className={buttonClass} onClick={() => adjustFontSizeRef.current?.(-1)}>
                              <FontDecreaseIcon className="w-4 h-4 stroke-[1.7]" />
                            </button>
                          );
                        case "font-increase":
                          return (
                            <button key="font-increase" data-tool-id="font-increase" type="button" aria-label="Increase font size" title="Increase font size" className={buttonClass} onClick={() => adjustFontSizeRef.current?.(1)}>
                              <FontIncreaseIcon className="w-4 h-4 stroke-[1.7]" />
                            </button>
                          );
                        default:
                          return null;
                      }
                    })}
                    </div>
                    <button
                      type="button"
                      aria-label="More formatting tools"
                      aria-expanded={bubblePanel === "more"}
                      className="flex h-7 items-center rounded px-1.5 text-xs font-medium text-text-muted transition-colors hover:bg-bg-muted hover:text-text"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() =>
                        setBubblePanel((value) => (value === "more" ? null : "more"))
                      }
                    >
                      More
                    </button>
                    {bubblePanel === "text-color" && (
                      <div className="tool-popover absolute right-0 top-full z-30 mt-1 w-44 rounded-lg border border-border bg-bg p-2 shadow-xl">
                        <div className="mb-1 text-2xs font-medium uppercase tracking-wide text-text-muted">
                          Text colour
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                          {TEXT_COLORS.map((color) => (
                            <button
                              key={color.value}
                              type="button"
                              aria-label={color.name}
                              className="h-6 w-6 rounded border border-border transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                              style={{ backgroundColor: color.value }}
                              onMouseDown={(event) => event.preventDefault()}
                              onClick={() => {
                                mergeTextStyleAttrs(editor, { color: color.value });
                                rememberLastColor("text", color.value);
                                setBubblePanel(null);
                              }}
                            />
                          ))}
                        </div>
                        <button
                          type="button"
                          className="mt-2 flex w-full items-center gap-1 rounded px-1 py-1 text-xs text-text-muted hover:bg-bg-muted"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => {
                            mergeTextStyleAttrs(editor, { color: null });
                            setBubblePanel(null);
                          }}
                        >
                          <XIcon className="w-3.5 h-3.5" /> Remove colour
                        </button>
                      </div>
                    )}
                    {bubblePanel === "more" && (
                      <div className="tool-popover absolute right-0 top-full z-30 mt-1 w-64 rounded-lg border border-border bg-bg p-2 shadow-xl">
                        <div className="mb-1 flex items-center justify-between">
                          <div className="text-2xs font-medium uppercase tracking-wide text-text-muted">
                            Selection tools
                          </div>
                          <button
                            type="button"
                            className="rounded px-1.5 py-0.5 text-xs text-text-muted hover:bg-bg-muted hover:text-text"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => setBubblePanel(null)}
                          >
                            Done
                          </button>
                        </div>
                        {BUBBLE_ITEMS.map((item) => {
                          const shown = !bubbleLayout.bubble.hidden.includes(item.id);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              role="checkbox"
                              aria-checked={shown}
                              aria-label={`${shown ? "Remove" : "Add"} ${item.label}`}
                              className="flex w-full cursor-pointer items-center gap-2 rounded px-1 py-1 text-left text-xs text-text hover:bg-bg-muted"
                              onMouseDown={(event) => event.preventDefault()}
                              onClick={() =>
                                setToolHidden("bubble", item.id, shown)
                              }
                            >
                              <Checkbox
                                checked={shown}
                                tabIndex={-1}
                                onCheckedChange={() => undefined}
                                className="pointer-events-none"
                              />
                              <span className="truncate">{item.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </BubbleMenu>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      {highlightPopover && (
        <HighlightPopover
          anchor={highlightPopover.anchor}
          color={highlightPopover.color}
          onPick={applyHighlight}
          onRemove={removeHighlight}
          onClose={() => setHighlightPopover(null)}
        />
      )}
      {commentPopover && (
        <CommentPopover
          mode={commentPopover.mode}
          anchor={commentPopover.anchor}
          body={commentPopover.body}
          color={commentPopover.color}
          quote={commentPopover.quote}
          onSave={handleCommentSave}
          onDelete={
            commentPopover.mode === "view" ? handleCommentDelete : undefined
          }
          onClose={() => setCommentPopover(null)}
        />
      )}
      <IframeDialog
        open={iframeDialogOpen}
        onOpenChange={setIframeDialogOpen}
        onSubmit={handleEmbedSubmit}
      />
      <EditorLayoutDialog
        open={layoutDialogOpen}
        onOpenChange={setLayoutDialogOpen}
      />
      <CanvasPicker
        open={canvasPickerOpen}
        onClose={() => setCanvasPickerOpen(false)}
        onSelect={(id) => {
          editor?.chain().focus().insertCanvasRef({ id }).run();
        }}
      />
    </div>
  );
}
