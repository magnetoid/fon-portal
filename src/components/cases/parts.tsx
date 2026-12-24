"use client";

import { STATE_LABELS, progress, type Case, type ItemState } from "@/data/cases";
import { dueLabel } from "@/data/work";
import { useToday } from "@/data/work-store";

export const caseHref = (id: string, tab?: string) => ({ pathname: "/cases", query: { case: id, ...(tab ? { tab } : {}) } });

const COLOURS: Record<ItemState, string> = { requested: "", submitted: "review", returned: "blocked", accepted: "done", waived: "" };
export const StateBadge = ({ state }: { state: ItemState }) => <span className={`badge badge-${COLOURS[state]}`}>{STATE_LABELS[state]}</span>;

export const Progress = ({ of }: { of: Pick<Case, "items"> }) => <ProgressBar {...progress(of)} />;
export function ProgressBar({ accepted, needed, waived }: ReturnType<typeof progress>) {
  return (
    <span className="progress">
      <progress aria-label="Items accepted" value={accepted} max={needed || 1} />
      <span>{accepted} of {needed} accepted{waived ? ` · ${waived} not needed` : ""}</span>
    </span>
  );
}

export function DueText({ due }: { due: string | null }) {
  const today = useToday();
  if (!due) return null;
  const late = !!today && due < today;
  return <span className={late ? "due due-late" : "due"}>{dueLabel(due, today)}{late ? " · overdue" : ""}</span>;
}

/** The server does not know the reader's time zone, so the time appears in the browser. */
export function When({ at }: { at: string }) {
  const today = useToday();
  return <time dateTime={at}>{today ? new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}</time>;
}
