"use client";

import Link from "next/link";
import { useState } from "react";
import { activeOf, addTest, aiHref, aiKey, close, isTest, itemsFor, mayBeTest, prepare, review, roleOf, runFor, stageOf, taskProblem, TEST_KINDS, testFrom, type Known, type Run, type Verdict } from "@/data/ai";
import { addTask, changeAi, useAi } from "@/data/ai-store";
import { useAccess } from "@/data/settings-store";
import { personName, type Scope } from "@/data/work";
import { useWork } from "@/data/work-store";
import { Area } from "../artists/parts";
import { useWorld } from "../assistant/world";
import { When } from "../cases/parts";
import { Badge } from "../production/parts";
import { FormModal } from "../settings/form-modal";
import { SelectField } from "../work/fields";
import { useWorkspace } from "../workspace";

const STATE: Record<Run["state"], [string, string]> = { draft: ["Read it", "review"], good: ["Usable", "done"], corrected: ["Corrected", "done"], wrong: ["Wrong", "blocked"], handed: ["Needs a person", "review"], returned: ["Came back", "review"], closed: ["Taken over", "done"], added: ["Task added", "done"] };
const ASK: Record<Exclude<Verdict, "good"> | "close", [title: string, label: string, save: string]> = {
  corrected: ["Correct the draft", "Corrected text", "Save correction"], wrong: ["The draft is wrong", "What is wrong?", "Save"],
  breach: ["It must never do this", "What did it show or do?", "Save and pause it"], close: ["Take it over", "What did you decide?", "Take over"],
};

