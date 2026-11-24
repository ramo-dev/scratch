import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  DEFAULT_MARK_COLOR,
  MARK_COLORS,
  normalizeOptionalMarkColor,
} from "../../lib/markColors";
import { cn } from "../../lib/utils";
import { Button } from "../ui";
import { HighlightIcon, TrashIcon } from "../icons";

export interface HighlightAnchor {
  x: number;
  y: number;
}

export interface HighlightPopoverProps {
  anchor: HighlightAnchor;
  /** Currently applied highlight colour, or null for the default yellow. */
  color: string | null;
  onPick: (color: string | null) => void;
  onRemove: () => void;
  onClose: () => void;
}

const POPOVER_WIDTH = 268;

/**
 * Colour palette popover for highlights, mirroring the comment composer:
 * five palette swatches, a hex field, and a native colour picker.
 */
export function HighlightPopover({
  anchor,
  color,
  onPick,
  onRemove,
  onClose,
}: HighlightPopoverProps) {
  const [draft, setDraft] = useState(normalizeOptionalMarkColor(color) ?? "");
  const popoverRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<"top" | "bottom">("bottom");
  const [arrowOffset, setArrowOffset] = useState(20);

  useEffect(() => {
    setDraft(normalizeOptionalMarkColor(color) ?? "");
  }, [color]);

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
    setArrowOffset(Math.min(Math.max(anchor.x - left, 18), rect.width - 18));
  }, [anchor]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const onMouseDown = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const timer = window.setTimeout(() => {
      document.addEventListener("mousedown", onMouseDown);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [onClose]);

  const activeColor = normalizeOptionalMarkColor(color);

  const commitDraft = () => {
    const next = normalizeOptionalMarkColor(draft);
    if (next) onPick(next);
  };

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Highlight colour"
      data-placement={placement}
      style={{
        position: "fixed",
        left: anchor.x,
        top: anchor.y + 10,
        width: POPOVER_WIDTH,
        ["--arrow-left" as string]: `${arrowOffset}px`,
      } as React.CSSProperties}
      className="highlight-popover z-50 rounded-xl border border-border bg-bg p-3 shadow-xl"
    >
      <span className="highlight-popover-arrow" aria-hidden="true" />

      <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-text">
        <HighlightIcon className="w-3.5 h-3.5 stroke-[1.8]" />
        Highlight colour
      </div>

      <div className="flex items-center gap-1.5">
        {MARK_COLORS.map((swatch) => (
          <button
            key={swatch.value}
            type="button"
            aria-label={`${swatch.name} highlight`}
            aria-pressed={
              (activeColor ?? DEFAULT_MARK_COLOR) === swatch.value
            }
            title={swatch.name}
            className={cn(
              "h-6 w-6 rounded-full border transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              (activeColor ?? DEFAULT_MARK_COLOR) === swatch.value
                ? "border-text ring-1 ring-text/50"
                : "border-black/10 dark:border-white/15",
            )}
            style={{ backgroundColor: swatch.value }}
            onClick={() =>
              // The default yellow keeps the portable `==text==` syntax.
              onPick(
                swatch.value === DEFAULT_MARK_COLOR ? null : swatch.value,
              )
            }
          />
        ))}
      </div>

      <div className="mt-2.5 flex items-center gap-1.5">
        <input
          aria-label="Custom highlight hex"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commitDraft();
            }
          }}
          placeholder="#f2c94c"
          spellCheck={false}
          className="w-[92px] rounded border border-border bg-bg-secondary px-1.5 py-1 font-mono text-[11px] uppercase text-text outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
        <label
          aria-label="Pick custom highlight colour"
          className="relative h-6 w-6 cursor-pointer overflow-hidden rounded border border-border bg-bg-secondary"
          style={{ backgroundColor: draft || activeColor || "#f2c94c" }}
        >
          <input
            type="color"
            value={draft || activeColor || "#f2c94c"}
            onChange={(event) => setDraft(event.target.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
        <Button
          size="xs"
          variant="outline"
          className="ml-auto"
          disabled={!normalizeOptionalMarkColor(draft)}
          onClick={commitDraft}
        >
          Apply
        </Button>
      </div>

      <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
        <Button
          size="xs"
          variant="ghost"
          className="text-red-500 hover:text-red-500"
          onClick={onRemove}
        >
          <TrashIcon className="mr-1 w-3 h-3 stroke-[1.8]" />
          Remove
        </Button>
        <span className="text-[10px] text-text-muted/70">==text== stays portable</span>
      </div>
    </div>
  );
}
