# Editor formatting pass — implementation spec

Scope for this pass. Every feature **must survive a markdown round-trip** (editor → `getMarkdown()`
→ saved note → reload → same formatting), because web notes are stored as markdown in SQLite.

Dependencies are already installed (do not run `npm install`):
`@tiptap/extension-underline`, `-highlight`, `-text-style`, `-superscript`, `-subscript`,
`-youtube` (not used), `@radix-ui/react-checkbox`. All `@tiptap/*` packages are 3.35.x and
`@tiptap/core` exposes `createAtomBlockMarkdownSpec`, `createBlockMarkdownSpec`,
`createInlineMarkdownSpec` for custom markdown specs (see their d.ts docs; extension config key is
`markdown: <spec>`).

## Features

| # | Feature | Interaction | Markdown storage |
|---|---|---|---|
| 1 | Underline | `Ctrl/Cmd+U`, toolbar | `<u>text</u>` (official extension markdown spec) |
| 2 | Highlight | toolbar, `Ctrl/Cmd+Shift+H` | `==text==` (official extension, single default colour) |
| 3 | Text colour | toolbar palette (8 presets + reset) | `<span style="color:#rrggbb">text</span>` |
| 4 | Superscript / Subscript | toolbar | `<sup>…</sup>` / `<sub>…</sub>` (custom spec if the official ext has none) |
| 5 | Iframe / embed | toolbar button + `/embed` slash command + dialog | `:::iframe {src="https://…" width=560 height=315 title="…"}` |
| 6 | Callouts | `/note`, `/tip`, `/warning`, `/danger`, toolbar dropdown | `:::callout {type=warning title="Heads up"}` + block content + `:::` |
| 7 | Todo checkboxes | existing task lists + `/todo` (single item) | unchanged `- [ ]` / `- [x]` |
| 8 | Text alignment (stretch) | toolbar dropdown (left/center/right) | only if round-trip is clean — see below |

### Persistence strategy

- 1, 2, 5, 6: use the official extensions / documented markdown helpers.
- 3 (colour): the `Color` mark has no markdown spec. Either attach a markdown spec to the `Color`
  mark (inline HTML `<span style="color:…">`, parsed back by the mark's existing `parseHTML` span
  rule) or drop colour to the stretch list — **verify round-trip before declaring done**.
- 4 (super/sub): no official markdown spec. Add a custom spec rendering `<sup>`/`<sub>` and parse
  raw HTML back via `parseHTMLToken` (the mark already has a parseHTML rule).
- 8 (alignment): the only clean approach is paragraph/heading `textAlign` attr rendered as
  `<p style="text-align:center">…</p>` with a parse rule. Do it **only** after 1–7 are verified;
  otherwise leave it out and say so.

## File ownership

**B (`editor-parts-dev`) owns new files only**

- `src/components/ui/Checkbox.tsx` + export from `src/components/ui/index.tsx`
- `src/components/editor/TaskItemView.tsx`
- `src/components/editor/extensions/Iframe.ts` (+ `IframeView.tsx`, `IframeDialog.tsx`)
- `src/components/editor/extensions/Callout.ts` (+ `CalloutView.tsx`)
- `src/components/editor/editor-extras.css`

**A (`editor-integration-dev`) owns integration**

- `src/components/editor/Editor.tsx` (extension registration, FormatBar, dialog mount, shortcut,
  `import "./editor-extras.css"`)
- `src/components/editor/SlashCommand.tsx` (new items)
- `src/components/icons/index.tsx` (new icons)
- `src/App.css` (markdown-content styles only; layout styles live in editor-extras.css)

## Exact interfaces (A imports these; B must match exactly)

```tsx
// src/components/ui/Checkbox.tsx
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
export interface CheckboxProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
  tabIndex?: number;
  onKeyDown?: (event: React.KeyboardEvent<HTMLButtonElement>) => void;
}
export function Checkbox(props: CheckboxProps): React.ReactElement;
// shadcn-style: 16px rounded-[4px], border-border, bg-bg-secondary, checked -> bg-accent
// border-accent + CheckIcon, focus-visible ring, disabled opacity. cn() from ../../lib/utils.
```

```tsx
// src/components/editor/TaskItemView.tsx
import type { NodeViewProps } from "@tiptap/react";
export function TaskItemView(props: NodeViewProps): React.ReactElement;
// renders <li {...HTMLAttributes} data-checked={node.attrs.checked}> <span contentEditable={false}>
// <Checkbox .../></span> <NodeViewContent className="flex-1 min-w-0" /> </li>
// toggling calls props.updateAttributes({ checked })
```

