/**
 * Stable, human-readable ids for headings.
 *
 * Used only for in-editor anchors (never written to markdown): clicking the
 * anchor to the right of a heading copies `[Heading](#slug)`, and internal
 * `#slug` links scroll back to it.
 */
export function slugifyHeading(text: string): string {
  const slug = text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "section";
}
