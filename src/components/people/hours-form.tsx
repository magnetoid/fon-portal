"use client";

import { enterHours, type HoursInput } from "@/data/hiring";
import { changeHiring } from "@/data/people-store";
import type { Answer } from "@/data/portal-actions";
import { FormModal } from "../settings/form-modal";
import { NumberField, TextField } from "../work/fields";
import { FileField } from "../work/file-field";

/** One record for each shift. `send` is for the outside person who enters their own hours. */
export function HoursForm({ shift, x, send, onClose }: { shift: { id: string; start: string; end: string }; x: HoursInput | null; send?: (input: HoursInput) => Answer; onClose: () => void }) {
  const initial: HoursInput = x ? { start: x.start, end: x.end, pause: x.pause, expenses: x.expenses, receipt: x.receipt, note: x.note } : { start: shift.start, end: shift.end, pause: 0, expenses: 0, receipt: "", note: "" };
  return (
    <FormModal title="Worked hours" initial={initial} saveLabel="Send for approval" onClose={onClose} onSave={send ?? ((input) => changeHiring((now, act, all) => enterHours(now, all, shift.id, input, act)))}>
      {(r, set) => (
        <div className="record-fields two">
          <TextField label="Started, local time" type="datetime-local" value={r.start} onChange={(v) => set({ start: v })} />
          <TextField label="Ended, local time" type="datetime-local" value={r.end} onChange={(end) => set({ end })} />
          <NumberField label="Breaks, minutes" min={0} value={r.pause} onChange={(pause) => set({ pause: pause ?? 0 })} />
          <NumberField label="Expenses, EUR" min={0} step="0.01" value={r.expenses} onChange={(expenses) => set({ expenses: expenses ?? 0 })} />
          <FileField label="Link to the receipt" value={r.receipt} onChange={(receipt) => set({ receipt })} />
          <TextField label="Note" value={r.note} onChange={(note) => set({ note })} />
        </div>
      )}
    </FormModal>
  );
}
