import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    // Jede Datei legt eigene Wegwerf-Datenbanken an; Migrationen brauchen Zeit.
    testTimeout: 120_000,
  },
});
