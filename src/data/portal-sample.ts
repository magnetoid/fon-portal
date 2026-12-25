/** Sample people outside FoN, with invented names. */
import { PARTY, SAMPLE_CASES, type Act } from "./cases";
import { planOf, type Access, type Portal, type Role, type Section } from "./portal";

export const EMPTY_PORTAL: Portal = { contacts: [], accesses: [], arrivals: [], confirmed: [], drafts: [] };
function sample(): Portal {
  const s: Portal = { contacts: [], accesses: [], arrivals: [], confirmed: [], drafts: [] };
  const day = (d: number, by = PARTY): Act => ({ by, at: `2026-12-${String(d).padStart(2, "0")}T10:00:00.000Z` });
  const person = (name: string, email: string, by: string, d: number, ...list: [role: Role, ref: string, scope?: string, sections?: Section[]][]) => {
    s.contacts.push({ id: `k${s.contacts.length + 1}`, name, email });
    for (const [role, ref, scope = "s2-e03", sections = []] of list) {
      const access: Access = { id: `e${s.accesses.length + 1}`, contactId: `k${s.contacts.length}`, role, scope, ref, sections, invitations: [{ n: 1, ...day(d, by), until: `2026-12-${d + 7}` }], activated: day(d + 1).at, ended: null };
      s.accesses.push(access);
    }
  };
  person("Local lead, Casa do Cais", "lead@example.com", "production-lead", 12, ["local-hero", "c6"], ["local-hero", "c7", "s2-demo"]);
  person("Ana Vale", "ana.vale@example.com", "people-lead", 13, ["candidate", "a3"]);
  person("Tomas Reed", "tomas.reed@example.com", "creative-lead", 17, ["candidate", "a2"]);
  person("Leo Marsh", "leo.marsh@example.com", "people-lead", 15, ["candidate", "a4"]);
  person("Hire desk, Riverside Sound Hire", "hire@example.com", "production-lead", 10, ["vendor", "v1"], ["vendor", "v1", "s2-demo"]);
  person("Paper Tide Print", "print@example.com", "creative-lead", 10, ["vendor", "v3"]);
  person("Booking agent, Northline Agency", "bookings@example.com", "artist-liaison", 12, ["artist", "b1"], ["artist", "b2"]);
  person("Tour manager, Nova Prado", "tour@example.com", "artist-liaison", 18, ["artist", "b1", "s2-e03", ["technical", "travel", "show"]]);
  person("Programme manager, Harbour Arts", "programme@example.com", "commercial-lead", 11, ["partner", "c1"]);
  person("Brand manager, Sunny Drinks", "brand@example.com", "commercial-lead", 13, ["sponsor", "o1"]);
  // Never used, and too old by now.
  person("Bright Rig", "rig@example.com", "creative-lead", 10, ["vendor", "v2"]);
  s.accesses.at(-1)!.activated = null;
  const plan = planOf(SAMPLE_CASES, "s2-e03")!.key;
  s.arrivals.push({ scope: "s2-e03", n: 1, text: "Come through the river gate and show your name at the desk. Vans wait behind the stage until they are called.", plan, ...day(17, "production-lead") });
  s.confirmed.push({ accessId: "e3", key: `s2-e03|1|${plan}`, at: day(18).at });
  return s;
}
export const SAMPLE_PORTAL: Portal = sample();
