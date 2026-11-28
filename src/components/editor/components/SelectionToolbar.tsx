import { useState, type RefObject } from "react";
import { BubbleMenu } from "@tiptap/react/menus";
import type { Editor as TiptapEditor } from "@tiptap/react";
import { cn } from "../../../lib/utils";
import { useToolListDnd } from "../../../lib/toolListDnd";
import {
  BUBBLE_ITEMS,
  rememberLastColor,
  sectionOrder,
  setToolHidden,
  useEditorLayout,
} from "../../../lib/editorLayout";
import type { CommentAnchor } from "../CommentPopover";
import { mergeTextStyleAttrs, TEXT_COLORS } from "../formatting";
import { Checkbox } from "../../ui";
import {
  BoldIcon,
  ChevronDownIcon,
  CommentIcon,
  FontDecreaseIcon,
  FontIncreaseIcon,
  HighlightIcon,
  ItalicIcon,
  LinkIcon,
  StrikethroughIcon,
  TextColorIcon,
  UnderlineIcon,
  XIcon,
} from "../../icons";

interface SelectionToolbarProps {
  editor: TiptapEditor;
  commentPopoverOpenRef: RefObject<boolean>;
  highlightPopoverOpenRef: RefObject<boolean>;
  openHighlightPopover: (anchor: CommentAnchor) => void;
  handleAddLink: () => void;
  openCommentFromSelectionRef: RefObject<(() => void) | null>;
  adjustFontSizeRef: RefObject<((direction: 1 | -1) => void) | null>;
}

export function SelectionToolbar({
  editor,
  commentPopoverOpenRef,
  highlightPopoverOpenRef,
  openHighlightPopover,
  handleAddLink,
  openCommentFromSelectionRef,
  adjustFontSizeRef,
}: SelectionToolbarProps) {
  const [bubblePanel, setBubblePanel] = useState<"more" | "text-color" | null>(null);
  const bubbleToolsRef = useToolListDnd("bubble");
  const bubbleLayout = useEditorLayout();

  return (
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
                openHighlightPopover({ x: rect.left, y: rect.bottom });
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
  );
}
