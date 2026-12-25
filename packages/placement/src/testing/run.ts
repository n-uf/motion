/** One drag under check: the solver, the drag, and what the checks share. See ./placement. */
import type { Point, Rect } from "../../index";
import type { PropertyCheck } from "../harness";
import { PLACEMENT_HIT_DEFAULTS, type PlacementBasis, type PlacementDrag, type PlacementHit, type PlacementHitOptions, type PlacementLayout, type PlacementRefusal, type PlacementSolver } from "../solver";
import type { PlacementProperty } from "./properties";
import { zoneRule, type ZoneRule } from "./rule";

/** A drag and its solver, with the tally's check for it. */
export interface DragRun<S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal> {
  readonly solver: PlacementSolver<S, K, P, L, R>;
  readonly drag: PlacementDrag<S, K, P, L, R>;
  readonly check: PropertyCheck<PlacementProperty>;
  readonly rnd: () => number;
  /** Scrolls the content under the drag: the offset `drag.scroll` gives from now on. */
  readonly scrollTo: (offset: Point) => void;
}

/** Its hit on one basis, with the rule read apart from it. */
export interface HitRun<S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal> extends DragRun<S, K, P, L, R> {
  readonly basis: PlacementBasis;
  readonly hit: PlacementHit<S, K, P, L, R>;
  readonly rule: ZoneRule<S, K, P, L, R>;
  readonly measures: { readonly edge: number; readonly travel: number; readonly cap: number };
  /** The furthest the content scrolls, or null where it fits. */
  readonly reach: Point | null;
  readonly randomIn: (r: Rect) => Point;
}

export const NO_SCROLL: Point = { x: 0, y: 0 };

/** How far `layout`'s content runs past `area`, or null where it doesn't. */
function reachOf(layout: PlacementLayout<unknown>, area: Rect): Point | null {
  const { content } = layout;
  if (!content) return null;
  const by = { x: Math.max(0, content.x + content.width - area.x - area.width), y: Math.max(0, content.y + content.height - area.y - area.height) };
  return by.x > 0 || by.y > 0 ? by : null;
}

export function hitRunOf<S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal>(run: DragRun<S, K, P, L, R>, basis: PlacementBasis, options: PlacementHitOptions): HitRun<S, K, P, L, R> {
  const { drag, solver, rnd } = run;
  return {
    ...run,
    basis,
    hit: drag.hit(basis, options),
    rule: zoneRule(solver, drag, basis),
    measures: { ...PLACEMENT_HIT_DEFAULTS, ...options },
    reach: reachOf(drag[basis].layout, drag.area),
    randomIn: (r) => ({ x: r.x + rnd() * r.width, y: r.y + rnd() * r.height }),
  };
}

export const spot = (p: Point): string => `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
