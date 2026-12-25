/**
 * A run neighbor's facing band reads home (src/tiling/split-solver/zones.ts, the property `neighbor-facing-band` of
 * src/tiling/conformance/), and its red controls: each mutant breaks one part of the rule, and a named assertion
 * has to fail on it. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/neighbor-facing-band-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/neighbor-facing-band-mutants.mjs 2          these
 *   node scripts/neighbor-facing-band-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";
import { placed } from "./placed.mjs";

const HIT = "test/tiling-hit.test.ts";
const zones = "src/tiling/split-solver";
const core = "src/solver";
const PROPERTY = /neighbor-facing-band: points failed/;
const TEST = /a run neighbor's facing band reads home, one place with the lift rect/;

const MUTANTS = [
  {
    n: 1,
    what: "facing band: the facing band reads swap (the rule before this one: its strip belongs to the swap)",
    patches: [[zones, "if (band) zone(null, rectShape(band), group);", ""]],
    by: [HIT, PROPERTY, TEST],
  },
  {
    n: 2,
    what: "facing band: the home band takes a short neighbor whole",
    patches: [[zones, "const depth = Math.min(edgeBand, HOME_BAND_MAX * along);", "const depth = along <= 64 ? along : Math.min(edgeBand, HOME_BAND_MAX * along);"]],
    by: [HIT, PROPERTY, TEST],
  },
  {
    n: 3,
    what: "facing band: the band is a second place (a pointer from the lift rect into it starts a new hold)",
    patches: [
      [
        core,
        "    let place = homePlace;\n",
        '    let place = given.place !== null || given.target === "home" ? homePlace : (byKey.get("home-band") ?? { ...homePlace, key: "home-band", zones: [] });\n    byKey.set(place.key, place);\n',
      ],
      [core, "(place && homeLike(place) ? homePlace : place)", '(place && place.key !== "home-band" && homeLike(place) ? homePlace : place)'],
    ],
    by: [HIT, PROPERTY, TEST],
  },
  {
    n: 4,
    what: "facing band: the band is always a quarter of the pane, deeper than its edge band where that is less (a pane of 40 to 48 px)",
    patches: [[zones, "const depth = Math.min(edgeBand, HOME_BAND_MAX * along);", "const depth = HOME_BAND_MAX * along;"]],
    by: [HIT, PROPERTY, TEST],
  },
];

await runMutants({ startVitest, packagePath: "packages/placement", mutants: placed(MUTANTS) });
