import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

import { createEspSession } from "../src/esp/index.mjs";

test("the reusable ESP session completes the deterministic upload task through sensed nodes", { timeout: 30_000 }, async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 560, height: 520 }, deviceScaleFactor: 1 });
  const task = pathToFileURL(path.resolve("experiments/tasks/t1/upload.html")).href;
  await page.goto(task);

  const session = createEspSession({ page, quietOptions: { tickMs: 100, quietMs: 700, maxMs: 6_000 } });
  const initial = await session.start();
  const choose = initial.nodes.find((node) => /choose file/i.test(node.label));
  assert.ok(choose, "Choose file should be mechanically perceived");
  assert.equal(choose.affordance, "clickable");

  await session.act({ type: "click", nodeId: choose.id });
  const upload = session.perception.skeleton.snapshot().find((node) => /^upload$/i.test(node.label));
  assert.ok(upload, "Upload should remain a stable perceived node");
  assert.equal(upload.affordance, "clickable");

  const result = await session.act({ type: "click", nodeId: upload.id });
  assert.ok(result.events.some((event) => event.type === "appeared"
    && /upload complete/i.test(event.node?.label ?? event.changes?.label?.to ?? "")));
  assert.equal(await page.locator("#banner").isVisible(), true);
});
