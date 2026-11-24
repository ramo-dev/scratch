#!/usr/bin/env node
/**
 * Headless browser smoke test for the Scratch web build.
 *
 * Requires the server to be running (default http://127.0.0.1:8788).
 * Uses the sandbox's cached Playwright + headless Chromium install.
 *
 *   node scripts/smoke-web.cjs
 *
 * Exits non-zero if the app fails to boot, throws a page error, or the API
 * round-trip fails.
 */

const path = require("node:path");
const fs = require("node:fs");
const { launchChromium } = require("./lib/browser.cjs");

const BASE = process.env.SMOKE_URL || "http://127.0.0.1:8788";
const SHOT = process.env.SMOKE_SHOT || path.join(__dirname, "..", "smoke.png");

async function api(cmd, args = {}, token) {
  const response = await fetch(`${BASE}/api/invoke`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ cmd, args }),
  });
  const body = await response.json();
  if (!body.ok) throw new Error(`${cmd}: ${body.error}`);
  return body.data;
}

(async () => {
  const browser = await launchChromium();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    // allow self-signed certificates for local/internal deployments
    ignoreHTTPSErrors: true,
  });

  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));

  const results = {};

  // 1. Static app boots.
  const response = await page.goto(BASE, {
    waitUntil: "networkidle",
    timeout: 45000,
  });
  results.httpStatus = response.status();
  await page.waitForTimeout(1500);
  results.title = await page.title();
  results.hasBooted = await page.evaluate(
    () =>
      !!document.querySelector('button, [role="button"], textarea, [contenteditable="true"], main'),
  );

  // 2. API round-trip through the real server + DB.
  results.workspace = await api("get_notes_folder");
  const note = await api("create_note", { targetFolder: null });
  const saved = await api("save_note", {
    id: note.id,
    content: "# Smoke Test Note\n\nCreated by scripts/smoke-web.cjs",
  });
  results.savedTitle = saved.title;
  results.searchHits = (await api("search_notes", { query: "smoke" })).length;
  results.listedNote = (await api("list_notes", {})).some(
    (item) => item.id === note.id,
  );

  // 3. Reload: the app should render the note list containing the new note.
  await page.reload({ waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(2000);
  const bodyText = await page.evaluate(() => document.body.innerText);
  results.uiShowsNote = bodyText.includes("Smoke Test Note");
  results.uiShowsInput = await page.evaluate(
    () => !!document.querySelector('[contenteditable="true"]'),
  );

  await page.screenshot({ path: SHOT, fullPage: false });

  // Cleanup so repeated runs stay stable.
  await api("delete_note", { id: note.id }).catch(() => {});

  await browser.close();

  const failures = [];
  if (results.httpStatus !== 200) failures.push(`HTTP ${results.httpStatus}`);
  if (!results.hasBooted) failures.push("app did not render");
  if (results.workspace !== "Scratch")
    failures.push(`unexpected workspace: ${results.workspace}`);
  if (results.savedTitle !== "Smoke Test Note")
    failures.push(`save title mismatch: ${results.savedTitle}`);
  if (results.searchHits < 1) failures.push("FTS search returned no hits");
  if (!results.listedNote) failures.push("note missing from list_notes");
  if (!results.uiShowsNote) failures.push("note not rendered in UI after reload");

  const pageErrors = errors.filter(
    (text) => !/favicon|manifest|Download the React DevTools/i.test(text),
  );
  if (pageErrors.length) failures.push(`console errors: ${pageErrors.join(" | ")}`);

  console.log(JSON.stringify({ ...results, pageErrors, screenshot: SHOT }, null, 2));

  if (failures.length) {
    console.error(`\nSMOKE FAILED:\n- ${failures.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nSMOKE OK");
})().catch((error) => {
  console.error("SMOKE CRASHED:", error);
  process.exit(1);
});
