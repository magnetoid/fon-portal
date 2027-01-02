"use client";

import { useCallback, useEffect, useState } from "react";
import type { JanusSettings } from "@/data/janus";
import { isSignedIn } from "@/data/me";
import { personName } from "@/data/work";
import { Problem } from "../purchases/parts";
import { TextField } from "../work/fields";
import { askPortal } from "./google-access";

const MILLION = 1_000_000, shown = (n: number) => `${(n / MILLION).toLocaleString("en-GB", { maximumFractionDigits: 1 })} million`;
/** Switches Janus on for everybody, with a limit for the month, and shows who used how much. */
export function JanusAccess() {
  const on = isSignedIn();
  const [s, setS] = useState<JanusSettings | null>(null), [most, setMost] = useState(""), [problem, setProblem] = useState(""), [busy, setBusy] = useState(false), [done, setDone] = useState("");
  const call = useCallback(async (body?: object) => {
    const r = await askPortal<JanusSettings>("/api/janus/settings", body ? "PUT" : "GET", body);
    setProblem("problem" in r ? r.problem : "");
    if ("data" in r) { setS(r.data); setMost(String(r.data.monthTokens / MILLION)); }
    return "data" in r;
  }, []);
  useEffect(() => { if (on) void call(); }, [on, call]);
  async function save(turnOn: boolean, note: string) {
    const n = Math.round(Number(most.trim().replace(",", ".")) * MILLION);
    setDone("");
    if (!(n >= 100_000)) return setProblem("Enter the limit in millions of tokens, such as 20.");
    setBusy(true);
    if (await call({ on: turnOn, monthTokens: n })) setDone(note);
    setBusy(false);
  }
  const [label, look] = !s?.ready ? ["Not connected", "badge badge-review"] : !s.answers ? ["Does not answer", "badge badge-blocked"] : s.on ? ["On", "badge badge-done"] : ["Off", "badge"];
  return (
    <section className="panel" aria-labelledby="janus-access">
      <header>
        <div><h2 id="janus-access">Janus</h2><p>The assistant that everybody in the team can talk to. It reads only what the person who asks may read, and that person saves or refuses every change.</p></div>
        <span className={look}>{label}</span>
      </header>
      {on ? null : <p className="quiet">Janus works once sign-in is on. This is the sample portal.</p>}
      {s && !s.ready ? <p className="quiet">It still needs its own program on the server and a key for an AI model. Whoever looks after the server sets up both.</p> : null}
      {done ? <p role="status" className="notice">{done}</p> : null}
      <Problem text={problem} />
      {s ? (
        <form className="copy-line" noValidate onSubmit={(e) => { e.preventDefault(); void save(s.on, "The limit is saved."); }}>
          <TextField label="Limit for everybody in one month, in million tokens" value={most} onChange={setMost} />
          <button className="button" disabled={busy}>Save the limit</button>
          {s.ready ? <button type="button" className={s.on ? "button" : "button button-primary"} disabled={busy} onClick={() => void save(!s.on, s.on ? "Janus is off. Nobody can ask it now." : "Janus is on for everybody in the team.")}>{s.on ? "Switch Janus off" : "Switch Janus on"}</button> : null}
        </form>
      ) : null}
      {s ? <p className="quiet">Used this month: {shown(s.used)}. What Janus reads for somebody goes to the AI service{s.model ? ` (${s.model})` : ""}.</p> : null}
      {s?.use.length ? <details className="finance-more stacked"><summary>Who used it this month</summary><ul className="rows">{s.use.map((u) => <li key={u.personId}><div><b>{personName(u.personId)}</b><small>{u.messages} {u.messages === 1 ? "message" : "messages"}, {shown(u.tokens)} tokens</small></div></li>)}</ul></details> : null}
    </section>
  );
}
