/**
 * Theme token import/export.
 *
 * Users paste a shadcn/tweakcn-style token block (CSS custom properties under
 * `:root` and `.dark`). We keep the raw tokens and bridge the semantic shadcn
 * names onto the CSS variables Scratch's Tailwind theme already consumes, so a
 * pasted preset restyles the whole app in both light and dark mode.
 */

import type { ThemeTokenSet, ThemeTokenPreset } from "../types/note";

const THEME_KEYS = ["light", "dark"] as const;
export type TokenMode = (typeof THEME_KEYS)[number];

/** Tokens shown in the "Colours" editor, in display order. */
export const THEME_TOKEN_FIELDS: Array<{ token: string; label: string }> = [
  { token: "--background", label: "Background" },
  { token: "--foreground", label: "Text" },
  { token: "--card", label: "Secondary surface" },
  { token: "--muted", label: "Muted surface" },
  { token: "--muted-foreground", label: "Muted text" },
  { token: "--border", label: "Border" },
  { token: "--accent", label: "Emphasis surface" },
  { token: "--primary", label: "Accent" },
  { token: "--sidebar", label: "Sidebar" },
];

/**
 * shadcn token -> Scratch variable. Later entries win when several shadcn
 * tokens map to the same Scratch variable (e.g. sidebar overrides card).
 */
const BRIDGE: Array<{ scratch: string; from: string[] }> = [
  { scratch: "--color-bg", from: ["--background"] },
  { scratch: "--color-text", from: ["--foreground"] },
  { scratch: "--color-bg-secondary", from: ["--card"] },
  { scratch: "--color-sidebar", from: ["--card", "--sidebar"] },
  { scratch: "--color-text-muted", from: ["--muted-foreground"] },
  { scratch: "--color-bg-muted", from: ["--muted"] },
  { scratch: "--color-bg-emphasis", from: ["--accent"] },
  { scratch: "--color-border", from: ["--border"] },
  { scratch: "--color-accent", from: ["--primary"] },
  { scratch: "--color-text-inverse", from: ["--primary-foreground"] },
];

export interface ParsedTokens {
  light: Record<string, string>;
  dark: Record<string, string>;
  /** At-rules found in the input that were intentionally ignored. */
  ignoredAtRules: string[];
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/**
 * Extract the declaration block that follows the first matching selector.
 * Braces are balanced so nested at-rules (e.g. `@layer`/`@media`) don't break it.
 */
function extractBlock(css: string, selector: RegExp): string | null {
  const match = selector.exec(css);
  if (!match) return null;

  const openIndex = css.indexOf("{", match.index);
  if (openIndex === -1) return null;

  let depth = 0;
  for (let index = openIndex; index < css.length; index += 1) {
    const char = css[index];
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(openIndex + 1, index);
    }
  }
  return null;
}

function parseDeclarations(block: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  const declaration = /(--[A-Za-z0-9_-]+)\s*:\s*([\s\S]*?);/g;
  let match: RegExpExecArray | null;
  while ((match = declaration.exec(block)) !== null) {
    const name = match[1].trim();
    const value = match[2].trim().replace(/\s+/g, " ");
    if (name && value) tokens[name] = value;
  }
  return tokens;
}

