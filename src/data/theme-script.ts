/** Apart from theme.ts, because the layout runs on the server and that file only in a browser. */
export const THEME_KEY = "fon-theme-v1";
/** Runs before the first paint, so a dark portal never flashes white while it loads. The public website is always light. */
export const THEME_SCRIPT = `try{if(localStorage.getItem("${THEME_KEY}")==='"dark"'&&!/^\\/website(\\/|$)/.test(location.pathname))document.documentElement.dataset.theme="dark"}catch{}`;
