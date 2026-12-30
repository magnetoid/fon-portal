"use client";

import Link from "next/link";
import { useState } from "react";
import { answer, ask, CHOICES, decisionFor, LEVELS, outdated, stepTitle, type Question } from "@/data/creative";
import { changeCreative } from "@/data/creative-store";
import { personName } from "@/data/work";
import { Area } from "../artists/parts";
import { DueText, When } from "../cases/parts";
import { FileLink } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, OPTIONS, SelectField } from "../work/fields";
import { CreativePage, useCreativeData } from "./parts";

export function DirectionScreen() {
  const d = useCreativeData("Creative direction");
  const { s, scope, work } = d;
  const [asking, setAsking] = useState(false);
  const [answering, setAnswering] = useState<Question | null>(null);
  const now = CHOICES.flatMap((x) => decisionFor(s, scope, x.id) ?? []);
  const history = s.decisions.filter((x) => x.scope === scope).toReversed();
  const questions = s.questions.filter((x) => x.scope === scope).sort((a, b) => Number(!!a.answer) - Number(!!b.answer));
  const flagged = s.pieces.filter((p) => p.scope === scope && outdated(s, p).length);
  return (
    <CreativePage d={d} title="Creative direction" note="What is decided, by whom, and what is still open." action={d.canEdit ? <button type="button" className="button button-primary" onClick={() => setAsking(true)}>Ask a question</button> : undefined}>
      {flagged.length ? <section className="panel" aria-label="Work to check"><h2>Work to check</h2><p>A choice changed after this work was made.</p><ul className="rows">{flagged.map((p) => <li key={p.id}><div><Link href={`/creative-production?piece=${p.id}&episode=${scope}`}><b>{work.find((w) => w.id === p.id)?.title ?? "Creative work"}</b></Link><small>{outdated(s, p).map(stepTitle).join(", ")}</small></div></li>)}</ul></section> : null}
      {LEVELS.map((l) => { const list = now.filter((x) => x.level === l.id); return list.length ? (
        <section key={l.id} className="panel" aria-label={l.label}>
          <h2>{l.label}</h2>
          <ul className="rows">{list.map((x) => <li key={x.stepId}><div><b>{stepTitle(x.stepId)}: {x.title}</b><p>{x.text}</p><small>Version {x.n} · {personName(x.by)}, <When at={x.at} />{x.reason ? ` · ${x.reason}` : ""} <FileLink link={s.ideas.find((i) => i.id === x.ideaId)?.link ?? ""}>Open the design</FileLink></small></div></li>)}</ul>
        </section>
      ) : null; })}
      {now.length ? null : <p className="empty">Nothing is decided yet. Start in <Link href={`/episode-dna?episode=${scope}`}>Episode DNA</Link>.</p>}
      <section className="panel" aria-label="Open questions">
        <h2>Questions</h2>
        {questions.length ? <ul className="rows">{questions.map((x) => <li key={x.id}><div><b>{x.text}</b>{x.answer ? <p>{x.answer.text}</p> : null}<small>{x.answer ? <>{personName(x.answer.by)}, <When at={x.answer.at} /></> : <>{personName(x.ownerId)} finds the answer · <DueText due={x.due} /></>}</small></div>{!x.answer && d.canEdit ? <button type="button" className="button button-small" onClick={() => setAnswering(x)}>Answer</button> : null}</li>)}</ul> : <p className="quiet">None.</p>}
      </section>
      {history.length ? <details className="panel finance-more"><summary>All decisions ({history.length})</summary><ul className="rows">{history.map((x) => <li key={`${x.stepId} ${x.n}`}><div><b>{stepTitle(x.stepId)}, version {x.n}: {x.title}</b><small>{personName(x.by)}, <When at={x.at} />{x.reason ? ` · ${x.reason}` : ""}</small></div></li>)}</ul></details> : null}
      {asking ? <FormModal title="Ask a question" saveLabel="Ask" initial={{ text: "", ownerId: "", due: null as string | null }} onClose={() => setAsking(false)} onSave={(r) => changeCreative((x, act) => ask(x, { ...r, scope }, act))}>{(r, set) => <><Area label="Question" value={r.text} onChange={(text) => set({ text })} /><div className="record-fields two"><SelectField label="Who finds the answer" value={r.ownerId} empty="Choose" options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} /><DateField label="By" value={r.due} onSave={(due) => set({ due })} /></div></>}</FormModal> : null}
      {answering ? <FormModal title="Answer" initial={{ text: "" }} onClose={() => setAnswering(null)} onSave={(r) => changeCreative((x, act) => answer(x, answering.id, r.text, act))}>{(r, set) => <><p>{answering.text}</p><Area label="Answer" value={r.text} onChange={(text) => set({ text })} /></>}</FormModal> : null}
    </CreativePage>
  );
}
