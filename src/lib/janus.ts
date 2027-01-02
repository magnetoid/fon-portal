/** The line between the portal and Janus. Janus runs as a program of its own (see janus/README.md), and only this server can reach it. */
import { createPrivateKey, createPublicKey, randomBytes, randomUUID, sign, verify, type KeyObject } from "node:crypto";
import { stepOf, type JanusEvent, type JanusSource, type JanusTurn } from "@/data/janus";
import { isRecord } from "@/data/shared-work";
import { hashOf } from "./links";
import { asOutside } from "./outside";
import type { Me } from "./supabase";

/** Must match janus/config.yaml. */
const ISSUER = "https://portal.freaks-of-nature", AUDIENCE = "janus-portal", FON = "fon";
/** A little longer than Janus may work on one message. */
export const PASS_SECONDS = 330;
type Line = { url: string; key: string; model: string; secret: KeyObject };
let known: { from: string; line: Line } | null = null;
/** Nothing when Janus is not set up on this server. Half a setup is a mistake and stays closed. */
export function janusLine(): Line | null {
  const { JANUS_URL: url, JANUS_API_KEY: key, JANUS_PRIVATE_KEY: pem, JANUS_MODEL: model = "" } = process.env;
  if (!url || !key || !pem || !asOutside()) return null;
  if (known?.from !== pem + url + key) known = { from: pem + url + key, line: { url: url.replace(/\/$/, ""), key, model, secret: createPrivateKey(Buffer.from(pem, "base64")) } };
  return known.line;
}

/* ---------- The pass: who asks, for one message ---------- */

const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
const ES256 = (key: KeyObject) => ({ key, dsaEncoding: "ieee-p1363" as const });
/** The database knows a pass by this, and never gets the pass itself. It differs from the hash of a key for agents. */
export const passHash = (id: string) => hashOf(`janus ${id}`);
export const newPassId = () => randomBytes(32).toString("base64url");
export function makePass({ secret }: Line, personId: string, id: string, now = Date.now()): string {
  const at = Math.floor(now / 1000), body = `${part({ alg: "ES256", typ: "JWT" })}.${part({ iss: ISSUER, aud: AUDIENCE, sub: personId, org_id: FON, jti: id, iat: at, exp: at + PASS_SECONDS })}`;
  return `${body}.${sign("sha256", Buffer.from(body), ES256(secret)).toString("base64url")}`;
}
/** The person and the id in a pass that this portal signed and that still works. */
export function readPass({ secret }: Line, pass: string, now = Date.now()): { person: string; id: string } | null {
  const [head, body, signature, more] = pass.split(".");
  if (!head || !body || !signature || more !== undefined || pass.length > 2000) return null;
  try {
    const read = (x: string) => JSON.parse(Buffer.from(x, "base64url").toString()) as Record<string, unknown>;
    if (read(head).alg !== "ES256" || !verify("sha256", Buffer.from(`${head}.${body}`), ES256(createPublicKey(secret)), Buffer.from(signature, "base64url"))) return null;
    const c = read(body);
    return c.iss === ISSUER && c.aud === AUDIENCE && c.org_id === FON && typeof c.exp === "number" && c.exp > now / 1000 && typeof c.sub === "string" && typeof c.jti === "string" ? { person: c.sub, id: c.jti } : null;
  } catch { return null; }
}

/* ---------- Asking Janus ---------- */

