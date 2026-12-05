const { launchChromium } = require("./lib/browser.cjs");
const BASE = process.env.SMOKE_URL || "http://127.0.0.1:8839";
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

(async () => {
  const notes = await api("list_notes");
  for (const note of notes) await api("delete_note", { id: note.id });
  for (const title of ["Designing a calmer inbox", "Weekly review", "Trip planning"]) {
    const note = await api("create_note", { targetFolder: null });
    await api("save_note", {
      id: note.id,
      content: `# ${title}\n\nA few thoughts.\n\n- one\n- two\n`,
    });
  }

  const browser = await launchChromium();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.waitForTimeout(2000);

  check(
    (await page.locator('[aria-label="Notes calendar"]').count()) === 0,
    "calendar should not be side-by-side with the mascot page",
  );
  await page.getByRole("button", { name: "Calendar" }).click();
  await page.waitForTimeout(700);
  check(
    (await page.getByText("Notes by the day you last edited them").count()) === 1,
    "calendar page header did not open",
  );
  check(
    (await page.getByText("Your writing calendar").count()) === 1,
    "calendar page missing from the dedicated view",
  );
  const calendar = page.locator('[aria-label="Notes calendar"]');
  const items = calendar.locator("button[title]");
  check((await items.count()) >= 3, "notes not rendered on the calendar");
  check(
    (await calendar.getByText("3 notes written this month").count()) === 1,
    "monthly note count is wrong",
  );

  await items.first().click();
  await page.waitForTimeout(600);
  const dialog = page.locator('[role="dialog"]');
  check((await dialog.count()) === 1, "note preview popover did not open");
  check(
    (await page
      .locator('div[class*="fixed"][class*="backdrop-blur-sm"]')
      .count()) === 1,
    "preview is missing the blurred backdrop",
  );
  const box = await dialog.boundingBox();
  const centered =
    !!box &&
    Math.abs(box.x + box.width / 2 - 1440 / 2) < 40 &&
    Math.abs(box.y + box.height / 2 - 1000 / 2) < 40;
  check(!centered, "preview is still rendered as a centered dialog");
  check(
    (await dialog.getByText("A few thoughts.").count()) >= 1,
    "preview did not load note content",
  );
  check(
    (await dialog.locator(".overflow-y-auto").count()) === 1,
    "preview body is not scrollable",
  );

  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  check((await dialog.count()) === 0, "Escape did not close the preview");

  await items.first().click();
  await page.waitForTimeout(500);
  await dialog.getByRole("button", { name: /Open note/ }).click();
  await page.waitForTimeout(1200);
  check(
    (await page.locator(".ProseMirror").count()) === 1,
    "Open note did not open the editor",
  );
  check(
    (await page.getByText("Your writing calendar").count()) === 0,
    "calendar page did not close after opening a note",
  );

  await browser.close();
  const messages = [...fails, ...errors];
  if (messages.length) {
    console.error("CALENDAR TEST FAILED:\n- " + messages.join("\n- "));
    process.exit(1);
  }
  console.log("CALENDAR TEST OK");
})().catch((error) => {
  console.error("CRASH", error);
  process.exit(1);
});
