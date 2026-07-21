// classical pixel helpers. no neural anything — this is the "mechanical sense organ"
// half of the thesis. decode a PNG buffer to grayscale, run a variance quadtree,
// coalesce content leaves into node boxes, diff two frames.
import { PNG } from "pngjs";

export function decodeGray(pngBuffer) {
  const png = PNG.sync.read(pngBuffer);
  const { width, height, data } = png;
  const gray = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    // rec601-ish luma, good enough for structure
    gray[p] = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
  }
  return { width, height, gray };
}

function regionVariance(gray, w, x0, y0, x1, y1) {
  let sum = 0, sumSq = 0, n = 0;
  const step = Math.max(1, Math.floor(Math.min(x1 - x0, y1 - y0) / 12));
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const v = gray[y * w + x];
      sum += v; sumSq += v * v; n++;
    }
  }
  if (n === 0) return 0;
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

// recursive subdivision: uniform regions stay whole, detailed regions split.
// content leaves are the small, high-variance cells that sit on text/edges/fills.
export function quadtreeLeaves(gray, w, h, { minSize = 7, varThresh = 60 } = {}) {
  const leaves = [];
  (function split(x0, y0, x1, y1) {
    const bw = x1 - x0, bh = y1 - y0;
    const v = regionVariance(gray, w, x0, y0, x1, y1);
    if ((bw <= minSize || bh <= minSize) || v < varThresh) {
      if (v >= varThresh) leaves.push({ x0, y0, x1, y1 });
      return;
    }
    const mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1;
    split(x0, y0, mx, my); split(mx, y0, x1, my);
    split(x0, my, mx, y1); split(mx, my, x1, y1);
  })(0, 0, w, h);
  return leaves;
}

// union-find coalesce: merge content leaves that are near each other into node boxes.
export function coalesce(leaves, { gap = 7, minArea = 140 } = {}) {
  const parent = leaves.map((_, i) => i);
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const near = (a, b) =>
    a.x0 <= b.x1 + gap && b.x0 <= a.x1 + gap && a.y0 <= b.y1 + gap && b.y0 <= a.y1 + gap;
  for (let i = 0; i < leaves.length; i++) {
    for (let j = i + 1; j < leaves.length; j++) {
      if (near(leaves[i], leaves[j])) parent[find(i)] = find(j);
    }
  }
  const groups = new Map();
  leaves.forEach((lf, i) => {
    const r = find(i);
    const g = groups.get(r) || { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
    g.x0 = Math.min(g.x0, lf.x0); g.y0 = Math.min(g.y0, lf.y0);
    g.x1 = Math.max(g.x1, lf.x1); g.y1 = Math.max(g.y1, lf.y1);
    groups.set(r, g);
  });
  return [...groups.values()]
    .filter((b) => (b.x1 - b.x0) * (b.y1 - b.y0) >= minArea)
    .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
}

// downscaled absolute-difference between two frames -> changed boxes.
// this is the "echo": a poor-man's dirty-rectangle stream computed by arithmetic,
// not by any model.
export function diffBoxes(a, b, w, h, { scale = 6, thresh = 24, gap = 10 } = {}) {
  const sw = Math.ceil(w / scale), sh = Math.ceil(h / scale);
  const hot = new Uint8Array(sw * sh);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (Math.abs(a[y * w + x] - b[y * w + x]) > thresh) hot[(y / scale | 0) * sw + (x / scale | 0)] = 1;
    }
  }
  // connect hot cells into boxes
  const boxes = [];
  const seen = new Uint8Array(sw * sh);
  const gapc = Math.ceil(gap / scale);
  for (let sy = 0; sy < sh; sy++) {
    for (let sx = 0; sx < sw; sx++) {
      if (!hot[sy * sw + sx] || seen[sy * sw + sx]) continue;
      let bx0 = sx, by0 = sy, bx1 = sx, by1 = sy;
      const stack = [[sx, sy]];
      seen[sy * sw + sx] = 1;
      while (stack.length) {
        const [cx, cy] = stack.pop();
        bx0 = Math.min(bx0, cx); by0 = Math.min(by0, cy);
        bx1 = Math.max(bx1, cx); by1 = Math.max(by1, cy);
        for (let dy = -gapc; dy <= gapc; dy++) {
          for (let dx = -gapc; dx <= gapc; dx++) {
            const nx = cx + dx, ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= sw || ny >= sh) continue;
            if (hot[ny * sw + nx] && !seen[ny * sw + nx]) { seen[ny * sw + nx] = 1; stack.push([nx, ny]); }
          }
        }
      }
      boxes.push({ x0: bx0 * scale, y0: by0 * scale, x1: (bx1 + 1) * scale, y1: (by1 + 1) * scale });
    }
  }
  return boxes.filter((b) => (b.x1 - b.x0) * (b.y1 - b.y0) >= 200);
}
