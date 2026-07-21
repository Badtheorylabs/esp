import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

import { ProbeSuite } from "../src/esp/probe.mjs";

test("active probing discovers clickable, editable, disabled, and scrollable affordances", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 500, height: 300 } });
  await page.setContent(`
    <style>
      body { margin: 0; }
      button, input, #scroll { position: absolute; left: 20px; width: 160px; height: 40px; }
      button { top: 20px; } input { top: 80px; } #disabled { top: 140px; }
      #scroll { top: 200px; overflow-y: scroll; height: 50px; }
    </style>
    <button title="Save document">Save</button>
    <input value="draft">
    <button id="disabled" disabled>Delete</button>
    <div id="scroll"><div style="height:200px">long content</div></div>
  `);
  const probes = new ProbeSuite({ sampleGrid: 3 });

  const clickable = await probes.probeBox(page, { x0: 20, y0: 20, x1: 180, y1: 60 });
  const editable = await probes.probeBox(page, { x0: 20, y0: 80, x1: 180, y1: 120 });
  const disabled = await probes.probeBox(page, { x0: 20, y0: 140, x1: 180, y1: 180 });
  const scrollable = await probes.probeBox(page, { x0: 20, y0: 200, x1: 180, y1: 250 });

  assert.deepEqual(
    [clickable.affordance, editable.affordance, disabled.affordance, scrollable.affordance],
    ["clickable", "editable", "disabled", "scrollable"],
  );
  assert.equal(clickable.labelHint, "Save document");
  assert.equal(clickable.role, "button");
  assert.ok(clickable.confidence > 0.8);
  const focused = await probes.focusNext(page);
  assert.equal(focused.role, "button");
  assert.ok(focused.box.x1 > focused.box.x0);
});

test("active probing converts screenshot coordinates at high device pixel ratios", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 300, height: 200 }, deviceScaleFactor: 2 });
  await page.setContent('<button style="position:absolute;left:20px;top:20px;width:160px;height:40px">Save</button>');

  const probes = new ProbeSuite();
  const reading = await probes.probeBox(page, { x0: 40, y0: 40, x1: 360, y1: 120 });
  assert.equal(reading.affordance, "clickable");
  assert.equal(reading.role, "button");

  const normalPage = await browser.newPage({ viewport: { width: 300, height: 200 }, deviceScaleFactor: 1 });
  await normalPage.setContent('<button style="position:absolute;left:20px;top:20px;width:160px;height:40px">Normal DPR</button>');
  const normalReading = await probes.probeBox(normalPage, { x0: 20, y0: 20, x1: 180, y1: 60 });
  assert.equal(normalReading.affordance, "clickable", "DPR must refresh when the probe suite is used with another page");
});

test("probing distinguishes textual inputs from clickable controls and finds the root scroller", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 400, height: 250 } });
  await page.setContent(`
    <style>body { margin: 0; height: 1200px } .control { position:absolute; left:20px; width:140px; height:30px }</style>
    <input class="control" style="top:20px" type="checkbox">
    <input class="control" style="top:60px" type="button" value="Run">
    <select class="control" style="top:100px"><option>One</option><option>Two</option></select>
  `);
  const probes = new ProbeSuite({ sampleGrid: 1 });

  const checkbox = await probes.probeBox(page, { x0: 20, y0: 20, x1: 160, y1: 50 });
  const button = await probes.probeBox(page, { x0: 20, y0: 60, x1: 160, y1: 90 });
  const select = await probes.probeBox(page, { x0: 20, y0: 100, x1: 160, y1: 130 });
  const root = await probes.probeBox(page, { x0: 250, y0: 150, x1: 350, y1: 220 });

  assert.deepEqual(
    [checkbox.affordance, button.affordance, select.affordance, root.affordance],
    ["clickable", "clickable", "clickable", "scrollable"],
  );
  assert.equal(select.role, "combobox");
});
