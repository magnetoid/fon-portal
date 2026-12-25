import type { NextConfig } from "next";

const config: NextConfig = {
  // Keep the development badge off the side menu and the Assistant button.
  devIndicators: { position: "top-right" },
  // The home folder above this project is itself a git repository, so pin the root here.
  turbopack: { root: import.meta.dirname },
  // The browser must always ask for the newest worker, or an old one keeps serving an old Show day screen.
  headers: async () => [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Content-Type", value: "application/javascript; charset=utf-8" }] }],
};

export default config;
