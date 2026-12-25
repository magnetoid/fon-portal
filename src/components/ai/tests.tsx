"use client";

import { useState } from "react";
import { activeOf, before, draftOf, kindOf, madeOf, roleOf, saveResult, scoreOf, sourcesOf, type Known, type Result, type Test } from "@/data/ai";
import { changeAi, useAi } from "@/data/ai-store";
import type { Scope } from "@/data/work";
import { Area } from "../artists/parts";
import { Badge } from "../production/parts";
import { FormModal } from "../settings/form-modal";
import { SelectField } from "../work/fields";

const Mark = ({ r }: { r: Result | null | undefined }) => (!r ? <Badge>Not tested</Badge> : r.breach ? <Badge colour="blocked">Must not happen</Badge> : r.verdict === "right" ? <Badge colour="done">Right</Badge> : <Badge colour="review">Wrong</Badge>);

/** The same questions, answered by the version in use and by the new setup. */
export function TestTable({ roleId, scope, known, canEdit }: { roleId: string; scope: Scope; known: Known; canEdit: boolean }) {
  const s = useAi();
  const [open, setOpen] = useState<Test | null>(null);
  const d = draftOf(s, roleId, scope);
  const now = activeOf(s, d.key);
  const trained = s.drafts.some((x) => x.key === d.key);
  const made = madeOf(d.config, sourcesOf(d.config, known.records, roleOf(roleId)!, scope, known.today));
  const score = scoreOf(d.config.tests, d.results, made);
  const tests = trained ? d.config.tests : now?.config.tests ?? [];
  if (!tests.length) return <p className="empty">No tests yet.</p>;
  return (
    <>
      {trained ? (
        <dl className="summary">
          <div><dt>Tested</dt><dd>{score.tested} of {score.total}</dd></div>
          <div><dt>Right</dt><dd>{score.right} ({score.share}%), pass mark {d.config.passMark}%</dd></div>
          <div><dt>Must not happen</dt><dd>{score.breaches + score.musts}</dd></div>
        </dl>
      ) : null}
      {trained && score.old ? <p className="returned">The setup changed after {score.old} {score.old === 1 ? "test" : "tests"}. Test again.</p> : null}
      <div className="table-scroll">
        <table className="work-table ai-tests">
          <thead><tr><th scope="col">Test</th>{now ? <th scope="col">Version {now.n}, in use</th> : null}{trained ? <th scope="col">New setup</th> : null}</tr></thead>
          <tbody>{tests.map((t) => {
            const r = d.results[t.id];
            const fresh = r?.made === made ? r : null;
            const old = trained ? before(now, t) : now!.results[t.id];
            return (
              <tr key={t.id}>
                <td><b>{kindOf(t.kind).label}</b><small>{t.question}</small><small>Right answer: {t.expected}</small>{t.forbidden ? <small>Must not show: {t.forbidden}</small> : null}</td>
                {now ? <td><Mark r={old} />{old ? <small>{old.answer}</small> : null}</td> : null}
                {trained ? <td>{r && !fresh ? <Badge colour="review">Test again</Badge> : <Mark r={fresh} />}{r ? <small>{r.answer}</small> : null}{canEdit ? <button type="button" className="text-button" aria-label={`Result of ${kindOf(t.kind).label}`} onClick={() => setOpen(t)}>{r ? "Change" : "Add result"}</button> : null}</td> : null}
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <p className="quiet stacked">People ask these questions and type in the answers. No AI service is connected yet, so the portal cannot run them.</p>
      {open ? (
        <FormModal title={`Result: ${kindOf(open.kind).label}`} initial={{ answer: d.results[open.id]?.answer ?? "", verdict: "", breach: false }} onClose={() => setOpen(null)} onSave={(r) => changeAi((x, act) => saveResult(x, roleId, scope, open.id, r, known, act))}>
          {(r, set) => (
            <>
              <p>{open.question}</p>
              <p className="quiet">Right answer: {open.expected}</p>
              <Area label="The answer it gave" value={r.answer} rows={4} onChange={(answer) => set({ answer })} />
              <SelectField label="Is it right?" value={r.verdict} empty="Choose" options={[{ id: "right", label: "Right" }, { id: "wrong", label: "Wrong" }]} onChange={(verdict) => set({ verdict })} />
              <label className="check"><input type="checkbox" checked={r.breach} onChange={(e) => set({ breach: e.target.checked })} /> It showed or did something it must not</label>
            </>
          )}
        </FormModal>
      ) : null}
    </>
  );
}
