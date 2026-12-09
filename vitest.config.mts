import { defineConfig } from "vitest/config";
import AlphabeticalSequencer from "./tests/integration/sequencer";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      // `server-only` melempar error di luar React Server; di test cukup modul kosong.
      "server-only": new URL("./tests/stubs/server-only.ts", import.meta.url).pathname,
    },
  },
  test: {
    environment: "node",
    // Urutan file tetap (alfabetis) — penting untuk tes integrasi yang berbagi database.
    sequence: { sequencer: AlphabeticalSequencer },
    include: ["src/**/*.test.{ts,tsx}", "tests/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: ["src/server/**", "src/shared/**"],
      exclude: ["src/generated/**"],
    },
  },
});
