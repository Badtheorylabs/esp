import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

import { createEspSession } from "../src/esp/index.mjs";

function nodeByLabel(session, pattern, affordance) {
  return session.perception.skeleton.snapshot().find((node) => pattern.test(node.label)
    && (!affordance || node.affordance === affordance));
}

test("ESP types into forms and discovers a delayed modal", { timeout: 30_000 }, async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 640, height: 520 } });
  await page.goto(pathToFileURL(path.resolve("experiments/tasks/t1/workflow.html")).href);
  const session = createEspSession({ page, quietOptions: { tickMs: 100, quietMs: 500, maxMs: 4_000 } });

  await session.start();
  const name = nodeByLabel(session, /name/i, "editable");
  assert.ok(name, "editable Name field should be perceived");
  await session.act({ type: "type", nodeId: name.id, text: "Ada Lovelace" });

  const next = nodeByLabel(session, /^next$/i, "clickable");
  assert.ok(next, "Next should become clickable after typing");
  const modalEvents = await session.act({ type: "click", nodeId: next.id });
  assert.ok(modalEvents.events.some((event) => event.type === "appeared"));

  const confirm = nodeByLabel(session, /confirm/i, "clickable");
  assert.ok(confirm, "modal confirmation should be perceived");
  await session.act({ type: "click", nodeId: confirm.id });
  assert.equal(await page.locator("#success").isVisible(), true);
});
