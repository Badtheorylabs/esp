import test from "node:test";
import assert from "node:assert/strict";

import { SalienceFilter } from "../src/esp/events.mjs";
import { ScreenPerception } from "../src/esp/perception.mjs";

function fakePage(frames) {
  let index = 0;
  return {
    screenshot: async () => frames[Math.min(index++, frames.length - 1)],
    waitForTimeout: async () => {},
  };
}

test("screen perception builds once and emits stable node deltas", async () => {
  const labels = new Map([["first", "Upload"], ["second", "Uploading"]]);
  const frameDecoder = (shot) => ({ width: 100, height: 60, gray: new Uint8Array(6000), key: shot });
  const box = { x0: 10, y0: 10, x1: 90, y1: 50 };
  const perception = new ScreenPerception({
    frameDecoder,
    regionBuilder: () => ({
      box: { x0: 0, y0: 0, x1: 100, y1: 60 },
      children: [{ box: { x0: 0, y0: 0, x1: 100, y1: 60 }, children: [] }],
    }),
    boxExtractor: () => [box],
    ocr: { recognize: (shot) => ({ text: labels.get(shot), confidence: 0.95 }) },
    probes: { probeBox: async () => ({ affordance: "clickable", role: "button", confidence: 1 }) },
  });
  const page = fakePage(["first", "second"]);

  const initial = await perception.initialize(page, { timestamp: 100 });
  const id = initial.nodes[0].id;
  const update = await perception.observe(page, { timestamp: 200 });

  assert.equal(initial.events[0].type, "appeared");
  assert.deepEqual(initial.nodes[0].regionPath, [0]);
  assert.equal(update.nodes[0].id, id);
  assert.deepEqual(update.events, [{
    type: "changed",
    nodeId: id,
    timestamp: 200,
    changes: { label: { from: "Upload", to: "Uploading" } },
  }]);
  assert.deepEqual(perception.metrics(), {
    screenshots: 2,
    fullScans: 2,
    ocrCalls: 2,
    probeCalls: 2,
  });
});

test("quiet waiting samples cheap frame diffs and re-perceives only after settling", async () => {
  const frames = {
    initial: { width: 2, height: 1, gray: Uint8Array.from([0, 0]) },
    moving: { width: 2, height: 1, gray: Uint8Array.from([255, 0]) },
    settled: { width: 2, height: 1, gray: Uint8Array.from([255, 0]) },
  };
  const perception = new ScreenPerception({
    frameDecoder: (key) => frames[key],
    regionBuilder: () => ({ box: { x0: 0, y0: 0, x1: 2, y1: 1 }, children: [] }),
    boxExtractor: () => [{ x0: 0, y0: 0, x1: 2, y1: 1 }],
    ocr: { recognize: (shot) => ({ text: shot, confidence: 1 }) },
    probes: { probeBox: async () => ({ affordance: "inert", role: null, confidence: 1 }) },
  });
  const page = fakePage(["initial", "moving", "settled", "settled"]);
  await perception.initialize(page, { timestamp: 0 });

  const result = await perception.waitForQuiet(page, {
    tickMs: 100,
    quietMs: 200,
    maxMs: 1000,
    timestamp: 1000,
    changeOptions: { scale: 1, threshold: 1, gap: 0, minArea: 1 },
  });

  assert.equal(result.timedOut, false);
  assert.equal(result.elapsedMs, 300);
  assert.equal(result.events.at(-1).type, "quiet");
  assert.equal(perception.metrics().fullScans, 2);
  assert.equal(perception.metrics().screenshots, 4);
});

test("probe label hints override noisy OCR for titled controls", async () => {
  const perception = new ScreenPerception({
    frameDecoder: () => ({ width: 10, height: 10, gray: new Uint8Array(100) }),
    regionBuilder: () => ({ box: { x0: 0, y0: 0, x1: 10, y1: 10 }, children: [] }),
    boxExtractor: () => [{ x0: 0, y0: 0, x1: 10, y1: 10 }],
    ocr: { recognize: () => ({ text: "pe", confidence: 0.91 }) },
    probes: { probeBox: async () => ({ affordance: "clickable", role: "button", labelHint: "Next", confidence: 1 }) },
  });

  const result = await perception.initialize(fakePage(["frame"]));
  assert.equal(result.nodes[0].label, "Next");
});

test("quiet waiting reports timeout instead of claiming a moving screen is quiet", async () => {
  const frames = {
    a: { width: 1, height: 1, gray: Uint8Array.from([0]) },
    b: { width: 1, height: 1, gray: Uint8Array.from([255]) },
  };
  const perception = new ScreenPerception({
    frameDecoder: (key) => frames[key],
    regionBuilder: () => ({ box: { x0: 0, y0: 0, x1: 1, y1: 1 }, children: [] }),
    boxExtractor: () => [{ x0: 0, y0: 0, x1: 1, y1: 1 }],
    ocr: { recognize: () => ({ text: "moving", confidence: 1 }) },
    probes: { probeBox: async () => ({ affordance: "inert", confidence: 1 }) },
  });
  const page = fakePage(["a", "b", "a", "b"]);
  await perception.initialize(page);

  const result = await perception.waitForQuiet(page, {
    tickMs: 100,
    quietMs: 200,
    maxMs: 300,
    changeOptions: { scale: 1, threshold: 1, gap: 0, minArea: 1 },
  });

  assert.equal(result.timedOut, true);
  assert.equal(result.events.at(-1).type, "timeout");
  const filtered = new SalienceFilter({ changeLimit: 3, windowMs: 1000 }).process(result.events);
  assert.ok(filtered.some((event) => event.type === "animated"), "continuous dirty rectangles should classify as animation");
});
