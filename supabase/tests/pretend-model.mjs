/** Stands in for the AI model, so the tests run the real Janus without paying anybody. It does what the message says: “call <tool> <json>”, “wait <seconds>” or “say <text>”. */
import { createServer } from "node:http";

const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => x.text ?? "").join("") : "");
const STORY = {
  "What is late this week?": { calls: [["find_tasks", '{"open":true}']], text: ([t]) => `**${t.shown?.length ?? 0} tasks** are open in your events. These come first:\n\n${(t.shown ?? []).slice(0, 3).map((x) => `- [${x.title}](${x.link}), due ${x.due ?? "not set"}`).join("\n")}\n\nThe first one has no owner. Shall I prepare a change?` },
  "Add a task to call the venue about the doors, due 12 March.": { calls: [["save_task", '{"title":"Call the venue about the doors","event":"s2-e03","due":"2027-03-12","brief":"Ask when the crew can come in, and who opens."}']], text: () => "I prepared the task. Look at it below and save it if it is right." },
};
let last = null;
function reply(messages) {
  const at = messages.findLastIndex((m) => m.role === "user"), asked = textOf(messages[at].content).trim(), seen = messages.slice(at + 1).filter((m) => m.role === "tool").map((m) => textOf(m.content));
  // Two messages in plain words, for pictures of the screen.
  const story = STORY[asked];
  if (story) return seen.length < story.calls.length ? { calls: [story.calls[seen.length]] } : { text: story.text(seen.map((t) => { try { return JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { return {}; } })) };
  const calls = asked.split("\n").map((l) => /^call (\w+) ?(.*)$/.exec(l)).filter(Boolean);
  if (seen.length < calls.length) return { calls: [[calls[seen.length][1], calls[seen.length][2] || "{}"]] };
  if (calls.length) return { text: seen.join("\n") };
  return { text: asked.replace(/^(say|wait \d+) ?/, "") || "Yes." };
}
createServer(async (q, a) => {
  let body = ""; for await (const x of q) body += x;
  const json = (x) => { a.writeHead(200, { "Content-Type": "application/json" }); a.end(JSON.stringify(x)); };
  if (q.url === "/test/last") return json(last);
  if (q.method !== "POST") return json({ object: "list", data: [{ id: "pretend", object: "model" }] });
  const b = JSON.parse(body), r = reply(b.messages);
  last = { system: b.messages.filter((m) => m.role === "system").map((m) => textOf(m.content)).join("\n"), turns: b.messages.filter((m) => m.role !== "system").length, tools: (b.tools ?? []).map((t) => t.function.name), headers: Object.keys(q.headers) };
  const wait = /^wait (\d+)/.exec(textOf(b.messages.at(-1).content));
  if (wait) await new Promise((go) => setTimeout(go, Number(wait[1]) * 1000));
  const tool_calls = r.calls?.map(([name, args], index) => ({ index, id: `call_${b.messages.length}_${index}`, type: "function", function: { name, arguments: args } }));
  const base = { id: "x", created: 1, model: "pretend" }, usage = { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 }, finish_reason = tool_calls ? "tool_calls" : "stop";
  if (!b.stream) return json({ ...base, object: "chat.completion", usage, choices: [{ index: 0, finish_reason, message: { role: "assistant", content: r.text ?? "", ...(tool_calls ? { tool_calls } : {}) } }] });
  a.writeHead(200, { "Content-Type": "text/event-stream" });
  const send = (x) => a.write(`data: ${JSON.stringify({ ...base, object: "chat.completion.chunk", ...x })}\n\n`);
  if (tool_calls) send({ choices: [{ index: 0, delta: { role: "assistant", content: "", tool_calls }, finish_reason: null }] });
  else for (const part of r.text.match(/[\s\S]{1,40}/g) ?? []) send({ choices: [{ index: 0, delta: { role: "assistant", content: part }, finish_reason: null }] });
  send({ choices: [{ index: 0, delta: {}, finish_reason }] }); send({ choices: [], usage });
  a.end("data: [DONE]\n\n");
}).listen(8081);
