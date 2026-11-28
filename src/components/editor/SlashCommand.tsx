import { Extension } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { ReactRenderer } from "@tiptap/react";
import Suggestion from "@tiptap/suggestion";
import tippy, { type Instance as TippyInstance } from "tippy.js";
import type { Editor as TiptapEditor } from "@tiptap/core";
import type { ReactNode } from "react";
import {
  PilcrowIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  Heading4Icon,
  ListIcon,
  ListOrderedIcon,
  CheckSquareIcon,
  QuoteIcon,
  CodeIcon,
  BlockMathIcon,
  SeparatorIcon,
  ImageIcon,
  EmbedIcon,
  CalloutIcon,
  CommentIcon,
  TableIcon,
  BracketsIcon,
  WorkflowIcon,
  PencilIcon,
  NoteIcon,
} from "../icons";
import { SlashCommandList, type SlashCommandListRef } from "./SlashCommandList";
import { getEditorLayout, sectionOrder } from "../../lib/editorLayout";
import { capabilities } from "../../lib/capabilities";
import { makeExcalidrawJson, makeFlowJson } from "../../lib/drawings";

export interface SlashCommandItem {
  id: string;
  title: string;
  description: string;
  icon: ReactNode;
  aliases: string[];
  command: (editor: TiptapEditor) => void;
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: "text",
    title: "Text",
    description: "Plain body text",
    icon: <PilcrowIcon />,
    aliases: ["paragraph", "body", "plain", "normal"],
    command: (editor) => {
      editor.chain().focus().setParagraph().run();
    },
  },
  {
    id: "h1",
    title: "Heading 1",
    description: "Large section heading",
    icon: <Heading1Icon />,
    aliases: ["h1", "heading", "title"],
    command: (editor) => {
      editor.chain().focus().toggleHeading({ level: 1 }).run();
    },
  },
  {
    id: "h2",
    title: "Heading 2",
    description: "Medium section heading",
    icon: <Heading2Icon />,
    aliases: ["h2", "heading", "subtitle"],
    command: (editor) => {
      editor.chain().focus().toggleHeading({ level: 2 }).run();
    },
  },
  {
    id: "h3",
    title: "Heading 3",
    description: "Small section heading",
    icon: <Heading3Icon />,
    aliases: ["h3", "heading"],
    command: (editor) => {
      editor.chain().focus().toggleHeading({ level: 3 }).run();
    },
  },
  {
    id: "h4",
    title: "Heading 4",
    description: "Smallest section heading",
    icon: <Heading4Icon />,
    aliases: ["h4", "heading"],
    command: (editor) => {
      editor.chain().focus().toggleHeading({ level: 4 }).run();
    },
  },
  {
    id: "bullet-list",
    title: "Bullet List",
    description: "Unordered list",
    icon: <ListIcon />,
    aliases: ["ul", "unordered", "list"],
    command: (editor) => {
      editor.chain().focus().toggleBulletList().run();
    },
  },
  {
    id: "numbered-list",
    title: "Numbered List",
    description: "Ordered list",
    icon: <ListOrderedIcon />,
    aliases: ["ol", "ordered", "list", "numbered"],
    command: (editor) => {
      editor.chain().focus().toggleOrderedList().run();
    },
  },
  {
    id: "task-list",
    title: "Task List",
    description: "List with checkboxes",
    icon: <CheckSquareIcon />,
    aliases: ["tasks", "checklist", "checkbox"],
    command: (editor) => {
      editor.chain().focus().toggleTaskList().run();
    },
  },
  {
    id: "comment",
    title: "Comment",
    description: "Comment on this block",
    icon: <CommentIcon />,
    aliases: ["comment", "annotation", "remark", "feedback"],
    command: () => {
      window.dispatchEvent(new CustomEvent("open-comment-for-block"));
    },
  },
  {
    id: "callout-note",
    title: "Note",
    description: "Informational callout",
    icon: <CalloutIcon />,
    aliases: ["callout", "info", "note"],
    command: (editor) => {
      editor.chain().focus().toggleCallout("info").run();
    },
  },
  {
    id: "callout-tip",
    title: "Tip",
    description: "Helpful tip callout",
    icon: <CalloutIcon />,
    aliases: ["callout", "hint", "tip"],
    command: (editor) => {
      editor.chain().focus().toggleCallout("tip").run();
    },
  },
  {
    id: "callout-warning",
    title: "Warning",
    description: "Warning callout",
    icon: <CalloutIcon />,
    aliases: ["callout", "alert", "warning"],
    command: (editor) => {
      editor.chain().focus().toggleCallout("warning").run();
    },
  },
  {
    id: "callout-danger",
    title: "Danger",
    description: "Critical warning callout",
    icon: <CalloutIcon />,
    aliases: ["callout", "error", "danger"],
    command: (editor) => {
      editor.chain().focus().toggleCallout("danger").run();
    },
  },
  {
    id: "blockquote",
    title: "Blockquote",
    description: "Block quotation",
    icon: <QuoteIcon />,
    aliases: ["quote"],
    command: (editor) => {
      editor.chain().focus().toggleBlockquote().run();
    },
  },
  {
    id: "code-block",
    title: "Code Block",
    description: "Fenced code block",
    icon: <CodeIcon />,
    aliases: ["code", "fenced", "pre"],
    command: (editor) => {
      editor.chain().focus().toggleCodeBlock().run();
    },
  },
  {
    id: "mermaid",
    title: "Mermaid Diagram",
    description: "Mermaid diagram block",
    icon: <WorkflowIcon />,
    aliases: ["mermaid", "diagram", "flowchart", "chart"],
    command: (editor) => {
      editor.chain().focus().setCodeBlock({ language: "mermaid" }).run();
    },
  },
  {
    id: "block-math",
    title: "Block Math",
    description: "Display math block",
    icon: <BlockMathIcon />,
    aliases: ["math", "equation"],
    command: (editor) => {
      editor.chain().focus().run();
      window.dispatchEvent(new CustomEvent("slash-command-block-math"));
    },
  },
  {
    id: "horizontal-rule",
    title: "Horizontal Rule",
    description: "Visual divider",
    icon: <SeparatorIcon />,
    aliases: ["divider", "separator", "hr", "line"],
    command: (editor) => {
      editor.chain().focus().setHorizontalRule().run();
    },
  },
  {
    id: "image",
    title: "Image",
    description: "Insert from file",
    icon: <ImageIcon />,
    aliases: ["picture", "photo", "img"],
    command: (editor) => {
      editor.chain().focus().run();
      window.dispatchEvent(new CustomEvent("slash-command-image"));
    },
  },
  {
    id: "embed",
    title: "Embed",
    description: "Embed a YouTube or Vimeo video",
    icon: <EmbedIcon />,
    aliases: ["iframe", "video", "youtube", "vimeo", "embed"],
    command: (editor) => {
      editor.chain().focus().run();
      window.dispatchEvent(new CustomEvent("slash-command-embed"));
    },
  },
  {
    id: "table",
    title: "Table",
    description: "Insert a 3×3 table",
    icon: <TableIcon />,
    aliases: ["grid"],
    command: (editor) => {
      editor
        .chain()
        .focus()
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        .run();
    },
  },
  {
    id: "wikilink",
    title: "Wikilink",
    description: "Link to another note",
    icon: <BracketsIcon />,
    aliases: ["link", "note", "wikilink", "[["],
    command: (editor) => {
      editor.chain().focus().insertContent("[[").run();
    },
  },
  {
    id: "drawing",
    title: "Drawing",
    description: "Excalidraw sketch canvas for prototypes and architectures",
    icon: <PencilIcon />,
    aliases: ["excalidraw", "sketch", "draw", "canvas", "whiteboard"],
    command: (editor) => {
      editor
        .chain()
        .focus()
        .insertContent({
          type: "codeBlock",
          attrs: { language: "excalidraw" },
          content: [{ type: "text", text: makeExcalidrawJson() }],
        })
        .run();
    },
  },
  {
    id: "flow",
    title: "Diagram",
    description: "Node-and-edge architecture diagram",
    icon: <WorkflowIcon />,
    aliases: ["flow", "architecture", "react flow", "system", "nodes", "diagram"],
    command: (editor) => {
      editor
        .chain()
        .focus()
        .insertContent({
          type: "codeBlock",
          attrs: { language: "flow" },
          content: [{ type: "text", text: makeFlowJson() }],
        })
        .run();
    },
  },

  {
    id: "canvas",
    title: "Canvas reference",
    description: "Embed a standalone drawing or diagram (shared, live)",
    icon: <NoteIcon />,
    aliases: ["canvas", "embed canvas", "drawing", "diagram", "reference"],
    command: () => {
      window.dispatchEvent(new Event("open-canvas-picker"));
    },
  },];