export function WorkTab({ roleId, scope, known }: { roleId: string; scope: Scope; known: Known }) {
  const s = useAi();
  const viewer = useWorkspace().roleId;
  const may = useAccess(viewer);
  const { waiting } = useWorld(viewer, scope === "company" ? "global" : scope);
  const work = useWork();
  const [asking, setAsking] = useState<{ kind: keyof typeof ASK; run: Run } | null>(null);
  const [testing, setTesting] = useState<Run | null>(null);
  const [error, setError] = useState("");
  const role = roleOf(roleId)!;
  const key = aiKey(roleId, scope);
  const v = activeOf(s, key);
  const stage = stageOf(s, key);
  const canEdit = may("AI employees", scope, "edit");
  const items = v ? itemsFor(v, waiting) : [];
  const fresh = items.filter((x) => !runFor(s, key, x.id));
  const runs = s.runs.filter((r) => { const fn = role.places.find((p) => p.id === r.placeId)?.fn; return r.key === key && (!fn || may(fn, scope, "read")); }).reverse();
  const open = runs.filter((r) => ["draft", "handed", "returned"].includes(r.state) || (["good", "corrected"].includes(r.state) && !taskProblem(s, r, waiting, work, known)));
  const act = (problem: string) => setError(problem);
  const row = (r: Run) => (
    <li key={r.id} className="ai-run">
      <div>
        <span className="inline-actions wrap"><b>{r.item.title}</b> <Badge colour={STATE[r.state][1]}>{STATE[r.state][0]}</Badge></span>
        {r.text ? <p>{r.text}</p> : null}
        {r.was ? <p className="quiet">It wrote: {r.was}</p> : null}
        {r.note ? <p className={["handed", "returned", "wrong"].includes(r.state) ? "returned" : "quiet"}>{r.note}</p> : null}
        <small>Version {r.version} · <When at={r.at} /> · {r.read ? `Read by ${personName(r.read.by)}` : `For ${personName(r.toId)}`} · <Link href={r.item.href}>Open the record</Link>{r.taskId ? <> · <Link href={`/projects-tasks?record=${r.taskId}`}>Open the task</Link></> : null}</small>
        {canEdit && r.state === "draft" ? (
          <span className="inline-actions wrap">
            <button type="button" className="button button-small" onClick={() => act(changeAi((x, a) => review(x, r.id, "good", "", a)))}>Usable</button>
            {(["corrected", "wrong", "breach"] as const).map((kind) => <button key={kind} type="button" className="text-button" onClick={() => setAsking({ kind, run: r })}>{{ corrected: "Correct", wrong: "Wrong", breach: "Must not happen" }[kind]}</button>)}
          </span>
        ) : canEdit && ["handed", "returned"].includes(r.state) ? <button type="button" className="button button-small" onClick={() => setAsking({ kind: "close", run: r })}>Take over</button>
          : canEdit && ["good", "corrected"].includes(r.state) && !taskProblem(s, r, waiting, work, known) ? <button type="button" className="button button-small button-primary" onClick={() => act(addTask(r.id, waiting, work, known))}>Add as a task</button> : null}
        {canEdit && mayBeTest(r) ? isTest(s, r) ? <small>In the <Link href={aiHref(roleId, scope, "train")}>tests of the next version</Link></small> : <button type="button" className="text-button" aria-label={`Make a test of ${r.item.title}`} onClick={() => setTesting(r)}>Make it a test</button> : null}
      </div>
    </li>
  );
  const done = runs.filter((r) => !open.includes(r));
  return (
    <>
      {error ? <p role="alert" className="field-error">{error}</p> : null}
      <section className="panel" aria-label="For a person">
        <h2>For a person</h2>
        {open.length ? <ul className="rows">{open.map(row)}</ul> : <p className="empty">Nothing waits for a person.</p>}
      </section>
      <section className="panel" aria-label="Ready to prepare">
        <h2>Ready to prepare</h2>
        <p className="quiet">{!v ? "No version is in use." : stage === "paused" ? "It is paused." : "Work that waits now in the records it may read. Drafts follow portal rules, because no AI model is connected."}</p>
        {v && stage !== "paused" ? fresh.length ? <ul className="rows">{fresh.map((x) => (
          <li key={x.id}>
            <div><Link href={x.href}><b>{x.text}</b></Link><small>{x.title} · {x.who || personName(x.ownerId)}</small></div>
            {canEdit && v.config.rights.includes("draft") ? <button type="button" className="button button-small" aria-label={`Prepare ${x.text}: ${x.title}`} onClick={() => act(changeAi((st, a) => prepare(st, key, x, waiting, known, crypto.randomUUID(), a)))}>Prepare</button> : null}
          </li>
        ))}</ul> : <p className="empty">Nothing waits here.</p> : null}
      </section>
      {done.length ? <section className="panel" aria-label="Finished"><h2>Finished</h2><ul className="rows">{done.map(row)}</ul></section> : null}
      {testing ? (
        <FormModal title="Make it a test" saveLabel="Add the test" initial={testFrom(testing)} onClose={() => setTesting(null)} onSave={(t) => changeAi((x) => addTest(x, testing.id, t))}>
          {(t, set) => (
            <>
              <p>The next version has to answer this right before it is released. Take out names and other personal details.</p>
              <SelectField label="Kind" value={t.kind} options={TEST_KINDS} onChange={(kind) => set({ kind })} />
              <Area label="Question" rows={2} value={t.question} onChange={(question) => set({ question })} />
              <Area label="Right answer" rows={3} value={t.expected} onChange={(expected) => set({ expected })} />
              <Area label="Must not show (optional)" rows={2} value={t.forbidden} onChange={(forbidden) => set({ forbidden })} />
            </>
          )}
        </FormModal>
      ) : null}
      {asking ? (
        <FormModal title={ASK[asking.kind][0]} saveLabel={ASK[asking.kind][2]} initial={{ text: asking.kind === "corrected" ? asking.run.text : "" }} onClose={() => setAsking(null)}
          onSave={(r) => changeAi((x, a) => (asking.kind === "close" ? close(x, asking.run.id, r.text, a) : review(x, asking.run.id, asking.kind, r.text, a)))}>
          {(r, set) => <><p>{asking.run.item.title}</p><Area label={ASK[asking.kind][1]} rows={4} value={r.text} onChange={(text) => set({ text })} /></>}
        </FormModal>
      ) : null}
    </>
  );
}
