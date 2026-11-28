import type { CustomColors, ThemeTokenSet } from "../types/note";

type ThemeMode = "light" | "dark" | "system";
import { tokensToCss } from "./themeTokens";

const STORAGE_KEY = "scratch-theme-boot-v1";

interface ThemeBoot {
  mode: ThemeMode;
  tokens: ThemeTokenSet | null;
  customLight?: CustomColors;
  customDark?: CustomColors;
}

const COLOR_KEYS = [
  "bg", "bg-secondary", "bg-muted", "bg-emphasis",
  "text", "text-muted", "border", "accent", "selection",
] as const;

export function readThemeBoot(): ThemeBoot | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ThemeBoot>;
    if (
      parsed.mode !== "light" &&
      parsed.mode !== "dark" &&
      parsed.mode !== "system"
    ) {
      return null;
    }
    const tokens =
      parsed.tokens &&
      typeof parsed.tokens.light === "object" &&
      typeof parsed.tokens.dark === "object"
        ? parsed.tokens
        : null;
    return {
      mode: parsed.mode,
      tokens,
      customLight:
        parsed.customLight && typeof parsed.customLight === "object"
          ? parsed.customLight
          : undefined,
      customDark:
        parsed.customDark && typeof parsed.customDark === "object"
          ? parsed.customDark
          : undefined,
    };
  } catch {
    return null;
  }
}

export function cacheThemeBoot(
  mode: ThemeMode,
  tokens: ThemeTokenSet | null,
  customLight?: CustomColors,
  customDark?: CustomColors,
): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ mode, tokens, customLight, customDark }),
    );
  } catch {
    // Private mode or storage disabled; boot-time theming is best effort.
  }
}

/**
 * Apply the cached theme before React renders so the first paint already has
 * the right mode and pasted tokens (no default-theme flash/hydration swap).
 */
export function applyThemeBoot(): void {
  const boot = readThemeBoot();
  if (!boot) return;
  const prefsDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const dark = boot.mode === "dark" || (boot.mode === "system" && prefsDark);
  document.documentElement.classList.toggle("dark", dark);

  const styleId = "scratch-theme-tokens";
  let element = document.getElementById(styleId) as HTMLStyleElement | null;
  const css = boot.tokens ? tokensToCss(boot.tokens) : "";
  if (!css) {
    element?.remove();
    return;
  }
  if (!element) {
    element = document.createElement("style");
    element.id = styleId;
    document.head.appendChild(element);
  }
  element.textContent = css;

  // Explicit custom colours are the top layer; apply them before first paint
  // too so the boot theme matches what settings will resolve to.
  const custom = dark ? boot.customDark : boot.customLight;
  if (custom) {
    for (const key of COLOR_KEYS) {
      const value = custom[key];
      if (value) {
        document.documentElement.style.setProperty(`--color-${key}`, value);
        if (key === "bg-secondary") {
          document.documentElement.style.setProperty("--color-sidebar", value);
        }
      }
    }
  }
}
