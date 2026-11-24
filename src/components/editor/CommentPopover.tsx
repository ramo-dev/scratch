import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { COMMENT_COLORS, normalizeCommentColor } from "../../lib/commentColors";
import { renderCommentMarkdown } from "../../lib/renderCommentMarkdown";
import { cn } from "../../lib/utils";
import { Button } from "../ui";
import {
  CommentIcon,
  PencilIcon,
  QuoteIcon,
  TrashIcon,
  XIcon,
} from "../icons";

export interface CommentAnchor {
  x: number;
  y: number;
}

export interface CommentPopoverProps {
  mode: "compose" | "view";
  anchor: CommentAnchor;
  body: string;
  color?: string;
  /** Text the comment is attached to, shown as a quote in the popover. */
  quote?: string;
  onSave: (body: string, color: string) => void;
  onDelete?: () => void;
  onClose: () => void;
}

const POPOVER_WIDTH = 340;
const POPOVER_MAX_HEIGHT = 420;

/** Quote chip tinted with the comment colour — deliberately not a bar/left border. */
function QuoteChip({ text, color }: { text?: string; color: string }) {
  if (!text) return null;
  return (
    <div
      className="comment-quote"
      style={{
        backgroundColor: `color-mix(in oklab, ${color} 16%, transparent)`,
        boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${color} 32%, transparent)`,
      }}
    >
      <QuoteIcon className="comment-quote-icon" />
      <span className="line-clamp-2">{text}</span>
    </div>
  );
}

/**
 * Comment popover: pick a highlight colour, compose a comment (markdown
 * supported) for a text range, or read/edit/delete an existing one.
 */
export function CommentPopover({
  mode,
  anchor,
  body,
  color: initialColor,
  quote,
  onSave,
  onDelete,
  onClose,
}: CommentPopoverProps) {
  const [editing, setEditing] = useState(mode === "compose");
  const [draft, setDraft] = useState(body);
  const [color, setColor] = useState(normalizeCommentColor(initialColor));
  const [colorDraft, setColorDraft] = useState(normalizeCommentColor(initialColor));
  const [showPreview, setShowPreview] = useState(false);
  const [placement, setPlacement] = useState<"top" | "bottom">("bottom");
  const [arrowOffset, setArrowOffset] = useState(24);
  const popoverRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Re-sync when a different comment is opened.
  useEffect(() => {
    setEditing(mode === "compose");
    setDraft(body);
    const nextColor = normalizeCommentColor(initialColor);
    setColor(nextColor);
    setColorDraft(nextColor);
    setShowPreview(false);
  }, [mode, body, initialColor, anchor.x, anchor.y]);

  useEffect(() => {
    if (!editing) return;
    const frame = requestAnimationFrame(() => {
      textareaRef.current?.focus();
      const length = textareaRef.current?.value.length ?? 0;
      textareaRef.current?.setSelectionRange(length, length);
    });
    return () => cancelAnimationFrame(frame);
  }, [editing]);

  // Clamp to the viewport and point the arrow at the anchored text.
  useLayoutEffect(() => {
    const element = popoverRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    let left = anchor.x - 16;
    if (left + rect.width > window.innerWidth - 8) {
      left = window.innerWidth - rect.width - 8;
    }
    left = Math.max(8, left);

    let top = anchor.y + 10;
    let side: "top" | "bottom" = "bottom";
    if (top + rect.height > window.innerHeight - 8) {
      side = "top";
      top = Math.max(8, anchor.y - rect.height - 10);
    }

    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
    setPlacement(side);
    setArrowOffset(
      Math.min(Math.max(anchor.x - left, 18), rect.width - 18),
    );
  }, [anchor, editing, showPreview, color]);

  // Close on Escape; save on Mod+Enter.
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        if (editing && draft.trim()) onSave(draft.trim(), color);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [color, draft, editing, onClose, onSave]);

  // Close when clicking outside the popover (editor clicks included).
  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    // Defer so the click that opened the popover doesn't immediately close it.
    const timer = window.setTimeout(() => {
      document.addEventListener("mousedown", handler);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mousedown", handler);
    };
  }, [onClose]);

  const previewHtml = renderCommentMarkdown(draft);

  const applyColor = (value: string) => {
    const next = normalizeCommentColor(value);
    setColor(next);
    setColorDraft(next);
  };

  const commitColorDraft = () => {
    if (colorDraft.trim() === "") {
      setColorDraft(color);
      return;
    }
    applyColor(colorDraft);
  };

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Comment"
      data-placement={placement}
      style={{
        position: "fixed",
        left: anchor.x,
        top: anchor.y + 10,
        width: POPOVER_WIDTH,
        maxHeight: POPOVER_MAX_HEIGHT,
        ["--arrow-left" as string]: `${arrowOffset}px`,
        ["--comment-red" as string]: color,
      } as React.CSSProperties}
      className="comment-popover z-50 flex flex-col rounded-xl border border-border bg-bg shadow-xl"
    >
      <span className="comment-popover-arrow" aria-hidden="true" />

      <div className="flex items-center justify-between px-3 pb-1 pt-2.5">
        <div className="flex items-center gap-1.5 text-xs font-medium text-text">
          <CommentIcon className="w-3.5 h-3.5 stroke-[1.8]" />
          {editing ? (mode === "compose" ? "Add comment" : "Edit comment") : "Comment"}
        </div>
        <button
          type="button"
          aria-label="Close comment"
          className="rounded p-0.5 text-text-muted hover:bg-bg-muted hover:text-text"
          onClick={onClose}
        >
          <XIcon className="w-3.5 h-3.5 stroke-[1.8]" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-2">
        <QuoteChip text={quote} color={color} />

        {editing ? (
          <div className="mt-2 flex flex-col gap-2">
            <div>
              <div className="mb-1.5 text-[11px] font-medium text-text-muted">
                Highlight colour
              </div>
              <div className="flex items-center gap-1.5">
                {COMMENT_COLORS.map((swatch) => (
                  <button
                    key={swatch.value}
                    type="button"
                    aria-label={`${swatch.name} highlight`}
                    aria-pressed={color === swatch.value}
                    title={swatch.name}
                    className={cn(
                      "h-5 w-5 rounded-full border transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                      color === swatch.value
                        ? "border-text ring-1 ring-text/50"
                        : "border-black/10 dark:border-white/15",
                    )}
                    style={{ backgroundColor: swatch.value }}
                    onClick={() => applyColor(swatch.value)}
                  />
                ))}
                <div className="ml-1 flex items-center gap-1">
                  <input
                    aria-label="Custom highlight hex"
                    value={colorDraft}
                    onChange={(event) => setColorDraft(event.target.value)}
                    onBlur={commitColorDraft}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") commitColorDraft();
                    }}
                    spellCheck={false}
                    className="w-[74px] rounded border border-border bg-bg-secondary px-1.5 py-1 font-mono text-[11px] uppercase text-text outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  />
                  <label
                    aria-label="Pick custom highlight colour"
                    className="relative h-6 w-6 cursor-pointer overflow-hidden rounded border border-border bg-bg-secondary"
                    style={{ backgroundColor: color }}
                  >
                    <input
                      type="color"
                      value={color}
                      onChange={(event) => applyColor(event.target.value)}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className="relative">
              {showPreview ? (
                <div
                  className="comment-markdown min-h-[84px] w-full rounded-md border border-border bg-bg-secondary px-2.5 py-2 text-xs text-text"
                  dangerouslySetInnerHTML={{
                    __html:
                      previewHtml ||
                      '<span class="text-text-muted">Nothing to preview yet</span>',
                  }}
                />
              ) : (
                <textarea
                  ref={textareaRef}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Add a comment… **markdown** works"
                  rows={4}
                  spellCheck
                  className="w-full resize-none rounded-md border border-border bg-bg-secondary px-2.5 py-2 text-xs leading-relaxed text-text outline-none focus-visible:ring-2 focus-visible:ring-accent"
                />
              )}
            </div>

            <div className="flex items-center justify-between">
              <button
                type="button"
                className="rounded px-1.5 py-0.5 text-[11px] text-text-muted hover:bg-bg-muted hover:text-text"
                onClick={() => setShowPreview((value) => !value)}
              >
                {showPreview ? "Write" : "Preview"}
              </button>
              <span className="text-[10px] text-text-muted/70">
                Markdown supported · ⌘↵ to save
              </span>
            </div>

            <div className="flex items-center justify-end gap-1.5 pb-1">
              {mode !== "compose" && onDelete && (
                <Button
                  size="xs"
                  variant="ghost"
                  className="mr-auto text-red-500 hover:text-red-500"
                  onClick={onDelete}
                >
                  <TrashIcon className="mr-1 w-3 h-3 stroke-[1.8]" />
                  Delete
                </Button>
              )}
              <Button size="xs" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button
                size="xs"
                variant="primary"
                disabled={!draft.trim()}
                onClick={() => onSave(draft.trim(), color)}
              >
                {mode === "compose" ? "Comment" : "Save"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-2 flex flex-col gap-3">
            <div
              className="comment-markdown min-h-0 flex-1 text-xs leading-relaxed text-text"
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
            <div className="flex items-center justify-between border-t border-border pt-2">
              <Button
                size="xs"
                variant="ghost"
                className="text-red-500 hover:text-red-500"
                onClick={onDelete}
              >
                <TrashIcon className="mr-1 w-3 h-3 stroke-[1.8]" />
                Delete
              </Button>
              <Button
                size="xs"
                variant="outline"
                onClick={() => setEditing(true)}
              >
                <PencilIcon className="mr-1 w-3 h-3 stroke-[1.8]" />
                Edit
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
