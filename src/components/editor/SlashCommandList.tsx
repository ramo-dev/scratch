import { forwardRef, useState } from "react";
import type { SlashCommandItem } from "./SlashCommand";
import {
  SuggestionList,
  type SuggestionListRef,
} from "./SuggestionList";
import {
  SLASH_ITEMS,
  setToolHidden,
  useEditorLayout,
} from "../../lib/editorLayout";
import { Checkbox } from "../ui";
import { toolIcon } from "./toolIcons";

export type SlashCommandListRef = SuggestionListRef;

interface SlashCommandListProps {
  items: SlashCommandItem[];
  command: (item: SlashCommandItem) => void;
}

export const SlashCommandList = forwardRef<
  SlashCommandListRef,
  SlashCommandListProps
>(({ items, command }, ref) => {
  const layout = useEditorLayout();
  const [moreOpen, setMoreOpen] = useState(false);
  const hidden = new Set(layout.slash.hidden);
  const hiddenCount = hidden.size;

  return (
    <SuggestionList
      ref={ref}
      items={items}
      command={command}
      itemKey={(item) => item.title}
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
            {moreOpen ? "Hide tool list" : `More tools${hiddenCount ? ` (${hiddenCount} hidden)` : ""}`}
          </button>
          {moreOpen && (
            <div className="max-h-56 overflow-y-auto border-t border-border/60 py-1">
              {SLASH_ITEMS.map((item) => (
                <label
                  key={item.id}
                  className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs text-text hover:bg-bg-muted"
                >
                  <Checkbox
                    checked={!hidden.has(item.id)}
                    onCheckedChange={(checked) =>
                      setToolHidden("slash", item.id, checked !== true)
                    }
                  />
                  <span className="text-text-muted">{toolIcon(item.id)}</span>
                  <span className="truncate">{item.label}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      }
    />
  );
});
SlashCommandList.displayName = "SlashCommandList";
