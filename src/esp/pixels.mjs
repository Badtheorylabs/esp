import { PNG } from "pngjs";
import { boxCenter, clipBox, containsPoint } from "./geometry.mjs";

export function decodeGray(pngBuffer) {
  const png = PNG.sync.read(pngBuffer);
  const gray = new Uint8Array(png.width * png.height);
  for (let source = 0, target = 0; source < png.data.length; source += 4, target++) {
    gray[target] = (png.data[source] * 77 + png.data[source + 1] * 150 + png.data[source + 2] * 29) >> 8;
  }
  return { width: png.width, height: png.height, gray };
}

function variance(frame, box) {
  const width = box.x1 - box.x0;
  const height = box.y1 - box.y0;
  const step = Math.max(1, Math.floor(Math.min(width, height) / 16));
  let sum = 0;
  let sumSquares = 0;
  let count = 0;
  for (let y = box.y0; y < box.y1; y += step) {
    for (let x = box.x0; x < box.x1; x += step) {
      const value = frame.gray[y * frame.width + x];
      sum += value;
      sumSquares += value * value;
      count++;
    }
  }
  if (!count) return 0;
  const mean = sum / count;
  return Math.max(0, sumSquares / count - mean * mean);
}

export function buildRegionTree(frame, { minSize = 8, varianceThreshold = 60, maxDepth = 12 } = {}) {
  if (!frame || frame.width <= 0 || frame.height <= 0 || frame.gray?.length !== frame.width * frame.height) {
    throw new TypeError("frame must contain width, height, and width*height grayscale pixels");
  }

  function build(box, depth) {
    const regionVariance = variance(frame, box);
    const node = { box, depth, variance: regionVariance, content: regionVariance >= varianceThreshold, children: [] };
    const width = box.x1 - box.x0;
    const height = box.y1 - box.y0;
    if (!node.content || depth >= maxDepth || width <= minSize || height <= minSize) return node;

    const middleX = Math.floor((box.x0 + box.x1) / 2);
    const middleY = Math.floor((box.y0 + box.y1) / 2);
    const boxes = [
      { x0: box.x0, y0: box.y0, x1: middleX, y1: middleY },
      { x0: middleX, y0: box.y0, x1: box.x1, y1: middleY },
      { x0: box.x0, y0: middleY, x1: middleX, y1: box.y1 },
      { x0: middleX, y0: middleY, x1: box.x1, y1: box.y1 },
    ].filter((child) => child.x1 > child.x0 && child.y1 > child.y0);
    node.children = boxes.map((child) => build(child, depth + 1));
    return node;
  }

  return build({ x0: 0, y0: 0, x1: frame.width, y1: frame.height }, 0);
}

export function flattenTree(root) {
  const output = [];
  const visit = (node) => {
    output.push(node);
    node.children.forEach(visit);
  };
  visit(root);
  return output;
}

export function regionPathForBox(root, box) {
  const point = boxCenter(box);
  const path = [];
  let current = root;
  while (current?.children?.length) {
    const index = current.children.findIndex((child) => containsPoint(child.box, point));
    if (index < 0) break;
    path.push(index);
    current = current.children[index];
  }
  return path;
}

export function dropContainedBoxes(boxes, tolerance = 3) {
  const area = (box) => (box.x1 - box.x0) * (box.y1 - box.y0);
  return boxes.filter((box) => !boxes.some((other) => other !== box
    && area(other) > area(box)
    && box.x0 >= other.x0 - tolerance
    && box.y0 >= other.y0 - tolerance
    && box.x1 <= other.x1 + tolerance
    && box.y1 <= other.y1 + tolerance));
}

export function contentBoxes(nodes, { gap = 7, minArea = 140 } = {}) {
  const leaves = nodes.filter((node) => node.content && node.children.length === 0).map((node) => node.box);
  const parents = leaves.map((_, index) => index);
  const find = (index) => {
    while (parents[index] !== index) {
      parents[index] = parents[parents[index]];
      index = parents[index];
    }
    return index;
  };
  const joins = (a, b) => a.x0 <= b.x1 + gap && b.x0 <= a.x1 + gap
    && a.y0 <= b.y1 + gap && b.y0 <= a.y1 + gap;
  const byX = leaves.map((_, index) => index).sort((left, right) => leaves[left].x0 - leaves[right].x0);
  for (let position = 0; position < byX.length; position++) {
    const left = byX[position];
    for (let next = position + 1; next < byX.length; next++) {
      const right = byX[next];
      if (leaves[right].x0 > leaves[left].x1 + gap) break;
      if (joins(leaves[left], leaves[right])) parents[find(left)] = find(right);
    }
  }
  const groups = new Map();
  leaves.forEach((box, index) => {
    const root = find(index);
    const group = groups.get(root) ?? { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    group.x0 = Math.min(group.x0, box.x0);
    group.y0 = Math.min(group.y0, box.y0);
    group.x1 = Math.max(group.x1, box.x1);
    group.y1 = Math.max(group.y1, box.y1);
    groups.set(root, group);
  });
  return dropContainedBoxes([...groups.values()]
    .filter((box) => (box.x1 - box.x0) * (box.y1 - box.y0) >= minArea)
    .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0));
}

export function detectChanges(previous, current, {
  scale = 6,
  threshold = 24,
  gap = 10,
  minArea = 200,
} = {}) {
  if (previous.width !== current.width || previous.height !== current.height) {
    return { resized: true, boxes: [{ x0: 0, y0: 0, x1: current.width, y1: current.height }] };
  }
  const width = current.width;
  const height = current.height;
  const cellSize = Math.max(1, Math.floor(scale));
  const scaledWidth = Math.ceil(width / cellSize);
  const scaledHeight = Math.ceil(height / cellSize);
  const hot = new Uint8Array(scaledWidth * scaledHeight);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (Math.abs(previous.gray[y * width + x] - current.gray[y * width + x]) > threshold) {
        hot[Math.floor(y / cellSize) * scaledWidth + Math.floor(x / cellSize)] = 1;
      }
    }
  }

  const seen = new Uint8Array(hot.length);
  const boxes = [];
  const radius = Math.max(1, Math.ceil(gap / cellSize));
  for (let sy = 0; sy < scaledHeight; sy++) {
    for (let sx = 0; sx < scaledWidth; sx++) {
      const start = sy * scaledWidth + sx;
      if (!hot[start] || seen[start]) continue;
      let minX = sx;
      let minY = sy;
      let maxX = sx;
      let maxY = sy;
      const stack = [[sx, sy]];
      seen[start] = 1;
      while (stack.length) {
        const [cx, cy] = stack.pop();
        minX = Math.min(minX, cx);
        minY = Math.min(minY, cy);
        maxX = Math.max(maxX, cx);
        maxY = Math.max(maxY, cy);
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            if (!dx && !dy) continue;
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= scaledWidth || ny >= scaledHeight) continue;
            const index = ny * scaledWidth + nx;
            if (hot[index] && !seen[index]) {
              seen[index] = 1;
              stack.push([nx, ny]);
            }
          }
        }
      }
      const box = clipBox({
        x0: minX * cellSize,
        y0: minY * cellSize,
        x1: (maxX + 1) * cellSize,
        y1: (maxY + 1) * cellSize,
      }, { x0: 0, y0: 0, x1: width, y1: height });
      if ((box.x1 - box.x0) * (box.y1 - box.y0) >= minArea) boxes.push(box);
    }
  }
  return { resized: false, boxes };
}
