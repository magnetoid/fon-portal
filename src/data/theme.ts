import { createSavedState } from "./saved-state";
import { THEME_KEY } from "./theme-script";

/** Light or dark. Everybody chooses for themselves in their menu, and it stays in their browser. */
export type Theme = "light" | "dark";
const store = createSavedState<Theme>(THEME_KEY, "light", (x) => x === "light" || x === "dark");
export const useTheme = store.use, setTheme = store.set;

/** The public website and its preview are always light. */
export const isWebsite = (path: string) => path === "/website" || path.startsWith("/website/");
