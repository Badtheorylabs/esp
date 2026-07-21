function finite(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

export function normalizeBox(box) {
  const ax = finite(box?.x0);
  const ay = finite(box?.y0);
  const bx = finite(box?.x1);
  const by = finite(box?.y1);
  return {
    x0: Math.min(ax, bx),
    y0: Math.min(ay, by),
    x1: Math.max(ax, bx),
    y1: Math.max(ay, by),
  };
}

export function boxArea(box) {
  const b = normalizeBox(box);
  return Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
}

export function clipBox(box, bounds) {
  const b = normalizeBox(box);
  const limit = normalizeBox(bounds);
  return {
    x0: Math.max(limit.x0, Math.min(limit.x1, b.x0)),
    y0: Math.max(limit.y0, Math.min(limit.y1, b.y0)),
    x1: Math.max(limit.x0, Math.min(limit.x1, b.x1)),
    y1: Math.max(limit.y0, Math.min(limit.y1, b.y1)),
  };
}

export function intersectionArea(a, b) {
  const aa = normalizeBox(a);
  const bb = normalizeBox(b);
  return Math.max(0, Math.min(aa.x1, bb.x1) - Math.max(aa.x0, bb.x0))
    * Math.max(0, Math.min(aa.y1, bb.y1) - Math.max(aa.y0, bb.y0));
}

export function intersectionOverUnion(a, b) {
  const intersection = intersectionArea(a, b);
  const union = boxArea(a) + boxArea(b) - intersection;
  return union > 0 ? intersection / union : 0;
}

export function containsPoint(box, point) {
  const b = normalizeBox(box);
  return point.x >= b.x0 && point.x <= b.x1 && point.y >= b.y0 && point.y <= b.y1;
}

export function boxCenter(box) {
  const b = normalizeBox(box);
  return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
}
