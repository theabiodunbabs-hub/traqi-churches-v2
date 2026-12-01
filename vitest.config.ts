import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/**/*.test.ts"],
    // tests/sql builds a whole database in memory: give a busy laptop time, and don't build many at once
    testTimeout: 240000, hookTimeout: 240000, maxWorkers: 2, minWorkers: 1,
  },
});
