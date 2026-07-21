import test from "node:test";
import assert from "node:assert/strict";
import { PNG } from "pngjs";

import { OcrEngine, cropPng } from "../src/esp/ocr.mjs";

function png(width, height) {
  return PNG.sync.write(new PNG({ width, height, fill: true }));
}

test("PNG crops are clipped to framebuffer bounds", () => {
  const crop = PNG.sync.read(cropPng(png(20, 10), { x0: -5, y0: 2, x1: 9, y1: 20 }, 0));
  assert.equal(crop.width, 9);
  assert.equal(crop.height, 8);
});

test("OCR returns normalized text and aggregate confidence from TSV", () => {
  const runner = () => ({
    status: 0,
    stdout: Buffer.from([
      "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext",
      "5\t1\t1\t1\t1\t1\t0\t0\t20\t10\t94.0\tUpload",
      "5\t1\t1\t1\t1\t2\t22\t0\t15\t10\t86.0\tnow",
    ].join("\n")),
  });
  const engine = new OcrEngine({ runner });

  assert.deepEqual(engine.recognize(png(40, 12), { x0: 0, y0: 0, x1: 40, y1: 12 }), {
    text: "Upload now",
    confidence: 0.9,
  });
});

test("OCR failure is explicit instead of becoming a fake empty reading", () => {
  const engine = new OcrEngine({ runner: () => ({ status: 1, stderr: Buffer.from("missing language") }) });
  assert.throws(() => engine.recognize(png(10, 10), { x0: 0, y0: 0, x1: 10, y1: 10 }), /tesseract failed/);
});

test("OCR calls carry a bounded execution timeout", () => {
  let options;
  const engine = new OcrEngine({
    timeoutMs: 1234,
    runner: (_input, received) => {
      options = received;
      return { status: 0, stdout: Buffer.from("") };
    },
  });
  engine.recognize(png(10, 10), { x0: 0, y0: 0, x1: 10, y1: 10 });
  assert.equal(options.timeoutMs, 1234);
});
