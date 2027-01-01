/**
 * Takes every picture of the Help page from a running portal with sign-in switched off, so that only sample data shows.
 * node capture.mjs <address of the portal> <help.ts> <folder for the result> <folder with playwright> [ids, with commas]
 * Writes one webp for each shot and shots.json with the place of every mark. Ends with an error when a mark is not on its screen.
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const [, , base, source, out, tools, only] = process.argv;
const { chromium } = createRequire(`${tools}/`)("playwright");
const { GROUPS } = await import(pathToFileURL(source).href);
const shots = GROUPS.flatMap((g) => g.topics.flatMap((t) => t.shots)).filter((s) => !only || only.split(",").includes(s.id));
const SIZE = { width: 1240, height: 780 }, DAY = "2026-12-22T10:00:00Z";
mkdirSync(out, { recursive: true });
// With ids, the others keep their places.
const places = only && existsSync(`${out}/shots.json`) ? JSON.parse(readFileSync(`${out}/shots.json`, "utf8")) : {};
const browser = await chromium.launch(), problems = [];

/** The visible part that a mark means, in the window that is open or on the page. */
async function find(page, at) {
  const [, kind, name] = /^(\w+):([\s\S]+)$/.exec(at);
  const dialog = page.locator("dialog[open]").last(), root = (await dialog.count()) ? dialog : page.locator("body");
  const all = kind === "css" ? page.locator(name) : kind === "label" ? root.getByLabel(name) : root.getByRole(kind, { name });
  // A named part of the page comes before the same word in the menu around it.
  const main = kind === "css" || (await dialog.count()) ? null : kind === "label" ? page.locator("main").getByLabel(name) : page.locator("main").getByRole(kind, { name });
  for (const list of [main, all]) for (const x of list ? await list.all() : []) if (await x.isVisible()) {
    const box = await x.boundingBox();
    if (box && box.width > 1 && box.height > 1) return x;
    if (box) return x.locator("xpath=ancestor-or-self::label[1]");
  }
  throw new Error(`no ${at}`);
}
async function act(page, step) {
  const [, what, rest] = /^(\w+):([\s\S]+)$/.exec(step);
  if (what === "type") await page.keyboard.type(rest);
  else if (what === "select") { const [at, value] = rest.split("="); await (await find(page, at)).selectOption({ label: value }); }
  else await (await find(page, rest)).click();
  await page.waitForTimeout(what === "click" && rest.includes("feedback") ? 3500 : 600);
}

async function take(shot, context) {
  const page = await context.newPage();
  try {
    await page.clock.setFixedTime(new Date(DAY));
    await page.goto(base + shot.path, { waitUntil: "load" });
    await page.waitForSelector("main h1, main h2");
    // The button of the assistant covers a corner of every screen.
    if (!shot.id.startsWith("assistant")) await page.addStyleTag({ content: ".assistant { display: none !important; }" });
    // These show when the mouse is near. A picture has no mouse.
    await page.addStyleTag({ content: "html { scrollbar-gutter: auto !important; } .message-tools > *, .block-tools { opacity: 1 !important; }" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(600);
    for (const step of shot.before ?? []) await act(page, step);
    await page.evaluate(() => document.activeElement?.blur());
    const found = [];
    for (const [at] of shot.marks) try { found.push(await find(page, at)); } catch (e) { problems.push(`${shot.id}: ${e.message}`); }
    // A heading is as wide as its column, so its words are measured instead.
    const tops = () => Promise.all(found.map((x) => x.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); const b = (/^H[1-4]$/.test(e.tagName) ? r : e).getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; })));
    // As little scrolling as shows every mark.
    let boxes = await tops();
    const low = Math.max(...boxes.map((b) => b.y + Math.min(b.height, 120))), high = Math.min(...boxes.map((b) => b.y));
    let tall = SIZE.height;
    if (low > SIZE.height - 30) {
      const inDialog = (await page.locator("dialog[open]").count()) > 0;
      const by = Math.max(0, Math.min(high - 110, low - SIZE.height + 60));
      if (by > 0) await page.evaluate(([y, d]) => (d ? [...document.querySelectorAll("dialog[open] .modal-body")].at(-1) : window)?.scrollBy(0, y), [by, inDialog]);
      await page.waitForTimeout(200);
      boxes = await tops();
      // When the marks are further apart than one screen, the picture is taller.
      const rest = Math.max(...boxes.map((b) => b.y + Math.min(b.height, 120))) + 40;
      if (rest > SIZE.height) { tall = Math.min(1500, Math.ceil(rest)); await page.setViewportSize({ width: SIZE.width, height: tall }); await page.waitForTimeout(300); boxes = await tops(); }
    }
    const png = (await page.screenshot({ animations: "disabled" })).toString("base64");
    const webp = await page.evaluate(async (data) => {
      const img = new Image(); img.src = `data:image/png;base64,${data}`; await img.decode();
      const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext("2d").drawImage(img, 0, 0);
      return c.toDataURL("image/webp", 0.82).split(",")[1];
    }, png);
    writeFileSync(`${out}/${shot.id}.webp`, Buffer.from(webp, "base64"));
    const part = (n, of) => Math.round((n / of) * 10000) / 100;
    boxes.forEach((b, i) => { if (b.y > tall - 8 || b.y + b.height < 4) problems.push(`${shot.id}: mark ${i + 1} is outside the picture, at ${Math.round(b.y)} of ${tall}`); });
    places[shot.id] = { height: Math.round((tall / SIZE.width) * 1000) / 1000, marks: boxes.map((b) => [part(Math.max(0, b.x), SIZE.width), part(Math.max(0, b.y), tall), part(Math.min(b.width, SIZE.width - b.x), SIZE.width), part(Math.min(b.height, tall - b.y), tall)]) };
  } catch (e) { problems.push(`${shot.id}: ${String(e).slice(0, 200)}`); } finally { await page.close(); }
}
const todo = [...shots];
await Promise.all([1, 2, 3, 4, 5].map(async () => {
  for (let shot = todo.shift(); shot; shot = todo.shift()) {
    const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 1.5, reducedMotion: "reduce", locale: "en-GB", timezoneId: "Europe/Lisbon" });
    context.setDefaultTimeout(8000);
    await take(shot, context);
    await context.close();
  }
}));
await browser.close();
writeFileSync(`${out}/shots.json`, `{\n${Object.keys(places).sort().map((id) => `  ${JSON.stringify(id)}: ${JSON.stringify(places[id])}`).join(",\n")}\n}\n`);
console.log(`${Object.keys(places).length} pictures, ${shots.length} taken now`);
if (problems.length) { console.log(problems.sort().join("\n")); process.exitCode = 1; }
