/**
 * What visitors get from the database: releases that are public now, open roles and the opening hours.
 * Pictures and films come only when their permission for the website holds today. It becomes the same shape that the pages already read, so a page cannot tell where its words come from.
 */
import { ADDRESS } from "./files";
import type { Vacancy } from "./hiring";
import { answerFor, topicOf } from "./service";
import type { Knowledge } from "./settings";
import { factsOf, listed, type EventContent, type PageContent, type PostContent, type Website } from "./website";

export type PublicJob = Pick<Vacancy, "code" | "title" | "description" | "requirements" | "location" | "contract" | "start" | "end" | "closes" | "fee" | "per" | "questions" | "contact">;
export type PublicSite = {
  /** Something was published at least once. Until then visitors see the sample. */ started: boolean;
  /** A role was open at least once. */ hiring: boolean;
  pages: { id: string; n: number; content: PageContent }[];
  events: { id: string; scope: string; n: number; at: string; content: EventContent }[];
  posts: { id: string; scope: string; n: number; at: string; content: PostContent }[];
  seasons: { n: number; title: string }[];
  recordings: { id: string; eventId: string; artist: string; link: string }[];
  jobs: PublicJob[];
  hours: { from: number; to: number } | null;
  /** What the public pages show. Empty addresses where a file is no picture or no film. */ files: { assetId: string; n: number; picture: string; film: string }[];
};
/** Files of the portal get an address that visitors may open. Other addresses stay as they are. */
export const publicAddress = (link: string) => { const m = ADDRESS.exec(link); return m ? `/website/files/${m[1]}/${m[2] ?? ""}` : link; };

const nobody = { by: "", at: "" };
const doc = <C>(x: { id: string; n: number; content: C; scope?: string; at?: string }) => ({ id: x.id, scope: x.scope ?? "company", ownerId: "", draft: x.content, live: x.n, log: [], releases: [{ n: x.n, content: x.content, note: "", restored: null, by: "", at: x.at ?? "" }] });
export const toWebsite = (p: PublicSite): Website => ({
  pages: p.pages.map((x) => doc(x)), events: p.events.map((x) => doc(x)), posts: p.posts.map((x) => ({ ...doc(x), pressId: "" })), seasons: p.seasons,
  recordings: p.recordings.map((r) => ({ ...r, ownerId: "", verified: nobody })),
});
/** Nothing here says who hires, or how many places there are. */
export const toJobs = (p: PublicSite): Vacancy[] => p.jobs.map((j) => ({ ...j, id: j.code, scope: "", teamId: "", places: 1, ownerId: "", state: "open" }));

export type VisitorTalk = { scope: string; people: boolean; lines: { from: "guest" | "assistant" | "staff"; text: string; at: string }[] };
export type Question = { key: string; /** An event of the website, "other", or nothing yet. */ about: string; text: string };
export const TALK_KEY = /^[A-Za-z0-9_-]{43}$/;
export const isQuestion = (x: unknown): x is Question => {
  const q = x as Question | null;
  return !!q && typeof q === "object" && typeof q.key === "string" && TALK_KEY.test(q.key) && typeof q.about === "string" && q.about.length <= 80 && typeof q.text === "string" && !!q.text.trim() && q.text.length <= 2000;
};
/** The answer of the assistant, from what is public right now, or a sentence why there is none. */
export function answerVisitor(p: PublicSite, knowledge: Knowledge[], q: Question, today: string) {
  const event = listed(toWebsite(p), today).find((e) => e.id === q.about);
  if (!event && q.about !== "other" && q.about) return "This page is not public any more. Choose what it is about again.";
  if (!event && !q.about && !topicOf(q.text)) return "Choose the event first, so the answer is the right one.";
  const scope = event ? event.scope || "company" : q.about ? "company" : "";
  return { place: scope, page: event ? `${event.c.name}, version ${event.n}` : "Shared pages", answer: answerFor([...knowledge, ...(event ? factsOf(event) : [])], scope, q.text, today) };
}
