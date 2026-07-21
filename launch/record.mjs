// Records the cinematic launch page to a video file — no live model, just the real
// trace replayed at keynote pace. Playwright drives a headless Chromium, captures the
// whole sequence, and flushes a .webm when the page signals __ESP_DONE.
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { mkdirSync, renameSync, readdirSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PAGE_FILE = process.argv[2] || "launch/cinematic.html";
const OUT_NAME = process.argv[3] || "esp-launch";
const PAGE = pathToFileURL(path.join(ROOT, PAGE_FILE)).href;
const OUT = path.join(ROOT, "launch/out");
mkdirSync(OUT, { recursive: true });

const W = 1280, H = 720;

const run = async () => {
  const browser = await chromium.launch({ args: ["--force-color-profile=srgb","--hide-scrollbars","--allow-file-access-from-files","--disable-web-security"] });
  const context = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: 2,                         // crisp 2x capture
    recordVideo: { dir: OUT, size: { width: W, height: H } },
  });
  const page = await context.newPage();
  console.log("recording cinematic…");
  await page.goto(PAGE);

  // wait until the sequence finishes (or 90s safety cap)
  await page.waitForFunction(() => window.__ESP_DONE === true, null, { timeout: 90_000 })
    .catch(() => console.log("(timeout — capturing what played)"));
  await page.waitForTimeout(600);

  await context.close();   // flushes the webm
  await browser.close();

  // give the produced file a friendly name
  const webm = readdirSync(OUT).filter(f => f.endsWith(".webm")).map(f => path.join(OUT, f))
    .sort((a, b) => a.localeCompare(b)).pop();
  if (webm) {
    const dest = path.join(OUT, OUT_NAME + ".webm");
    renameSync(webm, dest);
    console.log("video:", dest);
  } else {
    console.log("no webm produced");
  }
};

run().catch(e => { console.error(e); process.exit(1); });
