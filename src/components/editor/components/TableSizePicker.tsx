import { useState } from "react";
import { cn } from "../../../lib/utils";

interface GridPickerProps {
  onSelect: (rows: number, cols: number) => void;
}

const TABLE_MIN_SIZE = 1;
const TABLE_MAX_SIZE = 20;

function clampTableSize(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(TABLE_MAX_SIZE, Math.max(TABLE_MIN_SIZE, Math.round(value)));
}

export function GridPicker({ onSelect }: GridPickerProps) {
  const [hovered, setHovered] = useState({ row: 3, col: 3 });
  const [rows, setRows] = useState("3");
  const [cols, setCols] = useState("3");
  // Once the user edits a field, hover previews no longer overwrite it.
  const [customEdited, setCustomEdited] = useState(false);

  const previewRows = customEdited
    ? clampTableSize(Number(rows))
    : hovered.row;
  const previewCols = customEdited
    ? clampTableSize(Number(cols))
    : hovered.col;

  const insert = (tableRows: number, tableCols: number) => {
    onSelect(clampTableSize(tableRows), clampTableSize(tableCols));
  };

  const handleFieldChange = (
    setter: (value: string) => void,
    raw: string,
  ) => {
    setCustomEdited(true);
    setter(raw);
  };

  const handleFieldBlur = (raw: string, setter: (value: string) => void) => {
    setter(String(clampTableSize(Number(raw))));
  };

  const handleFieldKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    // Keep typing (and Enter) out of the dropdown menu's keyboard handling.
    event.stopPropagation();
    if (event.key === "Enter") {
      event.preventDefault();
      insert(Number(rows), Number(cols));
    }
  };

  return (
    <>
      <div className="grid grid-cols-5 gap-1">
        {Array.from({ length: 25 }).map((_, i) => {
          const row = Math.floor(i / 5) + 1;
          const col = (i % 5) + 1;
          const isHighlighted = row <= previewRows && col <= previewCols;

          return (
            <div
              key={i}
              className={cn(
                "w-5.5 h-5.5 border rounded cursor-pointer transition-colors",
                isHighlighted
                  ? "bg-accent/20 border-accent/50"
                  : "border-border hover:border-accent/50",
              )}
              onMouseEnter={() => {
                setHovered({ row, col });
                if (!customEdited) {
                  setRows(String(row));
                  setCols(String(col));
                }
              }}
              onClick={() => insert(row, col)}
            />
          );
        })}
      </div>

      <div
        className="mt-2 flex items-end gap-1.5"
        onKeyDown={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <label className="flex flex-col gap-0.5">
          <span className="text-[10px] leading-none text-text-muted">Rows</span>
          <input
            aria-label="Table rows"
            type="number"
            min={TABLE_MIN_SIZE}
            max={TABLE_MAX_SIZE}
            value={rows}
            onChange={(event) => handleFieldChange(setRows, event.target.value)}
            onBlur={() => handleFieldBlur(rows, setRows)}
            onKeyDown={handleFieldKeyDown}
            className="h-6 w-11 rounded border border-border bg-bg-secondary px-1.5 text-xs text-text outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
        </label>
        <span className="pb-1.5 text-[11px] text-text-muted">×</span>
        <label className="flex flex-col gap-0.5">
          <span className="text-[10px] leading-none text-text-muted">Columns</span>
          <input
            aria-label="Table columns"
            type="number"
            min={TABLE_MIN_SIZE}
            max={TABLE_MAX_SIZE}
            value={cols}
            onChange={(event) => handleFieldChange(setCols, event.target.value)}
            onBlur={() => handleFieldBlur(cols, setCols)}
            onKeyDown={handleFieldKeyDown}
            className="h-6 w-11 rounded border border-border bg-bg-secondary px-1.5 text-xs text-text outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
        </label>
        <button
          type="button"
          className="ml-1 h-6 rounded bg-accent px-2 text-[11px] font-medium text-text-inverse transition-opacity hover:opacity-90"
          onClick={() => insert(Number(rows), Number(cols))}
        >
          Insert
        </button>
      </div>
      <p className="mt-1.5 text-[11px] text-center text-text-muted/80">
        {previewRows} × {previewCols} table · click a cell or enter a custom size
      </p>
    </>
  );
}

