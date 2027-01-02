import { createSavedState } from "./saved-state";
import { LOOK_KEY, LOOKS, THEME_KEY, type Look } from "./theme-script";

/** Light or dark. Everybody chooses for themselves in their menu, and it stays in their browser. */
export type Theme = "light" | "dark";
const store = createSavedState<Theme>(THEME_KEY, "light", (x) => x === "light" || x === "dark");
export const useTheme = store.use, setTheme = store.set;

/** The theme: colours, menu and corners. It goes with light and with dark. */
const look = createSavedState<Look>(LOOK_KEY, "fon", (x) => LOOKS.some((l) => l.id === x));
export const useLook = look.use, setLook = look.set;

/** The public website and its preview are always light. */
export const isWebsite = (path: string) => path === "/website" || path.startsWith("/website/");
