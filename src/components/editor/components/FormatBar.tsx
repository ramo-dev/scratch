import { useLayoutEffect, useRef, useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import type { Editor as TiptapEditor } from "@tiptap/react";
import { ToolbarButton, Tooltip } from "../../ui";
import { cn } from "../../../lib/utils";
import { mod, alt, shift, isMac } from "../../../lib/platform";
import {
  applyFormatBarLayout,
  rememberLastColor,
  useEditorLayout,
} from "../../../lib/editorLayout";
import { mergeTextStyleAttrs, TEXT_COLORS, unwrapCallout } from "../formatting";
import type { CalloutType } from "../extensions/Callout";
import type { CommentAnchor } from "../CommentPopover";
import { GridPicker } from "./TableSizePicker";
import {
  AlignCenterIcon,
  AlignJustifyIcon,
  AlignLeftIcon,
  AlignRightIcon,
  BlockMathIcon,
  BoldIcon,
  BracketsIcon,
  CalloutIcon,
  CheckSquareIcon,
  ChevronDownIcon,
  CodeIcon,
  CommentIcon,
  EmbedIcon,
  FontDecreaseIcon,
  FontIncreaseIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  Heading4Icon,
  HighlightIcon,
  ImageIcon,
  InlineCodeIcon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  PencilIcon,
  QuoteIcon,
  SeparatorIcon,
  SettingsIcon,
  StrikethroughIcon,
  SubscriptIcon,
  SuperscriptIcon,
  TableIcon,
  TextColorIcon,
  UnderlineIcon,
  WorkflowIcon,
  XIcon,
} from "../../icons";

export interface FormatBarProps {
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

// FormatBar must re-render with parent to reflect editor.isActive() state changes
// (editor instance is mutable, so memo would cause stale active states)
export function FormatBar({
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

