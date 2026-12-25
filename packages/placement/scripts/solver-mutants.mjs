/**
 * The drag over any layout model (src/solver/), the strip (src/strip/), the conformance run (src/testing/), a pane's
 * regions as polygons (src/tiling/regions.ts) and the one net policy, and their red controls: each mutant breaks one part
 * of a rule, and a named assertion has to fail on it. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/solver-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/solver-mutants.mjs 2 9        these
 *   node scripts/solver-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";
import { placed } from "./placed.mjs";

const HOLD = "test/solver-hold.test.ts";
const RUN = "test/solver-conformance.test.ts";
const STRIP = "test/strip.test.ts";
const REGIONS = "test/tiling-region-shapes.test.ts";
const NET = "test/tiling-net.test.ts";
const core = "src/solver";
const regions = "src/tiling/regions.ts";

const MUTANTS = [
  // Which zone is read, and what keeps a hold.
  {
    n: 1,
    what: "two zones with no group share one: the travel measure keeps a place across them",
    patches: [[core, "if (place.group === undefined || (home", "if ((home"]],
    by: [HOLD, /neither has a group/, /no group is none in common/],
  },
  {
    n: 2,
    what: "an empty group counts as one",
    patches: [[core, "const group = given.group || undefined;", "const group = given.group;"]],
    by: [HOLD, /an empty group is none/, /no group is none in common/],
  },
  {
    n: 3,
    what: "a refused zone falls sideways, to another group's",
    patches: [[core, "(group !== undefined && zone.group !== undefined && zone.group !== group) || ", ""]],
    by: [HOLD, /no body beneath: nothing, not the other pane/],
  },
  {
    n: 4,
    what: "the highest layer shows on top",
    patches: [[core, "sort((a, b) => a.layer - b.layer)", "sort((a, b) => b.layer - a.layer)"]],
    by: [HOLD, /expected/, /a lower layer shows over a higher one/],
  },
  {
    n: 5,
    what: "the scroll is read once and kept",
    patches: [
      [core, "  const contentAt = (point: Point): Point => {\n    const by = drag.scroll?.();", "  let kept: Point | undefined;\n  const contentAt = (point: Point): Point => {\n    const by = (kept ??= drag.scroll?.());"],
    ],
    by: [STRIP, /the pointer is over the last column's start/],
  },
  {
    n: 6,
    what: "content out of the area's sight is hit",
    patches: [[core, "const cropped = drag.scroll !== undefined || lift.layout.content !== undefined || base.layout.content !== undefined;", "const cropped = false;"]],
    by: [STRIP, /the stack runs on there, out of sight/],
  },
  {
    n: 7,
    what: "a place that gives the lift back is home only where its state is the lift itself",
    patches: [[core, " || map.arrangement(previewOf(place).state) === liftArrangement", ""]],
    by: [RUN, /resolver-home-equivalence: /, /resolver-home-equivalence.*strip/],
  },
  {
    n: 8,
    what: "a place is laid out anew at every ask",
    patches: [[core, "if (!preview) previews.set(id,", "previews.set(id,"]],
    by: [RUN, /non-vacuous-conformance: failures/],
  },
  // The run.
  {
    n: 9,
    what: "a required property never checked passes the run",
    patches: [["src/testing", "const unproved = required.filter((p) => counts[p].checked === 0);", "const unproved: PlacementProperty[] = [];"]],
    by: [RUN, /a vacuous run fails/],
  },
  // The strip.
  {
    n: 10,
    what: "an insert lands on the other side",
    patches: [["src/strip", 'place.side === "left" ? [moving, column] : [column, moving]', 'place.side === "left" ? [column, moving] : [moving, column]']],
    by: [STRIP, /expected/, /a whole column: insert, swap, join, append/],
  },
  // A pane's regions as polygons.
  {
    n: 11,
    what: "regions: the pixel grid rounds the center past the pane",
    patches: [[regions, "right: Math.min(c.right, c.width),", "right: c.right,"]],
    by: [REGIONS, /zones-convex-all-subsets: (the areas of|a corner of)/],
  },
  {
    n: 12,
    what: "regions: beside a side left out the polygon is still cut along the diagonal (its corner is nobody's)",
    patches: [[regions, "    if (!has(next)) return [point(edge[next], edge[side]), point(edge[next], inner[side])];\n", ""]],
    by: [REGIONS, /zones-convex-all-subsets: the areas of/],
  },
  {
    n: 13,
    what: "regions: a band under 1 px parts along the corner's diagonal, not where the regions do",
    patches: [[regions, "if (met === 1) return [corner, center];", "if (met > 0) return [corner, center];"]],
    by: [REGIONS, /zones-convex-all-subsets: \[/, /a point inside a polygon is in the region of that name/],
  },
  // The net.
  {
    n: 14,
    what: "net: on under a fold with no floor, whatever the policy",
    patches: [["src/tiling/fold-plan", "netOf(options.net, options.floor?.(child, axis, split))", '(options.floor ? netOf(options.net, options.floor(child, axis, split)) : true)']],
    by: [NET, /fold-identity-when-unfolded: the panes and splits/],
  },
  {
    n: 15,
    what: "net: `fold: undefined` is refused as a fold",
    patches: [["src/tiling/layout", 'if ("fold" in options && options.fold !== undefined)', 'if ("fold" in options)']],
    by: [NET, /does not fold a split tree/, /`fold: undefined` spread in/],
  },
];

await runMutants({ startVitest, packagePath: "packages/placement", mutants: placed(MUTANTS) });
