/** Sample stock with invented names, built with the same rules as real stock. */
import type { Act } from "./cases";
import { addHold, emptyProduct, EMPTY_MERCHANDISE, importTill, planTransfer, receiveGoods, receiveTransfer, savePlace, saveMatch, saveProduct, sendTransfer, setPrice, TILL_COLUMNS, type Merchandise, type R } from "./merchandise";

function sample(): Merchandise {
  let s = EMPTY_MERCHANDISE;
  const ok = (r: R) => { if (typeof r === "string") throw new Error(r); s = r; };
  const day = (d: number, by = "commercial-lead"): Act => ({ by, at: `2026-12-${String(d).padStart(2, "0")}T10:00:00.000Z` });
  const today = "2026-12-22";
  const scope = "s2-e03";
  const variant = (sku: string, size: string, colour: string, barcode = "") => ({ id: "", sku, size, colour, barcode });
  ok(saveProduct(s, { ...emptyProduct(), name: "FoN T-shirt", status: "active", cost: 7.5, artwork: "https://example.com/artwork/t-shirt", variants: [variant("TEE-BLK-S", "S", "Black"), variant("TEE-BLK-M", "M", "Black", "5600000000012"), variant("TEE-BLK-L", "L", "Black")] }));
  ok(saveProduct(s, { ...emptyProduct(), name: "Tote bag", status: "active", cost: 3.2, variants: [variant("TOTE-NAT", "", "Natural")] }));
  ok(saveProduct(s, { ...emptyProduct(), name: "Rain poncho", variants: [variant("PONCHO", "One size", "Clear")] }));
  ok(setPrice(s, { scope, productId: "p1", price: 25, currency: "EUR", taxRate: 23 }, day(10)));
  ok(setPrice(s, { scope, productId: "p2", price: 12, currency: "EUR", taxRate: 23 }, day(10)));
  ok(savePlace(s, { id: "", name: "Lisbon storage", kind: "warehouse", scope: "company", ownerId: "production-lead" }));
  ok(savePlace(s, { id: "", name: "Preview stand", kind: "stand", scope, ownerId: "commercial-lead" }));
  ok(savePlace(s, { id: "", name: "Bar corner", kind: "stand", scope, ownerId: "production-lead" }));
  ok(receiveGoods(s, scope, "l1", [{ variantId: "v1", quantity: 30 }, { variantId: "v2", quantity: 50 }, { variantId: "v3", quantity: 40 }, { variantId: "v4", quantity: 60 }], "OC-3301", day(11, "production-lead")));
  const send = (from: string, to: string, lines: [string, number][], d: number) => { ok(planTransfer(s, { from, to, ownerId: "production-lead", note: "", lines: lines.map(([variantId, quantity]) => ({ variantId, quantity })) }, scope, today, day(d))); ok(sendTransfer(s, s.transfers.at(-1)!.id, day(d))); };
  send("l1", "l2", [["v2", 20], ["v4", 15]], 14);
  ok(receiveTransfer(s, "t1", { note: "LS-14", lines: [{ variantId: "v2", good: 20, damaged: 0 }, { variantId: "v4", good: 15, damaged: 0 }] }, day(15)));
  send("l2", "l3", [["v2", 12]], 16);
  ok(receiveTransfer(s, "t2", { note: "BC-16", lines: [{ variantId: "v2", good: 11, damaged: 0 }] }, day(17, "production-lead")));
  ok(addHold(s, { scope, placeId: "l1", variantId: "v3", quantity: 10, purpose: "Crew of the opening night", until: "2027-03-12" }, today));
  ok(saveMatch(s, { provider: "Stand till", kind: "place", code: "TILL-1", id: "l2", scope }, day(18)));
  ok(importTill(s, scope, "Stand till", [TILL_COLUMNS.join(","), "sale,1001,1,,TEE-BLK-M,TILL-1,2026-12-19T18:10:00Z,3,25,0,14.02,1.1,Card,EUR,,", "sale,1002,1,,TOTE-NAT,TILL-1,2026-12-19T18:25:00Z,2,12,0,4.49,0,Cash,EUR,,", "return,1003,1,1001/1,TEE-BLK-M,TILL-1,2026-12-19T19:05:00Z,1,25,0,4.67,0,Card,EUR,damaged,Print came off", "sale,1004,1,,BAG-OLD,TILL-1,2026-12-19T19:20:00Z,1,12,0,2.24,0.2,Card,EUR,,"].join("\n"), day(20)));
  return s;
}
export const SAMPLE_MERCHANDISE: Merchandise = sample();
