/**
 * Layering rules (dependency-cruiser), run by `scripts/dirt.mjs` as part of `pnpm check`. A violation count above
 * `dirt-baseline.json` fails the check; the baseline only ever goes down.
 */
module.exports = {
  forbidden: [
    { name: "no-circular", severity: "error", from: {}, to: { circular: true } },
    {
      name: "placement-not-motion",
      severity: "error",
      from: { path: "^packages/placement/(src|index)" },
      to: { path: "(^packages/motion|@n-uf/motion)" },
    },
    {
      name: "motion-not-placement",
      severity: "error",
      from: { path: "^packages/motion/(src|index|browser)" },
      to: { path: "(^packages/placement|@n-uf/placement)" },
    },
    {
      name: "motion-not-docking",
      severity: "error",
      from: { path: "^packages/motion/(src|index|browser)" },
      to: { path: "(^packages/docking|@n-uf/docking)" },
    },
    {
      // The general layer never reaches up into the docking model built on it.
      name: "placement-not-docking",
      severity: "error",
      from: { path: "^packages/placement/(src|index)" },
      to: { path: "(^packages/docking|@n-uf/docking)" },
    },
    {
      // Docking never imports motion, its types included: the fit of the two is docking's own test.
      name: "docking-not-motion",
      severity: "error",
      from: { path: "^packages/docking/src/" },
      to: { path: "(^packages/motion|@n-uf/motion)" },
    },
    {
      // Docking builds on placement's published entries only.
      name: "docking-placement-entries-only",
      severity: "error",
      from: { path: "^packages/docking/src/" },
      to: { path: "^packages/placement/", pathNot: "^packages/placement/(index[.]ts|src/[^/]+/index[.]ts)$" },
    },
    { name: "packages-not-apps", severity: "error", from: { path: "^packages" }, to: { path: "^apps" } },
    {
      name: "apps-public-entries-only",
      severity: "error",
      from: { path: "^apps" },
      to: { path: "^packages/[^/]+/src/", pathNot: "/index[.]ts$" },
    },
    {
      name: "cross-folder-via-index",
      severity: "error",
      from: { path: "^packages/([^/]+)/src/([^/]+)/" },
      to: { path: "^packages/$1/src/[^/]+/", pathNot: ["^packages/$1/src/$2/", "/index[.]ts$"] },
    },
    {
      // The stack stands on the root (geometry) alone: it imports only `src/*.ts` and its own folder.
      name: "stack-root-only",
      severity: "error",
      from: { path: "^packages/placement/src/stack/" },
      to: { path: "^packages/placement/src/[^/]+/", pathNot: "^packages/placement/src/stack/" },
    },
    {
      // The popup positioner stands on the root (geometry) alone: it imports only `src/*.ts` and its own folder.
      name: "popup-root-only",
      severity: "error",
      from: { path: "^packages/placement/src/popup/" },
      to: { path: "^packages/placement/src/[^/]+/", pathNot: "^packages/placement/src/popup/" },
    },
    {
      // The solver knows no layout model: it stands on the root (geometry, `Target`) alone.
      name: "solver-root-only",
      severity: "error",
      from: { path: "^packages/placement/src/solver/" },
      to: { path: "^packages/placement/src/[^/]+/", pathNot: "^packages/placement/src/solver/" },
    },
    {
      // Tiling stands on the root and the solver entry.
      name: "tiling-solver-and-root-only",
      severity: "error",
      from: { path: "^packages/placement/src/tiling/" },
      to: { path: "^packages/placement/src/[^/]+/", pathNot: ["^packages/placement/src/tiling/", "^packages/placement/src/solver/index[.]ts$"] },
    },
    {
      // The strip stands on the root and the solver entry, never on tiling: a model that is no split tree needs none of it.
      name: "strip-solver-and-root-only",
      severity: "error",
      from: { path: "^packages/placement/src/strip/" },
      to: { path: "^packages/placement/src/[^/]+/", pathNot: ["^packages/placement/src/strip/", "^packages/placement/src/solver/index[.]ts$"] },
    },
    {
      // Placement's testing entry reads the public entries, as a host's tests do. The one exception is the tiling runs'
      // own folder, whose names `/tiling` still exports: the release that drops them there moves the folder here.
      name: "placement-testing-entries-only",
      severity: "error",
      from: { path: "^packages/placement/src/testing/" },
      to: {
        path: "^packages/placement/src/[^/]+/",
        pathNot: ["^packages/placement/src/testing/", "^packages/placement/src/(solver|strip|tiling|stack|popup)/index[.]ts$", "^packages/placement/src/tiling/conformance/index[.]ts$"],
      },
    },
    {
      // No runtime module reads placement's testing entry, nor what its runs are made of. The one exception is
      // `/tiling`'s deprecated names (src/tiling/deprecated.ts), which the next release removes.
      name: "placement-testing-not-runtime",
      severity: "error",
      from: {
        path: "^packages/[^/]+/(src/|index[.]ts)",
        pathNot: ["^packages/[^/]+/src/testing/", "^packages/placement/src/tiling/(conformance/|deprecated[.]ts$)"],
      },
      to: { path: "^packages/placement/src/(testing/|tiling/conformance/|harness[.]ts$)" },
    },
  ],
  options: {
    tsPreCompilationDeps: true,
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(node_modules|/dist/|/test/|/__tests__/)" },
    enhancedResolveOptions: { exportsFields: ["exports"], conditionNames: ["types", "import", "default"] },
  },
};
