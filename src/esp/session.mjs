import { boxCenter } from "./geometry.mjs";
import { ActionWindow, SalienceFilter } from "./events.mjs";
import { buildRegionHierarchy, regionId } from "./hierarchy.mjs";

const ACTIONS = new Set(["click", "type", "scroll", "wait_for", "probe", "read", "focus_next"]);

function actionType(action) {
  return action?.type ?? action?.action;
}

function validActionBox(box) {
  return box && typeof box === "object"
    && ["x0", "y0", "x1", "y1"].every((key) => typeof box[key] === "number" && Number.isFinite(box[key]))
    && box.x1 > box.x0 && box.y1 > box.y0;
}

export class EspSession {
  constructor({
    page,
    perception,
    now = Date.now,
    actionTimeoutMs = 600,
    quietOptions = {},
    salience = new SalienceFilter(),
  }) {
    if (!page || !perception) throw new TypeError("EspSession requires page and perception");
    this.page = page;
    this.perception = perception;
    this.now = now;
    this.quietOptions = quietOptions;
    this.actionWindow = new ActionWindow({ timeoutMs: actionTimeoutMs });
    this.salience = salience;
    this.started = false;
    this.transcript = [];
    this.contractPayloadBytes = 0;
  }

  record(payload) {
    if (payload.type === "events") {
      payload = {
        ...payload,
        events: payload.events.map((event) => event.node?.regionPath
          ? { ...event, node: { ...event.node, parentId: regionId(event.node.regionPath) }, parentId: regionId(event.node.regionPath) }
          : event),
      };
    }
    this.contractPayloadBytes += Buffer.byteLength(JSON.stringify(payload), "utf8");
    this.transcript.push({ timestamp: this.now(), payload: structuredClone(payload) });
    return payload;
  }

  async start() {
    if (this.started) throw new Error("session already started");
    const result = await this.perception.initialize(this.page, { timestamp: this.now() });
    this.started = true;
    const hierarchy = buildRegionHierarchy(result.nodes);
    return this.record({ type: "skeleton", ...hierarchy });
  }

  requireNode(id) {
    const node = this.perception.skeleton.getNode(id);
    if (!node) throw new Error(`node ${id} does not exist`);
    if ((node.missingFrames ?? 0) > 0) throw new Error(`node ${id} is stale and cannot be acted on`);
    return node;
  }

  async requireLiveAffordance(node, expected) {
    if (typeof this.perception.probes?.probeBox !== "function") return;
    const center = boxCenter(node.box);
    const radius = 1;
    const reading = await this.perception.probes.probeBox(this.page, {
      x0: center.x - radius,
      y0: center.y - radius,
      x1: center.x + radius,
      y1: center.y + radius,
    });
    const matches = expected === "scrollable"
      ? reading.affordance === "scrollable" || reading.scrollable
      : reading.affordance === expected;
    if (!matches) {
      throw new Error(`node ${node.id} live target is not ${expected} (affordance: ${reading.affordance})`);
    }
    if (node.targetKey && reading.targetKey && node.targetKey !== reading.targetKey) {
      throw new Error(`node ${node.id} live target identity changed`);
    }
  }

  async settleAction(action, startedAt, initialEvents = []) {
    const settled = await this.perception.waitForQuiet(this.page, { ...this.quietOptions, timestamp: startedAt });
    const filtered = this.salience.process([...initialEvents, ...settled.events]);
    this.actionWindow.observe(filtered);
    const consequence = this.actionWindow.settle(startedAt + settled.elapsedMs, { force: true });
    return this.record({ type: "events", events: consequence ? [...filtered, consequence] : filtered });
  }