```tsx
// src/components/editor/extensions/Iframe.ts
import { Node } from "@tiptap/core";
export interface IframeAttrs { src: string; title?: string; width?: number; height?: number; }
export function normalizeEmbedUrl(raw: string): string | null; // YouTube/Vimeo watch URLs -> embed URL; other https URLs pass through; http/invalid -> null
export const Iframe: Node; // name "iframe", block atom, draggable, attrs src/title/width/height,
// parseHTML [{ tag: "iframe[src]" }], renderHTML sandboxed iframe, ReactNodeViewRenderer(IframeView),
// addCommands().setIframe(attrs), markdown: createAtomBlockMarkdownSpec({ nodeName: "iframe",
// requiredAttributes: ["src"], allowedAttributes: ["src","width","height","title"] })
```

```tsx
// src/components/editor/IframeView.tsx
import type { NodeViewProps } from "@tiptap/react";
export function IframeView(props: NodeViewProps): React.ReactElement;
// NodeViewWrapper, sandbox="allow-scripts allow-same-origin allow-popups allow-presentation allow-forms",
// referrerPolicy no-referrer, loading="lazy", allowFullScreen; hover/selected header bar with
// open-external / copy-url / delete buttons (bridge `openUrl`, `writeClipboardText`)
```

```tsx
// src/components/editor/IframeDialog.tsx
export interface IframeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (src: string, title?: string) => void;
}
export function IframeDialog(props: IframeDialogProps): React.ReactElement;
// plain fixed overlay (no @radix-ui/react-dialog installed), url input + optional title input,
// inline validation error, Enter submits, Cancel closes
```

```ts
// src/components/editor/extensions/Callout.ts
export type CalloutType = "info" | "tip" | "warning" | "danger";
export const Callout: Node; // name "callout", group "block", content "block+", defining, isolating
// attrs { type: CalloutType = "info", title: string = "" }, parseHTML div[data-callout],
// renderHTML div[data-callout][data-callout-type], ReactNodeViewRenderer(CalloutView),
// addCommands().toggleCallout(type), markdown: createBlockMarkdownSpec({ nodeName: "callout",
// content: "block", allowedAttributes: ["type","title"], defaultAttributes: { type: "info" } })
```

```tsx
// src/components/editor/CalloutView.tsx
import type { NodeViewProps } from "@tiptap/react";
export function CalloutView(props: NodeViewProps): React.ReactElement;
// NodeViewWrapper data-callout, type icon + default label, title line when present, NodeViewContent
```

## Integration checklist for A

1. Register: `Underline`, `Highlight`, `TextStyle`, `Color`, `Superscript`, `Subscript`, `Iframe`,
   `Callout`; replace plain `TaskItem` with `TaskItem.extend({ addNodeView: () => ReactNodeViewRenderer(TaskItemView) })`
   configured `{ nested: true }`.
2. FormatBar: underline, highlight, text-colour palette (popover; use `editor.chain().focus().setColor(...)`,
   `unsetColor()`), superscript, subscript, callout dropdown, embed button (opens `IframeDialog`),
   todo button (`insertContent({ type: "taskList", content: [{ type: "taskItem", attrs: { checked: false }, content: [{ type: "paragraph" }] }] })`).
   Keep the bar from overflowing: group with the existing separators, use existing `ToolbarButton`.
3. Shortcuts: `Ctrl/Cmd+U` underline, `Ctrl/Cmd+Shift+H` highlight. Do not break existing ones.
4. Slash commands: Embed, Note, Tip, Warning, Danger, Todo — follow the existing `SlashCommandItem` shape.
5. Icons: `UnderlineIcon`, `HighlightIcon`, `TextColorIcon`, `SuperscriptIcon`, `SubscriptIcon`,
   `EmbedIcon`, `CalloutIcon`, `TodoIcon` in the existing icon style (24x24 viewBox, stroke currentColor).
6. Mount `<IframeDialog>` in `Editor.tsx`; `import "./editor-extras.css";` once.

## Verification (Lead runs the browser round-trip)

`npm run build` must pass, then a headless-Chromium check applies each format, saves, reads the
note's markdown from the API, reloads and asserts the formatting is still there. No feature is done
until that passes.
