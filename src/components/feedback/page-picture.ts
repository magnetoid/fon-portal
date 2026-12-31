"use client";

/**
 * A copy of the whole page as one SVG file, without asking anybody and without a service.
 * It is made from what the page holds, so it also has the part below the edge of the window. It cannot hold the browser's own frame.
 */
const TALLEST = 12_000;
/** Not part of what a person reports: the menu they pressed, windows, short notices and code. */
const LEAVE_OUT = "script, noscript, link, style, iframe, video, audio, dialog, #account-menu, .toasts, next-route-announcer, nextjs-portal";

const asData = (b: Blob) => new Promise<string>((done, no) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.onerror = no; r.readAsDataURL(b); });
const fonts = new Map<string, Promise<string>>();
const font = (url: string) => { let f = fonts.get(url); if (!f) { f = fetch(url).then(async (r) => (r.ok ? asData(await r.blob()) : "")).catch(() => ""); fonts.set(url, f); } return f; };

/** Every rule of the page. A picture has no window, so heights that follow the window become fixed. */
export async function rulesOf(sheets: Iterable<CSSStyleSheet>, windowHeight: number): Promise<string> {
  const rules: Promise<string>[] = [];
  for (const sheet of sheets) {
    let list: CSSRuleList;
    try { list = sheet.cssRules; } catch { continue; } // A sheet of another site is closed to us.
    for (const rule of list) {
      const text = rule.cssText.replace(/(?<![\w.])(\d*\.?\d+)[dsl]?vh\b/g, (_, n) => `${(Number(n) * windowHeight) / 100}px`);
      if (!text.startsWith("@font-face")) { rules.push(Promise.resolve(text)); continue; }
      const url = /url\(["']?([^"')]+)["']?\)/.exec(text)?.[1];
      const full = url && !url.startsWith("data:") ? new URL(url, sheet.href ?? document.baseURI) : null;
      rules.push(!full ? Promise.resolve(text) : full.origin !== location.origin ? Promise.resolve("") : font(full.href).then((data) => (data ? text.replace(url!, data) : "")));
    }
  }
  return (await Promise.all(rules)).join("\n");
}

/** What a picture shows now, or nothing when it comes from another site. */
function pixels(from: HTMLImageElement | HTMLCanvasElement, w: number, h: number): string {
  try {
    const c = document.createElement("canvas");
    const scale = Math.min(1, 1200 / Math.max(w, 1));
    c.width = Math.round(w * scale); c.height = Math.round(h * scale);
    c.getContext("2d")!.drawImage(from, 0, 0, c.width, c.height);
    return c.toDataURL();
  } catch { return ""; }
}

/** The page as it is at this moment, with what was typed and chosen. Passwords are never copied. */
export function copyPage(): HTMLElement {
  const page = document.documentElement, copy = page.cloneNode(true) as HTMLElement;
  const from = [...page.querySelectorAll<HTMLElement>("*")], to = [...copy.querySelectorAll<HTMLElement>("*")];
  from.forEach((a, i) => {
    const b = to[i];
    if (a instanceof HTMLInputElement) {
      if (a.type === "password") b.removeAttribute("value");
      else if (a.type !== "file") b.setAttribute("value", a.value);
      b.toggleAttribute("checked", a.checked);
    } else if (a instanceof HTMLTextAreaElement) b.textContent = a.value;
    else if (a instanceof HTMLOptionElement) b.toggleAttribute("selected", a.selected);
    else if (a instanceof HTMLImageElement) {
      const box = a.getBoundingClientRect();
      b.removeAttribute("srcset");
      b.setAttribute("src", (a.complete && a.naturalWidth && pixels(a, a.naturalWidth, a.naturalHeight)) || "data:,");
      b.setAttribute("width", String(Math.round(box.width))); b.setAttribute("height", String(Math.round(box.height)));
    } else if (a instanceof HTMLCanvasElement) {
      const img = document.createElement("img");
      img.src = pixels(a, a.width, a.height) || "data:,";
      img.className = a.className;
      b.replaceWith(img);
    }
    // A list that was scrolled shows the same part.
    if ((a.scrollTop || a.scrollLeft) && a !== document.body) for (const child of b.children) (child as HTMLElement).style.translate = `${-a.scrollLeft}px ${-a.scrollTop}px`;
  });
  copy.querySelectorAll(LEAVE_OUT).forEach((x) => x.remove());
  return copy;
}

/** Copies the page at once, so that whatever opens next is not in it. The rest may take a moment. */
export async function pageAsSvg(): Promise<{ svg: string; w: number; h: number }> {
  const page = document.documentElement, copy = copyPage();
  const w = page.clientWidth || innerWidth, h = Math.min(Math.max(page.scrollHeight, innerHeight), TALLEST);
  const css = await rulesOf(document.styleSheets, innerHeight);
  const style = document.createElement("style");
  // Nothing moves in a picture, so everything stands where its movement ends.
  style.textContent = `${css}\n*, *::before, *::after { animation: none !important; transition: none !important; }`;
  copy.querySelector("head")?.append(style);
  // Signs that a file of this kind may not hold.
  const text = new XMLSerializer().serializeToString(copy).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "");
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="${w}" height="${h}">${text}</foreignObject></svg>`, w, h };
}
