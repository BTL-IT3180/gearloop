import path from "node:path";
import { defineConfig } from "vitest/config";
import { loadTestEnvironment } from "./tests/helpers/test-database";

// Vitest does not load Next.js env files. Read only the dedicated test file;
// exported variables (including CI's DATABASE_URL) take precedence.
loadTestEnvironment(__dirname);

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
