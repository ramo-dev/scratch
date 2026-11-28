import { useEffect, useMemo, useState } from "react";
import { useTheme } from "../../context/ThemeContext";
import {
  THEME_TOKEN_FIELDS,
  countTokens,
  parseTokenCss,
  presetTokens,
  type TokenMode,
} from "../../lib/themeTokens";
import { cn } from "../../lib/utils";
import { Button } from "../ui";
import { CheckIcon, ChevronDownIcon, SwatchIcon, TrashIcon, XIcon } from "../icons";

type Tab = "paste" | "colours" | "presets";

/** Resolve any CSS colour to a 6-digit hex for <input type="color">, if possible. */
function toHex(value: string): string | null {
  if (!value) return null;
  if (/^#[0-9a-fA-F]{6}$/.test(value.trim())) return value.trim().toLowerCase();
  const probe = document.createElement("div");
  probe.style.color = value;
  probe.style.display = "none";
  document.body.appendChild(probe);
  const computed = getComputedStyle(probe).color;
  document.body.removeChild(probe);
  const match = computed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (!match) return null;
  const hex = (channel: string) =>
    Number(channel).toString(16).padStart(2, "0");
  return `#${hex(match[1])}${hex(match[2])}${hex(match[3])}`;
}

function isCssColour(value: string): boolean {
  if (!value.trim()) return true;
  if (typeof CSS === "undefined" || typeof CSS.supports !== "function") return true;
  return CSS.supports("color", value);
}

function ThemeTokensCard() {
  const {
    themeTokens,
    themeTokenPresets,
    themeTokenPresetId,
    clearThemeTokens,
    applyThemeTokens,
  } = useTheme();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const activePreset = themeTokenPresets.find((preset) => preset.id === themeTokenPresetId);
  const label = themeTokens
    ? activePreset?.name ?? "Custom tokens"
    : "Built-in Scratch";
  const counts = themeTokens ? countTokens(themeTokens) : null;

  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <SwatchIcon className="w-4 h-4 stroke-[1.6] text-text-muted" />
          <span className="text-sm text-text font-medium">Theme tokens</span>
        </div>
        <p className="mt-0.5 text-xs text-text-muted truncate">
          {label}
          {counts ? ` · ${counts.light} light / ${counts.dark} dark` : null}
        </p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="relative">
          <Button
            variant="outline"
            size="xs"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
          >
            Presets
            <ChevronDownIcon className="ml-1 w-3 h-3 stroke-2" />
          </Button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 z-50 mt-1 w-52 rounded-md border border-border bg-bg py-1 shadow-lg">
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-text hover:bg-bg-muted"
                  onClick={() => {
                    void clearThemeTokens();
                    setMenuOpen(false);
                  }}
                >
                  {!themeTokens && <CheckIcon className="w-3.5 h-3.5 stroke-2" />}
                  <span className={themeTokens ? "ml-5" : ""}>Built-in Scratch</span>
                </button>
                {themeTokenPresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-text hover:bg-bg-muted"
                    onClick={() => {
                      void applyThemeTokens(presetTokens(preset), preset.id);
                      setMenuOpen(false);
                    }}
                  >
                    {themeTokenPresetId === preset.id && (
                      <CheckIcon className="w-3.5 h-3.5 stroke-2" />
                    )}
                    <span className={themeTokenPresetId === preset.id ? "" : "ml-5"}>
                      {preset.name}
                    </span>
                  </button>
                ))}
                {themeTokenPresets.length === 0 && (
                  <div className="px-3 py-1.5 text-xs text-text-muted">
                    No saved presets yet
                  </div>
                )}
              </div>
            </>
          )}
        </div>
        <Button variant="outline" size="xs" onClick={() => setDialogOpen(true)}>
          Import tokens…
        </Button>
      </div>
      <ThemeTokensDialog open={dialogOpen} onClose={() => setDialogOpen(false)} />
    </div>
  );
}

