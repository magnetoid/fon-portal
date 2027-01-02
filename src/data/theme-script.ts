/** Apart from theme.ts, because the layout runs on the server and that file only in a browser. */
export const THEME_KEY = "fon-theme-v1", LOOK_KEY = "fon-look-v1";
/** The themes that a person can pick. The first is the main one. The colours of the others are in app/themes.css. */
export const LOOKS = [
  { id: "fon", label: "Freaks of Nature", note: "The main theme." },
  { id: "storefront", label: "Storefront", note: "Like a shop admin: grey page, white cards, dark bar on top." },
  { id: "backstage", label: "Backstage", note: "Dark menu, lime marks, sharp corners." },
  { id: "lagoon", label: "Lagoon", note: "Sea blue, with round corners." },
  { id: "meadow", label: "Meadow", note: "Green on warm paper." },
  { id: "sunset", label: "Sunset", note: "Orange and sand, with round corners." },
  { id: "contrast", label: "High contrast", note: "Strong lines and text, for bright light." },
] as const;
export type Look = (typeof LOOKS)[number]["id"];
/** Runs before the first paint, so the portal never shows other colours while it loads. The public website always looks the same. */
export const THEME_SCRIPT = `try{if(!/^\\/website(\\/|$)/.test(location.pathname)){var d=document.documentElement.dataset,l=/^"(${LOOKS.slice(1).map((l) => l.id).join("|")})"$/.exec(localStorage.getItem("${LOOK_KEY}"));if(localStorage.getItem("${THEME_KEY}")==='"dark"')d.theme="dark";if(l)d.look=l[1]}}catch{}`;
