import { expect, it } from "vitest";
import { EMPTY_MEDIA, acceptFile, declineFile, type Intake, type Share } from "@/data/media";
import { SAMPLE_MEDIA as S } from "@/data/media-sample";
import { drawLink, forLink, hashOf, isKey, sendFiles, showsFile, tagOf, type Linked } from "@/lib/links";

const NOW = new Date("2026-12-24T12:00:00Z"), ID = "0f8fad5b-d9cb-469f-a165-70867728950e", SMALL = "1f8fad5b-d9cb-469f-a165-70867728950e", at = NOW.toISOString();
const up = (id: string, name: string) => `https://fon.test/files/${id}/${name}`;
const share: Share = { ...S.shares[0], until: null, download: true };
const files = S.assets.map((a) => ({ ...a, versions: a.versions.map((v) => (a.id === share.refs[0].assetId ? { ...v, link: up(ID, "big.jpg"), preview: up(SMALL, "small.jpg") } : v)) }));
const linked = (record: Share): Linked => ({ kind: "mediashare", version: 1, names: [], files, record });
const shown = (record: Share) => { const p = drawLink(linked(record), NOW); return p?.kind === "share" ? p : null; };

it("gives a recipient the chosen files, at addresses of this link only", () => {
  const page = shown(share)!, tag = tagOf(hashOf("k")), there = forLink(page, tag);
  expect(page.view.files).toHaveLength(share.refs.length);
  if (there.kind !== "share") throw new Error();
  expect(there.view.files[0]).toMatchObject({ link: `/shared/files/${tag}/${ID}/big.jpg`, preview: `/shared/files/${tag}/${SMALL}/small.jpg` });
  expect(JSON.stringify(there)).not.toMatch(/fon\.test|creative-lead|reviewerId|"log"/);
  expect([showsFile(page, ID), showsFile(page, SMALL), showsFile(page, ID.replace("0", "2")), showsFile(null, ID)]).toEqual([true, true, false, false]);
});
it("never hands the original to somebody who may only look, and closes with the link", () => {
  const look = shown({ ...share, download: false })!;
  expect([showsFile(look, ID), showsFile(look, SMALL), look.view.files.every((f) => !f.link)]).toEqual([false, true, true]);
  expect([shown({ ...share, revoked: { by: "x", at } }), shown({ ...share, until: "2026-12-23" })]).toEqual([null, null]);
  const gone = drawLink({ ...linked(share), files: files.map((a) => ({ ...a, blocked: { kind: "withdrawn" as const, reason: "No", by: "x", at } })) } as Linked, NOW);
  expect(gone?.kind === "share" && gone.view.files).toEqual([]);
  expect([isKey("a".repeat(43)), isKey("a"), isKey(null)]).toEqual([true, false, false]);
});

const intake: Intake = { id: "rbcdfgh", code: "IN-BCDFGH", scope: "s2-e03", title: "Doors", wanted: "", party: "Mina", kinds: ["image"], channels: ["Website"], until: null, due: null, ownerId: "11111111-1111-4111-8111-111111111111", closed: false, receipts: [], by: "11111111-1111-4111-8111-111111111111", at };
const ask = (record: Intake): Linked => ({ kind: "mediaintake", version: 1, names: [{ id: intake.ownerId, name: "Eva" }], files: [], record });
const file = (n: number, replaces = "") => ({ name: `Door ${n}`, kind: "image", link: up(ID.replace("0", String(n)), "a.jpg"), replaces });
const input = (...list: object[]) => ({ credit: "Mina Kos", declared: true, files: list });
const ok = (x: Intake | string) => { if (typeof x === "string") throw new Error(x); return x; };

it("adds one receipt, and refuses everything else", () => {
  const one = ok(sendFiles(ask(intake), input(file(1), file(2)), NOW));
  expect([one.receipts.length, one.receipts[0].files.map((f) => f.state), one.receipts[0].code]).toEqual([1, ["waiting", "waiting"], expect.stringMatching(/^RC-[A-Z0-9]{6}$/)]);
  expect(sendFiles(ask(one), input(file(1)), NOW)).toMatch(/already came in/);
  expect(sendFiles(ask(intake), { ...input(file(1)), declared: false }, NOW)).toMatch(/^Confirm/);
  expect(sendFiles(ask({ ...intake, closed: true }), input(file(1)), NOW)).toBe("This request is closed.");
  for (const bad of [null, {}, { ...input(file(1)), more: 1 }, input({ ...file(1), state: "accepted" }), input({ ...file(1), link: "javascript:alert(1)" })]) expect(sendFiles(ask(intake), bad, NOW)).toMatch(/not complete/);
  expect(sendFiles(linked(share), input(file(1)), NOW)).toMatch(/not complete/);
});
it("replaces a declined file once, and shows the person only their own request", () => {
  const one = ok(sendFiles(ask(intake), input(file(1), file(2)), NOW)), act = { by: intake.ownerId, at };
  const no = declineFile({ ...EMPTY_MEDIA, intakes: [one] }, one.id, "x1", "Too dark"); if (typeof no === "string") throw new Error(no);
  const yes = acceptFile(no, one.id, "x2", "", intake.ownerId, act); if (typeof yes === "string") throw new Error(yes);
  yes.intakes[0].receipts[0].files[1].assetId = "abcdfgh";
  const two = ok(sendFiles(ask(yes.intakes[0]), input(file(3, "x1")), NOW));
  expect(two.receipts[0]).toEqual(yes.intakes[0].receipts[0]);
  expect(sendFiles(ask(two), input(file(4, "x1")), NOW)).toMatch(/already replaced/);
  expect(sendFiles(ask(two), input(file(4, "x9")), NOW)).toMatch(/already replaced/);
  const page = drawLink(ask(two), NOW)!;
  expect([page.kind === "intake" && page.view.contact, JSON.stringify(page)]).toEqual(["Eva", expect.not.stringMatching(/assetId|fon\.test|11111111/)]);
});

it("opens an issued guide at addresses of its link, says what is newer, and closes with the link", () => {
  const f = { assetId: "aabcdef", name: "Door", n: 2, filename: "big.jpg", link: up(ID, "big.jpg"), preview: up(SMALL, "small.jpg") }, act = { by: "11111111-1111-4111-8111-111111111111", at };
  const guide = { id: "g-p-1", pageId: "p", scope: "s2-e03", n: 1, title: "Brand guide", blocks: [], files: [f], print: "0".repeat(16), note: "Inside", ...act };
  const record = { id: "uabcdef", code: "GL-ABCDEF", scope: "s2-e03", guideId: guide.id, audience: "Print shop", download: true, until: null, revoked: null, log: [], ...act };
  const draw = (more: object = {}, held = {}) => drawLink({ kind: "guidelink", version: 1, names: [], files: [], record: { ...record, ...more }, guide, episode: "Lis", newer: { n: 2, at }, held }, NOW);
  const page = draw()!, there = forLink(page, "0".repeat(16));
  expect(there).toMatchObject({ kind: "guide", view: { newer: { n: 2 }, files: [{ link: `/shared/files/${"0".repeat(16)}/${ID}/big.jpg` }] } });
  expect(JSON.stringify(there)).not.toMatch(/Print shop|Inside|11111111|fon\.test/);
  expect([showsFile(page, ID), showsFile(draw({ download: false }), ID), showsFile(draw({ download: false }), SMALL), showsFile(draw({}, { "aabcdef 2": "It was withdrawn." }), ID)]).toEqual([true, false, true, false]);
  expect([draw({ until: "2026-12-23" }), draw({ revoked: act })]).toEqual([null, null]);
});
