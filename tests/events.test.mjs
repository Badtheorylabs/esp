import test from "node:test";
import assert from "node:assert/strict";

import { ActionWindow, SalienceFilter } from "../src/esp/events.mjs";

test("action windows turn telling silence into a no_change event", () => {
  const window = new ActionWindow({ timeoutMs: 600 });
  window.open({ action: { type: "click", nodeId: 7 }, timestamp: 1000 });

  assert.equal(window.settle(1599), null);
  assert.deepEqual(window.settle(1600), {
    type: "no_change",
    action: { type: "click", nodeId: 7 },
    timestamp: 1600,
    elapsedMs: 600,
  });
});

test("action windows report a matching consequence", () => {
  const window = new ActionWindow({ timeoutMs: 600 });
  window.open({ action: { type: "click", nodeId: 7 }, timestamp: 1000 });
  window.observe([{ type: "changed", nodeId: 7, timestamp: 1120, changes: { label: { from: "Go", to: "Going" } } }]);

  assert.deepEqual(window.settle(1120, { force: true }), {
    type: "action_confirmed",
    action: { type: "click", nodeId: 7 },
    timestamp: 1120,
    elapsedMs: 120,
    eventCount: 1,
  });
});

test("action windows do not confirm unrelated screen changes", () => {
  const window = new ActionWindow({ timeoutMs: 600 });
  window.open({ action: { type: "click", nodeId: 7 }, timestamp: 1000 });
  window.observe([{ type: "changed", nodeId: 99, timestamp: 1100, changes: { pixels: {} } }]);

  const result = window.settle(1200, { force: true });
  assert.equal(result.type, "action_observed");
  assert.equal(result.confirmed, false);
});

test("salience filtering emits one animated event and then mutes a noisy node", () => {
  const filter = new SalienceFilter({ changeLimit: 3, windowMs: 1000 });
  const changes = [100, 200, 300, 400].flatMap((timestamp) => filter.process([
    { type: "changed", nodeId: 4, timestamp, changes: { label: { from: "x", to: String(timestamp) } } },
  ]));

  assert.deepEqual(changes.map((event) => event.type), ["changed", "changed", "animated"]);
  assert.equal(filter.isMuted(4), true);
});
