/**
 * The properties of a tiling drag's hit half (`TILING_HIT_PROPERTIES`), run on any `TilingTree` adapter: the library's tests on the reference
 * one, a host on its own (its `parts` included). Pure: no test runner, no DOM. The zone rule is checked against a second
 * copy of it (./oracle: the center by its formula, the side regions as trapezoids), never the library's own call.
 * See docs/placement.md, Entry: tiling, "A tiling drag's hit half".
 */
import type { Point } from "../../geometry";
import { propertyTally, seeded } from "../../harness";
import { tilingDrag, type TilingDragOptions } from "../drag";
import type { TilingHit, TilingHitOptions } from "../hit";
import { tilingSubjects } from "../split-solver";
import { checkFacingBands } from "./facing";
import { TILING_HIT_PROPERTIES, type TilingHitConformance, type TilingHitFacingBands } from "./hit-properties";
import { checkMeasures, checkWalks } from "./holds";
import { liftable } from "./layout";
import { inside } from "./oracle";
import { checkConvex, checkPoints, checkSides } from "./points";
import { hitRun } from "./run";
import { checkNamedCase, checkSpines } from "./spines";
import { checkFixedMap, checkWithheld } from "./withheld";

/** No pane has a least size: every room check passes. */
const NO_LEAST = (): { width: number; height: number } => ({ width: 0, height: 0 });

/** One hit under every check. The order stands: each check draws its own points from the one seeded source. */
function checkHit<T, K>(run: ReturnType<typeof hitRun<T, K>>): void {
  checkPoints(run);
  checkSides(run);
  checkFacingBands(run);
  checkConvex(run);
  checkWalks(run);
  checkMeasures(run);
  checkSpines(run);
  if (run.basis === "lift") checkNamedCase(run);
  checkWithheld(run);
  checkFixedMap(run);
}

/**
 * Runs every property on every subject of every tree (`tilingSubjects`), on both bases, over seeded points,
 * walks and sweeps. Gives the first `limit` failures (default 20) in words.
 */
export function tilingHitConformance<T, K>(trees: Iterable<T>, options: TilingDragOptions<T, K>, hitOptions: TilingHitOptions<K> = {}, limit = 20): TilingHitConformance {
  const { ok, failures, counts, reported } = tilingHitConformanceRun(trees, options, hitOptions, limit);
  return { ok, failures, counts, reported };
}

/** `tilingHitConformance`, and the run neighbors its facing-band property checked (the library's test floors). @internal */
export function tilingHitConformanceRun<T, K>(
  trees: Iterable<T>,
  options: TilingDragOptions<T, K>,
  hitOptions: TilingHitOptions<K> = {},
  limit = 20,
): TilingHitConformance & { readonly facingBands: TilingHitFacingBands } {
  const { area } = options;
  const { counts, failures, checkFor } = propertyTally(TILING_HIT_PROPERTIES, limit);
  const reported = { swapsBeside: 0, insertsMoveOthers: 0, insertsMoveOthersBeside: 0 };
  const facingBands = { x: 0, y: 0, before: 0, after: 0, short: 0, group: 0 };
  const keyOf = hitOptions.key ?? String;
  /** The sides a hit's map has on the pane `at`, as a word: a side's place exists only where its region does. */
  const sidesOnMap = (h: TilingHit<T, K>, at: K): string =>
    (["top", "right", "bottom", "left"] as const).filter((s) => h.heldOf(`beside:${s}:${keyOf(at)}`) !== null).join(",");
  let n = 0;
  for (const tree of trees) {
    for (const subject of tilingSubjects(tree, options)) {
      if (!liftable(tree, subject, options)) continue;
      const drag = tilingDrag(tree, subject, options);
      const name = `tree ${n}, ${subject.kind === "pane" ? `pane ${String(subject.pane)}` : `stack ${subject.stack.id}`}`;
      for (const basis of ["lift", "base"] as const) {
        const check = checkFor(`${name}, ${basis}`);
        checkHit(hitRun(drag, basis, options, hitOptions, check, seeded(1 + n * 7919 + (basis === "base" ? 1 : 0)), { reported, facingBands }));
        // room-free-map: the same drag with no minimum (every room check passes) has the same sides on every pane; a
        // point reads the same place where both are live; where the tight drag refuses a place, the point falls to the
        // target beneath (nothing, or for a part the region of its pane's body), never to a neighboring zone.
        const roomy = tilingDrag(tree, subject, { ...options, min: NO_LEAST });
        const [tight, loose] = [drag.hit(basis, hitOptions), roomy.hit(basis, hitOptions)];
        for (const t of tight.targets) {
          if (t.part || t.home) continue;
          check("room-free-map", sidesOnMap(tight, t.at) === sidesOnMap(loose, t.at), () => `${String(t.at)} has sides ${sidesOnMap(tight, t.at)}, with all the room ${sidesOnMap(loose, t.at)}`);
        }
        const rnd = seeded(7 + n * 131 + (basis === "base" ? 1 : 0));
        const samples: Point[] = [];
        for (let i = 0; i < 120; i++) samples.push({ x: area.x + rnd() * area.width, y: area.y + rnd() * area.height });
        for (const t of tight.targets) if (t.part) for (let i = 0; i < 4; i++) samples.push({ x: t.hit.x + rnd() * t.hit.width, y: t.hit.y + rnd() * t.hit.height });
        for (const p of samples) {
          const [z, wide] = [tight.placeAt(p), loose.placeAt(p)];
          if (z === wide) continue;
          const onPart = tight.targets.find((t) => t.part && inside(t.hit, p));
          const h = z === null ? null : tight.heldOf(z);
          // Where the two differ, the tight place is refused there: nothing, or (over a part) its pane's body beneath.
          const beneath = z === null || (!!onPart && !!h && h.kind !== "home" && h.kind !== "join" && h.at === onPart.at);
          const wideHeld = wide === null ? null : loose.heldOf(wide);
          const refusedHere = wideHeld === null || wideHeld.kind === "home" || drag.after(wideHeld).refusal !== null;
          check("room-free-map", beneath && refusedHere, () => `at ${p.x.toFixed(1)},${p.y.toFixed(1)}: ${z}, with all the room ${wide}`);
        }
      }
      // new-arrangement-sides, across the bases: the copy judges sides from the lift alone, so a pane has the same
      // sides on the lift map and the base map.
      const [onLift, onBase] = [drag.hit("lift", hitOptions), drag.hit("base", hitOptions)];
      const check = checkFor(name);
      for (const t of onBase.targets) {
        if (t.part || t.home || !onLift.targets.some((u) => !u.part && !u.home && u.at === t.at)) continue;
        check("new-arrangement-sides", sidesOnMap(onLift, t.at) === sidesOnMap(onBase, t.at), () => `${String(t.at)} has ${sidesOnMap(onLift, t.at)} on the lift, ${sidesOnMap(onBase, t.at)} on the base`);
      }
    }
    n++;
  }
  return { ok: failures.length === 0 && Object.values(counts).every((c) => c.failed === 0), failures, counts, reported, facingBands };
}