export function ThemeTokensDialog({
  open,
  onClose,
  initialTab = "paste",
}: {
  open: boolean;
  onClose: () => void;
  initialTab?: Tab;
}) {
  const {
    themeTokens,
    themeTokenPresets,
    themeTokenPresetId,
    applyThemeTokens,
    saveThemeTokenPreset,
    deleteThemeTokenPreset,
    renameThemeTokenPreset,
    updateThemeToken,
    clearThemeTokens,
  } = useTheme();

  const [tab, setTab] = useState<Tab>(initialTab);
  const [pasted, setPasted] = useState("");
  const [presetName, setPresetName] = useState("Custom theme");
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [mode, setMode] = useState<TokenMode>("light");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setError(null);
      setSummary(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  const counts = useMemo(
    () => (themeTokens ? countTokens(themeTokens) : null),
    [themeTokens],
  );

  if (!open) return null;

  const handleImport = async () => {
    setError(null);
    setSummary(null);
    try {
      const parsed = parseTokenCss(pasted);
      const tokens = { light: parsed.light, dark: parsed.dark };
      await saveThemeTokenPreset(presetName, tokens);
      const light = Object.keys(parsed.light).length;
      const dark = Object.keys(parsed.dark).length;
      setSummary(
        `Imported ${light} light and ${dark} dark tokens` +
          (parsed.ignoredAtRules.length
            ? ` · ignored ${parsed.ignoredAtRules.join(", ")}`
            : ""),
      );
      setPasted("");
    } catch (importError) {
      setError(
        importError instanceof Error ? importError.message : "Could not parse the tokens",
      );
    }
  };

  const handleColourChange = (token: string, value: string) => {
    updateThemeToken(mode, token, value);
  };

  const handleApply = async () => {
    if (tab === "paste" && pasted.trim()) {
      await handleImport();
      return;
    }
    // Re-apply the active tokens so the bridged variables are rebuilt without
    // needing to reset custom colours first.
    await applyThemeTokens(themeTokens, themeTokenPresetId);
  };

  const activeTokens = themeTokens?.[mode] ?? {};

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex max-h-[82vh] w-full max-w-[620px] flex-col rounded-lg border border-border bg-bg shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-sm font-medium text-text">Theme tokens</h2>
          <button
            type="button"
            aria-label="Close theme tokens"
            className="rounded p-1 text-text-muted hover:bg-bg-muted hover:text-text"
            onClick={onClose}
          >
            <XIcon className="w-4 h-4 stroke-[1.7]" />
          </button>
        </div>

        <div className="flex items-center gap-1 border-b border-border px-4 py-2">
          {(
            [
              ["paste", "Paste"],
              ["colours", "Colours"],
              ["presets", "Presets"],
            ] as Array<[Tab, string]>
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={cn(
                "rounded px-2.5 py-1 text-xs font-medium transition-colors",
                tab === value
                  ? "bg-bg-muted text-text"
                  : "text-text-muted hover:bg-bg-muted hover:text-text",
              )}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {tab === "paste" && (
            <div className="space-y-3">
              <p className="text-xs text-text-muted">
                Paste a token block from tweakcn or the shadcn theme editor. The
                <code className="mx-1 rounded bg-bg-muted px-1">@import</code>,
                <code className="mx-1 rounded bg-bg-muted px-1">@theme inline</code> and
                <code className="mx-1 rounded bg-bg-muted px-1">@layer</code> parts are ignored;
                <code className="mx-1 rounded bg-bg-muted px-1">:root</code> and
                <code className="mx-1 rounded bg-bg-muted px-1">.dark</code> variables are imported.
              </p>
              <label className="block text-xs font-medium text-text" htmlFor="token-name">
                Preset name
              </label>
              <input
                id="token-name"
                value={presetName}
                onChange={(event) => setPresetName(event.target.value)}
                className="w-full rounded-md border border-border bg-bg-secondary px-2.5 py-1.5 text-sm text-text outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
              <label className="block text-xs font-medium text-text" htmlFor="token-css">
                Tokens
              </label>
              <textarea
                id="token-css"
                value={pasted}
                onChange={(event) => setPasted(event.target.value)}
                placeholder={":root {\n  --background: oklch(0.985 0 0);\n  --foreground: oklch(0.205 0 0);\n}\n\n.dark {\n  --background: oklch(0 0 0);\n}"}
                spellCheck={false}
                className="h-72 min-h-48 w-full resize-y rounded-md border border-border bg-bg-secondary p-2.5 font-mono text-[11px] leading-relaxed text-text outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
              {error && <p className="text-xs text-red-500">{error}</p>}
              {summary && <p className="text-xs text-emerald-600 dark:text-emerald-400">{summary}</p>}
              <div className="flex justify-end">
                <Button size="sm" variant="primary" onClick={() => void handleImport()} disabled={!pasted.trim()}>
                  Import &amp; apply
                </Button>
              </div>
            </div>
          )}

          {tab === "colours" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1">
                  {(["light", "dark"] as TokenMode[]).map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={cn(
                        "rounded px-2.5 py-1 text-xs font-medium capitalize",
                        mode === value
                          ? "bg-bg-muted text-text"
                          : "text-text-muted hover:bg-bg-muted hover:text-text",
                      )}
                      onClick={() => setMode(value)}
                    >
                      {value}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-text-muted">
                  {counts ? `${counts[mode]} tokens` : "no tokens applied"}
                </span>
              </div>
              <div className="space-y-2">
                {THEME_TOKEN_FIELDS.map(({ token, label }) => {
                  const value = activeTokens[token] ?? "";
                  const invalid = !isCssColour(value);
                  const hex = toHex(value) ?? "#000000";
                  return (
                    <div key={token} className="flex items-center gap-2">
                      <span
                        aria-hidden
                        className={cn(
                          "h-6 w-6 shrink-0 rounded border border-border",
                          !value && "bg-[repeating-conic-gradient(#8883_0_25%,transparent_0_50%)] bg-[length:8px_8px]",
                        )}
                        style={value ? { background: value } : undefined}
                      />
                      <label className="w-36 shrink-0 text-sm text-text" htmlFor={`token-${token}`}>
                        {label}
                      </label>
                      <input
                        id={`token-${token}`}
                        value={value}
                        onChange={(event) => handleColourChange(token, event.target.value)}
                        spellCheck={false}
                        className={cn(
                          "min-w-0 flex-1 rounded-md border bg-bg-secondary px-2 py-1 font-mono text-[11px] text-text outline-none focus-visible:ring-2 focus-visible:ring-accent",
                          invalid ? "border-red-500" : "border-border",
                        )}
                      />
                      <input
                        type="color"
                        aria-label={`${label} colour`}
                        value={hex}
                        onChange={(event) => handleColourChange(token, event.target.value)}
                        className="h-7 w-8 shrink-0 cursor-pointer rounded border border-border bg-bg-secondary p-0.5"
                      />
                      <button
                        type="button"
                        aria-label={`Reset ${label}`}
                        className="shrink-0 rounded p-1 text-text-muted hover:bg-bg-muted hover:text-text"
                        onClick={() => handleColourChange(token, "")}
                      >
                        <TrashIcon className="w-3.5 h-3.5 stroke-[1.6]" />
                      </button>
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-text-muted">
                Values accept any CSS colour (oklch, hsl, rgb, hex). The colour input writes hex;
                the text field keeps whatever you paste.
              </p>
              <div className="border-t border-border pt-3">
                <div className="mb-1 text-2xs font-medium uppercase tracking-wide text-text-muted">
                  Shape &amp; elevation
                </div>
                <div className="space-y-2">
                  {[
                    { token: "--radius", label: "Radius" },
                    { token: "--shadow-sm", label: "Small shadow" },
                    { token: "--shadow-md", label: "Medium shadow" },
                    { token: "--shadow-lg", label: "Large shadow" },
                  ].map(({ token, label }) => (
                    <div key={token} className="flex items-center gap-2">
                      <label
                        className="w-36 shrink-0 text-sm text-text"
                        htmlFor={`token-${token}`}
                      >
                        {label}
                      </label>
                      <input
                        id={`token-${token}`}
                        value={activeTokens[token] ?? ""}
                        onChange={(event) =>
                          handleColourChange(token, event.target.value)
                        }
                        placeholder={
                          token === "--radius"
                            ? "0.625rem"
                            : "0 1px 2px rgb(0 0 0 / 0.05)"
                        }
                        spellCheck={false}
                        className="min-w-0 flex-1 rounded-md border border-border bg-bg-secondary px-2 py-1 font-mono text-[11px] text-text outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "presets" && (
            <div className="space-y-1">
              <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                <span className="text-sm text-text">Built-in Scratch</span>
                <Button
                  size="xs"
                  variant={themeTokens ? "outline" : "primary"}
                  onClick={() => void clearThemeTokens()}
                >
                  {themeTokens ? "Apply" : "Applied"}
                </Button>
              </div>
              {themeTokenPresets.map((preset) => (
                <div
                  key={preset.id}
                  className="flex items-center justify-between rounded-md border border-border px-3 py-2"
                >
                  {renamingId === preset.id ? (
                    <input
                      value={renameValue}
                      autoFocus
                      onChange={(event) => setRenameValue(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          void renameThemeTokenPreset(preset.id, renameValue);
                          setRenamingId(null);
                        }
                        if (event.key === "Escape") setRenamingId(null);
                      }}
                      onBlur={() => {
                        void renameThemeTokenPreset(preset.id, renameValue);
                        setRenamingId(null);
                      }}
                      className="mr-2 min-w-0 flex-1 rounded border border-border bg-bg-secondary px-2 py-1 text-sm text-text"
                    />
                  ) : (
                    <span className="min-w-0 truncate text-sm text-text">{preset.name}</span>
                  )}
                  <div className="ml-2 flex shrink-0 items-center gap-1">
                    <Button
                      size="xs"
                      variant={themeTokenPresetId === preset.id ? "primary" : "outline"}
                      onClick={() => void applyThemeTokens(presetTokens(preset), preset.id)}
                    >
                      {themeTokenPresetId === preset.id ? "Applied" : "Apply"}
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      aria-label={`Rename ${preset.name}`}
                      onClick={() => {
                        setRenamingId(preset.id);
                        setRenameValue(preset.name);
                      }}
                    >
                      Rename
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      aria-label={`Delete ${preset.name}`}
                      onClick={() => void deleteThemeTokenPreset(preset.id)}
                    >
                      <TrashIcon className="w-3.5 h-3.5 stroke-[1.6]" />
                    </Button>
                  </div>
                </div>
              ))}
              {themeTokenPresets.length === 0 && (
                <p className="py-4 text-center text-xs text-text-muted">
                  No presets yet — paste a token block first.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
          <Button size="sm" variant="outline" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-3">
        <span className="text-xs text-text-muted">
          {counts
            ? `${themeTokens?.light ? Object.keys(themeTokens.light).length : 0} light · ${
                themeTokens?.dark ? Object.keys(themeTokens.dark).length : 0
              } dark tokens`
            : "Built-in Scratch theme"}
        </span>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void clearThemeTokens()}
            disabled={!themeTokens}
          >
            Reset
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={() => void handleApply()}
            disabled={
              tab === "paste" ? !pasted.trim() : !themeTokens
            }
          >
            Apply
          </Button>
        </div>
      </div>
    </div>
  );
}

export { ThemeTokensCard };
