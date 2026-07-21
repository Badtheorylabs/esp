import test from "node:test";
import assert from "node:assert/strict";

import { boxArea, clipBox, intersectionOverUnion, containsPoint } from "../src/esp/geometry.mjs";

test("geometry helpers normalize and compare screen boxes", () => {
  const bounds = { x0: 0, y0: 0, x1: 100, y1: 80 };
  const clipped = clipBox({ x0: -10, y0: 10, x1: 120, y1: 70 }, bounds);

  assert.deepEqual(clipped, { x0: 0, y0: 10, x1: 100, y1: 70 });
  assert.equal(boxArea(clipped), 6000);
  assert.equal(intersectionOverUnion(
    { x0: 0, y0: 0, x1: 10, y1: 10 },
    { x0: 5, y0: 0, x1: 15, y1: 10 },
  ), 1 / 3);
  assert.equal(containsPoint(clipped, { x: 100, y: 70 }), true);
  assert.equal(containsPoint(clipped, { x: 101, y: 70 }), false);
});
