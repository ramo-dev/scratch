const { launchChromium } = require("./lib/browser.cjs");
const BASE = process.env.SMOKE_URL || "http://127.0.0.1:8838";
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

async function folderRowsVisible(page) {
  return page.evaluate(() => {
    const labels = Array.from(
      document.querySelectorAll('[data-folder-tree] div[role="button"]'),
    ).map((row) => row.innerText.trim());
    return {
      alpha: labels.includes("alpha"),
      beta: labels.includes("beta"),
      zeta: labels.includes("zeta"),
    };
  });
}

(async () => {
  const settings = await api("get_settings");
  await api("update_settings", {
    newSettings: { ...settings, foldersEnabled: true },
  });
  for (const note of await api("list_notes"))
    await api("delete_note", { id: note.id }).catch(() => {});
  for (const folder of (await api("list_folders")).sort(
    (a, b) => b.length - a.length,
  ))
    await api("delete_folder", { path: folder }).catch(() => {});
  for (const path of ["alpha", "alpha/beta", "zeta"])
    await api("create_folder", { path });
  const root = await api("create_note", { targetFolder: null });
  await api("save_note", { id: root.id, content: "# Root note\n\nroot" });

  const browser = await launchChromium();
  const errors = [];

  async function load(storage) {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.evaluate((entries) => {
      localStorage.clear();
      for (const [key, value] of Object.entries(entries))
        localStorage.setItem(key, value);
    }, storage);
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(1600);
    return { context, page };
  }

  // 1. First mount defaults to collapsed folders.
  let { context, page } = await load({});
  let visible = await folderRowsVisible(page);
  check(visible.alpha && visible.zeta, "top-level folders missing on mount");
  check(!visible.beta, "nested folder auto-expanded on first mount");

  // 2. Expanding a folder persists across reloads.
  await page
    .locator('[data-folder-tree] div[role="button"]', { hasText: "alpha" })
    .first()
    .click();
  await page.waitForTimeout(500);
  visible = await folderRowsVisible(page);
  check(visible.beta, "nested folder did not expand on click");
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1600);
  visible = await folderRowsVisible(page);
  check(visible.beta, "expanded folder collapsed after reload");
  await context.close();

  // 3. Legacy empty value (written by the old build) is migrated to collapsed.
  ({ context, page } = await load({ "scratch:collapsedFolders": "[]" }));
  visible = await folderRowsVisible(page);
  check(!visible.beta, "legacy empty collapse state was not migrated");
  await context.close();

  // 4. An explicit v2 empty set means the user expanded everything; respect it.
  ({ context, page } = await load({
    "scratch:collapsedFolders:v2": "[]",
  }));
  visible = await folderRowsVisible(page);
  check(visible.beta, "explicitly expanded folders were collapsed again");
  await context.close();

  await browser.close();
  for (const note of await api("list_notes"))
    await api("delete_note", { id: note.id }).catch(() => {});
  for (const folder of (await api("list_folders")).sort(
    (a, b) => b.length - a.length,
  ))
    await api("delete_folder", { path: folder }).catch(() => {});

  const messages = [...fails, ...errors];
  if (messages.length) {
    console.error("FOLDER TEST FAILED:\n- " + messages.join("\n- "));
    process.exit(1);
  }
  console.log("FOLDER TEST OK");
})().catch((error) => {
  console.error("CRASH", error);
  process.exit(1);
});
