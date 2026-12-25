import { defineConfig } from "tsup";

/**
 * The published build: one package, ES modules with type definitions.
 *
 * - `index` is the docking model; `drag` a drag's lanes, targets and grab; `storage` the stored state; `testing` holds the
 *   conformance rows, landing rows and their runners, on `index`. All are pure: no DOM, no globals. Each entry here is in
 *   both `exports` and `publishConfig.exports` of package.json (scripts/check-dist.mjs).
 * - `@n-uf/placement` (the general layer the model is built on) is the one dependency and stays external.
 * - platform "neutral": nothing Node- or browser-specific is assumed.
 */
export default defineConfig({
  entry: {
    index: "src/index.ts",
    drag: "src/drag/index.ts",
    storage: "src/store/index.ts",
    testing: "src/testing/index.ts",
  },
  external: ["@n-uf/placement"],
  splitting: true,
  format: ["esm"],
  dts: true,
  sourcemap: true,
  clean: true,
  target: "es2022",
  platform: "neutral",
});
