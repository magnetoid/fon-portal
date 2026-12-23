import type { NextConfig } from "next";

const config: NextConfig = {
  // Keep the development badge off the side menu and the Assistant button.
  devIndicators: { position: "top-right" },
  // The home folder above this project is itself a git repository, so pin the root here.
  turbopack: { root: import.meta.dirname },
};

export default config;
