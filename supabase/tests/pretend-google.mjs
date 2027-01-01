/** Answers like the few addresses of Google that the portal reads, for the tests. It checks the signature of the key the way Google does. */
import { createServer } from "node:http";
import { generateKeyPairSync, verify } from "node:crypto";

const pair = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
const KEY = { type: "service_account", client_email: "fon-portal@pretend.iam.gserviceaccount.com", private_key: pair.privateKey, token_uri: "https://elsewhere.invalid/token" };
const G = "application/vnd.google-apps.", day = "2027-01-01T08:00:00.000Z";
const file = (id, name, mimeType, parents) => ({ id, name, mimeType, parents, modifiedTime: day, webViewLink: `https://drive.google.com/file/d/${id}/view`, trashed: false });
const fresh = () => ({ works: true, off: false, closed: [], files: [
  file("folder-main-0001", "Bay files", `${G}folder`, []), file("folder-deep-0001", "Site", `${G}folder`, ["folder-main-0001"]),
  file("doc-notes-00001", "Stage notes", `${G}document`, ["folder-main-0001"]), file("sheet-list-0001", "Supplier's list", `${G}spreadsheet`, ["folder-deep-0001"]), file("pdf-plan-000001", "Plan.pdf", "application/pdf", ["folder-deep-0001"]),
] });
let state = fresh(), asked = 0;

createServer(async (q, a) => {
  const say = (status, x) => { a.writeHead(status, { "Content-Type": typeof x === "string" ? "text/plain" : "application/json" }); a.end(typeof x === "string" ? x : JSON.stringify(x)); };
  const url = new URL(q.url, "http://google"), path = decodeURIComponent(url.pathname);
  let body = ""; for await (const x of q) body += x;
  // For the tests themselves.
  if (path === "/test/key") return say(200, KEY);
  if (path === "/test/asked") return say(200, { asked });
  if (path === "/test/set") { state = { ...fresh(), ...JSON.parse(body) }; return say(200, {}); }
  if (path === "/token") {
    const [head, claims, signature] = (new URLSearchParams(body).get("assertion") ?? "..").split("."), c = JSON.parse(Buffer.from(claims, "base64url").toString() || "{}");
    const good = state.works && c.iss === KEY.client_email && c.aud === "https://oauth2.googleapis.com/token" && c.scope === "https://www.googleapis.com/auth/drive.readonly" && c.exp - c.iat <= 3600 && verify("RSA-SHA256", Buffer.from(`${head}.${claims}`), pair.publicKey, Buffer.from(signature, "base64url"));
    return good ? say(200, { access_token: "pretend-token", expires_in: 3600 }) : say(400, { error: "invalid_grant" });
  }
  asked++;
  if (q.method !== "GET") return say(405, {});
  if (!state.works || q.headers.authorization !== "Bearer pretend-token") return say(401, {});
  if (state.off) return say(403, { error: { errors: [{ reason: "accessNotConfigured" }], message: "Google Drive API has not been used" } });
  const seen = (id) => !state.closed.includes(id) && state.files.find((f) => f.id === id), missing = () => say(404, { error: { errors: [{ reason: "notFound" }] } });
  if (path === "/drive/v3/about") return say(200, { user: {} });
  if (path === "/drive/v3/files") {
    const parents = [...url.searchParams.get("q").matchAll(/'([^']+)' in parents/g)].map((m) => m[1]);
    const all = state.files.filter((f) => f.parents.some((p) => parents.includes(p)) && seen(f.id)), from = Number(url.searchParams.get("pageToken") ?? 0);
    // Two on a page, so that the next page is asked for too.
    return say(200, { files: all.slice(from, from + 2), ...(all.length > from + 2 ? { nextPageToken: String(from + 2) } : {}) });
  }
  const one = /^\/drive\/v3\/files\/([^/]+)(\/export)?$/.exec(path);
  if (one) return !seen(one[1]) ? missing() : one[2] ? say(200, "\uFEFFDoors open at 18:00.") : say(200, seen(one[1]));
  const book = /^\/v4\/spreadsheets\/([^/]+?)(?:\/values\/(.+))?$/.exec(path);
  if (book) return !seen(book[1]) ? missing() : !book[2] ? say(200, { sheets: [{ properties: { title: "It's first" } }, { properties: { title: "Second" } }] }) : say(200, { values: book[2].startsWith("'It''s first'!") ? [["Company", "Price"], ["Example Lights", 1200]] : [["Other"]] });
  missing();
}).listen(8080, "0.0.0.0");