  async act(action) {
    if (!this.started) throw new Error("start() must be called before act()");
    const type = actionType(action);
    if (!ACTIONS.has(type)) throw new Error(`unsupported action: ${String(type)}`);
    const startedAt = this.now();

    if (type === "read") {
      const node = this.requireNode(action.nodeId);
      const reading = typeof this.perception.readNode === "function"
        ? await this.perception.readNode(this.page, node)
        : { text: node.label, confidence: node.confidence };
      return this.record({
        type: "events",
        events: [{ type: "read", nodeId: node.id, timestamp: startedAt, text: reading.text, confidence: reading.confidence }],
      });
    }

    if (type === "probe") {
      if (action.box != null && !validActionBox(action.box)) throw new TypeError("probe box must contain finite coordinates with positive area");
      const box = action.box ?? this.requireNode(action.nodeId).box;
      const reading = await this.perception.probes.probeBox(this.page, box);
      return this.record({ type: "events", events: [{ type: "probed", timestamp: startedAt, nodeId: action.nodeId ?? null, box, reading }] });
    }

    if (type === "wait_for") {
      const expected = action.event ?? "quiet";
      if (!["quiet", "changed", "appeared", "vanished"].includes(expected)) {
        throw new TypeError(`unsupported wait_for event: ${String(expected)}`);
      }
      const maxMs = action.timeoutMs ?? this.quietOptions.maxMs ?? 10_000;
      if (typeof maxMs !== "number" || !Number.isFinite(maxMs) || maxMs <= 0) throw new TypeError("wait_for timeoutMs must be a positive number");
      const settled = await this.perception.waitForQuiet(this.page, {
        ...this.quietOptions,
        maxMs,
        timestamp: startedAt,
      });
      const events = this.salience.process(settled.events);
      const matched = events.some((event) => event.type === expected
        && (action.nodeId == null
          || event.nodeId === action.nodeId
          || event.nodeIds?.includes(action.nodeId)));
      events.push({
        type: matched ? "wait_satisfied" : "wait_timeout",
        timestamp: startedAt + settled.elapsedMs,
        waitingFor: expected,
        nodeId: action.nodeId ?? null,
        elapsedMs: settled.elapsedMs,
      });
      return this.record({ type: "events", events });
    }

    if (type === "focus_next") {
      const focus = typeof this.perception.probes?.focusNext === "function"
        ? await this.perception.probes.focusNext(this.page)
        : (await this.page.keyboard.press("Tab"), null);
      this.actionWindow.open({ action: { type }, timestamp: startedAt });
      const events = focus ? [{ type: "focused", timestamp: startedAt, ...focus }] : [];
      return this.settleAction({ type }, startedAt, events);
    }

    const node = this.requireNode(action.nodeId);
    const center = boxCenter(node.box);
    const dpr = typeof this.perception.probes?.resolveDeviceScaleFactor === "function"
      ? await this.perception.probes.resolveDeviceScaleFactor(this.page)
      : 1;
    const browserPoint = { x: center.x / dpr, y: center.y / dpr };
    if (type === "click") {
      if (node.affordance !== "clickable") throw new Error(`node ${node.id} is not clickable (affordance: ${node.affordance})`);
      await this.requireLiveAffordance(node, "clickable");
      this.actionWindow.open({ action: { type, nodeId: node.id }, timestamp: startedAt });
      await this.page.mouse.click(browserPoint.x, browserPoint.y);
      return this.settleAction(action, startedAt);
    }

    if (type === "type") {
      if (node.affordance !== "editable") throw new Error(`node ${node.id} is not editable (affordance: ${node.affordance})`);
      if (typeof action.text !== "string") throw new TypeError("type action requires string text");
      await this.requireLiveAffordance(node, "editable");
      this.actionWindow.open({ action: { type, nodeId: node.id }, timestamp: startedAt });
      await this.page.mouse.click(browserPoint.x, browserPoint.y);
      if (action.replace !== false) await this.page.keyboard.press(process.platform === "darwin" ? "Meta+A" : "Control+A");
      await this.page.keyboard.insertText(action.text);
      return this.settleAction(action, startedAt);
    }

    if (node.affordance !== "scrollable" && !node.scrollable) {
      throw new Error(`node ${node.id} is not scrollable (affordance: ${node.affordance})`);
    }
    await this.requireLiveAffordance(node, "scrollable");
    const dx = action.dx ?? 0;
    const dy = action.dy ?? 0;
    if (typeof dx !== "number" || typeof dy !== "number" || !Number.isFinite(dx) || !Number.isFinite(dy)) {
      throw new TypeError("scroll distances must be finite numbers");
    }
    this.actionWindow.open({ action: { type, nodeId: node.id, dx, dy }, timestamp: startedAt });
    await this.page.mouse.move(browserPoint.x, browserPoint.y);
    await this.page.mouse.wheel(dx, dy);
    return this.settleAction(action, startedAt);
  }

  metrics() {
    return {
      contractPayloadBytes: this.contractPayloadBytes,
      messages: this.transcript.length,
      perception: this.perception.metrics(),
    };
  }
}
