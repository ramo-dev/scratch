import { useSyncExternalStore } from "react";
import { getSettings, updateSettings } from "../services/notes";
import { setToolDragData, getToolDragData, hasToolDrag } from "./toolDrag";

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
];

/** Selection (floating) toolbar items. */
export const BUBBLE_ITEMS: LayoutItem[] = [
  { id: "bold", label: "Bold" },
  { id: "italic", label: "Italic" },
  { id: "underline", label: "Underline" },
  { id: "highlight", label: "Highlight" },
  { id: "comment", label: "Comment" },
  { id: "font-decrease", label: "Decrease font size" },
  { id: "font-increase", label: "Increase font size" },
];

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
];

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
}

function defaultSection(section: LayoutSection): SectionLayout {
  return {
    order: SECTION_ITEMS[section].map((item) => item.id),
    hidden: [],
  };
}

export function defaultEditorLayout(): EditorLayout {
  return {
    toolbar: defaultSection("toolbar"),
    bubble: defaultSection("bubble"),
    slash: defaultSection("slash"),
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
  const hidden = (raw?.hidden ?? []).filter((id) => known.has(id));
  return { order, hidden };
}

export function normalizeEditorLayout(raw: unknown): EditorLayout {
  const source = (raw ?? {}) as Partial<Record<LayoutSection, Partial<SectionLayout>>>;
  return {
    toolbar: normalizeSection("toolbar", source.toolbar),
    bubble: normalizeSection("bubble", source.bubble),
    slash: normalizeSection("slash", source.slash),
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

  if (!custom) {
    // Restore the authored DOM order and separators untouched.
    for (const child of children) {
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
  const defaults = defaultEditorLayout().toolbar.order;
  return (
    layout.toolbar.hidden.length > 0 ||
    layout.toolbar.order.some((id, index) => defaults[index] !== id)
  );
}


function installFormatBarDrag(container: HTMLElement): void {
  if (container.dataset.dragReady === "true") return;
  container.dataset.dragReady = "true";
  let draggedId: string | null = null;

  container.addEventListener("dragstart", (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-tool-id]",
    );
    draggedId = target?.dataset.toolId ?? null;
    if (!draggedId) return;
    setToolDragData(event.dataTransfer, { section: "toolbar", id: draggedId });
    target?.style.setProperty("opacity", "0.45");
  });

  container.addEventListener("dragend", () => {
    draggedId = null;
    container.querySelectorAll<HTMLElement>("[data-tool-id]").forEach((el) => {
      el.style.removeProperty("opacity");
    });
  });

  container.addEventListener("dragover", (event) => {
    if (!hasToolDrag(event.dataTransfer)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
  });

  container.addEventListener("drop", (event) => {
    const payload = getToolDragData(event.dataTransfer);
    if (!payload) return;
    event.preventDefault();
    const target = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-tool-id]",
    );
    const targetId = target?.dataset.toolId;
    if (targetId === payload.id) return;
    moveTool("toolbar", payload.id, targetId ?? null);
  });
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
