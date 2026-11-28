import type { Editor as TiptapEditor } from "@tiptap/react";

// A "word" character for comment range expansion (Unicode letters, digits,
// underscores and inner apostrophes/hyphens, so "well-known" stays whole).
export const WORD_CHAR = /[\p{L}\p{N}_'\u2019-]/u;

/**
 * Google-Docs style: a comment always covers whole words. An empty cursor
 * expands to the word under it; a selection expands its edges to word
 * boundaries (within the same text block).
 */
export function expandRangeToWords(
  editor: TiptapEditor,
  from: number,
  to: number,
): { from: number; to: number } | null {
  const { doc } = editor.state;
  const $from = doc.resolve(from);
  const $to = doc.resolve(to);
  if (!$from.parent.isTextblock || $from.parent !== $to.parent) {
    return from === to ? null : { from, to };
  }
  const text = $from.parent.textContent;
  const blockStart = $from.start();
  let start = from - blockStart;
  let end = to - blockStart;

  while (start > 0 && WORD_CHAR.test(text[start - 1])) start -= 1;
  while (end < text.length && WORD_CHAR.test(text[end])) end += 1;

  if (end <= start) return null;
  return { from: blockStart + start, to: blockStart + end };
}

