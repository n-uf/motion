/**
 * A run neighbor's facing band reads home (src/tiling/hit.ts, the property `neighbor-facing-band` of
 * src/tiling/hit-conformance.ts), and its red controls: each mutant breaks one part of the rule, and a named assertion
 * has to fail on it. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/neighbor-facing-band-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/neighbor-facing-band-mutants.mjs 2          these
 *   node scripts/neighbor-facing-band-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const HIT = "test/tiling-hit.test.ts";
const hit = "src/tiling/hit.ts";
const PROPERTY = /neighbor-facing-band: points failed/;
const TEST = /a run neighbor's facing band reads home, one place with the lift rect/;

const MUTANTS = [
  {
    n: 1,
    what: "facing band: the facing band reads swap (the rule before this one: its strip belongs to the swap)",
    patches: [
      [
        hit,
        "const band = gone?.facing ? homeBandOf(rect, paneCenter(rect, paneOptions), boxOf(shapes.center), gone.facing) : null;",
        "const band: Rect | null = null;",
      ],
    ],
    by: [HIT, PROPERTY, TEST],
  },
  {
    n: 2,
    what: "facing band: the home band takes a short neighbor whole",
    patches: [[hit, "const depth = Math.min(edgeBand, HOME_BAND_MAX * along);", "const depth = along <= 64 ? along : Math.min(edgeBand, HOME_BAND_MAX * along);"]],
    by: [HIT, PROPERTY, TEST],
  },
  {
    n: 3,
    what: "facing band: the band is a second place (a pointer from the lift rect into it starts a new hold)",
    patches: [
      [
        hit,
        "if (band) homePlace.pieces.push({ poly: rectPoly(band), box: band, cuts: partsAbove });",
        "if (band) placeFor(`home-band:${k}`, HOME, ph, body.id, { poly: rectPoly(band), box: band, cuts: partsAbove });",
      ],
      [
        hit,
        "if (pane.band && inside(pane.band, p)) return { place: homePlace, refused: null };",
        "if (pane.band && inside(pane.band, p)) return { place: byId.get(`home-band:${key(pane.body.at)}`)!, refused: null };",
      ],
      [
        hit,
        "const effective = (p: Place<K> | null): Place<K> | null => (p && homeLike(p) ? homePlace : p);",
        'const effective = (p: Place<K> | null): Place<K> | null => (p && !p.id.startsWith("home-band:") && homeLike(p) ? homePlace : p);',
      ],
    ],
    by: [HIT, PROPERTY, TEST],
  },
  {
    n: 4,
    what: "facing band: the band is always a quarter of the pane, deeper than its edge band where that is less (a pane of 40 to 48 px)",
    patches: [[hit, "const depth = Math.min(edgeBand, HOME_BAND_MAX * along);", "const depth = HOME_BAND_MAX * along;"]],
    by: [HIT, PROPERTY, TEST],
  },
];

await runMutants({ startVitest, packagePath: "packages/placement", mutants: MUTANTS });
