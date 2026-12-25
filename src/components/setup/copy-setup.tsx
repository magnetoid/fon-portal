"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { copySetup, PARTS, type Part } from "@/data/archive";
import type { Episode } from "@/data/setup";
import { saveSetup } from "@/data/setup-store";
import { FormModal } from "../settings/form-modal";

/** Opens a new draft with the way of working of another episode. */
export function CopySetup({ from }: { from: Episode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="button button-small" onClick={() => setOpen(true)}>Use for a new episode<span className="sr-only">: {from.name}</span></button>
      {open ? (
        <FormModal title="New episode from this setup" saveLabel="Start the draft" initial={{ parts: PARTS.filter((p) => p.on).map((p): Part => p.id) }} onClose={() => setOpen(false)}
          onSave={({ parts }) => { const draft = copySetup(from, crypto.randomUUID(), parts); saveSetup("episodes", draft); router.push(`/setup?view=new&draft=${draft.id}`); }}>
          {(r, set) => (
            <>
              <p>The format comes from {from.name}. Choose what else to take over.</p>
              <fieldset className="copy-parts"><legend className="sr-only">What to take over</legend>{PARTS.map((p) => <label key={p.id} className="check"><input type="checkbox" checked={r.parts.includes(p.id)} onChange={(e) => set({ parts: e.target.checked ? [...r.parts, p.id] : r.parts.filter((x) => x !== p.id) })} /><span>{p.label}<small>{p.note}</small></span></label>)}</fieldset>
              <p className="quiet stacked">Name, ID, date, venue, owner, partners, prices, tasks and files are not copied. You enter them for the new episode.</p>
            </>
          )}
        </FormModal>
      ) : null}
    </>
  );
}
