import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Editor } from "@tiptap/core";
import type { SlashCommandItem } from "./SlashCommand";
import { SuggestionList, type SuggestionListRef } from "./SuggestionList";
import {
  SLASH_ITEMS,
  sectionOrder,
  setToolHidden,
  useEditorLayout,
} from "../../lib/editorLayout";
import { Checkbox } from "../ui";
import { toolIcon } from "./toolIcons";
import { announce } from "../../lib/toolDrag";
import { useToolListDnd } from "../../lib/toolListDnd";
import { SearchIcon } from "../icons";

export type SlashCommandListRef = SuggestionListRef;

interface SlashCommandListProps {
  items: SlashCommandItem[];
  command: (item: SlashCommandItem) => void;
  editor?: Editor;
}

export const SlashCommandList = forwardRef<
  SlashCommandListRef,
  SlashCommandListProps
>(({ items, command, editor }, ref) => {
  const layout = useEditorLayout();
  const [moreOpen, setMoreOpen] = useState(false);
  const [search, setSearch] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<SuggestionListRef>(null);
  const toolsRef = useToolListDnd("slash");

  useImperativeHandle(
    ref,
    () => ({
      onKeyDown: (props) => listRef.current?.onKeyDown(props) ?? false,
    }),
    [],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, []);

  const hidden = new Set(layout.slash.hidden);
  const hiddenCount = hidden.size;
  const order = sectionOrder(layout, "slash");

  const visibleItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items
      .filter((item) => !hidden.has(item.id))
      .filter(
        (item) =>
          !query ||
          item.title.toLowerCase().includes(query) ||
          item.description.toLowerCase().includes(query) ||
          item.aliases.some((alias) => alias.toLowerCase().includes(query)),
      )
      .slice()
      .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, search, layout.slash.hidden, order.join("|")]);

  useEffect(() => {
    announce(
      `${visibleItems.length} ${visibleItems.length === 1 ? "command" : "commands"} available`,
    );
  }, [visibleItems.length]);

  if (items.length === 0) return null;

  const forwardKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      editor?.commands.focus();
      editor?.view.dom.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        }),
      );
      return;
    }
    if (
      event.key === "ArrowDown" ||
      event.key === "ArrowUp" ||
      event.key === "Enter"
    ) {
      event.preventDefault();
      event.stopPropagation();
      listRef.current?.onKeyDown({ event: event.nativeEvent });
    }
  };

  return (
    <div ref={toolsRef} className="min-w-64">
      <SuggestionList
        ref={listRef}
        items={visibleItems}
        command={command}
        itemKey={(item) => item.title}
        itemId={(item) => item.id}
        listboxLabel="Slash commands"
        emptyText={
          search.trim() ? `No tools match “${search.trim()}”` : "No tools"
        }
        header={
          <div className="mb-1 flex items-center gap-1.5 rounded-md border border-border bg-bg-secondary px-2">
            <SearchIcon className="w-3.5 h-3.5 shrink-0 stroke-[1.7] text-text-muted" />
            <input
              ref={inputRef}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={forwardKey}
              placeholder="Search tools…"
              aria-label="Search slash tools"
              className="h-7 w-full bg-transparent text-sm text-text outline-none placeholder:text-text-muted/70"
            />
          </div>
        }
        renderItem={(item) => (
          <div className="flex items-center gap-3">
            <div className="shrink-0 text-text-muted [&_svg]:stroke-[1.5]">
              {item.icon}
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-sm leading-snug font-medium truncate">
                {item.title}
              </span>
            </div>
          </div>
        )}
        footer={
          <div className="mt-0.5 border-t border-border pt-0.5">
            <button
              type="button"
              className="flex w-full items-center justify-center gap-1 rounded px-2 py-1.5 text-xs text-text-muted transition-colors hover:bg-bg-muted hover:text-text"
              onClick={() => setMoreOpen((value) => !value)}
            >
              {moreOpen
                ? "Hide tool list"
                : `More tools${hiddenCount ? ` (${hiddenCount} hidden)` : ""}`}
            </button>
            {moreOpen && (
              <div className="max-h-56 overflow-y-auto border-t border-border/60 py-1">
                <div className="mb-0.5 flex items-center justify-between px-2 py-1">
                  <span className="text-2xs font-medium uppercase tracking-wide text-text-muted">
                    All commands
                  </span>
                  <button
                    type="button"
                    className="rounded px-1.5 py-0.5 text-xs text-text-muted hover:bg-bg-muted hover:text-text"
                    onClick={() => setMoreOpen(false)}
                  >
                    Done
                  </button>
                </div>
                {SLASH_ITEMS.map((item) => {
                  const shown = !hidden.has(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="checkbox"
                      aria-checked={shown}
                      aria-label={`${shown ? "Remove" : "Add"} ${item.label}`}
                      className="flex w-full cursor-pointer items-center gap-2 rounded px-2 py-1 text-left text-xs text-text hover:bg-bg-muted"
                      onClick={() => setToolHidden("slash", item.id, shown)}
                    >
                      <Checkbox
                        checked={shown}
                        tabIndex={-1}
                        onCheckedChange={() => undefined}
                        className="pointer-events-none"
                      />
                      <span className="text-text-muted">{toolIcon(item.id)}</span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        }
      />
    </div>
  );
});
SlashCommandList.displayName = "SlashCommandList";
