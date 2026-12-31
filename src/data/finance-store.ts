"use client";

/** Finance for the screens. growth-store.ts keeps it. */
import { useMemo } from "react";
import { useArtists } from "./artists-store";
import type { Act } from "./cases";
import { useAllCases } from "./cases-store";
import { useCommercial } from "./commercial-store";
import type { Finance } from "./finance";
import { changeGrowth, resetParts, shownNow, useGrowth } from "./growth-store";
import { isSignedIn } from "./me";
import { useMarketing } from "./marketing-store";
import type { Sources } from "./obligations";
import { useHiring } from "./people-store";
import { useProduction } from "./production-store";
import { usePurchasing } from "./purchases-store";
import { financeSales, type Merchandise } from "./merchandise";
import { MONEY_KINDS, MONEY_LISTS, moneyId } from "./shared-money";
import { useSetup } from "./setup-store";
import { CURRENT_PERSON_ID } from "./work";

/** Shop sales belong to Merchandise. They are added when Finance is read and never saved here. */
const withShop = (f: Finance, m: Merchandise): Finance => ({ ...f, sales: [...f.sales, ...financeSales(m)] });
export function useFinance(): Finance {
  const { finance: f, merchandise: m } = useGrowth();
  return useMemo(() => withShop(f, m), [f, m]);
}
export const resetFinance = () => resetParts("finance");
/** Says in the history which records each new line is about, so that both are saved or neither. */
function withRecords(before: Finance, after: Finance): Finance {
  if (!isSignedIn() || after.log === before.log) return after;
  const rows = (f: Finance, list: string) => ((f as unknown as Record<string, object[]>)[list] ?? []);
  const of = [...new Set(MONEY_KINDS.filter((k) => MONEY_LISTS[k][0] === "finance" && k !== "ledgernote").flatMap((k) => {
    const list = MONEY_LISTS[k][1], old = new Set(rows(before, list));
    return rows(after, list).filter((x) => !old.has(x)).map((x) => `${k}:${moneyId(k, x as Record<string, unknown>)}`);
  }))];
  return { ...after, log: after.log.map((x, i) => (i < before.log.length ? x : { ...x, of })) };
}
/** Works on the latest saved state and returns the reason when nothing changed. */
export const changeFinance = (change: (s: Finance, act: Act) => Finance | string): string => changeGrowth("finance", (own, act) => {
  const all = withShop(own, shownNow().merchandise), shop = new Set(all.sales.slice(own.sales.length));
  const next = change(all, act);
  if (typeof next === "string") return next;
  const mine = next.sales.filter((x) => !shop.has(x));
  // The same list when no sale changed, so that nothing is saved for it.
  return withRecords(own, { ...next, sales: mine.length === own.sales.length && mine.every((x, i) => x === own.sales[i]) ? own.sales : mine });
}, CURRENT_PERSON_ID);
/** Finance reads every module, also the ones the role may not open, because the amounts have to be complete. */
export function useSources(): Sources {
  const purchasing = usePurchasing();
  const artists = useArtists();
  const hiring = useHiring();
  const production = useProduction();
  const commercial = useCommercial();
  const cases = useAllCases();
  const { episodes } = useSetup();
  const marketing = useMarketing();
  return useMemo(() => ({ purchasing, artists, hiring, production, commercial, cases, episodes, marketing }), [purchasing, artists, hiring, production, commercial, cases, episodes, marketing]);
}
