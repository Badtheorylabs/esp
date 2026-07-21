import test from "node:test";
import assert from "node:assert/strict";

import { PersistentSkeleton } from "../src/esp/skeleton.mjs";

test("reconciliation preserves IDs and emits appeared, changed, and vanished events", () => {
  const skeleton = new PersistentSkeleton({ matchThreshold: 0.2, vanishAfter: 1 });

  const first = skeleton.reconcile([
    { box: { x0: 0, y0: 0, x1: 100, y1: 30 }, label: "Save", affordance: "clickable", regionPath: [0, 1] },
    { box: { x0: 0, y0: 40, x1: 100, y1: 70 }, label: "Cancel", affordance: "clickable" },
  ], { timestamp: 100 });

  assert.deepEqual(first.map((event) => event.type), ["appeared", "appeared"]);
  const [saveId, cancelId] = skeleton.nodes.map((node) => node.id);
  assert.deepEqual(skeleton.getNode(saveId).regionPath, [0, 1]);

  const second = skeleton.reconcile([
    { box: { x0: 2, y0: 1, x1: 102, y1: 31 }, label: "Saved", affordance: "disabled", regionPath: [0, 1] },
  ], { timestamp: 200 });

  assert.equal(skeleton.nodes[0].id, saveId);
  assert.deepEqual(second, [
    {
      type: "changed",
      nodeId: saveId,
      timestamp: 200,
      changes: {
        label: { from: "Save", to: "Saved" },
        affordance: { from: "clickable", to: "disabled" },
        box: {
          from: { x0: 0, y0: 0, x1: 100, y1: 30 },
          to: { x0: 2, y0: 1, x1: 102, y1: 31 },
        },
      },
    },
    { type: "vanished", nodeId: cancelId, timestamp: 200 },
  ]);
});
