"use client";

import { endingSoon, type Ends } from "@/data/access-end";
import { formatDate } from "@/data/work";
import { useToday } from "@/data/work-store";
import { DateField } from "../work/fields";

type Place = { id: string; label: string };

/** The last day in each place that somebody can open. Empty is without an end. */
export function LastDays({ places, ends = {}, onChange }: { places: Place[]; ends?: Ends; onChange: (ends: Ends) => void }) {
  if (!places.length) return null;
  return (
    <>
      <h3>Last day</h3>
      <p className="quiet">For somebody who works with you for a while. After this day the place closes for them by itself, and their work and history stay. Leave it empty for no end.</p>
      <div className="record-fields">
        {places.map((s) => <DateField key={s.id} label={`Last day in ${s.label}`} value={ends[s.id] ?? null} onSave={(day) => { const { [s.id]: _old, ...others } = ends; onChange(day ? { ...others, [s.id]: day } : others); }} />)}
      </div>
    </>
  );
}

export function EndingSoon({ people, places }: { people: { name: string; ends?: Ends; active: boolean }[]; places: Place[] }) {
  const today = useToday(), soon = endingSoon(people.filter((p) => p.active), places, today);
  if (!soon.length) return null;
  return <p className="quiet">Access that ends in the next two weeks: {soon.map((x) => `${x.name}, ${x.place}, ${formatDate(x.day, today)}`).join("; ")}.</p>;
}
