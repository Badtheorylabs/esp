import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

import { createEspSession } from "../esp/index.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const taskUrl = pathToFileURL(path.join(root, "experiments/tasks/t1/upload.html")).href;
const outputDirectory = path.join(root, "experiments/results/esp");

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 560, height: 520 }, deviceScaleFactor: 1 });
  await page.goto(taskUrl);
  const session = createEspSession({ page, quietOptions: { tickMs: 100, quietMs: 700, maxMs: 6_000 } });
  const trace = [await session.start()];
  const find = (pattern, affordance) => session.perception.skeleton.snapshot().find((node) => pattern.test(node.label)
    && (!affordance || node.affordance === affordance));

  const choose = find(/choose file/i, "clickable");
  if (!choose) throw new Error("ESP did not perceive a clickable Choose file node");
  trace.push(await session.act({ type: "click", nodeId: choose.id }));

  const upload = find(/^upload$/i, "clickable");
  if (!upload) throw new Error("ESP did not perceive a clickable Upload node");
  trace.push(await session.act({ type: "click", nodeId: upload.id }));

  const success = await page.locator("#banner").isVisible();
  const artifact = { success, trace, metrics: session.metrics() };
  await mkdir(outputDirectory, { recursive: true });
  const output = path.join(outputDirectory, `perception-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  await writeFile(output, JSON.stringify(artifact, null, 2));
  console.log(JSON.stringify(artifact, null, 2));
  console.error(`artifact: ${output}`);
  if (!success) process.exitCode = 1;
} finally {
  await browser.close();
}
