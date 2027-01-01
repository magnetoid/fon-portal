import { generateKeyPairSync } from "node:crypto";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GoogleFiles } from "@/components/media/google-files";
import { ConnectionAlert } from "@/components/settings/google-access";
import { IntegrationsView } from "@/components/settings/integrations-view";
import { WorkspaceProvider } from "@/components/workspace";
import { googleId, isGoogleKey, isGoogleLink, type GooglePlace, type ServiceConnection } from "@/data/connections";
import { signInAs, type Me } from "@/data/me";
import { seal, unseal } from "@/lib/google";

vi.mock("next/navigation", () => ({ usePathname: () => "/google-files", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
const ANA = "00000000-0000-4000-8000-00000000000a", OLD = "2026-12-01T10:00:00.000Z";
const me: Me = { id: ANA, name: "Ana", title: "", isAdmin: true, events: [], colleagues: [{ id: ANA, name: "Ana" }] };
const key = { type: "service_account", client_email: "fon@x.iam.gserviceaccount.com", private_key: "-----BEGIN PRIVATE KEY-----\nabc" };
const works: ServiceConnection = { service: "google", account: key.client_email, addedBy: ANA, addedAt: OLD, checkedAt: OLD, okAt: OLD, problem: "" };
let list: ServiceConnection[], places: GooglePlace[], sent: string[], off: boolean;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  list = []; sent = []; off = false;
  places = [{ id: "folder-0001", scope: "company", audience: "staff", name: "Shared folder", more: false, triedAt: OLD, listedAt: OLD, problem: "", files: [
    { id: "doc-000001", name: "Stage notes", mime: "application/vnd.google-apps.document", path: "Site", modified: OLD, link: "https://docs.google.com/document/d/doc-000001" },
    { id: "pdf-000001", name: "Plan.pdf", mime: "application/pdf", path: "", modified: OLD, link: "javascript:alert(1)" }] }];
  globalThis.fetch = async (to, init) => {
    const path = String(to), method = init?.method ?? "GET";
    if (path === "/api/me") return off ? Response.json({ error: "There is no database here." }, { status: 404 }) : Response.json(me);
    sent.push(`${method} ${path.split("?")[0]}`);
    if (path === "/api/connections") { if (method === "POST") list = [works]; if (method === "DELETE") list = []; return Response.json(list); }
    if (path.startsWith("/api/google/file")) return Response.json({ kind: "text", text: "Doors at 18:00", cut: false });
    if (path === "/api/agents") return Response.json([]);
    if (path === "/api/google/refresh") return Response.json({ read: true });
    return Response.json(method === "GET" ? places : { id: "folder-0001" });
  };
});
afterEach(() => { cleanup(); signInAs(null); vi.restoreAllMocks(); vi.unstubAllEnvs(); localStorage.clear(); });
const show = (what: React.ReactNode) => render(<WorkspaceProvider>{what}</WorkspaceProvider>);

it("connects with a key file, and only with that", async () => {
  signInAs(me); show(<IntegrationsView />);
  // The screens start again once the portal knows who is in.
  await vi.waitFor(() => expect(sent).toContain("GET /api/connections"));
  await userEvent.click(screen.getByRole("button", { name: "Connect Google" }));
  const choose = (text: string) => fireEvent.change(screen.getByLabelText("Key file"), { target: { files: [new File([text], "key.json")] } });
  choose("{}"); await userEvent.click(screen.getByRole("button", { name: "Connect" }));
  expect(screen.getByText(/This is not the key file/)).toBeTruthy();
  choose(JSON.stringify(key)); await userEvent.click(screen.getByRole("button", { name: "Connect" }));
  expect(await screen.findByText(key.client_email)).toBeTruthy();
  expect(screen.getByText(/Google Drive, Google Docs, Google Sheets: connected\./)).toBeTruthy();
  expect(await screen.findByText("Shared folder")).toBeTruthy();
  expect(JSON.stringify({ ...localStorage })).not.toContain("PRIVATE");
});
it("tells in My Work that a connection is broken, and nothing while it works", async () => {
  signInAs(me); list = [works];
  const { unmount } = show(<ConnectionAlert />);
  await vi.waitFor(() => expect(sent).toContain("GET /api/connections"));
  expect(screen.queryByRole("region")).toBeNull();
  unmount(); list = [{ ...works, problem: "Google does not accept the key any more." }];
  show(<ConnectionAlert />);
  expect(await screen.findByText(/does not accept the key/)).toBeTruthy();
});
it("shows and searches the files, reads old lists again, and opens only addresses of Google", async () => {
  signInAs(me); show(<GoogleFiles />);
  await screen.findByText("Stage notes");
  await vi.waitFor(() => expect(sent).toContain("POST /api/google/refresh"));
  expect(screen.getByRole("link", { name: "Open Stage notes in Google" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Open Plan.pdf in Google" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Look inside Stage notes" }));
  expect(await screen.findByText("Doors at 18:00")).toBeTruthy();
  await userEvent.type(screen.getByLabelText("Search"), "site notes");
  expect(screen.queryByText("Plan.pdf")).toBeNull();
});
it("shows invented files without a sign-in, and asks nobody", async () => {
  off = true;
  show(<GoogleFiles />);
  await userEvent.click(screen.getByRole("button", { name: "Look inside Sample supplier list" }));
  expect(screen.getByRole("columnheader", { name: "Company" })).toBeTruthy();
  expect(sent).toEqual([]);
});
it("takes the id out of every address people copy, and only from Google", () => {
  const x = "1AbC_def-2345678";
  expect([`https://drive.google.com/drive/folders/${x}?usp=sharing`, `https://drive.google.com/drive/u/1/folders/${x}`, `https://docs.google.com/spreadsheets/d/${x}/edit#gid=0`, `https://drive.google.com/open?id=${x}`].map(googleId)).toEqual([x, x, x, x]);
  expect([`https://drive.google.com.evil.test/drive/folders/${x}`, `http://drive.google.com/drive/folders/${x}`, "hello", "https://drive.google.com/drive/my-drive"].map(googleId)).toEqual([null, null, null, null]);
  expect([isGoogleLink("https://docs.google.com/a"), isGoogleLink("https://evilgoogle.com/a"), isGoogleLink("")]).toEqual([true, false, false]);
  expect([isGoogleKey(key), isGoogleKey({ ...key, client_email: "ana@gmail.com" }), isGoogleKey({ ...key, type: "authorized_user" })]).toEqual([true, false, false]);
});
it("seals a key so that only the same server opens it", () => {
  const real = { client_email: key.client_email, private_key: generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } }).privateKey };
  vi.stubEnv("SUPABASE_OUTSIDE_KEY", "one"); const sealed = seal(real);
  expect(unseal(sealed)).toMatchObject(real);
  expect([unseal(`${sealed.slice(0, 60)}AAAA${sealed.slice(64)}`), unseal("x")]).toEqual([null, null]);
  vi.stubEnv("SUPABASE_OUTSIDE_KEY", "two"); expect(unseal(sealed)).toBeNull();
});
