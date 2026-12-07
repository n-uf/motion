/** The empty-side recorder's own vitest config (`run.sh`): the normal test run never reads it. */
import { defineConfig } from "vitest/config";

export default defineConfig({
  root: new URL("../..", import.meta.url).pathname,
  test: { environment: "node", include: ["scripts/empty-side/record.mjs"], testTimeout: 3_600_000 },
});
