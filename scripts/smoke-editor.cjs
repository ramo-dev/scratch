#!/usr/bin/env node
/**
 * Headless browser round-trip test for editor formatting.
 *
 * Requires a running scratch-server with a freshly built dist/:
 *   npm run build
 *   ./.build/scratch-server --port 8793 --dist-dir ./dist --data-dir ./.build/editor-test
 *   node scripts/smoke-editor.cjs
 *
 * It types formatted content through the real toolbar / slash commands, saves,
 * reads the note's markdown from the API, reloads and checks the formatting is
 * still rendered. Exits non-zero on any failure.
 */

const path = require("node:path");

const { launchChromium } = require("./lib/browser.cjs");
const BASE = process.env.SMOKE_URL || "http://127.0.0.1:8793";
const SHOT = process.env.SMOKE_SHOT || path.join(__dirname, "..", ".build", "editor-smoke.png");

async function api(cmd, args = {}) {
  const response = await fetch(`${BASE}/api/invoke`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cmd, args }),
  });
  const body = await response.json();
  if (!body.ok) throw new Error(`${cmd}: ${body.error}`);
  return body.data;
}

async function clickTitle(page, pattern) {
  await page.getByLabel(pattern).first().click();
  await page.waitForTimeout(120);
}

(async () => {
  const browser = await launchChromium();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 950 },
    ignoreHTTPSErrors: true,
  });

  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const url = msg.location()?.url ?? "";
    // External embed assets (YouTube) can fail in a sandboxed/offline CI box;
    // only app-origin errors matter for this test.
    if (url && !url.startsWith(BASE) && /^https?:/i.test(url)) return;
    errors.push(msg.text());
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));

  await page.goto(BASE, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(800);

  // New note; the title line is selected on creation, so typing renames it.
  await page.getByRole("button", { name: /New Note/i }).first().click();
  const newNoteItem = page.getByRole("menuitem", { name: /^New Note/ });
  if (await newNoteItem.count()) await newNoteItem.first().click();
  await page.waitForSelector(".ProseMirror", { timeout: 10000 });
  await page.waitForTimeout(500);
  await page.keyboard.type("Format smoke");
  await page.keyboard.press("Enter");

  // Underline
  await clickTitle(page, /^Underline/);
  await page.keyboard.type("underlined");
  await clickTitle(page, /^Underline/);
  await page.keyboard.press("Enter");

  // Highlight (default yellow via the palette popover on the split chevron)
  await page.getByLabel("Choose highlight colour").click();
  await page.getByLabel("Yellow highlight").click();
  await page.keyboard.type("highlighted");
  // Clear the stored highlight so the next block is not highlighted.
  await page.keyboard.press("Control+Shift+H");
  await page.keyboard.press("Enter");

  // Text colour (Red, then reset)
  await page.getByLabel("Choose text colour").click();
  await page.getByLabel("Red", { exact: true }).click();
  await page.keyboard.type("red text");
  await page.keyboard.press("Enter");
  await page.getByLabel("Choose text colour").click();
  await page.getByText("Reset colour").click();
  await page.keyboard.press("Enter");

  // Superscript / subscript
  await clickTitle(page, /^Superscript/);
  await page.keyboard.type("2");
  await clickTitle(page, /^Superscript/);
  await page.keyboard.press(" ");
  await clickTitle(page, /^Subscript/);
  await page.keyboard.type("2");
  await clickTitle(page, /^Subscript/);
  await page.keyboard.press("Enter");

  // Todo item (shadcn checkbox node view)
  await clickTitle(page, /^Task List$/);
  await page.keyboard.type("buy milk");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");

  // Embed (YouTube URL is normalised to an embed URL)
  await page.getByLabel("Embed Video").click();
  await page.getByLabel("Insert embed").waitFor({ timeout: 5000 });
  await page
    .getByPlaceholder(/youtube/i)
    .fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(600);

  const uiIframes = await page.locator(".ProseMirror iframe").count();
  const uiCheckboxes = await page.locator('[role="checkbox"]').count();

  // Callout via slash command
  await page.keyboard.press("Enter");
  await page.keyboard.type("/note");
  await page.waitForTimeout(500);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  await page.keyboard.type("callout body");
  await page.waitForTimeout(1200);

  const uiCallouts = await page.locator('[data-callout="true"]').count();

  await page.waitForTimeout(1500); // autosave debounce

  const notes = await api("list_notes");
  if (!notes.length) throw new Error("no notes after editing");
  const noteId = notes[0].id;
  const markdown = (await api("read_note", { id: noteId })).content;
  await page.screenshot({ path: SHOT });
  await page.reload({ waitUntil: "networkidle", timeout: 45000 });
  await page.waitForTimeout(1200);
  await page.getByText("Format smoke").first().click();
  await page.waitForSelector(".ProseMirror", { timeout: 10000 });
  await page.waitForTimeout(1200);

  const rendered = await page.evaluate(() => ({
    underline: document.querySelectorAll(".ProseMirror u").length,
    highlight: document.querySelectorAll(".ProseMirror mark").length,
    color: document.querySelectorAll('.ProseMirror span[style*="color"]').length,
    sup: document.querySelectorAll(".ProseMirror sup").length,
    sub: document.querySelectorAll(".ProseMirror sub").length,
    checkboxes: document.querySelectorAll('.ProseMirror [role="checkbox"]').length,
    callouts: document.querySelectorAll('.ProseMirror [data-callout="true"]').length,
    iframes: document.querySelectorAll(".ProseMirror iframe").length,
  }));

  const markdownChecks = {
    underline: /<u>/.test(markdown),
    highlight: /==/.test(markdown),
    color: /<span style="color:/.test(markdown),
    sup: /<sup>/.test(markdown),
    sub: /<sub>/.test(markdown),
    todo: /- \[ \]/.test(markdown),
    callout: /:::callout/.test(markdown),
    iframe: /:::iframe[\s\S]*youtube/.test(markdown),
  };

  await api("delete_note", { id: noteId }).catch(() => {});
  await browser.close();

  const pageErrors = errors.filter(
    (text) => !/favicon|manifest|React DevTools/i.test(text),
  );

  const results = {
    markdownChecks,
    rendered,
    ui: { uiIframes, uiCheckboxes, uiCallouts },
    pageErrors,
    markdown,
    screenshot: SHOT,
  };
  console.log(JSON.stringify(results, null, 2));

  const failures = [
    ...Object.entries(markdownChecks)
      .filter(([, ok]) => !ok)
      .map(([name]) => `markdown missing: ${name}`),
    ...Object.entries(rendered)
      .filter(([name, count]) => count < 1 && name !== "highlight")
      .map(([name]) => `not rendered after reload: ${name}`),
  ];
  if (rendered.highlight < 1) failures.push("not rendered after reload: highlight");
  if (uiIframes < 1) failures.push("iframe node view missing before save");
  if (uiCheckboxes < 1) failures.push("shadcn checkbox missing before save");
  if (uiCallouts < 1) failures.push("callout node view missing before save");
  if (pageErrors.length) failures.push(`console errors: ${pageErrors.join(" | ")}`);

  if (failures.length) {
    console.error(`\nEDITOR SMOKE FAILED:\n- ${failures.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nEDITOR SMOKE OK");
})().catch((error) => {
  console.error("EDITOR SMOKE CRASHED:", error);
  process.exit(1);
});
