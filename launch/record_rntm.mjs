// Records the rntm cinematic (absolute path arg) to runtime/launch/out.
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { mkdirSync, renameSync, readdirSync } from "node:fs";
import path from "node:path";

const PAGE_FILE = process.argv[2];
const OUT_NAME = process.argv[3] || "rntm-launch";
const OUT = "/Users/admin/Downloads/btl/runtime/launch/out";
mkdirSync(OUT, { recursive: true });

const W = 1280, H = 720;

const run = async () => {
  const browser = await chromium.launch({ args: ["--force-color-profile=srgb","--hide-scrollbars","--allow-file-access-from-files","--disable-web-security"] });
  const context = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: 2,
    recordVideo: { dir: OUT, size: { width: W, height: H } },
  });
  const page = await context.newPage();
  console.log("recording rntm cinematic…");
  await page.goto(pathToFileURL(PAGE_FILE).href);
  await page.waitForFunction(() => window.__RNTM_DONE === true, null, { timeout: 90_000 })
    .catch(() => console.log("(timeout — capturing what played)"));
  await page.waitForTimeout(600);
  await context.close();
  await browser.close();
  const webm = readdirSync(OUT).filter(f => f.endsWith(".webm")).map(f => path.join(OUT, f))
    .sort((a, b) => a.localeCompare(b)).pop();
  if (webm) {
    const dest = path.join(OUT, OUT_NAME + ".webm");
    renameSync(webm, dest);
    console.log("video:", dest);
  }
};

run().catch(e => { console.error(e); process.exit(1); });
