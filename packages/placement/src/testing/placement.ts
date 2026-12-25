/**
 * The properties every solver's drag has, run on any `PlacementSolver`: the library's tests on its own solvers, a host on
 * the one it writes. Pure: no test runner, no DOM. The zone rule is read by brute force from the zones the solver lists
 * (./rule), never by the library's lookup, and it knows no layout model. See docs/placement.md, Entry: testing.
 */
import type { Point } from "../../index";
import { propertyTally, sameData, seeded } from "../harness";
import { placementDrag, type PlacementLayout, type PlacementRefusal } from "../solver";
import { checkDrag, nameOf } from "./drag-checks";
import { checkHome, checkInert, checkMeasures, checkOutside, checkPaths, checkPoints, checkShapes } from "./hit-checks";
import { PLACEMENT_PROPERTIES, type PlacementConformance, type PlacementConformanceOptions, type PlacementProperty } from "./properties";
import { hitRunOf, NO_SCROLL } from "./run";

/** The properties a solver need not have: each is required only where it says or shows it has it. */
const OPTIONAL: ReadonlySet<PlacementProperty> = new Set(["stack-moves-whole", "withheld-refused", "scroll-moves-the-content", "inert-moves-nothing"]);

/**
 * Runs every property on every subject of every state (`solver.subjects`), on both bases, over every place the solver
 * lists and seeded points, walks and sweeps, scrolling the content where it runs past the area. A run passes when nothing
 * failed **and every required property was checked at least once** (`options.require`): a run over states too small to show
 * one fails and says so. Where a layout closes panes (`PlacementLayout.closed`), a subject it draws neither open nor
 * closed (a folded pane that shows nothing) is passed over: a drag has nothing to lift there.
 */
export function placementConformance<S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal>(states: Iterable<S>, options: PlacementConformanceOptions<S, K, P, L, R>): PlacementConformance {
  const { solver, area, hit: hitOptions = {}, seed = 1, limit = 20 } = options;
  const { counts, failures, checkFor } = propertyTally(PLACEMENT_PROPERTIES, limit);
  const shown = new Set<PlacementProperty>([...(solver.stackOf ? (["stack-moves-whole"] as const) : []), ...(solver.withholds ? (["withheld-refused"] as const) : [])]);
  let n = 0;
  for (const state of states) {
    const lift = solver.solve(state, area);
    for (const subject of solver.subjects(state)) {
      const key = subject.kind === "pane" ? subject.pane : subject.stack.active;
      const own = solver.stackOf?.(state, key)?.active ?? key;
      if (lift.closed && !lift.panes.has(own) && !lift.closed(own)) continue;
      const rnd = seeded(seed + n * 7919);
      let offset: Point = NO_SCROLL;
      const drag = placementDrag(state, subject, { solver, area, scroll: () => offset });
      const scrollTo = (to: Point): void => void (offset = to);
      if (subject.kind === "pane" && [drag.lift, drag.base].some(({ layout }) => layout.closed?.(subject.pane))) shown.add("inert-moves-nothing");
      const name = `state ${n}, ${nameOf(subject)}`;
      checkDrag({ solver, drag, check: checkFor(name), rnd, scrollTo });
      for (const basis of ["lift", "base"] as const) {
        const check = checkFor(`${name}, ${basis}`);
        const run = hitRunOf({ solver, drag, check, rnd, scrollTo }, basis, hitOptions);
        const { hit, reach, randomIn } = run;
        if (reach) shown.add("scroll-moves-the-content");
        const points = Array.from({ length: 200 }, () => randomIn(area));
        for (const target of hit.targets) for (let i = 0; i < 6; i++) points.push(randomIn(target.hit));
        const visible = points.filter((p) => p.x > area.x && p.x < area.x + area.width && p.y > area.y && p.y < area.y + area.height);
        const [targets, zones, map] = [hit.targets, hit.zones, visible.map((p) => hit.placeAt(p))];
        checkShapes(run);
        checkPoints(run, visible, NO_SCROLL);
        checkPaths(run);
        checkMeasures(run, visible);
        checkInert(run);
        checkHome(run);
        if (reach) {
          for (let i = 0; i < 3; i++) {
            const to = { x: rnd() * reach.x, y: rnd() * reach.y };
            scrollTo(to);
            checkPoints(run, visible.slice(0, 80), to);
          }
          scrollTo(NO_SCROLL);
          checkOutside(run);
        }
        // Last: nothing held above moved the map.
        check("fixed-map", hit.targets === targets && hit.zones === zones && sameData(visible.map((p) => hit.placeAt(p)), map), () => "the map changed during the drag");
      }
    }
    n++;
  }
  const required = options.require ?? PLACEMENT_PROPERTIES.filter((p) => !OPTIONAL.has(p) || shown.has(p));
  const unproved = required.filter((p) => counts[p].checked === 0);
  return { ok: Object.values(counts).every((c) => c.failed === 0) && unproved.length === 0, failures: [...failures, ...unproved.map((p) => `${p}: never checked: these states show no case of it`)], counts };
}
