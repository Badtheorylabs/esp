export class ActionWindow {
  constructor({ timeoutMs = 600 } = {}) {
    this.timeoutMs = timeoutMs;
    this.current = null;
  }

  open({ action, timestamp = Date.now(), timeoutMs = this.timeoutMs }) {
    this.current = {
      action: structuredClone(action),
      startedAt: timestamp,
      deadline: timestamp + timeoutMs,
      relevantEvents: [],
      unrelatedEvents: [],
    };
  }

  observe(events) {
    if (!this.current) return;
    for (const event of events) {
      if (!["appeared", "changed", "vanished"].includes(event.type)) continue;
      const targetId = this.current.action.nodeId;
      const relevant = targetId != null && (
        event.nodeId === targetId
        || event.parentId === targetId
        || event.node?.parentId === targetId
      );
      (relevant ? this.current.relevantEvents : this.current.unrelatedEvents).push(event);
    }
  }

  settle(timestamp = Date.now(), { force = false } = {}) {
    if (!this.current) return null;
    if (!force && timestamp < this.current.deadline) return null;
    const current = this.current;
    this.current = null;
    const base = {
      action: current.action,
      timestamp,
      elapsedMs: Math.max(0, timestamp - current.startedAt),
    };
    if (current.relevantEvents.length) {
      return { type: "action_confirmed", ...base, eventCount: current.relevantEvents.length };
    }
    if (current.unrelatedEvents.length) {
      return {
        type: "action_observed",
        ...base,
        confirmed: false,
        eventCount: current.unrelatedEvents.length,
      };
    }
    return { type: "no_change", ...base };
  }
}

export class SalienceFilter {
  constructor({ changeLimit = 8, windowMs = 1000 } = {}) {
    this.changeLimit = Math.max(2, changeLimit);
    this.windowMs = windowMs;
    this.history = new Map();
    this.muted = new Set();
  }

  isMuted(nodeId) {
    return this.muted.has(nodeId);
  }

  unmute(nodeId) {
    this.muted.delete(nodeId);
    this.history.delete(nodeId);
  }

  process(events) {
    const output = [];
    for (const event of events) {
      if (event.type !== "changed" || event.nodeId == null) {
        output.push(event);
        continue;
      }
      if (this.muted.has(event.nodeId)) continue;
      const cutoff = event.timestamp - this.windowMs;
      const timestamps = (this.history.get(event.nodeId) ?? []).filter((value) => value >= cutoff);
      timestamps.push(event.timestamp);
      this.history.set(event.nodeId, timestamps);
      if (timestamps.length >= this.changeLimit) {
        this.muted.add(event.nodeId);
        output.push({
          type: "animated",
          nodeId: event.nodeId,
          timestamp: event.timestamp,
          muted: true,
          changesInWindow: timestamps.length,
          windowMs: this.windowMs,
        });
      } else {
        output.push(event);
      }
    }
    return output;
  }
}

export function quietEvent({ timestamp = Date.now(), quietMs, changedNodeIds = [] }) {
  return { type: "quiet", timestamp, quietMs, nodeIds: [...new Set(changedNodeIds)] };
}
