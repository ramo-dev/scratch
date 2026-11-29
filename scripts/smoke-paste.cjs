const { launchChromium } = require("./lib/browser.cjs");
const BASE = process.env.SMOKE_URL || "http://127.0.0.1:8837";
const api = async (cmd, args = {}) => {
  const res = await fetch(BASE + "/api/invoke", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cmd, args }),
  });
  const body = await res.json();
  if (!body.ok) throw new Error(body.error);
  return body.data;
};
const fails = [];
const check = (condition, message) => {
  if (!condition) fails.push(message);
};
const markdown = [
  "# Paste fixture",
  "",
  "## Table and tasks",
  "",
  "| A | B |",
  "| --- | --- |",
  "| one | two |",
  "",
  "```",
  "code line 1",
  "code line 2",
  "```",
  "",
  "- [ ] first task",
  "- [ ] second task",
].join("\n");
// Simulate HTML-to-text/AI-rendered clipboard, which separates every visual line
// with an empty line.
const doubleSpaced = markdown.split("\n").join("\n\n");

(async () => {
  const note = await api("create_note", { targetFolder: null });
  await api("save_note", { id: note.id, content: "# Host\n\n" });
  const browser = await launchChromium();
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await page.getByText("Host", { exact: false }).first().click();
  await page.waitForSelector(".ProseMirror");
  await page.waitForTimeout(600);
  await page.locator(".ProseMirror").click();
  await page.keyboard.press("Control+End");
  await page.evaluate((text) => {
    const transfer = new DataTransfer();
    transfer.setData("text/plain", text);
    document.querySelector(".ProseMirror").dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: transfer,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, doubleSpaced);
  await page.waitForTimeout(1800);

  const dom = await page.evaluate(() => {
    const editor = document.querySelector(".ProseMirror");
    return {
      h2: editor?.querySelectorAll("h2").length ?? 0,
      table: editor?.querySelectorAll("table").length ?? 0,
      tasks: editor?.querySelectorAll("[data-checked]").length ?? 0,
      code: editor?.querySelectorAll("pre").length ?? 0,
    };
  });
  check(dom.h2 === 1, "h2 missing after double-spaced paste");
  check(dom.table === 1, "table missing after double-spaced paste");
  check(dom.tasks === 2, "task checkboxes missing after double-spaced paste");
  check(dom.code === 1, "code block missing after double-spaced paste");

  const saved = (await api("read_note", { id: note.id })).content;
  check(/^## Table and tasks$/m.test(saved), "heading not saved as markdown");
  check(/\| A\s*\| B\s*\|/.test(saved), "table not saved as markdown");
  check(/^- \[ \] first task$/m.test(saved), "task list not saved");
  check(!/\\\[ \\\]/.test(saved), "task checkbox markdown was escaped");
  check(/```\ncode line 1\ncode line 2\n```/.test(saved), "code fence not saved");

  await browser.close();
  await api("delete_note", { id: note.id }).catch(() => {});
  const messages = [...fails, ...errors];
  if (messages.length) {
    console.error("PASTE TEST FAILED:\n- " + messages.join("\n- "));
    process.exit(1);
  }
  console.log("PASTE TEST OK");
})().catch((error) => {
  console.error("CRASH", error);
  process.exit(1);
});
