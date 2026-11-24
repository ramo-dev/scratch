/** Palette shared by comment annotations and coloured highlights. */
export interface MarkColor {
  name: string;
  value: string;
}

export const MARK_COLORS: MarkColor[] = [
  { name: "Yellow", value: "#f2c94c" },
  { name: "Green", value: "#6fcf97" },
  { name: "Blue", value: "#7aa7f5" },
  { name: "Pink", value: "#f089b3" },
  { name: "Orange", value: "#f2994a" },
];

export const DEFAULT_MARK_COLOR = MARK_COLORS[0].value;

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Comment colours are required: fall back to the palette default (yellow). */
export function normalizeMarkColor(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_MARK_COLOR;
  const trimmed = value.trim();
  return HEX_COLOR.test(trimmed) ? trimmed.toLowerCase() : DEFAULT_MARK_COLOR;
}

/** Highlights may have no colour (default `==` yellow): invalid/absent → null. */
export function normalizeOptionalMarkColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return HEX_COLOR.test(trimmed) ? trimmed.toLowerCase() : null;
}