const DOWN = "Janus does not answer right now. Your message is kept. Try again in a minute.";
export class JanusProblem extends Error { constructor(why: string, readonly code = "") { super(why); } }
/** What Janus says about a problem, in our own words. */
const WHY: Record<string, string> = {
  session_busy: "Janus is still answering in this conversation. Wait, or stop it first.", too_many_runs: "Janus already works on other messages of yours. Wait until one is done.", daily_token_limit: "You have used what one person may use in a day. It starts again tomorrow.",
  run_time_limit: "This took too long. Ask for less at a time.", token_limit: "This was too much for one message. Ask for less at a time.", turn_limit: "This took too many steps. Ask for less at a time.", user_pass_expired: "This took too long. Ask for less at a time.",
  model_error: "The AI model gave no usable answer. Try again.", server_busy: "Janus is busy. Try again in a minute.", server_stopping: "Janus is starting again. Try again in a minute.", cancelled: "",
};
const whyOf = (code: unknown) => (typeof code === "string" && Object.hasOwn(WHY, code) ? WHY[code] : DOWN);
async function ask(line: Line, pass: string, path: string, init: RequestInit = {}, wait = 15_000): Promise<Response> {
  const r = await fetch(line.url + path, { ...init, redirect: "error", signal: AbortSignal.timeout(wait), headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers as Record<string, string>), Authorization: `Bearer ${line.key}`, "X-Janus-User-Pass": pass } }).catch((e: unknown) => {
    console.error("Janus cannot be reached", e instanceof Error ? e.name : ""); throw new JanusProblem(DOWN);
  });
  if (r.ok) return r;
  const said = (await r.json().catch(() => null)) as { error?: { code?: string } } | null, code = said?.error?.code ?? "";
  // A wrong key or a wrong setting is ours to repair, so it belongs in the log.
  if (r.status === 401 || r.status >= 500) console.error(`Janus refused: ${r.status} ${code.slice(0, 60)}`);
  throw new JanusProblem(whyOf(code), code);
}
export const answers = async (line: Line) => !!(await fetch(`${line.url}/health`, { signal: AbortSignal.timeout(4000), cache: "no-store" }).catch(() => null))?.ok;
/** Only tidies up in Janus. What the person sees is gone already, so a failure here is only noted. */
export async function forgetSession(line: Line, me: Me, session: string) {
  await ask(line, makePass(line, me.id, newPassId()), `/api/sessions/${encodeURIComponent(session)}`, { method: "DELETE" }).catch((e: JanusProblem) => { if (e.code !== "not_found") console.error("A conversation stayed in Janus"); });
}
export async function stopRun(line: Line, me: Me, run: string) { await ask(line, makePass(line, me.id, newPassId()), `/v1/runs/${encodeURIComponent(run)}/stop`, { method: "POST" }); }

/* ---------- One answer ---------- */

type Live = { step: string; text: string; sources: JanusSource[]; heard: Set<(e: JanusEvent | null) => void> };
/** Answers in the making, by the id of the turn. One server makes them all. */
const live = ((globalThis as { fonJanus?: Map<string, Live> }).fonJanus ??= new Map<string, Live>());
export const liveTurn = (id: string) => live.get(id);
export function sawFor(turn: string, s: JanusSource) { const l = live.get(turn); if (l && l.sources.length < 20 && !l.sources.some((x) => x.title === s.title && x.href === s.href)) l.sources.push(s); }

