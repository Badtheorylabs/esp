import { spawnSync } from "node:child_process";
import { PNG } from "pngjs";
import { clipBox } from "./geometry.mjs";

export function cropPng(pngBuffer, box, padding = 2) {
  const source = PNG.sync.read(pngBuffer);
  const clipped = clipBox({
    x0: Math.floor(box.x0 - padding),
    y0: Math.floor(box.y0 - padding),
    x1: Math.ceil(box.x1 + padding),
    y1: Math.ceil(box.y1 + padding),
  }, { x0: 0, y0: 0, x1: source.width, y1: source.height });
  const width = Math.max(1, clipped.x1 - clipped.x0);
  const height = Math.max(1, clipped.y1 - clipped.y0);
  const output = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sourceIndex = ((clipped.y0 + y) * source.width + clipped.x0 + x) * 4;
      const outputIndex = (y * width + x) * 4;
      output.data[outputIndex] = source.data[sourceIndex];
      output.data[outputIndex + 1] = source.data[sourceIndex + 1];
      output.data[outputIndex + 2] = source.data[sourceIndex + 2];
      output.data[outputIndex + 3] = source.data[sourceIndex + 3];
    }
  }
  return PNG.sync.write(output);
}

function runTesseract(input, { psm, language, timeoutMs }) {
  return spawnSync("tesseract", ["stdin", "stdout", "-l", language, "--psm", String(psm), "tsv"], {
    input,
    maxBuffer: 16 * 1024 * 1024,
    timeout: timeoutMs,
  });
}

function parseTsv(buffer) {
  const rows = buffer.toString("utf8").split(/\r?\n/).slice(1);
  const words = [];
  const confidences = [];
  for (const row of rows) {
    if (!row.trim()) continue;
    const columns = row.split("\t");
    const text = columns.slice(11).join("\t").replace(/\s+/g, " ").trim();
    const confidence = Number(columns[10]);
    if (!text || !Number.isFinite(confidence) || confidence < 0) continue;
    words.push(text);
    confidences.push(confidence);
  }
  return {
    text: words.join(" ").replace(/\s+/g, " ").trim(),
    confidence: confidences.length
      ? Math.round((confidences.reduce((sum, value) => sum + value, 0) / confidences.length) * 100) / 10000
      : 0,
  };
}

export class OcrEngine {
  constructor({ runner = runTesseract, psm = 7, language = "eng", padding = 2, timeoutMs = 5_000 } = {}) {
    this.runner = runner;
    this.psm = psm;
    this.language = language;
    this.padding = padding;
    this.timeoutMs = timeoutMs;
  }

  recognize(pngBuffer, box) {
    const cropped = cropPng(pngBuffer, box, this.padding);
    const result = this.runner(cropped, { psm: this.psm, language: this.language, timeoutMs: this.timeoutMs });
    if (result.status !== 0) {
      const detail = result.stderr?.toString("utf8").trim();
      throw new Error(`tesseract failed${detail ? `: ${detail}` : ""}`);
    }
    return parseTsv(result.stdout ?? Buffer.alloc(0));
  }
}