const slashCommandPluginKey = new PluginKey("slashCommand");

export const SlashCommand = Extension.create({
  name: "slashCommand",

  addProseMirrorPlugins() {
    return [
      Suggestion<SlashCommandItem>({
        editor: this.editor,
        char: "/",
        pluginKey: slashCommandPluginKey,
        allowSpaces: false,
        // Trigger after any whitespace, not only at the start of a line, so
        // inline commands like "… /note" or "… /comment" work too. Typing paths
        // such as "https://" is unaffected (the char is not preceded by space).
        startOfLine: false,

        allow: ({ editor }) => {
          return (
            !editor.isActive("codeBlock") && !editor.isActive("frontmatter")
          );
        },

        items: ({ query }) => {
          const q = query.toLowerCase();
          const layout = getEditorLayout();
          const order = sectionOrder(layout, "slash");
          const hidden = new Set(layout.slash.hidden);
          return SLASH_COMMANDS.filter(
            (item) =>
              (capabilities.canvases || item.id !== "canvas") &&
              !hidden.has(item.id) &&
              (item.title.toLowerCase().includes(q) ||
                item.description.toLowerCase().includes(q) ||
                item.aliases.some((alias) => alias.includes(q))),
          ).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
        },

        command: ({ editor, range, props: item }) => {
          editor.chain().focus().deleteRange(range).run();
          item.command(editor);
        },

        render: () => {
          let component: ReactRenderer<SlashCommandListRef> | null = null;
          let popup: TippyInstance | null = null;

          return {
            onStart: (props) => {
              component = new ReactRenderer(SlashCommandList, {
                props: {
                  items: props.items,
                  command: props.command,
                  editor: props.editor,
                },
                editor: props.editor,
              });

              popup = tippy(document.body, {
                getReferenceClientRect: () =>
                  props.clientRect?.() ?? new DOMRect(),
                appendTo: () => document.body,
                content: component.element,
                showOnCreate: true,
                interactive: true,
                trigger: "manual",
                placement: "bottom-start",
                offset: [0, 4],
                popperOptions: {
                  modifiers: [
                    {
                      name: "flip",
                      options: { fallbackPlacements: ["top-start"] },
                    },
                  ],
                },
              });
            },

            onUpdate: (props) => {
              component?.updateProps({
                items: props.items,
                command: props.command,
                editor: props.editor,
              });

              popup?.setProps({
                getReferenceClientRect: () =>
                  props.clientRect?.() ?? new DOMRect(),
              });
            },

            onKeyDown: (props) => {
              if (props.event.key === "Escape") {
                popup?.hide();
                return true;
              }
              return component?.ref?.onKeyDown(props) ?? false;
            },

            onExit: () => {
              popup?.destroy();
              component?.destroy();
              popup = null;
              component = null;
            },
          };
        },
      }),
    ];
  },
});
