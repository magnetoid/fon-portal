/** Reading conversations with Janus as the person who had them. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChangeLine, JanusChange, JanusSource, JanusState, JanusTurn } from "@/data/janus";
import { janusLine, liveTurn } from "./janus";

type ChangeRow = { id: string; preview: { title: string; lines: ChangeLine[]; href: string }; state: JanusChange["state"]; problem: string };
export type TurnRow = { id: string; asked: string; at: string; state: JanusTurn["state"]; answer: string; problem: string; model: string; sources: JanusSource[]; run_id: string | null; janus_proposals: ChangeRow[] };
const COLUMNS = "id,asked,at,state,answer,problem,model,sources,run_id,janus_proposals(id,preview,state,problem)";

export const turnOf = (r: TurnRow): JanusTurn => {
  const now = r.state === "running" ? liveTurn(r.id) : undefined;
  return { id: r.id, asked: r.asked, at: r.at, state: r.state, answer: now?.text ?? r.answer, problem: r.problem, model: r.model, sources: r.sources, step: now?.step ?? "",
    changes: r.janus_proposals.map(({ preview, ...c }) => ({ ...c, ...preview })) };
};
export const turnsOf = (db: SupabaseClient, talk: string) => db.from("janus_turns").select(COLUMNS).eq("talk_id", talk).order("at").order("at", { referencedTable: "janus_proposals" }).limit(500).returns<TurnRow[]>();
export const oneTurn = (db: SupabaseClient, id: string) => db.from("janus_turns").select(COLUMNS).eq("id", id).order("at", { referencedTable: "janus_proposals" }).returns<TurnRow[]>();
export async function stateOf(db: SupabaseClient): Promise<{ state: JanusState } | { error: { code: string; message: string }; status: number }> {
  const { data, error, status } = await db.rpc("janus_state"), line = janusLine();
  return error ? { error, status } : { state: { ...(data as Omit<JanusState, "ready" | "model">), ready: !!line, model: line?.model ?? "" } };
}
