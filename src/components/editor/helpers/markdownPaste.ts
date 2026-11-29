/**
 * Some clipboard sources (rendered AI answers, HTML-to-text conversions) turn
 * every visual line into its own paragraph, so a Markdown document arrives with
 * a blank line between every line. Markdown then sees those blanks *inside*
 * tables, fenced code and task lists and stops recognizing them.
 *
 * Detect that shape and tighten only the constructs that need contiguous lines;
 * ordinary pasted Markdown is returned untouched.
 */

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;
const TABLE_LINE_RE = /^ {0,3}\|/;
const TABLE_DELIMITER_RE = /^ {0,3}\|?[\s:|-]*-{3,}[\s:|-]*\|?\s*$/;
const TASK_LINE_RE = /^ {0,3}[-*+]\s+\[[ xX]\]/;

function isBlank(line: string): boolean {
  return line.trim() === "";
}

function isLikelyDoubleSpaced(text: string): boolean {
  const lines = text.split("\n");
  let nonEmpty = 0;
  let followedByBlank = 0;

  for (let i = 0; i < lines.length; i += 1) {
    if (isBlank(lines[i])) continue;
    nonEmpty += 1;
    if (i + 1 < lines.length && isBlank(lines[i + 1])) {
      followedByBlank += 1;
    }
  }

  // Normal Markdown interleaves adjacent lines (list items, table rows, code),
  // so most non-empty lines are not followed by a blank. HTML-to-text pastes
  // put a blank after almost every line.
  return (
    nonEmpty >= 6 && followedByBlank / Math.max(1, nonEmpty - 1) >= 0.85
  );
}

function compactFencedBlocks(lines: string[]): string[] {
  const result: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const match = FENCE_RE.exec(lines[i]);
    if (!match) {
      result.push(lines[i]);
      continue;
    }

    const marker = match[1][0];
    const markerLength = match[1].length;
    const closeRe = new RegExp(
      `^ {0,3}\\${marker}{${markerLength},}\\s*$`,
    );
    let end = i + 1;
    while (end < lines.length && !closeRe.test(lines[end])) end += 1;

    if (end >= lines.length) {
      result.push(lines[i]);
      continue;
    }

    const body = lines.slice(i + 1, end);
    const bodyLines = body
      .map((line, index) => (!isBlank(line) ? index : -1))
      .filter((index) => index >= 0);
    let separated = 0;
    for (let k = 1; k < bodyLines.length; k += 1) {
      if (bodyLines[k] - bodyLines[k - 1] >= 2) separated += 1;
    }
    const bodyIsDoubleSpaced =
      bodyLines.length >= 2 &&
      separated / (bodyLines.length - 1) >= 0.6;

    if (bodyIsDoubleSpaced) {
      const compact: string[] = [];
      for (let k = 0; k < body.length; k += 1) {
        if (isBlank(body[k])) {
          // Two blank lines represent one real blank line in double-spaced text.
          if (k + 1 < body.length && isBlank(body[k + 1])) compact.push("");
          continue;
        }
        compact.push(body[k]);
      }
      result.push(lines[i], ...compact, lines[end]);
    } else {
      result.push(...lines.slice(i, end + 1));
    }
    i = end;
  }

  return result;
}

function compactTables(lines: string[]): string[] {
  const result: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    if (!TABLE_LINE_RE.test(lines[i])) {
      result.push(lines[i]);
      continue;
    }

    const rows: string[] = [];
    let end = i;
    while (end < lines.length) {
      if (TABLE_LINE_RE.test(lines[end])) {
        rows.push(lines[end].trimEnd());
        end += 1;
        continue;
      }
      if (isBlank(lines[end])) {
        let lookahead = end;
        while (lookahead < lines.length && isBlank(lines[lookahead])) {
          lookahead += 1;
        }
        if (
          lookahead < lines.length &&
          TABLE_LINE_RE.test(lines[lookahead])
        ) {
          end = lookahead;
          continue;
        }
      }
      break;
    }

    if (rows.length >= 2 && rows.some((row) => TABLE_DELIMITER_RE.test(row))) {
      result.push(...rows);
      if (end < lines.length) result.push("");
      i = end - 1;
    } else {
      result.push(lines[i]);
    }
  }

  return result;
}

function compactTaskLists(lines: string[]): string[] {
  const result: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    if (!TASK_LINE_RE.test(lines[i])) {
      result.push(lines[i]);
      continue;
    }

    result.push(lines[i]);
    let end = i + 1;
    while (end < lines.length) {
      if (TASK_LINE_RE.test(lines[end])) {
        result.push(lines[end]);
        end += 1;
        continue;
      }
      if (isBlank(lines[end])) {
        let lookahead = end;
        while (lookahead < lines.length && isBlank(lines[lookahead])) {
          lookahead += 1;
        }
        if (
          lookahead < lines.length &&
          TASK_LINE_RE.test(lines[lookahead])
        ) {
          end = lookahead;
          continue;
        }
      }
      break;
    }
    i = end - 1;
  }

  return result;
}

/** Normalize only the double-spaced clipboard shape; otherwise return as-is. */
export function normalizePastedMarkdown(text: string): string {
  const normalized = text.replace(/\r\n?/g, "\n");
  if (!isLikelyDoubleSpaced(normalized)) return text;

  let lines = normalized.split("\n");
  lines = compactFencedBlocks(lines);
  lines = compactTables(lines);
  lines = compactTaskLists(lines);
  return lines.join("\n");
}
