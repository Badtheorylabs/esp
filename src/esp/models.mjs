function trimSlash(value) {
  return String(value).replace(/\/+$/, "");
}

async function checkedJson(response, provider) {
  if (!response.ok) {
    const detail = typeof response.text === "function" ? await response.text() : "";
    throw new Error(`${provider} request failed (${response.status ?? "unknown"})${detail ? `: ${detail}` : ""}`);
  }
  return response.json();
}

function boundedSignal(timeoutMs, external) {
  const timeout = AbortSignal.timeout(timeoutMs);
  return external ? AbortSignal.any([external, timeout]) : timeout;
}

function emptyMetrics() {
  return { requests: 0, requestBodyBytes: 0, promptTokens: 0, completionTokens: 0 };
}

export class OllamaModel {
  constructor({
    model,
    baseUrl = process.env.OLLAMA_URL ?? "http://localhost:11434",
    fetchImpl = fetch,
    options = { temperature: 0 },
    timeoutMs = 30_000,
  }) {
    if (!model) throw new TypeError("OllamaModel requires a model name");
    this.model = model;
    this.baseUrl = trimSlash(baseUrl);
    this.fetchImpl = fetchImpl;
    this.options = options;
    this.timeoutMs = timeoutMs;
    this.counters = emptyMetrics();
  }

  async complete({ system, messages, signal }) {
    const body = JSON.stringify({
      model: this.model,
      stream: false,
      options: this.options,
      messages: [{ role: "system", content: system }, ...messages],
    });
    this.counters.requests++;
    this.counters.requestBodyBytes += Buffer.byteLength(body, "utf8");
    const response = await this.fetchImpl(`${this.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      signal: boundedSignal(this.timeoutMs, signal),
    });
    const data = await checkedJson(response, "Ollama");
    this.counters.promptTokens += Number(data.prompt_eval_count ?? 0);
    this.counters.completionTokens += Number(data.eval_count ?? 0);
    return data.message?.content ?? "";
  }

  metrics() {
    return { ...this.counters };
  }
}

export class OpenAICompatibleModel {
  constructor({
    model,
    baseUrl = process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1",
    apiKey = process.env.OPENAI_API_KEY,
    fetchImpl = fetch,
    temperature = 0,
    timeoutMs = 30_000,
  }) {
    if (!model) throw new TypeError("OpenAICompatibleModel requires a model name");
    this.model = model;
    this.baseUrl = trimSlash(baseUrl);
    this.apiKey = apiKey;
    this.fetchImpl = fetchImpl;
    this.temperature = temperature;
    this.timeoutMs = timeoutMs;
    this.counters = emptyMetrics();
  }

  async complete({ system, messages, signal }) {
    const headers = { "content-type": "application/json" };
    if (this.apiKey) headers.authorization = `Bearer ${this.apiKey}`;
    const body = JSON.stringify({
      model: this.model,
      temperature: this.temperature,
      messages: [{ role: "system", content: system }, ...messages],
    });
    this.counters.requests++;
    this.counters.requestBodyBytes += Buffer.byteLength(body, "utf8");
    const response = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body,
      signal: boundedSignal(this.timeoutMs, signal),
    });
    const data = await checkedJson(response, "OpenAI-compatible");
    this.counters.promptTokens += Number(data.usage?.prompt_tokens ?? 0);
    this.counters.completionTokens += Number(data.usage?.completion_tokens ?? 0);
    return data.choices?.[0]?.message?.content ?? "";
  }

  metrics() {
    return { ...this.counters };
  }
}
