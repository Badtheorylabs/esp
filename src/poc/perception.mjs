// orchestrates the three passes into the text world the paper hands a blind model.
// keeps a stable node registry so echo events can name nodes that already exist,
// which is the whole "persistent skeleton" idea.
import { decodeGray, quadtreeLeaves, coalesce, diffBoxes } from "./pixels.mjs";
import { ocr, probe } from "./senses.mjs";

export class Skeleton {
  constructor() { this.nodes = []; this._id = 1; this._lastGray = null; this._w = 0; this._h = 0; }

  boxCenter(n) { return { x: (n.box.x0 + n.box.x1) / 2, y: (n.box.y0 + n.box.y1) / 2 }; }

  nearestNode(box) {
    const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
    let best = null, bestD = Infinity;
    for (const n of this.nodes) {
      const c = this.boxCenter(n);
      const d = (c.x - cx) ** 2 + (c.y - cy) ** 2;
      if (d < bestD) { bestD = d; best = n; }
    }
    return bestD < 160 * 160 ? best : null;
  }

  // full skeleton build: screenshot -> quadtree -> coalesce -> probe + OCR each node.
  async build(page, dpr) {
    const shot = await page.screenshot();
    const { width, height, gray } = decodeGray(shot);
    this._lastGray = gray; this._w = width; this._h = height;
    const leaves = quadtreeLeaves(gray, width, height);
    const boxes = dropContained(coalesce(leaves));
    this.nodes = [];
    for (const box of boxes) {
      const label = ocr(shot, box);
      const aff = await probe(page, box, dpr);
      this.nodes.push({ id: this._id++, box, label, afford: aff.afford });
    }
    return shot;
  }

  // echo: diff against the last frame, map changed regions onto nodes, and
  // re-OCR / re-probe just those. returns typed events.
  async echo(page, dpr, prevShot) {
    const shot = await page.screenshot();
    const cur = decodeGray(shot);
    const events = [];
    if (this._lastGray) {
      const boxes = diffBoxes(this._lastGray, cur.gray, this._w, this._h);
      for (const box of boxes) {
        const node = this.nearestNode(box);
        const text = ocr(shot, box);
        if (node) {
          const before = node.label;
          const aff = await probe(page, box, dpr);
          const changes = [];
          if (text && text !== before) { changes.push(`text: "${before || "∅"}" -> "${text}"`); node.label = text; }
          if (aff.afford !== node.afford) { changes.push(`afford: ${node.afford} -> ${aff.afford}`); node.afford = aff.afford; }
          if (changes.length) events.push({ kind: "changed", node: node.id, box, detail: changes.join(", ") });
        } else {
          const id = this._id++;
          this.nodes.push({ id, box, label: text, afford: "inert" });
          events.push({ kind: "appeared", node: id, box, detail: text ? `"${text}"` : "region" });
        }
      }
    }
    this._lastGray = cur.gray; this._w = cur.width; this._h = cur.height;
    return { events, shot };
  }

  // Pass 3, part one: feel the screen until it stops moving. we only report a
  // settled world, so a smoothly animating bar is waited out, not transcribed
  // frame by frame. reports the live afford flips (those are stable), returns
  // once the pixels go quiet.
  async waitUntilQuiet(page, dpr, { tick = 150, quietMs = 550, maxMs = 6000 } = {}) {
    const afford = [];
    const flipped = new Set();
    let elapsed = 0, sinceChange = 0;
    while (elapsed < maxMs && sinceChange < quietMs) {
      await page.waitForTimeout(tick);
      elapsed += tick; sinceChange += tick;
      const cur = decodeGray(await page.screenshot());
      const boxes = diffBoxes(this._lastGray, cur.gray, this._w, this._h);
      this._lastGray = cur.gray; this._w = cur.width; this._h = cur.height;
      if (process.env.ESP_DEBUG) console.error(`  [t+${elapsed}ms] diff=${boxes.length}`);
      if (boxes.length) sinceChange = 0;
      for (const box of boxes) {
        const node = this.nearestNode(box);
        if (!node || flipped.has(node.id)) continue;
        const a = await probe(page, box, dpr);
        if (a.afford !== node.afford && a.afford !== "inert") {
          afford.push({ kind: "changed", node: node.id, detail: `afford: ${node.afford} -> ${a.afford}` });
          node.afford = a.afford; flipped.add(node.id);
        }
      }
    }
    return { afford, quietMs };
  }

  // Pass 3, part two: once quiet, re-read the settled screen. existing nodes get
  // re-OCR'd/re-probed in place (stable ids); genuinely new regions — a banner —
  // are reported as appeared. this is where "Upload complete" is finally read.
  async resettle(page, dpr) {
    const shot = await page.screenshot();
    const { width, height, gray } = decodeGray(shot);
    const events = [];
    for (const n of this.nodes) {
      const text = ocr(shot, n.box);
      if (text && clean(text) && text !== n.label) {
        events.push({ kind: "changed", node: n.id, detail: `text: "${n.label || "∅"}" -> "${text}"` });
        n.label = text;
      }
      const a = await probe(page, n.box, dpr);
      if (a.afford !== n.afford) {
        events.push({ kind: "changed", node: n.id, detail: `afford: ${n.afford} -> ${a.afford}` });
        n.afford = a.afford;
      }
    }
    const covered = (box) => this.nodes.some((n) => this.nearestNode(box) === n && overlaps(box, n.box));
    for (const box of dropContained(coalesce(quadtreeLeaves(gray, width, height)))) {
      if (covered(box)) continue;
      const text = ocr(shot, box);
      if (!text || !clean(text)) continue;
      const id = this._id++;
      this.nodes.push({ id, box, label: text, afford: "inert" });
      events.push({ kind: "appeared", node: id, detail: `"${text}"` });
    }
    this._lastGray = gray; this._w = width; this._h = height;
    return events;
  }

  render({ boxes = false } = {}) {
    const lines = ["SKELETON (" + this.nodes.length + " nodes):"];
    for (const n of this.nodes) {
      const label = n.label ? `"${n.label}"` : "<region>";
      const b = boxes ? `  [${n.box.x0},${n.box.y0} ${n.box.x1 - n.box.x0}x${n.box.y1 - n.box.y0}]` : "";
      lines.push(`  node ${String(n.id).padEnd(3)} ${n.afford.padEnd(10)} ${label}${b}`);
    }
    return lines.join("\n");
  }
}

// drop boxes that sit almost entirely inside a bigger box (button border vs its
// own inner text label) so each control is one node, not two nested ones.
function dropContained(boxes) {
  const area = (b) => (b.x1 - b.x0) * (b.y1 - b.y0);
  const inside = (s, big) => s.x0 >= big.x0 - 3 && s.y0 >= big.y0 - 3 && s.x1 <= big.x1 + 3 && s.y1 <= big.y1 + 3;
  return boxes.filter((b) => !boxes.some((o) => o !== b && area(o) > area(b) && inside(b, o)));
}

// a reading is worth reporting if it carries a real word, a percentage, or a
// number — this is what rejects tesseract's "eh" / "CN ooo" transient noise.
function clean(text) {
  return /[A-Za-z]{3,}/.test(text) || /\d{1,3}%/.test(text) || /\d{3,}/.test(text);
}

function overlaps(a, b) {
  const ix = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const iy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return ix > 0 && iy > 0;
}

export function renderEvents(events) {
  if (!events.length) return "  (no change)";
  return events
    .map((e) => `  ${e.kind}(${e.node != null ? "node " + e.node : ""}${e.detail ? (e.node != null ? ", " : "") + e.detail : ""})`)
    .join("\n");
}
