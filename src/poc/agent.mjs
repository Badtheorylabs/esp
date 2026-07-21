// the blind reasoner. it never receives an image — only the ESP text world and
// the event log — and must emit one tool call per turn. talks to a local ollama
// model so the whole loop runs on the machine, which is the point.
const OLLAMA = process.env.OLLAMA_URL || "http://localhost:11434";

const SYSTEM = `You operate a computer screen you CANNOT see. A perception layer gives you a
SKELETON: a numbered list of on-screen nodes, each with an affordance
(clickable / editable / disabled / inert) and its text label. After each action you
get an EVENT log of what changed.

Reply with EXACTLY ONE line of JSON and nothing else:
{"action":"click","node":<id>}      to click a node
{"action":"wait"}                    to wait and re-perceive (e.g. during loading)
{"action":"done","detail":"<text>"}  when the goal is achieved

Rules: only click nodes whose affordance is clickable. If the goal looks complete
(a success/confirmation appeared), use done. Think briefly, then output the JSON.`;

function extractAction(text) {
  // qwen emits <think>…</think>; take the last JSON object in the reply.
  const stripped = text.replace(/<think>[\s\S]*?<\/think>/g, " ");
  const matches = stripped.match(/\{[^{}]*"action"[^{}]*\}/g);
  if (!matches) return null;
  try { return JSON.parse(matches[matches.length - 1]); } catch { return null; }
}

export async function decide({ model, goal, skeletonText, eventText, history }) {
  const user = [
    `GOAL: ${goal}`,
    "",
    "CURRENT SCREEN:",
    skeletonText,
    "",
    "EVENTS SINCE LAST ACTION:",
    eventText || "  (none)",
    history.length ? "\nYOUR ACTIONS SO FAR: " + history.join(" ; ") : "",
    "",
    "Your one JSON action:",
  ].join("\n");

  const res = await fetch(`${OLLAMA}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model,
      stream: false,
      options: { temperature: 0 },
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: user },
      ],
    }),
  });
  if (!res.ok) throw new Error(`ollama ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const raw = data.message?.content ?? "";
  return { action: extractAction(raw), raw };
}
