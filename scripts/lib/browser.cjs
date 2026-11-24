/**
 * Shared Playwright/Chromium resolution for the headless smoke-test scripts.
 *
 * Browsers are not vendored: set SMOKE_CHROMIUM to an explicit executable, or
 * install Playwright browsers (`npx playwright install chromium-headless-shell`)
 * so they live in the default cache. playwright-core is a dev dependency.
 */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function requirePlaywrightCore() {
  try {
    return require("playwright-core");
  } catch {
    throw new Error(
      "playwright-core is required for browser tests (npm install), or set PLAYWRIGHT_CORE to an absolute module path.",
    );
  }
}

function resolveChromium() {
  if (process.env.SMOKE_CHROMIUM) return process.env.SMOKE_CHROMIUM;

  const roots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    path.join(os.homedir(), ".cache", "ms-playwright"),
    path.join(os.homedir(), "Library", "Caches", "ms-playwright"),
    path.join(os.homedir(), "AppData", "Local", "ms-playwright"),
  ].filter(Boolean);

  for (const root of roots) {
    let entries = [];
    try {
      entries = fs.readdirSync(root);
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!/^chromium(_headless_shell)?-/.test(entry)) continue;
      const base = path.join(root, entry);
      const candidates = [
        path.join(base, "chrome-headless-shell-linux64", "chrome-headless-shell"),
        path.join(base, "chrome-headless-shell-mac-arm64", "chrome-headless-shell"),
        path.join(base, "chrome-headless-shell-mac-x64", "chrome-headless-shell"),
        path.join(base, "chrome-headless-shell-win64", "chrome-headless-shell.exe"),
        path.join(base, "chrome-linux", "chrome"),
        path.join(base, "chrome-linux64", "chrome"),
        path.join(base, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"),
        path.join(base, "chrome-win", "chrome.exe"),
      ];
      for (const candidate of candidates) {
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  return undefined; // fall back to Playwright's own resolution
}

function launchChromium(options = {}) {
  const { chromium } = requirePlaywrightCore();
  return chromium.launch({
    executablePath: resolveChromium(),
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
    ...options,
  });
}

module.exports = { launchChromium, resolveChromium };
