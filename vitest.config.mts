import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    // The screens take several seconds each when the computer is busy.
    testTimeout: 20_000, environment: "jsdom", globals: true, setupFiles: "./tests/setup.ts",
    // These need a running Supabase. See supabase/README.md.
    exclude: [...configDefaults.exclude, "supabase/**"] },
});
