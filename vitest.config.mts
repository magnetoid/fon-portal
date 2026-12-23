import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    // The screens take several seconds each when the computer is busy.
    testTimeout: 20_000, environment: "jsdom", globals: true },
});
