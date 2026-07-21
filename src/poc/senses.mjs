// the two remaining senses: OCR-in-a-box (populate) and point probing (affordance).
// OCR shells out to tesseract on a cropped PNG — classical, no vision model.
// probing hit-tests a point and reads the cursor the browser would show a human.
import { PNG } from "pngjs";
import { spawnSync } from "node:child_process";

export function cropPng(pngBuffer, box, pad = 2) {
  const src = PNG.sync.read(pngBuffer);
  const x0 = Math.max(0, box.x0 - pad), y0 = Math.max(0, box.y0 - pad);
  const x1 = Math.min(src.width, box.x1 + pad), y1 = Math.min(src.height, box.y1 + pad);
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
  const out = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = ((y0 + y) * src.width + (x0 + x)) << 2;
      const di = (y * w + x) << 2;
      out.data[di] = src.data[si];
      out.data[di + 1] = src.data[si + 1];
      out.data[di + 2] = src.data[si + 2];
      out.data[di + 3] = 255;
    }
  }
  return PNG.sync.write(out);
}

export function ocr(pngBuffer, box) {
  let cropped;
  try {
    cropped = cropPng(pngBuffer, box);
  } catch {
    return "";
  }
  // --psm 7 = treat the crop as a single text line; good for buttons/labels.
  const r = spawnSync("tesseract", ["stdin", "stdout", "--psm", "7"], {
    input: cropped, maxBuffer: 8 * 1024 * 1024,
  });
  if (r.status !== 0 || !r.stdout) return "";
  return r.stdout.toString("utf8").replace(/\s+/g, " ").trim();
}

// active probe. hit-test the box center, read the cursor style the page would
// present, and note native interactive tags. this is perception, not tree-reading:
// we ask "what is under this point and does it invite a click", one point at a time.
export async function probe(page, box, dpr) {
  const cx = Math.round((box.x0 + box.x1) / 2 / dpr);
  const cy = Math.round((box.y0 + box.y1) / 2 / dpr);
  return page.evaluate(([x, y]) => {
    const el = document.elementFromPoint(x, y);
    if (!el) return { afford: "inert" };
    const cs = getComputedStyle(el);
    const tag = el.tagName.toLowerCase();
    const disabled = el.disabled === true || el.getAttribute("aria-disabled") === "true";
    let afford = "inert";
    if (disabled) afford = "disabled";
    else if (cs.cursor === "pointer" || tag === "button" || tag === "a") afford = "clickable";
    else if (tag === "input" || tag === "textarea" || el.isContentEditable) afford = "editable";
    return { afford, cursor: cs.cursor };
  }, [cx, cy]);
}
