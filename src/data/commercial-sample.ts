/** Sample companies with invented names, built with the same rules as real ones. */
import { SAMPLE_CASES, type Act } from "./cases";
import { addNote, addOpportunity, addProof, addProposal, answerProof, checkProof, CHECKS, editBenefit, editOpportunity, emptyAccount, holdPlaces, reviewProposal, saveAccount, saveGuest, savePlacement, saveScope, sendProposal, setStage, submitIntake, win, type Commercial, type R } from "./commercial";
import { addRows, annexRows, editRow, freezeAnnex, saveParty, setRole, sheetOf, type Role } from "./worksheet";

export const EMPTY_COMMERCIAL: Commercial = { accounts: [], opportunities: [], placements: [], agreements: [], intakes: [], guests: [] };
function sample(): Commercial {
  let s = EMPTY_COMMERCIAL;
  const ok = (r: R) => { if (typeof r === "string") throw new Error(r); s = r; };
  const day = (d: number, by = "commercial-lead"): Act => ({ by, at: `2026-12-${String(d).padStart(2, "0")}T10:00:00.000Z` });
  const scope = "s2-e03";
  const today = "2026-12-12";
  const company = (name: string, more: Partial<typeof s.accounts[number]>, title: string, d: number, change: Parameters<typeof editOpportunity>[2]) => {
    ok(saveAccount(s, { ...emptyAccount("commercial-lead"), name, ...more }));
    ok(addOpportunity(s, { accountId: s.accounts.at(-1)!.id, scope, title }, day(d)));
    ok(editOpportunity(s, s.opportunities.at(-1)!.id, change, today));
  };
  for (const [name, site, total] of [["Bar signage", "Main bar", 2], ["Tasting stand", "Garden", 2], ["Screen rotation", "Main stage", 6], ["Social media post", "", 10], ["Guest list place", "", 20]] as const) ok(savePlacement(s, { id: "", scope, name, site, total }, today));

  company("Sunny Drinks", { domain: "sunnydrinks.example", contact: "Brand manager", email: "brand@example.com", aliases: "Sunny Drinks Iberia" }, "Drinks partner", 8, { category: "Soft drinks", exclusive: true });
  ok(addProposal(s, "o1", 0, { link: "https://example.com/sunny-deck", lines: [{ placementId: "p1", quantity: 1 }, { placementId: "p2", quantity: 1 }, { placementId: "p4", quantity: 2 }], cash: 4000, contra: 1500, inKind: 0, validUntil: "2027-01-15" }, day(9)));
  ok(reviewProposal(s, "o1", 1, true, CHECKS, "", day(10)));
  ok(sendProposal(s, "o1", 1, "brand@example.com", today, day(10)));
  // The sample case C-004 is this deal, so the new case takes its place.
  const others = SAMPLE_CASES.filter((c) => c.id !== "c4");
  const won = win(s, others, "o1", 1, { due: "2027-03-13", payments: [{ label: "First half", amount: 2000, when: "signed", due: null }, { label: "Second half", amount: 2000, when: "delivered", due: null }] }, today, day(12));
  if (typeof won === "string") throw new Error(won);
  s = { ...won.commercial, opportunities: won.commercial.opportunities.map((o) => (o.id === "o1" ? { ...o, deal: { ...o.deal!, caseId: "c4" }, notes: o.notes.map((n) => ({ ...n, text: n.text.replace(/Case C-\d+/, "Case C-004") })) } : o)) };
  ok(editBenefit(s, "o1", "b3", { due: "2027-01-20", ownerId: "marketing-lead" }, day(13)));
  ok(addProof(s, "o1", "b3", "https://example.com/first-post", day(18, "marketing-lead")));
  ok(checkProof(s, "o1", "b3", 1, day(19)));
  ok(answerProof(s, "o1", "b3", 1, "changes", "Please use the new logo in the second post.", day(20)));

  company("Hoply Brewing", { contact: "Marketing", email: "hello@example.org", domain: "hoply.example" }, "Beer partner", 14, { category: "Beer", value: 6000 });
  ok(addProposal(s, "o2", 0, { link: "https://example.com/hoply-deck", lines: [{ placementId: "p1", quantity: 1 }, { placementId: "p3", quantity: 2 }], cash: 5000, contra: 1000, inKind: 0, validUntil: "2027-01-20" }, day(18)));
  ok(holdPlaces(s, "o2", "2027-01-20", today, day(18)));
  ok(editOpportunity(s, "o2", { next: "Agree the number of screen spots", due: "2026-12-29" }, today));
  company("Tram Mobility", { parent: "Rede Mobility", contact: "Partnerships" }, "Travel partner", 16, { category: "Transport", value: 3000, next: "Call about night rides", due: "2026-12-22" });
  ok(setStage(s, "o3", "contacted", day(17)));
  ok(addNote(s, "o3", "They like the idea of free rides home. Budget is decided in January.", day(17)));

  ok(saveScope(s, "c1", 0, { name: "Harbour Arts Collective", from: "2027-01-04", share: 5, duties: [], extra: "Joint promotion in their newsletter\nOne shared workshop\nStep-free entrance for the workshop", decides: "Programme manager" }, day(13)));
  ok(saveScope(s, "c6", 0, { name: "Casa do Cais", from: "2027-01-04", share: null, duties: [], extra: "Venue access and load-in\nLocal crew\nPermits and insurance\nHandover on the day", decides: "Local lead" }, day(13, "production-lead")));
  ok(submitIntake(s, { scope, organisation: "Bairro Radio", email: "studio@example.net", duties: [], text: "We can host a preview evening and announce the line-up on air." }, day(19)));
  ok(saveGuest(s, { id: "", scope, name: "Guest with ticket 0412", type: "Step-free access", needs: "Raised platform for two, arrives by taxi", ownerId: "production-lead", state: "new", note: "" }));
  // Who does what. The Local Hero has an annex, and one line changed after it.
  const line = (group: string, work: string, roles: [string, Role][], more: { details?: string; note?: string; decides?: string; remark?: string; ownerId?: string } = {}) => {
    ok(addRows(s, scope, [{ group, work }]));
    const row = sheetOf(s, scope).rows.at(-1)!;
    ok(editRow(s, scope, row.id, { ...row, ...more }));
    for (const [party, r] of roles) ok(setRole(s, scope, row.id, party, r));
  };
  ok(saveParty(s, SAMPLE_CASES, scope, { id: "p1", name: "Casa do Cais", caseId: "c6" }));
  ok(saveParty(s, SAMPLE_CASES, scope, { id: "", name: "Harbour Arts Collective", caseId: "c1" }));
  line("Stage", "Stage crew", [["fon", "R"], ["p1", "C"]], { ownerId: "production-lead" });
  line("Stage", "Power and fuel for the stage", [["p1", "R"], ["fon", "C"]], { details: "One generator and a spare" });
  line("Site", "Fencing", [["p1", "R"], ["fon", "I"]]);
  line("Site", "Cleaning and waste", [["p1", "R"], ["p2", "R"], ["fon", "I"]], { decides: "FoN production lead", note: "The workshop area is cleaned apart", remark: "Ask for a second price in January" });
  line("Operations", "Local security", [["p1", "R"], ["fon", "C"]], { ownerId: "production-lead" });
  line("Insurance and permits", "City permits and support", [["p1", "R"], ["fon", "C"]]);
  ok(freezeAnnex(s, scope, "p1", 0, annexRows(sheetOf(s, scope), "p1"), day(16)));
  line("Operations", "Signs for visitors", [["p1", "R"], ["fon", "C"]]);
  line("Design and content", "Artwork for signs and branding", [["p2", "C"]]);
  return s;
}
export const SAMPLE_COMMERCIAL: Commercial = sample();
