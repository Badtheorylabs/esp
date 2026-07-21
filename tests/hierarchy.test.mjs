import test from "node:test";
import assert from "node:assert/strict";

import { buildRegionHierarchy } from "../src/esp/hierarchy.mjs";

test("region paths become an explicit containment tree for model delivery", () => {
  const result = buildRegionHierarchy([
    { id: 1, regionPath: [0, 1], parentId: null, label: "Save" },
    { id: 2, regionPath: [0, 2], parentId: null, label: "Cancel" },
  ]);

  assert.deepEqual(result.regions.map(({ id, parentId }) => ({ id, parentId })), [
    { id: "region:root", parentId: null },
    { id: "region:0", parentId: "region:root" },
    { id: "region:0/1", parentId: "region:0" },
    { id: "region:0/2", parentId: "region:0" },
  ]);
  assert.deepEqual(result.nodes.map((node) => node.parentId), ["region:0/1", "region:0/2"]);
  assert.deepEqual(result.regions[1].childRegionIds, ["region:0/1", "region:0/2"]);
});