/** Parse a pasted shadcn/tweakcn token block into light and dark token maps. */
export function parseTokenCss(input: string): ParsedTokens {
  const css = stripComments(input);
  if (!/--[A-Za-z0-9_-]+\s*:/.test(css)) {
    throw new Error("No CSS custom properties (--token: value;) found in the pasted text.");
  }

  const rootBlock = extractBlock(css, /(^|[},])\s*:root\s*(?=[{,])/m);
  const darkBlock = extractBlock(css, /(^|[},])\s*\.dark\b[^{]*\{?\s*$/m) ??
    extractBlock(css, /\.dark\b/);

  const light = rootBlock ? parseDeclarations(rootBlock) : {};
  const dark = darkBlock ? parseDeclarations(darkBlock) : {};

  const ignoredAtRules = Array.from(
    new Set(Array.from(css.matchAll(/@([A-Za-z-]+)/g), (match) => `@${match[1]}`)),
  );

  if (Object.keys(light).length === 0 && Object.keys(dark).length === 0) {
    throw new Error("No tokens were found inside a :root or .dark block.");
  }

  return { light, dark, ignoredAtRules };
}

/** Number of tokens per mode, used by the import summary. */
export function countTokens(tokens: ThemeTokenSet): { light: number; dark: number } {
  return { light: Object.keys(tokens.light).length, dark: Object.keys(tokens.dark).length };
}

/** Build the CSS injected by <style id="scratch-theme-tokens">. */
export function tokensToCss(tokens: ThemeTokenSet): string {
  const renderMode = (source: Record<string, string>): string => {
    const declarations: string[] = [];
    for (const [name, value] of Object.entries(source)) {
      declarations.push(`${name}: ${value};`);
    }

    const bridge: Record<string, string> = {};
    for (const { scratch, from } of BRIDGE) {
      for (const token of from) {
        if (source[token]) bridge[scratch] = `var(${token})`;
      }
    }
    if (source["--primary"]) {
      bridge["--color-selection"] = "color-mix(in oklab, var(--primary) 35%, transparent)";
    }
    if (source["--radius"]) {
      const radius = "var(--radius)";
      bridge["--radius-xs"] = `calc(${radius} - 6px)`;
      bridge["--radius-sm"] = `calc(${radius} - 4px)`;
      bridge["--radius-md"] = `calc(${radius} - 2px)`;
      bridge["--radius-lg"] = radius;
      bridge["--radius-xl"] = `calc(${radius} + 4px)`;
      bridge["--radius-2xl"] = `calc(${radius} + 8px)`;
    }
    // Shadow tokens are injected verbatim below; mapping one to itself would
    // create an invalid self-referential custom property.
    for (const [name, value] of Object.entries(bridge)) {
      declarations.push(`${name}: ${value};`);
    }
    return declarations.join("\n  ");
  };

  const parts: string[] = [];
  if (Object.keys(tokens.light).length > 0) {
    parts.push(`:root {\n  ${renderMode(tokens.light)}\n}`);
  }
  if (Object.keys(tokens.dark).length > 0) {
    parts.push(`.dark {\n  ${renderMode(tokens.dark)}\n}`);
  }

  // Tailwind v4 compiles shadow utilities with literal values, so bridge the
  // imported shadow tokens onto the utilities that are actually used.
  const shadowClasses: Record<string, string> = {
    "--shadow-2xs": ".shadow-2xs",
    "--shadow-xs": ".shadow-xs",
    "--shadow-sm": ".shadow-sm",
    "--shadow": ".shadow",
    "--shadow-md": ".shadow-md",
    "--shadow-lg": ".shadow-lg",
    "--shadow-xl": ".shadow-xl",
    "--shadow-2xl": ".shadow-2xl",
  };
  const present = new Set([
    ...Object.keys(tokens.light),
    ...Object.keys(tokens.dark),
  ]);
  for (const [token, selector] of Object.entries(shadowClasses)) {
    if (present.has(token)) {
      // Later stylesheet wins at equal specificity and feeds Tailwind's own
      // `box-shadow: var(--tw-shadow)` chain.
      parts.push(`${selector}{--tw-shadow:var(${token});}`);
    }
  }
  return parts.join("\n\n");
}

export function themeTokenSetsEqual(
  a: ThemeTokenSet | null | undefined,
  b: ThemeTokenSet | null | undefined,
): boolean {
  if (!a || !b) return a === b;
  return (
    JSON.stringify(a.light) === JSON.stringify(b.light) &&
    JSON.stringify(a.dark) === JSON.stringify(b.dark)
  );
}

export function createThemeTokenPreset(
  name: string,
  tokens: ThemeTokenSet,
): ThemeTokenPreset {
  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `preset-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    name: name.trim() || "Custom theme",
    light: { ...tokens.light },
    dark: { ...tokens.dark },
  };
}

export function presetTokens(preset: ThemeTokenPreset): ThemeTokenSet {
  return { light: { ...preset.light }, dark: { ...preset.dark } };
}