type Ended = { state: JanusTurn["state"]; answer: string; problem: string; tokens: number };
/** The end of a run, as an event or as its status. Nothing while it still works. */
export function endOf(x: unknown): Ended | null {
  if (!isRecord(x)) return null;
  const name = String(x.status ?? x.event ?? "").replace(/^run\./, ""), usage = isRecord(x.usage) ? Number(x.usage.total_tokens) : 0, tokens = Number.isSafeInteger(usage) && usage > 0 && usage < 2 ** 31 ? usage : 0, answer = typeof x.output === "string" ? x.output.trim() : "";
  if (name === "completed" || name === "waiting_for_approval") return answer ? { state: "answered", answer, problem: "", tokens } : { state: "failed", answer: "", problem: WHY.model_error, tokens };
  if (name === "cancelled") return { state: "stopped", answer: "", problem: "", tokens };
  return name === "failed" ? { state: "failed", answer: "", problem: whyOf(isRecord(x.error) ? x.error.code : ""), tokens } : null;
}
async function* lines(body: ReadableStream<Uint8Array>) {
  let rest = "";
  for await (const chunk of body.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>) as unknown as AsyncIterable<string>) {
    const all = (rest + chunk).split("\n"); rest = all.pop()!;
    yield* all;
  }
}
export type Job = { turn: string; session: string | null; text: string; rules: string; passId: string; me: Me };
/** Starts the work and keeps at it until the end is saved, whether or not the page still listens. */
export function work(line: Line, job: Job, finished: () => Promise<JanusTurn | null>): ReadableStream<Uint8Array> {
  const here: Live = { step: "", text: "", sources: [], heard: new Set() }, db = asOutside()!, hash = passHash(job.passId), pass = makePass(line, job.me.id, job.passId);
  live.set(job.turn, here);
  const tell = (e: JanusEvent | null) => here.heard.forEach((f) => f(e));
  async function run(): Promise<Ended> {
    const start = (session_id: string | null) => ask(line, pass, "/v1/runs", { method: "POST", headers: { "Idempotency-Key": job.turn }, body: JSON.stringify({ input: job.text, instructions: job.rules, ...(session_id ? { session_id } : {}) }) });
    // Janus may have lost the conversation. The person still gets an answer.
    const started = await start(job.session).catch((e: JanusProblem) => { if (e.code === "not_found" && job.session) return start(null); throw e; });
    const { run_id, session_id } = (await started.json()) as { run_id: string; session_id: string };
    const noted = await db.rpc("janus_started", { hash, run: run_id, session: session_id });
    if (noted.error) console.error("The start of an answer was not noted", noted.error.code);
    const stream = await ask(line, pass, `/v1/runs/${encodeURIComponent(run_id)}/events`, {}, PASS_SECONDS * 1000);
    for await (const l of lines(stream.body!)) {
      if (!l.startsWith("data: ")) continue;
      const e = JSON.parse(l.slice(6)) as Record<string, unknown>, end = endOf(e);
      if (end) return end;
      if (e.event === "message.delta" && typeof e.delta === "string") { here.step = ""; here.text += e.delta; tell({ text: e.delta }); }
      // What it said before it looked something up is not the answer.
      if (e.event === "tool.started") { here.text = ""; here.step = stepOf(String(e.tool)); tell({ fresh: true }); tell({ step: here.step }); }
      if (e.event === "error") throw new JanusProblem(whyOf(isRecord(e.error) ? e.error.code : ""));
    }
    throw new JanusProblem(DOWN);
  }
  void run().catch((e: unknown): Ended => {
    if (!(e instanceof JanusProblem)) console.error("An answer of Janus broke off", e instanceof Error ? e.name : "");
    return { state: "failed", answer: "", problem: e instanceof JanusProblem && e.message ? e.message : DOWN, tokens: 0 };
  }).then((end) => close(line, job.turn, end, here.sources)).then(finished).then((turn) => { if (turn) tell({ end: turn }); }).catch(() => console.error("The end of an answer was not saved")).finally(() => { live.delete(job.turn); tell(null); });

  const text = new TextEncoder();
  let hear: (e: JanusEvent | null) => void;
  return new ReadableStream({
    start(c) { hear = (e) => { if (e) c.enqueue(text.encode(`${JSON.stringify(e)}\n`)); else { here.heard.delete(hear); c.close(); } }; here.heard.add(hear); },
    cancel() { here.heard.delete(hear); },
  });
}
async function close(line: Line, turn: string, end: Ended, sources: JanusSource[]) {
  const save = () => asOutside()!.rpc("janus_ended", { turn, new_state: end.state, said: end.answer, why: end.problem, used_model: line.model, used: end.tokens, read_records: sources });
  let { error } = await save();
  if (error) { await new Promise((go) => setTimeout(go, 2000)); ({ error } = await save()); }
  if (error) throw new Error("janus_ended");
}
/** The portal was started again while Janus worked. Janus still knows how it ended. */
export async function catchUp(line: Line, me: Me, turn: string, run: string | null) {
  if (live.has(turn)) return;
  let end: Ended | null = { state: "failed", answer: "", problem: "No answer came. Ask again.", tokens: 0 };
  if (run) {
    try { end = endOf(await (await ask(line, makePass(line, me.id, newPassId()), `/v1/runs/${encodeURIComponent(run)}`)).json()); } catch (e) { if ((e as JanusProblem).code !== "not_found") return; }
  }
  if (end) await close(line, turn, end, []).catch(() => console.error("The end of an answer was not saved"));
}
export const newTurn = randomUUID;
