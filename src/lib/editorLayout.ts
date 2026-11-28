import { useSyncExternalStore } from "react";
import { getSettings, updateSettings } from "../services/notes";
import {
  announce,
  getToolDragData,
  hasToolDrag,
  setToolDragData,
} from "./toolDrag";

/** Sections of the editor chrome whose items can be reordered/hidden. */
export type LayoutSection = "toolbar" | "bubble" | "slash";

export interface LayoutItem {
  id: string;
  label: string;
  /** Matches the DOM label (title/aria-label/text) of a formatting-toolbar item. */
  match?: RegExp;
}

/** Formatting toolbar items, in their default order. */
export const FORMAT_BAR_ITEMS: LayoutItem[] = [
  { id: "bold", label: "Bold", match: /^Bold/ },
  { id: "italic", label: "Italic", match: /^Italic/ },
  { id: "underline", label: "Underline", match: /^Underline/ },
  { id: "strike", label: "Strikethrough", match: /^Strikethrough/ },
  { id: "highlight", label: "Highlight", match: /^Highlight/ },
  { id: "comment", label: "Comment", match: /^Comment on selection/ },
  { id: "text-color", label: "Text colour", match: /^Text Colour/ },
  { id: "font-decrease", label: "Decrease font size", match: /^Decrease font size/ },
  { id: "font-increase", label: "Increase font size", match: /^Increase font size/ },
  { id: "superscript", label: "Superscript", match: /^Superscript/ },
  { id: "subscript", label: "Subscript", match: /^Subscript/ },
  { id: "h1", label: "Heading 1", match: /^Heading 1/ },
  { id: "h2", label: "Heading 2", match: /^Heading 2/ },
  { id: "h3", label: "Heading 3", match: /^Heading 3/ },
  { id: "h4", label: "Heading 4", match: /^Heading 4/ },
  { id: "bullet-list", label: "Bullet list", match: /^Bullet List/ },
  { id: "numbered-list", label: "Numbered list", match: /^Numbered List/ },
  { id: "task-list", label: "Task list", match: /^Task List/ },
  { id: "blockquote", label: "Blockquote", match: /^Blockquote/ },
  { id: "inline-code", label: "Inline code", match: /^Inline Code/ },
  { id: "code-block", label: "Code block", match: /^Code Block/ },
  { id: "block-math", label: "Block math", match: /^Block Math/ },
  { id: "horizontal-rule", label: "Horizontal rule", match: /^Horizontal Rule/ },
  { id: "link", label: "Link", match: /^Add Link/ },
  { id: "wikilink", label: "Wikilink", match: /^Insert Wikilink/ },
  { id: "image", label: "Image", match: /^Add Image/ },
  { id: "embed", label: "Embed", match: /^Embed Video/ },
  { id: "callout", label: "Callout", match: /^Insert Callout/ },
  { id: "table", label: "Table", match: /^Insert Table/ },
  { id: "align-left", label: "Align left", match: /^Align Left/ },
  { id: "align-center", label: "Align centre", match: /^Align Centre/ },
  { id: "align-right", label: "Align right", match: /^Align Right/ },
  { id: "align-justify", label: "Justify", match: /^Justify/ },
  { id: "drawing", label: "Drawing", match: /^(Insert )?Drawing/ },
  { id: "flow", label: "Diagram", match: /^(Insert )?(Flow )?Diagram/ },
];

/** Selection (floating) toolbar items. */
export const BUBBLE_ITEMS: LayoutItem[] = [
  { id: "bold", label: "Bold" },
  { id: "italic", label: "Italic" },
  { id: "underline", label: "Underline" },
  { id: "strike", label: "Strikethrough" },
  { id: "highlight", label: "Highlight" },
  { id: "text-color", label: "Text colour" },
  { id: "link", label: "Link" },
  { id: "h1", label: "Heading 1" },
  { id: "comment", label: "Comment" },
  { id: "font-decrease", label: "Decrease font size" },
  { id: "font-increase", label: "Increase font size" },
];

/** Tools that ship outside a surface until the user adds them. */
export const DEFAULT_HIDDEN: Record<LayoutSection, string[]> = {
  toolbar: ["align-left", "align-center", "align-right", "align-justify"],
  bubble: ["comment", "font-decrease", "font-increase"],
  slash: [],
};

