// END-TO-END PROOF OF CONCEPT: a blind local model drives the upload task through
// ESP alone. perception is pixels only; the model sees text only; success is
// checked from the real page, not the model's say-so.
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { Skeleton, renderEvents } from "./perception.mjs";
import { decide } from "./agent.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const PAGE = pathToFileURL(path.join(ROOT, "experiments/tasks/t1/upload.html")).href;
const OUT = path.join(ROOT, "experiments/results/agent");
mkdirSync(OUT, { recursive: true });

const MODEL = process.env.ESP_MODEL || "qwen3:4b";
const GOAL = "Upload the document and confirm it succeeded.";
const DPR = 1;
const MAX_STEPS = 8;

function line(t) { console.log(t); }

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
  await skel.build(page, DPR);

  const transcript = [];
  const history = [];
  let eventText = "";
  let success = false;

  line(`\nMODEL: ${MODEL}   (text-only, no screenshot ever sent)\nGOAL:  ${GOAL}\n`);

  for (let step = 1; step <= MAX_STEPS; step++) {
    const skeletonText = skel.render();
    line("─".repeat(60));
    line(`STEP ${step} — what the blind model sees:`);
    line(skeletonText);
    if (eventText) { line("events:"); line(eventText); }

    let action, raw;
    try {
      ({ action, raw } = await decide({ model: MODEL, goal: GOAL, skeletonText, eventText, history }));
    } catch (e) {
      line(`\n! model call failed: ${e.message}`);
      break;
    }
    transcript.push({ step, skeletonText, eventText, raw, action });
    line(`\n>> model: ${JSON.stringify(action)}`);

    if (!action) { line("! could not parse an action, stopping."); break; }

    if (action.action === "done") {
      history.push("done");
      // verify against the real page, not the model's claim.
      success = await page.evaluate(() =>
        document.getElementById("banner").style.display !== "none" &&
        /complete/i.test(document.getElementById("banner").textContent));
      line(`\nVERIFY (from real page state): upload ${success ? "CONFIRMED ✓" : "NOT complete ✗"}`);
      break;
    }

    if (action.action === "wait") {
      history.push("wait");
      await skel.waitUntilQuiet(page, DPR);
      eventText = renderEvents(await skel.resettle(page, DPR));
      continue;
    }

    if (action.action === "click" && action.node != null) {
      const n = skel.nodes.find((x) => x.id === action.node);
      history.push(`click ${action.node}`);
      if (!n) { eventText = `  ! node ${action.node} does not exist`; continue; }
      const c = skel.boxCenter(n);
      await page.mouse.click(c.x / DPR, c.y / DPR);
      await skel.waitUntilQuiet(page, DPR);
      eventText = renderEvents(await skel.resettle(page, DPR));
      continue;
    }

    line("! unrecognized action, stopping."); break;
  }

  writeFileSync(path.join(OUT, "transcript.json"), JSON.stringify({ model: MODEL, goal: GOAL, success, transcript }, null, 2));
  line("\n" + "=".repeat(60));
  line(`RESULT: task ${success ? "SUCCEEDED" : "did not complete"} — blind model, pixels-only perception`);
  line("transcript + video written to experiments/results/agent/");

  await context.close();
  await browser.close();
  process.exit(success ? 0 : 1);
};

run().catch((e) => { console.error(e); process.exit(2); });
