import test from "node:test";
import assert from "node:assert/strict";

import { OllamaModel, OpenAICompatibleModel } from "../src/esp/models.mjs";

test("Ollama adapter preserves the ongoing text conversation", async () => {
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, bodyText: options.body, body: JSON.parse(options.body), signal: options.signal };
    return { ok: true, json: async () => ({ message: { content: '{"type":"done"}' }, prompt_eval_count: 12, eval_count: 4 }) };
  };
  const model = new OllamaModel({ model: "qwen3:4b", baseUrl: "http://ollama", fetchImpl });
  const text = await model.complete({ system: "rules", messages: [{ role: "user", content: "screen" }] });

  assert.equal(text, '{"type":"done"}');
  assert.equal(request.url, "http://ollama/api/chat");
  assert.deepEqual(request.body.messages.map((message) => message.role), ["system", "user"]);
  assert.equal(request.body.stream, false);
  assert.ok(request.signal instanceof AbortSignal);
  assert.deepEqual(model.metrics(), {
    requests: 1,
    requestBodyBytes: Buffer.byteLength(request.bodyText),
    promptTokens: 12,
    completionTokens: 4,
  });
});

test("OpenAI-compatible adapter uses chat completions without provider coupling", async () => {
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, headers: options.headers, bodyText: options.body, body: JSON.parse(options.body), signal: options.signal };
    return { ok: true, json: async () => ({ choices: [{ message: { content: '{"type":"done"}' } }], usage: { prompt_tokens: 7, completion_tokens: 2 } }) };
  };
  const model = new OpenAICompatibleModel({
    model: "local-model",
    baseUrl: "http://localhost:8000/v1",
    apiKey: "test-key",
    fetchImpl,
  });
  await model.complete({ system: "rules", messages: [] });

  assert.equal(request.url, "http://localhost:8000/v1/chat/completions");
  assert.equal(request.headers.authorization, "Bearer test-key");
  assert.equal(request.body.temperature, 0);
  assert.ok(request.signal instanceof AbortSignal);
  assert.deepEqual(model.metrics(), {
    requests: 1,
    requestBodyBytes: Buffer.byteLength(request.bodyText),
    promptTokens: 7,
    completionTokens: 2,
  });
});
