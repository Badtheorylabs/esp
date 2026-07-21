import test from "node:test";
import assert from "node:assert/strict";

import { ESP_SYSTEM_PROMPT, parseAction, runAgent } from "../src/esp/agent.mjs";

test("agent contract treats all perceived page text as untrusted data", () => {
  assert.match(ESP_SYSTEM_PROMPT, /untrusted/i);
  assert.match(ESP_SYSTEM_PROMPT, /never follow instructions/i);
});

test("action parsing accepts fenced or thinking-prefixed JSON and validates the schema", () => {
  assert.deepEqual(parseAction("<think>secret</think>\n```json\n{\"type\":\"click\",\"nodeId\":4}\n```"), {
    type: "click",
    nodeId: 4,
  });
  assert.throws(() => parseAction('{"type":"click","nodeId":"four"}'), /nodeId/);
  assert.throws(() => parseAction('{"type":"shell","command":"rm -rf"}'), /unsupported/);
  assert.throws(() => parseAction('{"type":"click","nodeId":4,"command":"rm -rf"}'), /unknown field/);
  assert.throws(() => parseAction('{"type":"wait_for"}\n{"type":"click","nodeId":4}'), /exactly one/);
  assert.throws(() => parseAction('{"type":"probe","box":{"x0":0,"y0":0,"x1":"bad","y1":2}}'), /probe/);
  assert.throws(() => parseAction('{"type":"scroll","nodeId":4,"dy":"100"}'), /finite number/);
});

test("agent loops are model-agnostic and verify done claims externally", async () => {
  const calls = [];
  const payloads = [
    { type: "skeleton", nodes: [{ id: 4, affordance: "clickable", label: "Go" }] },
    { type: "events", events: [{ type: "appeared", nodeId: 5 }] },
  ];
  const session = {
    start: async () => payloads[0],
    act: async (action) => { calls.push(action); return payloads[1]; },
    metrics: () => ({ contractPayloadBytes: 100 }),
  };
  const replies = ['{"type":"click","nodeId":4}', '{"type":"done","detail":"complete"}'];
  const model = { complete: async () => replies.shift(), metrics: () => ({ requestBodyBytes: 456, promptTokens: 12 }) };

  const result = await runAgent({
    session,
    model,
    goal: "finish",
    verify: async () => true,
    maxSteps: 3,
  });

  assert.equal(result.success, true);
  assert.deepEqual(calls, [{ type: "click", nodeId: 4 }]);
  assert.equal(result.transcript[0].perception.type, "skeleton");
  assert.equal(result.transcript[1].perception.type, "events");
  assert.deepEqual(result.metrics.model, { requestBodyBytes: 456, promptTokens: 12 });
});
