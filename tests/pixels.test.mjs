import test from "node:test";
import assert from "node:assert/strict";

import { buildRegionTree, contentBoxes, detectChanges, dropContainedBoxes, flattenTree, regionPathForBox } from "../src/esp/pixels.mjs";

function frame(width, height, fill = 0) {
  return { width, height, gray: new Uint8Array(width * height).fill(fill) };
}

test("region decomposition retains a hierarchy around detailed content", () => {
  const image = frame(8, 8);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) image.gray[y * 8 + x] = (x + y) % 2 ? 255 : 0;
  }

  const root = buildRegionTree(image, { minSize: 2, varianceThreshold: 10 });
  const nodes = flattenTree(root);

  assert.deepEqual(root.box, { x0: 0, y0: 0, x1: 8, y1: 8 });
  assert.ok(root.children.length > 0);
  assert.ok(nodes.some((node) => node.depth >= 2 && node.content));
  assert.ok(nodes.some((node) => node.box.x0 >= 4 && node.children.length === 0));
});

test("frame differencing requests a full rebuild when dimensions change", () => {
  const result = detectChanges(frame(8, 8), frame(10, 8));
  assert.deepEqual(result, {
    resized: true,
    boxes: [{ x0: 0, y0: 0, x1: 10, y1: 8 }],
  });
});

test("frame differencing returns bounded changed regions", () => {
  const before = frame(12, 12);
  const after = frame(12, 12);
  for (let y = 3; y < 7; y++) for (let x = 4; x < 9; x++) after.gray[y * 12 + x] = 255;

  const result = detectChanges(before, after, { scale: 1, threshold: 20, gap: 0, minArea: 1 });
  assert.equal(result.resized, false);
  assert.deepEqual(result.boxes, [{ x0: 4, y0: 3, x1: 9, y1: 7 }]);
});

test("content leaves coalesce into stable screen regions", () => {
  const leaves = [
    { box: { x0: 10, y0: 10, x1: 20, y1: 20 }, content: true, children: [] },
    { box: { x0: 21, y0: 10, x1: 31, y1: 20 }, content: true, children: [] },
    { box: { x0: 80, y0: 80, x1: 90, y1: 90 }, content: true, children: [] },
    { box: { x0: 0, y0: 0, x1: 100, y1: 100 }, content: false, children: [] },
  ];

  assert.deepEqual(contentBoxes(leaves, { gap: 2, minArea: 1 }), [
    { x0: 10, y0: 10, x1: 31, y1: 20 },
    { x0: 80, y0: 80, x1: 90, y1: 90 },
  ]);
});

test("contained segmentation artifacts collapse to one semantic region", () => {
  assert.deepEqual(dropContainedBoxes([
    { x0: 10, y0: 10, x1: 100, y1: 50 },
    { x0: 30, y0: 20, x1: 60, y1: 35 },
    { x0: 120, y0: 10, x1: 180, y1: 50 },
  ]), [
    { x0: 10, y0: 10, x1: 100, y1: 50 },
    { x0: 120, y0: 10, x1: 180, y1: 50 },
  ]);
});

test("screen nodes retain a compact path through the region hierarchy", () => {
  const tree = {
    box: { x0: 0, y0: 0, x1: 100, y1: 100 },
    children: [
      { box: { x0: 0, y0: 0, x1: 50, y1: 100 }, children: [] },
      {
        box: { x0: 50, y0: 0, x1: 100, y1: 100 },
        children: [
          { box: { x0: 50, y0: 0, x1: 100, y1: 50 }, children: [] },
          { box: { x0: 50, y0: 50, x1: 100, y1: 100 }, children: [] },
        ],
      },
    ],
  };
  assert.deepEqual(regionPathForBox(tree, { x0: 70, y0: 60, x1: 80, y1: 70 }), [1, 1]);
});
