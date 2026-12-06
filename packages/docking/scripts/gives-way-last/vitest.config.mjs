/** The before-and-after sweep's own vitest config (`run.sh`): the normal test run never reads it. */
import { defineConfig } from "vitest/config";

export default defineConfig({
  root: new URL("../..", import.meta.url).pathname,
  test: { environment: "node", include: ["scripts/gives-way-last/sweep.mjs"], testTimeout: 1_800_000 },
});
