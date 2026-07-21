// PROOF OF CONCEPT (perception only, no model in the loop).
// drives the upload page through a scripted flow and prints exactly the skeleton +
// echo stream a blind model would receive. records a video as the demo artifact.
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { mkdirSync } from "node:fs";
import path from "node:path";

import { Skeleton, renderEvents } from "./perception.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const PAGE = pathToFileURL(path.join(ROOT, "experiments/tasks/t1/upload.html")).href;
const OUT = path.join(ROOT, "experiments/results/perception");
mkdirSync(OUT, { recursive: true });

const DPR = 1;

function banner(t) { console.log("\n" + "=".repeat(64) + "\n" + t + "\n" + "=".repeat(64)); }

// click at a node's center via raw coordinates — the model only ever names nodes.
async function clickNode(page, skel, id) {
  const n = skel.nodes.find((x) => x.id === id);
  if (!n) { console.log(`  ! node ${id} not found`); return; }
  const c = skel.boxCenter(n);
  await page.mouse.click(c.x / DPR, c.y / DPR);
}

// prefer an actionable node — otherwise "Upload your document" (the title) wins
// over the "Upload" button just because it also contains the word.
function pickClickable(skel, re) {
  return skel.nodes.find((n) => n.afford !== "inert" && re.test(n.label || ""))
    || skel.nodes.find((n) => re.test(n.label || ""));
}

const run = async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 560, height: 520 },
    deviceScaleFactor: 1,
    recordVideo: { dir: OUT, size: { width: 560, height: 520 } },
  });
  const page = await context.newPage();
  await page.goto(PAGE);
  await page.waitForTimeout(400);

  const skel = new Skeleton();
  let shot = await skel.build(page, DPR);
  banner("PASS 1-2  SKELETON + POPULATE (built from pixels, no DOM tree, no vision model)");
  console.log(skel.render({ boxes: true }));

  // step 1: choose the file. sensed consequence: filename text + Upload becomes live.
  const choose = pickClickable(skel, /choose/i);
  banner("ACTION  >> click(node " + (choose?.id ?? "?") + ")   # the 'Choose file' node");
  if (choose) await clickNode(page, skel, choose.id);
  await page.waitForTimeout(500);
  let r = await skel.echo(page, DPR, shot); shot = r.shot;
  console.log("ECHO:"); console.log(renderEvents(r.events));

  // step 2: upload. sensed consequence: a progress bar appears and advances.
  const upload = pickClickable(skel, /^upload$/i);
  banner("ACTION  >> click(node " + (upload?.id ?? "?") + ")   # the 'Upload' node");
  if (upload) await clickNode(page, skel, upload.id);

  // Pass 3: feel the upload happen. afford flips stream live; the settled banner
  // is read once the screen goes quiet.
  const live = await skel.waitUntilQuiet(page, DPR);
  console.log("ECHO (live, during upload):");
  console.log(renderEvents(live.afford.concat([{ kind: "quiet", node: null, detail: live.quietMs + "ms" }])));
  const settled = await skel.resettle(page, DPR);
  console.log("ECHO (after quiet, re-perceived):");
  console.log(renderEvents(settled));

  banner("FINAL SKELETON (same persistent nodes, labels updated by echo)");
  console.log(skel.render({ boxes: true }));

  await context.close();
  await browser.close();
  console.log("\nvideo + frames written to experiments/results/perception/");
};

run().catch((e) => { console.error(e); process.exit(1); });