/** Slash-menu commands. */
export const SLASH_ITEMS: LayoutItem[] = [
  { id: "text", label: "Text" },
  { id: "h1", label: "Heading 1" },
  { id: "h2", label: "Heading 2" },
  { id: "h3", label: "Heading 3" },
  { id: "h4", label: "Heading 4" },
  { id: "bullet-list", label: "Bullet List" },
  { id: "numbered-list", label: "Numbered List" },
  { id: "task-list", label: "Task List" },
  { id: "comment", label: "Comment" },
  { id: "callout-note", label: "Note (callout)" },
  { id: "callout-tip", label: "Tip (callout)" },
  { id: "callout-warning", label: "Warning (callout)" },
  { id: "callout-danger", label: "Danger (callout)" },
  { id: "blockquote", label: "Blockquote" },
  { id: "code-block", label: "Code Block" },
  { id: "mermaid", label: "Mermaid Diagram" },
  { id: "block-math", label: "Block Math" },
  { id: "horizontal-rule", label: "Horizontal Rule" },
  { id: "image", label: "Image" },
  { id: "embed", label: "Embed" },
  { id: "table", label: "Table" },
  { id: "wikilink", label: "Wikilink" },
  { id: "drawing", label: "Drawing" },
  { id: "flow", label: "Diagram" },
  { id: "canvas", label: "Canvas reference" },
];

export type ToolCategory = "Text" | "Headings" | "Blocks" | "Insert" | "Align";

export const TOOL_CATEGORY: Record<string, ToolCategory> = {
  bold: "Text", italic: "Text", underline: "Text", strike: "Text",
  highlight: "Text", comment: "Text", "text-color": "Text",
  "font-decrease": "Text", "font-increase": "Text",
  superscript: "Text", subscript: "Text", link: "Text", wikilink: "Text",
  h1: "Headings", h2: "Headings", h3: "Headings", h4: "Headings",
  "bullet-list": "Blocks", "numbered-list": "Blocks", "task-list": "Blocks",
  blockquote: "Blocks", "inline-code": "Blocks", "code-block": "Blocks",
  "block-math": "Blocks", "horizontal-rule": "Blocks",
  image: "Insert", embed: "Insert", callout: "Insert", table: "Insert",
  "align-left": "Align", "align-center": "Align",
  "align-right": "Align", "align-justify": "Align",
  drawing: "Insert", flow: "Insert",
  mermaid: "Insert", text: "Blocks",
  "callout-note": "Insert", "callout-tip": "Insert",
  "callout-warning": "Insert", "callout-danger": "Insert",
};

export function categoryOf(id: string): ToolCategory {
  return TOOL_CATEGORY[id] ?? "Text";
}

export interface EditorColors {
  highlight: string;
  text: string;
}

export const DEFAULT_LAST_COLORS: EditorColors = {
  highlight: "#f2c94c",
  text: "#e8590c",
};

export const SECTION_ITEMS: Record<LayoutSection, LayoutItem[]> = {
  toolbar: FORMAT_BAR_ITEMS,
  bubble: BUBBLE_ITEMS,
  slash: SLASH_ITEMS,
};

export const SECTION_LABELS: Record<LayoutSection, string> = {
  toolbar: "Formatting toolbar",
  bubble: "Selection toolbar",
  slash: "Slash menu",
};

export interface SectionLayout {
  order: string[];
  hidden: string[];
}

export interface EditorLayout {
  toolbar: SectionLayout;
  bubble: SectionLayout;
  slash: SectionLayout;
  /** Last-used colours so split tools apply them without opening a palette. */
  colors: EditorColors;
}

function defaultSection(section: LayoutSection): SectionLayout {
  return {
    order: SECTION_ITEMS[section].map((item) => item.id),
    hidden: [...DEFAULT_HIDDEN[section]],
  };
}

export function defaultEditorLayout(): EditorLayout {
  return {
    toolbar: defaultSection("toolbar"),
    bubble: defaultSection("bubble"),
    slash: defaultSection("slash"),
    colors: { ...DEFAULT_LAST_COLORS },
  };
}

