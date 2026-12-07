/**
 * 26.12.13's side of the property "An empty side docks as in 26.12.13" (`test/empty-side.test.ts`): `run.sh` puts that
 * release's docking source in `.base-src`; this plays the property's windows (`test/empty-side-measure.ts`) on it,
 * through this checkout's landing model, and writes `test/fixtures/empty-side-base.json`: per window and empty side,
 * what a release commits at each probe point of the side's box (the rail's points after the box's), at each pace of
 * `PACES` (`commits`, keyed by the pace), and what a slow rest
 * on the rail and a slow pass across it commit. The probe points and the boxes are read in this checkout, so both sides
 * probe the same points; the landing model is this checkout's, so the two sides differ only by docking's lanes (as in
 * `scripts/new-column-hit/record.mjs`).
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { it } from "vitest";
import * as base from "../../.base-src/index.ts";
import { createLandingModel } from "@n-uf/motion/drag";
import { PACES, emptySideWindows, pressOf, probePoints, railPasses, railPoints, releasesAt } from "../../test/empty-side-measure.ts";
import { runs } from "../../test/new-column-hit-measure.ts";

const here = dirname(fileURLToPath(import.meta.url));

it("records 26.12.13's side", () => {
  const windows = {};
  for (const { w, sides } of emptySideWindows()) {
    const d = pressOf(base, w);
    if (!d) continue;
    const out = {};
    for (const s of sides) {
      const points = [...probePoints(s.box), ...(s.rail ? railPoints(s.rail, s.box) : [])];
      const rail = railPasses(createLandingModel, d, s);
      const commits = Object.fromEntries(PACES.map((pace) => [pace, runs(releasesAt(createLandingModel, d, s, points, pace))]));
      out[s.side] = { commits, ...(rail ? { rest: rail.rest, pass: rail.pass } : {}) };
    }
    windows[w.name] = out;
  }
  writeFileSync(join(here, "../../test/fixtures/empty-side-base.json"), `${JSON.stringify({ base: process.env.EMPTY_SIDE_BASE ?? "v26.12.13", windows }, null, 1)}\n`);
  console.log(`recorded ${Object.keys(windows).length} windows`);
});
