import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

import { createEspSession, OllamaModel, runAgent } from "../esp/index.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const taskUrl = pathToFileURL(path.join(root, "experiments/tasks/t1/upload.html")).href;
const outputDirectory = path.join(root, "experiments/results/esp");
const modelName = process.env.ESP_MODEL ?? "qwen3:4b";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 560, height: 520 }, deviceScaleFactor: 1 });
  await page.goto(taskUrl);
  const session = createEspSession({ page, quietOptions: { tickMs: 100, quietMs: 700, maxMs: 6_000 } });
  const model = new OllamaModel({ model: modelName });
  const result = await runAgent({
    session,
    model,
    goal: "Upload the document and confirm it succeeded.",
    maxSteps: 8,
    verify: async () => page.locator("#banner").isVisible(),
  });

  await mkdir(outputDirectory, { recursive: true });
  const output = path.join(outputDirectory, `agent-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  await writeFile(output, JSON.stringify({ model: modelName, ...result }, null, 2));
  console.log(JSON.stringify(result, null, 2));
  console.error(`artifact: ${output}`);
  if (!result.success) process.exitCode = 1;
} finally {
  await browser.close();
}
