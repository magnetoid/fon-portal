"use client";

import { mayTake } from "@/data/me";
import { CURRENT_PERSON_ID, type WorkItem } from "@/data/work";
import { updateWork } from "@/data/work-store";
import { toast } from "../toast";

/** For work that nobody owns. One click makes it yours. */
export function TakeIt({ item }: { item: WorkItem }) {
  if (!mayTake(item)) return null;
  return <button type="button" className="button button-small take-it" onClick={() => { updateWork(item.id, { ownerId: CURRENT_PERSON_ID }); toast("It is yours now"); }}>Take it<span className="sr-only">: {item.title}</span></button>;
}