function normalizeSection(
  section: LayoutSection,
  raw: Partial<SectionLayout> | undefined,
): SectionLayout {
  const known = new Set(SECTION_ITEMS[section].map((item) => item.id));
  const seen = new Set<string>();
  const order: string[] = [];
  for (const id of raw?.order ?? []) {
    if (known.has(id) && !seen.has(id)) {
      seen.add(id);
      order.push(id);
    }
  }
  // New items added by a release land at the end instead of disappearing.
  for (const item of SECTION_ITEMS[section]) {
    if (!seen.has(item.id)) order.push(item.id);
  }
  const hidden = (raw?.hidden ?? DEFAULT_HIDDEN[section]).filter((id) =>
    known.has(id),
  );
  return { order, hidden };
}

export function normalizeEditorLayout(raw: unknown): EditorLayout {
  const source = (raw ?? {}) as Partial<Record<LayoutSection, Partial<SectionLayout>>>;
  const rawColors = (raw as { colors?: Partial<EditorColors> } | null)?.colors;
  const hex = (value: unknown, fallback: string) =>
    typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
  return {
    toolbar: normalizeSection("toolbar", source.toolbar),
    bubble: normalizeSection("bubble", source.bubble),
    slash: normalizeSection("slash", source.slash),
    colors: {
      highlight: hex(rawColors?.highlight, DEFAULT_LAST_COLORS.highlight),
      text: hex(rawColors?.text, DEFAULT_LAST_COLORS.text),
    },
  };
}

// ---------------------------------------------------------------------------
// Tiny external store so the editor, slash menu and settings dialog share the
// same live layout without threading props through every component.
// ---------------------------------------------------------------------------
let current = defaultEditorLayout();
const listeners = new Set<() => void>();

export function getEditorLayout(): EditorLayout {
  return current;
}

