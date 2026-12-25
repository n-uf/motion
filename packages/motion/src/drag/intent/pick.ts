/**
 * The pick: which target a point is over. A zone is a target's `hits`, else its `hit`, inside its `bounds`; the lowest
 * rank wins, then the smaller zone (docs/motion.md, "Targets and the pick").
 */
import type { Point, Rect } from "../../shapes";
import { inRect } from "../kinematics";
import type { DragTarget } from "./types";

/**
 * Where a refusal ranks in the pick ({@link targetAt}): an ordering rank, not a priority. Priorities stay the integers
 * 1, 2 and 3; a refusal's tier is `refuse: true`, and the pick orders it by this rank on the same scale: after every
 * target of priority 1 and 2 (a refusal and a real target where they meet or overlap: the target wins, so a gap keeps
 * its end), before priority 3 (the float: over drawn space that takes nothing, the refusal wins over floating).
 * Among refusals the smaller zone wins. This is the one export of the rank: `@n-uf/docking`'s reference host (which doesn't
 * import motion) keeps a private copy of the same value, and a test holds the two equal.
 */
export const REFUSAL_RANK = 2.5;

/** A target's rank in the pick: its `priority`, a refusal's {@link REFUSAL_RANK}. Lower wins. */
export const pickRank = (t: Pick<DragTarget, "priority" | "refuse">): number => (t.refuse === true ? REFUSAL_RANK : t.priority);

/** Whether `point` lies strictly inside `bounds` (none: everywhere). */
export const within = (bounds: Rect | undefined, point: Point): boolean =>
  !bounds || (point.x > bounds.x && point.x < bounds.x + bounds.width && point.y > bounds.y && point.y < bounds.y + bounds.height);

/** Whether `point` lies in a target's zone (`hits` when it has them, else `hit`), grown by `margin` px, and inside its `bounds`. */
export const inZone = (t: DragTarget, point: Point, margin = 0): boolean => within(t.bounds, point) && (t.hits ? t.hits.some((r) => inRect(r, point, margin)) : inRect(t.hit, point, margin));

/** A margin per axis: px grown (shrunk, when negative) left and right, and above and below. */
export interface Margin {
  readonly x: number;
  readonly y: number;
}
/**
 * Whether `point` lies in a target's zone grown by `m.x` px left and right and `m.y` px above and below, and inside its
 * `bounds`: a band never reaches past a zone's bounds (the float's band holds nothing outside the window).
 */
export const inZoneBy = (t: DragTarget, point: Point, m: Margin): boolean =>
  within(t.bounds, point) && (t.hits ?? [t.hit]).some((r) => point.x >= r.x - m.x && point.x <= r.x + r.width + m.x && point.y >= r.y - m.y && point.y <= r.y + r.height + m.y);
/** `px`, but along each axis at most `share` of each zone's extent (its `hit`) along it. */
export const scaled = (px: number, share: number, zones: readonly (DragTarget | null)[]): Margin => {
  let x = px;
  let y = px;
  for (const z of zones) {
    if (!z) continue;
    x = Math.min(x, share * z.hit.width);
    y = Math.min(y, share * z.hit.height);
  }
  return { x, y };
};
export const negate = (m: Margin): Margin => ({ x: -m.x, y: -m.y });

const area = (r: Rect): number => r.width * r.height;
/** A target's zone's area: its `hits` together, else its `hit`. */
const zoneArea = (t: DragTarget): number => (t.hits ? t.hits.reduce((s, r) => s + area(r), 0) : area(t.hit));

/**
 * The most precise target under `point`: the lowest rank ({@link pickRank}: the priority, a refusal's
 * {@link REFUSAL_RANK}), then the smallest zone; null when none is. A zone holds its edges (a closed rect), except
 * toward the outside of its `bounds`.
 */
export function targetAt<T extends DragTarget>(targets: readonly T[], point: Point): T | null {
  let best: T | null = null;
  for (const t of targets) {
    if (!inZone(t, point)) continue;
    if (!best || pickRank(t) < pickRank(best) || (pickRank(t) === pickRank(best) && zoneArea(t) < zoneArea(best))) best = t;
  }
  return best;
}
