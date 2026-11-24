const fs = require("node:fs");
const path = require("node:path");
const { launchChromium } = require("./lib/browser.cjs");

const HEAD = { x: 140, y: 120, w: 560, h: 560 };
const FULL = { x: 0, y: 0, w: 1024, h: 1024 };

function buildIco(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  const entries = [];
  let offset = 6 + pngs.length * 16;
  for (const { size, data } of pngs) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += data.length;
  }
  return Buffer.concat([header, ...entries, ...pngs.map((png) => png.data)]);
}

(async () => {
  const browser = await launchChromium({
    args: ["--no-sandbox"],
  });
  const page = await browser.newPage();
  const src = fs.readFileSync("app-icon.png").toString("base64");
  await page.setContent(`<img id="src" src="data:image/png;base64,${src}">`);
  await page.waitForFunction(() => document.getElementById("src")?.complete);

  const render = (crop, size) =>
    page.evaluate(({ crop, size }) => {
      const img = document.getElementById("src");
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, size, size);
      return canvas.toDataURL("image/png");
    }, { crop, size });

  const write = (file, dataUrl) =>
    fs.writeFileSync(path.join("public", file), Buffer.from(dataUrl.split(",")[1], "base64"));

  // Head crop for browser tabs, bookmarks and the iOS home screen.
  const sizes = [16, 32, 48];
  const pngs = [];
  for (const size of sizes) {
    const dataUrl = await render(HEAD, size);
    pngs.push({ size, data: Buffer.from(dataUrl.split(",")[1], "base64") });
    write(`favicon-${size}x${size}.png`, dataUrl);
  }
  fs.writeFileSync("public/favicon.ico", buildIco(pngs));
  write("apple-touch-icon.png", await render(HEAD, 180));

  // Larger, full-artwork icons for PWA install prompts.
  write("icon-192.png", await render(FULL, 192));
  write("icon-512.png", await render(FULL, 512));

  fs.writeFileSync(
    "public/site.webmanifest",
    JSON.stringify(
      {
        name: "Scratch",
        short_name: "Scratch",
        description: "Offline-first markdown notes",
        start_url: "/",
        display: "standalone",
        background_color: "#ffffff",
        theme_color: "#ffffff",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      },
      null,
      2,
    ) + "\n",
  );

  await browser.close();
  console.log("favicons written:", fs.readdirSync("public").filter((f) => /favicon|icon-|apple|manifest/.test(f)));
})();
