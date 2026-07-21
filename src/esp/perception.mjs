import { OcrEngine } from "./ocr.mjs";
import { quietEvent } from "./events.mjs";
import { intersectionArea } from "./geometry.mjs";
import { buildRegionTree, contentBoxes, decodeGray, detectChanges, flattenTree, regionPathForBox } from "./pixels.mjs";
import { ProbeSuite } from "./probe.mjs";
import { PersistentSkeleton } from "./skeleton.mjs";

export class ScreenPerception {
  constructor({
    frameDecoder = decodeGray,
    regionBuilder = buildRegionTree,
    boxExtractor = (tree) => contentBoxes(flattenTree(tree)),
    ocr = new OcrEngine(),
    probes = new ProbeSuite(),
    skeleton = new PersistentSkeleton(),
    changeDetector = detectChanges,
    regionOptions = {},
  } = {}) {
    this.frameDecoder = frameDecoder;
    this.regionBuilder = regionBuilder;
    this.boxExtractor = boxExtractor;
    this.ocr = ocr;
    this.probes = probes;
    this.skeleton = skeleton;
    this.changeDetector = changeDetector;
    this.regionOptions = regionOptions;
    this.frame = null;
    this.regionTree = null;
    this.counters = { screenshots: 0, fullScans: 0, ocrCalls: 0, probeCalls: 0 };
  }

  async capture(page) {
    const shot = await page.screenshot();
    this.counters.screenshots++;
    return { shot, frame: this.frameDecoder(shot) };
  }

  async scan(page, shot, frame) {
    this.counters.fullScans++;
    const tree = this.regionBuilder(frame, this.regionOptions);
    const boxes = this.boxExtractor(tree);
    const candidates = [];
    for (const box of boxes) {
      const reading = this.ocr.recognize(shot, box);
      this.counters.ocrCalls++;
      const probe = await this.probes.probeBox(page, box);
      this.counters.probeCalls++;
      const label = probe.labelHint || reading.text || "";
      candidates.push({
        box,
        label,
        affordance: probe.affordance,
        role: probe.role,
        targetKey: probe.targetKey,
        regionPath: regionPathForBox(tree, box),
        scrollable: probe.scrollable,
        confidence: Math.min(reading.text ? reading.confidence : 1, probe.confidence),
      });
    }
    return { tree, candidates };
  }

  async initialize(page, { timestamp = Date.now() } = {}) {
    const { shot, frame } = await this.capture(page);
    const { tree, candidates } = await this.scan(page, shot, frame);
    this.frame = frame;
    this.regionTree = tree;
    const events = this.skeleton.reconcile(candidates, { timestamp });
    return { events, nodes: this.skeleton.snapshot(), regionTree: tree };
  }

  async observe(page, { timestamp = Date.now() } = {}) {
    const { shot, frame } = await this.capture(page);
    const { tree, candidates } = await this.scan(page, shot, frame);
    this.frame = frame;
    this.regionTree = tree;
    const events = this.skeleton.reconcile(candidates, { timestamp });
    return { events, nodes: this.skeleton.snapshot(), regionTree: tree };
  }

  async readNode(page, node) {
    const { shot } = await this.capture(page);
    const reading = this.ocr.recognize(shot, node.box);
    this.counters.ocrCalls++;
    return reading;
  }

  async waitForQuiet(page, {
    tickMs = 150,
    quietMs = 600,
    maxMs = 10_000,
    timestamp = Date.now(),
    changeOptions = {},
  } = {}) {
    if (!this.frame) throw new Error("initialize() must be called before waitForQuiet()");
    let previous = this.frame;
    let elapsedMs = 0;
    let quietElapsedMs = 0;
    let latest = null;
    const changedNodeIds = new Set();
    const pixelEvents = [];
    while (elapsedMs < maxMs && quietElapsedMs < quietMs) {
      await page.waitForTimeout(tickMs);
      elapsedMs += tickMs;
      latest = await this.capture(page);
      const difference = this.changeDetector(previous, latest.frame, changeOptions);
      if (difference.boxes.length) {
        quietElapsedMs = 0;
        const matched = new Set();
        for (const box of difference.boxes) {
          let boxMatched = false;
          for (const node of this.skeleton.snapshot()) {
            if (intersectionArea(box, node.box) <= 0 || matched.has(node.id)) continue;
            matched.add(node.id);
            boxMatched = true;
            changedNodeIds.add(node.id);
            pixelEvents.push({
              type: "changed",
              nodeId: node.id,
              timestamp: timestamp + elapsedMs,
              source: "pixels",
              changes: { pixels: { box } },
            });
          }
          if (!boxMatched) pixelEvents.push({ type: "screen_changed", timestamp: timestamp + elapsedMs, box });
        }
      } else quietElapsedMs += tickMs;
      previous = latest.frame;
    }
    if (!latest) latest = await this.capture(page);
    const settledAt = timestamp + elapsedMs;
    const { tree, candidates } = await this.scan(page, latest.shot, latest.frame);
    this.frame = latest.frame;
    this.regionTree = tree;
    const events = [...pixelEvents, ...this.skeleton.reconcile(candidates, { timestamp: settledAt })];
    for (const event of events) if (event.nodeId != null) changedNodeIds.add(event.nodeId);
    const timedOut = quietElapsedMs < quietMs;
    events.push(timedOut
      ? { type: "timeout", timestamp: settledAt, elapsedMs, waitingFor: "quiet", quietMs: quietElapsedMs }
      : quietEvent({ timestamp: settledAt, quietMs: quietElapsedMs, changedNodeIds: [...changedNodeIds] }));
    return {
      events,
      nodes: this.skeleton.snapshot(),
      regionTree: tree,
      elapsedMs,
      timedOut,
    };
  }

  metrics() {
    return { ...this.counters };
  }
}
