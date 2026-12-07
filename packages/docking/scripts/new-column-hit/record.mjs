/**
 * 26.12.13's side of the property "A new column's lane is hit on its line" (`test/new-column-hit.test.ts`): `run.sh`
 * puts that release's docking source in `.base-src`; this plays the property's windows
 * (`test/new-column-hit-windows.ts`) on it, through this checkout's landing model, with the property's own measures
 * (`test/new-column-hit-measure.ts`) and writes `test/fixtures/new-column-hit-base.json`: per window, every lane's rect,
 * the marks, each new-column line's band, lane id, spot id and rect, the walks onto each line (what each resting point
 * shows and what a release there commits), the seam walks (what each resting point shows) and the probes of the rule
 * over a refused place. The landing model is this checkout's, so the two sides differ only by docking's lanes: 26.12.13's
 * lanes have no `hits`, and the model reads them as it read them then (`@n-uf/motion`'s `scripts/hits-corpus/run.sh`),
 * while its later rules (a refused place's, "Refusal holds no lane shut") are on both sides alike.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { it } from "vitest";
import * as base from "../../.base-src/index.ts";
import { createLandingModel } from "@n-uf/motion/drag";
import { dragOf, linesOf, marksOf, probesOf, rectsOf, runs, seamWalksOf, walksOf } from "../../test/new-column-hit-measure.ts";
import { hitWindows } from "../../test/new-column-hit-windows.ts";

const here = dirname(fileURLToPath(import.meta.url));

it("records 26.12.13's side", () => {
  const windows = {};
  for (const w of hitWindows()) {
    const d = dragOf(base, w);
    if (!d) continue;
    const walks = {};
    for (const [k, rs] of walksOf(base, w, d, createLandingModel)) walks[k] = { shown: runs(rs.map((r) => r.shown)), commit: runs(rs.map((r) => r.commit)) };
    const seams = {};
    for (const [k, rs] of seamWalksOf(base, w, d, createLandingModel)) seams[k] = runs(rs.map((r) => r.shown));
    const probes = {};
    for (const p of probesOf(d, createLandingModel)) probes[p.name] = { lanes: p.lanes, frames: p.frames, bare: p.bare, entered: p.entered };
    windows[w.name] = { rects: rectsOf(d.drag), marks: marksOf(d.drag), lines: linesOf(d.drag), walks, seams, probes };
  }
  writeFileSync(join(here, "../../test/fixtures/new-column-hit-base.json"), `${JSON.stringify({ base: "7e1ccbab", windows }, null, 1)}\n`);
  console.log(`recorded ${Object.keys(windows).length} windows`);
});
