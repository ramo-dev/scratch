import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { slugifyHeading } from "../../../lib/headingSlug";

export interface HeadingAnchorOptions {
  /** Called when a heading anchor is clicked (copy `[heading](#slug)`). */
  onCopy: (heading: string, slug: string) => void;
}

interface HeadingAnchorState {
  decorations: DecorationSet;
  /** Slug of a heading that should flash (set briefly after an anchor jump). */
  flash: string | null;
}

interface HeadingAnchorMeta {
  flash?: string | null;
}

const headingAnchorKey = new PluginKey<HeadingAnchorState>("headingAnchor");

/** Briefly flash a heading (CSS class via decoration, so PM redraws keep it). */
export function flashHeading(view: EditorView, slug: string): void {
  view.dispatch(view.state.tr.setMeta(headingAnchorKey, { flash: slug }));
  window.setTimeout(() => {
    if (!view.isDestroyed) {
      view.dispatch(view.state.tr.setMeta(headingAnchorKey, { flash: null }));
    }
  }, 950);
}

function buildDecorations(
  doc: ProseMirrorNode,
  onCopy: HeadingAnchorOptions["onCopy"],
  flash: string | null,
): DecorationSet {
  const seenSlugs = new Map<string, number>();
  const decorations: Decoration[] = [];

  doc.descendants((node, pos) => {
    if (node.type.name !== "heading") return;
    const heading = node.textContent.trim();
    if (!heading) return;

    const base = slugifyHeading(heading);
    const seen = seenSlugs.get(base) ?? 0;
    seenSlugs.set(base, seen + 1);
    const slug = seen === 0 ? base : `${base}-${seen}`;

    // Real DOM id so internal `#slug` links can scroll to the heading; the
    // flash class is applied through the decoration so redraws keep it.
    decorations.push(
      Decoration.node(pos, pos + node.nodeSize, {
        id: slug,
        ...(slug === flash ? { class: "heading-flash" } : {}),
      }),
    );

    // Subtle right-side "#" anchor, revealed on heading hover (see CSS).
    decorations.push(
      Decoration.widget(
        pos + node.nodeSize - 1,
        () => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "heading-anchor";
          button.contentEditable = "false";
          button.setAttribute("aria-label", "Copy heading link");
          button.title = "Copy heading link";
          button.textContent = "#";
          button.addEventListener("mousedown", (event) => event.preventDefault());
          button.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            onCopy(heading, slug);
            button.textContent = "✓";
            button.classList.add("heading-anchor-copied");
            window.setTimeout(() => {
              button.textContent = "#";
              button.classList.remove("heading-anchor-copied");
            }, 1200);
          });
          return button;
        },
        { side: 1, key: `heading-anchor-${pos}-${slug}` },
      ),
    );

    // Headings have no nested headings; no need to descend further.
    return false;
  });

  return DecorationSet.create(doc, decorations);
}

/**
 * Adds right-side anchor affordances to headings: a "#" button that fades in
 * on hover and copies the heading's markdown link, plus stable DOM ids.
 */
export const HeadingAnchor = Extension.create<HeadingAnchorOptions>({
  name: "headingAnchor",

  addOptions() {
    return { onCopy: () => {} };
  },

  addProseMirrorPlugins() {
    const { onCopy } = this.options;
    return [
      new Plugin<HeadingAnchorState>({
        key: headingAnchorKey,
        state: {
          init: (_config, state) => ({
            decorations: buildDecorations(state.doc, onCopy, null),
            flash: null,
          }),
          apply: (tr, value) => {
            const meta = tr.getMeta(headingAnchorKey) as
              | HeadingAnchorMeta
              | undefined;
            const flash = meta && "flash" in meta ? (meta.flash ?? null) : value.flash;
            if (tr.docChanged || meta) {
              return {
                decorations: buildDecorations(tr.doc, onCopy, flash),
                flash,
              };
            }
            return value;
          },
        },
        props: {
          decorations: (state) =>
            headingAnchorKey.getState(state)?.decorations ?? null,
        },
      }),
    ];
  },
});
