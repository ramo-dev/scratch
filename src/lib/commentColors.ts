/** Palette for comment annotations; each comment picks its own highlight colour. */
export interface CommentColor {
  name: string;
  value: string;
}

export const COMMENT_COLORS: CommentColor[] = [
  { name: "Yellow", value: "#f2c94c" },
  { name: "Green", value: "#6fcf97" },
  { name: "Blue", value: "#7aa7f5" },
  { name: "Pink", value: "#f089b3" },
  { name: "Orange", value: "#f2994a" },
];

export const DEFAULT_COMMENT_COLOR = COMMENT_COLORS[0].value;

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Keep stored colours to a safe hex value (used in inline CSS and markdown). */
export function normalizeCommentColor(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_COMMENT_COLOR;
  const trimmed = value.trim();
  return HEX_COLOR.test(trimmed) ? trimmed.toLowerCase() : DEFAULT_COMMENT_COLOR;
}
