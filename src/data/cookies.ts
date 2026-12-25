/** What a visitor allows on the public website. Everything beyond the necessary is off until they say yes. */
export const KINDS = [
  { id: "stats", label: "Statistics", text: "Which pages people read, so we can make them better." },
  { id: "ads", label: "Advertising", text: "Which advert brought you here, and adverts for our events on other websites." },
] as const;
export type Kind = (typeof KINDS)[number]["id"];
/** Raise this when a kind is added or changes its meaning. Everybody is asked again. */
export const LIST = 1;
export const DAYS = 180;
export type Choice = { list: number; at: string; stats: boolean; ads: boolean };

/** True when there is no answer, when the answer is old, or when it was about another list. */
export const mustAsk = (c: Choice | null, now: number) => !c || c.list !== LIST || now - Date.parse(c.at) > DAYS * 86_400_000;
/** The one question every measuring tag has to ask before it runs. No answer means no. */
export const allows = (c: Choice | null, kind: Kind, now: number) => !mustAsk(c, now) && c![kind];
export const choose = (yes: Record<Kind, boolean>, now: number): Choice => ({ list: LIST, at: new Date(now).toISOString(), stats: yes.stats, ads: yes.ads });
