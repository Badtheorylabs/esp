import test from "node:test";
import assert from "node:assert/strict";

import { EspSession } from "../src/esp/session.mjs";

function harness({ affordance = "clickable", settleEvents = [], dpr = 1, missingFrames = 0, liveAffordance = affordance, liveTargetKey = "button:go" } = {}) {
  const calls = [];
  const node = { id: 3, box: { x0: 10, y0: 20, x1: 30, y1: 40 }, label: "Go", affordance, missingFrames, regionPath: [0], targetKey: "button:go" };
  const perception = {
    skeleton: { getNode: (id) => id === 3 ? node : null, snapshot: () => [node] },
    probes: {
      resolveDeviceScaleFactor: async () => dpr,
      probeBox: async () => ({ affordance: liveAffordance, role: "button", confidence: 1, targetKey: liveTargetKey }),
    },
    initialize: async () => ({ events: [{ type: "appeared", nodeId: 3, timestamp: 100, node }], nodes: [node], regionTree: {} }),
    waitForQuiet: async () => ({ events: settleEvents, nodes: [node], elapsedMs: 600, timedOut: false }),
    readNode: async (_page, requested) => ({ text: `fresh:${requested.id}`, confidence: 0.9 }),
    metrics: () => ({ screenshots: 2 }),
  };
  const page = {
    mouse: {
      click: async (x, y) => calls.push(["click", x, y]),
      move: async (x, y) => calls.push(["move", x, y]),
      wheel: async (x, y) => calls.push(["wheel", x, y]),
    },
    keyboard: {
      insertText: async (text) => calls.push(["type", text]),
      press: async (key) => calls.push(["press", key]),
    },
  };
  return { calls, node, page, perception };
}

test("sessions send the skeleton once and only events after actions", async () => {
  const changed = { type: "changed", nodeId: 3, timestamp: 200, changes: { label: { from: "Go", to: "Gone" } } };
  const { calls, page, perception } = harness({ settleEvents: [changed, { type: "quiet", timestamp: 700, quietMs: 600, nodeIds: [3] }] });
  const session = new EspSession({ page, perception, now: () => 100 });

  const initial = await session.start();
  const result = await session.act({ type: "click", nodeId: 3 });

  assert.equal(initial.type, "skeleton");
  assert.equal(initial.nodes[0].parentId, "region:0");
  assert.deepEqual(initial.regions.map((region) => region.id), ["region:root", "region:0"]);
  assert.equal("regionTree" in initial, false, "internal quadtree diagnostics must not inflate model context");
  assert.deepEqual(calls, [["click", 20, 30]]);
  assert.equal("nodes" in result, false);
  assert.deepEqual(result.events.map((event) => event.type), ["changed", "quiet", "action_confirmed"]);
  assert.equal(session.transcript[0].payload.type, "skeleton");
  assert.equal(session.transcript[1].payload.type, "events");
});

test("sessions reject unsafe clicks before touching the page", async () => {
  const { calls, page, perception } = harness({ affordance: "inert" });
  const session = new EspSession({ page, perception });
  await session.start();

  await assert.rejects(() => session.act({ type: "click", nodeId: 3 }), /not clickable/);
  assert.deepEqual(calls, []);
});

test("sessions reject stale nodes and center points whose live affordance changed", async () => {
  for (const options of [{ missingFrames: 1 }, { liveAffordance: "inert" }, { liveTargetKey: "button:delete" }]) {
    const { calls, page, perception } = harness(options);
    const session = new EspSession({ page, perception });
    await session.start();
    await assert.rejects(() => session.act({ type: "click", nodeId: 3 }), /stale|live target|identity/);
    assert.deepEqual(calls, []);
  }
});

test("sessions emit no_change when an action produces only quiet", async () => {
  const { page, perception } = harness({ settleEvents: [{ type: "quiet", timestamp: 700, quietMs: 600, nodeIds: [] }] });
  const session = new EspSession({ page, perception, now: () => 100 });
  await session.start();

  const result = await session.act({ type: "click", nodeId: 3 });
  assert.deepEqual(result.events.map((event) => event.type), ["quiet", "no_change"]);
});

test("sessions convert screenshot node coordinates before browser actions", async () => {
  const { calls, page, perception } = harness({ dpr: 2 });
  const session = new EspSession({ page, perception });
  await session.start();

  await session.act({ type: "click", nodeId: 3 });
  assert.deepEqual(calls, [["click", 10, 15]]);
});

test("wait_for subscriptions report whether the requested event occurred", async () => {
  const changed = { type: "changed", nodeId: 3, timestamp: 200, changes: {} };
  const { page, perception } = harness({ settleEvents: [changed, { type: "quiet", timestamp: 700, quietMs: 600, nodeIds: [3] }] });
  const session = new EspSession({ page, perception, now: () => 100 });
  await session.start();

  const matched = await session.act({ type: "wait_for", event: "changed", nodeId: 3, timeoutMs: 900 });
  assert.equal(matched.events.at(-1).type, "wait_satisfied");

  const missed = await session.act({ type: "wait_for", event: "appeared", timeoutMs: 900 });
  assert.equal(missed.events.at(-1).type, "wait_timeout");
});

test("sessions reject coercive or malformed direct action arguments", async () => {
  const { calls, page, perception } = harness({ affordance: "scrollable" });
  const session = new EspSession({ page, perception });
  await session.start();

  await assert.rejects(() => session.act({ type: "scroll", nodeId: 3, dy: "100" }), /finite numbers/);
  await assert.rejects(() => session.act({ type: "probe", box: { x0: 0, y0: 0, x1: Number.NaN, y1: 1 } }), /probe box/);
  assert.deepEqual(calls, []);
});

test("read performs targeted OCR instead of returning only the cached label", async () => {
  const { page, perception } = harness();
  const session = new EspSession({ page, perception, now: () => 500 });
  await session.start();

  const result = await session.act({ type: "read", nodeId: 3 });
  assert.equal(result.events[0].text, "fresh:3");
  assert.equal(result.events[0].confidence, 0.9);
});
