/** The float target: over the whole plane, landing where the hand holds the item, or beside what it covers. */
import { PLANE, clamp, contains, rect, type Point, type Rect } from "@n-uf/placement";
import { floatAt, markUsed } from "../changes";
import { aimOnce, grabResolver, sizeOf } from "../grab";
import { floatOrientOf, floatSizeOf, heldRect } from "../helpers";
import { targetId } from "../ids";
import type { DockItem, DockItemLayout, DockLayout, Orient, SolveOptions } from "../model";
import { solve } from "../solve";
import type { Ctx, DockDrop, DockDropOptions, DropResult } from "./model";

/** The float target of a drag of `item`, a kind that floats. `stage`: its `bounds`. */
export function floatTarget(c: Ctx, item: DockItem, prev: SolveOptions, options: DockDropOptions, stage: Rect): DockDrop {
  const { state, dragged } = c;
  const was = state.floats.find((f) => f.id === dragged);
  const fo: Orient = options.floatOrient ?? was?.orient ?? floatOrientOf(item);
  // Its size: the one given, else its float's where it lands in the orient it floats in, else the size for the orient it lands in.
  const wasOrient = was?.orient ?? floatOrientOf(item);
  const size = options.floatSize ?? (was && wasOrient === fo ? { width: was.rect.width, height: was.rect.height } : floatSizeOf(item, fo));
  // The grab in the float's form (`grabOf`: a movable grower pressed on its grown rect keeps its share of it, so the
  // float lies under the pointer as it is held). The form is the probe's: the float laid at its size, solved once.
  // (A grab not passed to `after()` is the drag's own, `options.grab`: the one rule of every drop, `grabResolver`.)
  const grabs = grabResolver(c.lift, options.grab);
  let probe: { laid: DockItemLayout | undefined } | null = null;
  const probeForm = (): DockItemLayout | undefined =>
    (probe ??= { laid: solve(markUsed(floatAt(state, dragged, rect(0, 0, size.width, size.height), options.floatOrient), dragged), prev).items[dragged] }).laid;
  return {
    id: targetId({ kind: "float", item: dragged }),
    priority: 3,
    free: true,
    hit: PLANE,
    // Over the whole plane, but only strictly inside the stage: its edge belongs to the targets drawn against it.
    bounds: stage,
    item: dragged,
    place: { kind: "float" },
    after(point, grab) {
      // Where the pointer puts it, or with `floatFromHeld` where the held item is drawn, before the float is fitted.
      const aimed = (g: Point): { raw: Rect; first: DockLayout } => {
        const raw = options.floatFromHeld ? heldRect(state, dragged, size, point, g) : rect(point.x - g.x, point.y - g.y, size.width, size.height);
        return { raw, first: solve(markUsed(floatAt(state, dragged, raw, options.floatOrient), dragged), prev) };
      };
      // Aimed with the grab in the probe's form; fitted in another form, re-aimed at most once (`aimOnce`).
      const { result, grab: g } = aimOnce(grabs(grab), "float", { laid: probeForm(), size }, aimed, (a) => a.first.items[dragged], (l) => sizeOf(l.rect));
      const { raw, first } = result;
      const fitted = first.items[dragged]?.rect;
      const at = fitted ?? raw;
      const placed = (x: number, y: number, stays: boolean): DropResult => {
        const s = floatAt(state, dragged, rect(x, y, size.width, size.height), options.floatOrient);
        return { ...c.settle(markUsed(stays ? { ...s, floats: s.floats.map((f) => (f.id === dragged ? { ...f, stays: true as const } : f)) } : s, dragged)), grab: g };
      };
      // "Doesn't fit" is decided by the hand: a clear place counts only while the pointer is on the item placed there
      // (on the hand rect as kept inside the stage, so the stage's clamp never counts against it).
      const hand = heldRect(state, dragged, fitted ?? size, point, g);
      const on = { x: clamp(point.x, hand.x, hand.x + hand.width), y: clamp(point.y, hand.y, hand.y + hand.height) };
      const clear = !first.notes.some((n) => n.code === "float-covers" && n.id === dragged);
      if (!fitted || (clear && contains(fitted, on))) return placed(at.x, at.y, false);
      // Otherwise it lies at the hand, over what it covers, marked so that no later solve moves it clear.
      const left = placed(hand.x, hand.y, true);
      // (Kept clear of the bars and the chrome there, it may cover nothing: then it is an ordinary float at that rect.)
      const covers = left.layout.notes.some((n) => n.code === "float-covers" && n.id === dragged);
      const kept = left.layout.items[dragged]?.rect ?? hand;
      return covers ? left : placed(kept.x, kept.y, false);
    },
  };
}