export function setEditorLayoutStore(raw: unknown): void {
  current = normalizeEditorLayout(raw);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useEditorLayout(): EditorLayout {
  return useSyncExternalStore(subscribe, getEditorLayout, getEditorLayout);
}

/** Visible items of a section, in the user's order. */
export function sectionOrder(
  layout: EditorLayout,
  section: LayoutSection,
): string[] {
  const hidden = new Set(layout[section].hidden);
  return layout[section].order.filter((id) => !hidden.has(id));
}

/**
 * Apply a layout to the formatting toolbar DOM. Items are matched by their
 * accessible labels, then ordered with CSS `order` and hidden with `display`.
 * Dividers disappear when a custom layout is active so reordered items do not
 * leave stray separators.
 */
export function applyFormatBarLayout(
  container: HTMLElement | null,
  layout: EditorLayout,
): void {
  if (!container) return;
  const itemOrder = layout.toolbar.order;
  const hidden = new Set(layout.toolbar.hidden);
  const position = new Map(itemOrder.map((id, index) => [id, index]));

  installFormatBarDrag(container);
  const children = Array.from(container.children) as HTMLElement[];
  const custom = hasCustomOrder(layout);
  const beforeRects = new Map<string, DOMRect>();
  for (const child of children) {
    const id = child.dataset.toolId;
    if (id) beforeRects.set(id, child.getBoundingClientRect());
  }

  if (!custom) {
    // Restore the authored DOM order and separators untouched, but still tag
    // each tool so drag, keyboard navigation and the layout popover work.
    for (const child of children) {
      if (child.hasAttribute("data-layout-control")) continue;
      const button = child.matches("button") ? child : child.querySelector("button");
      const label = (
        button?.getAttribute("aria-label") ??
        button?.getAttribute("title") ??
        button?.textContent ??
        ""
      ).trim();
      const item = FORMAT_BAR_ITEMS.find((candidate) =>
        candidate.match ? candidate.match.test(label) : false,
      );
      if (item) {
        child.dataset.toolId = item.id;
        const isHidden = hidden.has(item.id);
        child.draggable = !isHidden;
        child.style.cursor = isHidden ? "" : "grab";
        child.style.order = "";
        child.style.display = isHidden ? "none" : "";
        continue;
      }
      child.style.order = "";
      child.style.display = "";
    }
    return;
  }

  const itemAt = new Map<HTMLElement, string>();
  for (const child of children) {
    if (child.hasAttribute("data-layout-control")) continue;
    const button = child.matches("button") ? child : child.querySelector("button");
    const label = (
      button?.getAttribute("aria-label") ??
      button?.getAttribute("title") ??
      button?.textContent ??
      ""
    ).trim();
    const item = FORMAT_BAR_ITEMS.find((candidate) =>
      candidate.match ? candidate.match.test(label) : false,
    );
    if (item) itemAt.set(child, item.id);
  }

  let previousOrder = -1;
  for (let index = 0; index < children.length; index += 1) {
    const child = children[index];
    if (child.hasAttribute("data-layout-control")) {
      child.style.order = "10000";
      child.style.display = "";
      continue;
    }
    const id = itemAt.get(child);
    if (!id) {
      // Separator: sit halfway between the surrounding reordered items so it
      // never collapses to the start of the bar.
      let nextOrder = 10_000;
      for (let next = index + 1; next < children.length; next += 1) {
        const nextId = itemAt.get(children[next]);
        if (nextId) {
          nextOrder = position.get(nextId) ?? 999;
          break;
        }
      }
      child.style.order = String(previousOrder + (nextOrder - previousOrder) / 2);
      child.style.display = "none";
      continue;
    }
    const order = position.get(id) ?? 999;
    child.style.order = String(order);
    child.style.display = hidden.has(id) ? "none" : "";
    child.dataset.toolId = id;
    child.draggable = !hidden.has(id);
    child.style.cursor = "grab";
    previousOrder = order;
  }
}

function hasCustomOrder(layout: EditorLayout): boolean {
  const defaults = defaultEditorLayout();
  const defaultHidden = new Set(DEFAULT_HIDDEN.toolbar);
  const hiddenDiff =
    layout.toolbar.hidden.length !== defaultHidden.size ||
    layout.toolbar.hidden.some((id) => !defaultHidden.has(id));
  return (
    hiddenDiff ||
    layout.toolbar.order.some((id, index) => defaults.toolbar.order[index] !== id)
  );
}


/** Persist the layout (settings-backed) and notify live surfaces. */
export async function persistEditorLayout(layout: EditorLayout): Promise<void> {
  setEditorLayoutStore(layout);
  try {
    const settings = await getSettings();
    await updateSettings({ ...settings, editorLayout: layout });
  } catch (error) {
    console.error("Failed to save editor layout:", error);
  }
}

/** Move a tool into `section`, optionally before another tool (null = end). */
export function moveTool(
  section: LayoutSection,
  id: string,
  beforeId: string | null,
): void {
  const layout = getEditorLayout();
  const order = layout[section].order.filter((toolId) => toolId !== id);
  const anchor = beforeId ? order.indexOf(beforeId) : -1;
  if (anchor >= 0) order.splice(anchor, 0, id);
  else order.push(id);
  const hidden = layout[section].hidden.filter((hiddenId) => hiddenId !== id);
  void persistEditorLayout({
    ...layout,
    [section]: { order, hidden },
  });
}

/** Show/hide a tool in a section. */
export function setToolHidden(
  section: LayoutSection,
  id: string,
  hiddenState: boolean,
): void {
  const layout = getEditorLayout();
  const hidden = new Set(layout[section].hidden);
  if (hiddenState) hidden.add(id);
  else hidden.delete(id);
  void persistEditorLayout({
    ...layout,
    [section]: { ...layout[section], hidden: [...hidden] },
  });
}

/** Remember the colour applied from a split tool palette. */
export function rememberLastColor(
  kind: keyof EditorColors,
  value: string,
): void {
  const layout = getEditorLayout();
  if (layout.colors[kind] === value) return;
  void persistEditorLayout({
    ...layout,
    colors: { ...layout.colors, [kind]: value },
  });
}

function focusTool(container: HTMLElement, id: string): void {
  const child = container.querySelector<HTMLElement>(`[data-tool-id="${id}"]`);
  const button = child?.matches("button") ? child : child?.querySelector("button");
  button?.focus();
}

function toolIds(container: HTMLElement): string[] {
  // Use the saved order (visual order) rather than DOM order, so keyboard
  // navigation and Alt+arrow moves match what the user sees.
  return getEditorLayout().toolbar.order.filter((id) => {
    const el = container.querySelector<HTMLElement>(`[data-tool-id="${id}"]`);
    return !!el && getComputedStyle(el).display !== "none";
  });
}

function installFormatBarDrag(container: HTMLElement): void {
  if (container.dataset.dragReady === "true") return;
  container.dataset.dragReady = "true";
  container.setAttribute("role", "toolbar");
  container.setAttribute("aria-label", "Formatting toolbar");
  container.setAttribute("tabindex", "0");

  let draggedId: string | null = null;

  const clearMarkers = () => {
    container.classList.remove("tool-drop-end");
    container
      .querySelectorAll(".tool-drop-before, .tool-drop-after")
      .forEach((el) =>
        el.classList.remove("tool-drop-before", "tool-drop-after"),
      );
  };

  container.addEventListener("dragstart", (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-tool-id]",
    );
    draggedId = target?.dataset.toolId ?? null;
    if (!draggedId) return;
    setToolDragData(event.dataTransfer, { section: "toolbar", id: draggedId });
    target?.style.setProperty("opacity", "0.45");
    container.classList.add("toolbar-dragging");
  });

  container.addEventListener("dragend", () => {
    draggedId = null;
    clearMarkers();
    container.classList.remove("toolbar-dragging");
    container.querySelectorAll<HTMLElement>("[data-tool-id]").forEach((el) => {
      el.style.removeProperty("opacity");
    });
  });

  container.addEventListener("dragover", (event) => {
    if (!hasToolDrag(event.dataTransfer)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    clearMarkers();
    const target = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-tool-id]",
    );
    if (target && target.dataset.toolId !== draggedId) {
      const rect = target.getBoundingClientRect();
      target.classList.add(
        event.clientX < rect.left + rect.width / 2
          ? "tool-drop-before"
          : "tool-drop-after",
      );
    } else if (!target) {
      container.classList.add("tool-drop-end");
    }
  });

  container.addEventListener("dragleave", (event) => {
    if (event.relatedTarget && container.contains(event.relatedTarget as Node)) {
      return;
    }
    clearMarkers();
  });

  container.addEventListener("drop", (event) => {
    const payload = getToolDragData(event.dataTransfer);
    if (!payload) return;
    event.preventDefault();
    const target = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-tool-id]",
    );
    const after = target?.classList.contains("tool-drop-after");
    clearMarkers();
    container.classList.remove("toolbar-dragging");
    if (target?.dataset.toolId === payload.id) return;
    let beforeId = target?.dataset.toolId ?? null;
    if (after && beforeId) {
      const order = getEditorLayout().toolbar.order;
      const next = order.slice(order.indexOf(beforeId) + 1).find((id) => {
        const el = container.querySelector<HTMLElement>(`[data-tool-id="${id}"]`);
        return el && getComputedStyle(el).display !== "none";
      });
      beforeId = next ?? null;
    }
    moveTool("toolbar", payload.id, beforeId);
    const item = SECTION_ITEMS.toolbar.find((tool) => tool.id === payload.id);
    announce(`${item?.label ?? "Tool"} moved in toolbar`);
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => focusTool(container, payload.id)),
    );
  });

  container.addEventListener("keydown", (event) => {
    const buttons = toolIds(container);
    if (buttons.length === 0) return;
    const active = document.activeElement as HTMLElement | null;
    const focusedChild = active?.closest<HTMLElement>("[data-tool-id]");
    const currentId = focusedChild?.dataset.toolId;
    const index = currentId ? buttons.indexOf(currentId) : -1;

    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      if (event.altKey) {
        if (!currentId) return;
        const direction = event.key === "ArrowRight" ? 1 : -1;
        const nextIndex = index + direction;
        if (nextIndex < 0 || nextIndex >= buttons.length) return;
        const beforeId =
          direction > 0
            ? buttons[nextIndex + 1] ?? null
            : buttons[nextIndex];
        moveTool("toolbar", currentId, beforeId);
        const item = SECTION_ITEMS.toolbar.find((tool) => tool.id === currentId);
        announce(
          `${item?.label ?? "Tool"} moved ${direction > 0 ? "right" : "left"}`,
        );
        window.requestAnimationFrame(() =>
          window.requestAnimationFrame(() => focusTool(container, currentId)),
        );
        return;
      }
      const next =
        event.key === "ArrowRight"
          ? buttons[Math.min(index + 1, buttons.length - 1)]
          : buttons[Math.max(index - 1, 0)];
      focusTool(container, next);
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      focusTool(container, buttons[0]);
    } else if (event.key === "End") {
      event.preventDefault();
      focusTool(container, buttons[buttons.length - 1]);
    }
  });

  container.addEventListener("focusin", () => {
    if (container.contains(document.activeElement)) return;
    const first = toolIds(container)[0];
    if (first) focusTool(container, first);
  });

  container.addEventListener("focus", (event) => {
    if (event.target !== container) return;
    const first = toolIds(container)[0];
    if (first) focusTool(container, first);
  });
}
