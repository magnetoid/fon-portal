"use client";

/** What somebody outside does, on the records in this browser. Staff rehearse with it, and the samples work with it. */
import { changeArtists, getArtists } from "./artists-store";
import { PARTY, type Act } from "./cases";
import { changeCase, getCases } from "./cases-store";
import { changeCommercial } from "./commercial-store";
import { changeGrowth, shownNow } from "./growth-store";
import { changeBoth, changeHiring, getHiring } from "./people-store";
import { saveDraft, type Draft, type Sources } from "./portal";
import { ACTIONS, type Do } from "./portal-actions";
import { getProduction } from "./production-store";
import { changePurchasing, getPurchasing } from "./purchases-store";
import { getEpisodes } from "./setup-store";
import { todayHere } from "./work-store";

const sources = (): Sources => {
  const { portal, commercial, finance } = shownNow();
  return { portal, commercial, finance, cases: getCases(), hiring: getHiring(), artists: getArtists(), purchasing: getPurchasing(), production: getProduction(), episodes: getEpisodes() };
};
export const doHere: Do = (name, target, input) => {
  const { on, run } = ACTIONS[name], today = todayHere();
  const go = (now: unknown, act: Act) => (run as (...x: unknown[]) => unknown)(now, target, input, act, today) as never;
  switch (on) {
    case "case": return changeCase(target, go, PARTY);
    case "both": return changeBoth((hiring, cases, act) => go({ hiring, cases }, act), PARTY);
    case "hiring": return changeHiring((hiring, act, cases) => go({ hiring, cases }, act), PARTY);
    case "artists": return changeArtists(go, PARTY);
    case "purchasing": return changePurchasing(go, PARTY);
    case "commercial": return changeCommercial(go, PARTY);
    case "portal": return changeGrowth("portal", (portal, act) => go({ ...sources(), portal }, act), PARTY);
    case "applied": {
      const next = go(sources(), { by: PARTY, at: new Date().toISOString() }) as ReturnType<(typeof ACTIONS)["apply"]["run"]>;
      if (typeof next === "string") return next;
      return changeHiring(() => next.hiring, PARTY) || changeGrowth("portal", () => next.portal, PARTY);
    }
  }
};
export const keepHere = (draft: Draft) => void changeGrowth("portal", (s) => saveDraft(s, draft), PARTY);
