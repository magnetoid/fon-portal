import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { FileField } from "@/components/work/file-field";
import { embedOf } from "@/data/embed";
import { ACCEPT, addressOf, fileNameOf, isShown, linkText, PIECE, typeOf, whyNotSent } from "@/data/files";
import { upload } from "@/data/upload";

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e", bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("takes only kinds it knows, when the content is what the name says", () => {
  expect([whyNotSent({ name: "a.pdf", size: 1 }), whyNotSent({ name: "A.JPG", size: 1 })]).toEqual(["", ""]);
  for (const name of ["a.exe", "a.svg", "a.html", "a", "pdf", "a.pdf.js"]) expect(whyNotSent({ name, size: 1 }), name).toMatch(/cannot be uploaded/);
  expect([whyNotSent({ name: "a.pdf", size: 0 }), whyNotSent({ name: "a.mp4", size: 300 * 1024 * 1024 })]).toEqual([expect.stringMatching(/empty/), expect.stringMatching(/200 MB/)]);
  expect([typeOf("a.pdf", bytes("%PDF-1.7")), typeOf("a.png", bytes("\x89PNG\r\n")), typeOf("a.mp4", bytes("\0\0\0\x18ftypmp42")), typeOf("a.docx", bytes("PK\x03\x04")), typeOf("a.csv", bytes("a;b"))]).toEqual(["application/pdf", "image/png", "video/mp4", expect.stringMatching(/wordprocessing/), "text/csv; charset=utf-8"]);
  expect([typeOf("a.png", bytes("<html>")), typeOf("a.pdf", bytes("PK")), typeOf("a.txt", bytes("a\0b")), typeOf("a.html", bytes("<html>")), typeOf("a.zip", new Uint8Array())]).toEqual([null, null, null, null, null]);
  expect([isShown("application/pdf"), isShown("text/csv; charset=utf-8"), isShown("text/html"), ACCEPT.includes(".svg")]).toEqual([true, false, false, false]);
});
it("has an address that carries the name", () => {
  const link = addressOf("https://fon.test", ID, "Plan & façade 1.pdf");
  expect([new URL(link).href, fileNameOf(link), linkText(link), embedOf(link)?.kind]).toEqual([link, "Plan & façade 1.pdf", "Plan & façade 1.pdf", "PDF"]);
  expect([linkText("https://drive.google.com/x"), fileNameOf("https://a.test/files/1/x.pdf"), fileNameOf(`https://fon.test/files/${ID}/%E0`)]).toEqual(["drive.google.com/x", "", "%E0"]);
});

/** The server as the upload sees it. `fail` answers instead of it when it returns something. */
function server(fail: (n: number, method: string) => number | null = () => null) {
  let have = 0, n = 0; const log: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET", bad = fail(++n, method);
    log.push(method);
    if (bad === 0) throw new Error("offline");
    if (bad) return Response.json({ error: `No ${bad}` }, { status: bad });
    if (method === "PUT") { expect(new URL(url, "https://x.test").searchParams.get("at")).toBe(String(have)); have += (init.body as ArrayBuffer).byteLength; return Response.json({ have }); }
    return Response.json(method === "GET" ? { have } : String(init.body).includes("size") ? { id: ID } : {});
  }));
  return { log, have: () => have };
}
const big = (name: string) => new File([new Uint8Array(PIECE * 2 + 5)], name, { lastModified: 1 });

it("sends a file in pieces, tries again by itself, and goes on after a break", async () => {
  const s = server((n) => (n === 3 ? 0 : null)), parts: number[] = [];
  expect(await upload(big("a.pdf"), (p) => parts.push(p), 0)).toEqual({ link: addressOf(location.origin, ID, "a.pdf") });
  expect([s.log, s.have(), parts.at(-1)]).toEqual([["POST", "PUT", "PUT", "PUT", "PUT", "POST"], PIECE * 2 + 5, 1]);
  let down = true;
  const t = server((n, m) => (down && n > 2 && m === "PUT" ? 0 : null));
  expect(await upload(big("b.pdf"), () => {}, 0)).toEqual({ problem: expect.stringMatching(/goes on where it stopped/) });
  down = false;
  const before = t.log.length;
  expect(await upload(big("b.pdf"), () => {}, 0)).toEqual({ link: expect.stringContaining("b.pdf") });
  expect(t.log.slice(before)).toEqual(["GET", "PUT", "PUT", "POST"]);
});
it("says what the server said, and stops at once when trying again is useless", async () => {
  const s = server((_, m) => (m === "PUT" ? 413 : null));
  expect(await upload(big("c.pdf"), () => {}, 0)).toEqual({ problem: "No 413" });
  expect(s.log).toEqual(["POST", "PUT"]);
});
it("fills a link field with the file, and can take it off again", async () => {
  server();
  function Form() { const [v, set] = useState(""); return <><FileField label="Link to the invoice" value={v} onChange={set} /><output>{v}</output></>; }
  render(<Form />);
  fireEvent.change(screen.getByLabelText("Upload a file"), { target: { files: [new File(["x"], "virus.exe")] } });
  expect((await screen.findByRole("alert")).textContent).toMatch(/cannot be uploaded/);
  fireEvent.change(screen.getByLabelText("Upload a file"), { target: { files: [new File(["%PDF-"], "bill.pdf")] } });
  await waitFor(() => expect(screen.getByRole("link", { name: "bill.pdf" }).getAttribute("href")).toContain(`/files/${ID}/bill.pdf`));
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Take off bill.pdf" }));
  expect(screen.getByLabelText<HTMLInputElement>("Link to the invoice").value).toBe("");
});
