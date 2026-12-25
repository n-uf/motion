/** Where the drawn items of a stack and its » entry go, once their lengths are known. */
import type { Rect } from "../geometry";
import { formOwnCross, wrapRows, type StackForm, type StackInput } from "./model";
import type { StackSpacing } from "./squeeze";

/**
 * The size across an item in form `f` is drawn: the stack's, or with `ownCross` and a form drawn at its own size
 * (`StackForm.ownCross`, default the group kinds `row`, `stacked`, `wrap`, `icons`, `fold`), its own `cross.natural`
 * (clamped to the stack's), from the start edge. That flag decides, not `setsCross`: a group's form that sets the cross
 * size (a column of words) widens the column but is drawn at its own width, and a panel's form (`open`, `header`, `rail`)
 * and the » entry fill the stack.
 */
function acrossOf(input: StackInput, f: StackForm, cross: number): number {
  if (input.ownCross !== true || !formOwnCross(f)) return cross;
  // A wrap form is as wide as its rows need at the stack's cross size.
  if (f.wrap) return Math.min(cross, wrapRows(f.wrap, cross).width);
  return Math.min(cross, Math.max(0, Number.isFinite(f.cross.natural) ? f.cross.natural : cross));
}

/**
 * The rect of each drawn item (by index, in the stack's order) from the start of the stack, and the » entry's at its end,
 * before the end padding. Squeezed, the items end exactly there; otherwise they end at or before it (by float noise,
 * after: so where the items end counts).
 */
export function placeItems(input: StackInput, form: (i: number) => StackForm, size: ReadonlyMap<number, number>, spacing: StackSpacing, at: { readonly length: number; readonly cross: number; readonly squeezed: boolean }): { rects: Map<number, Rect>; entry: Rect } {
  const { length, cross, squeezed } = at;
  const rectAt = (from: number, main: number, across = cross): Rect => (input.axis === "column" ? { x: 0, y: from, width: across, height: main } : { x: from, y: 0, width: main, height: across });
  const rects = new Map<number, Rect>();
  let cursor = spacing.start;
  for (const [i, main] of size) {
    rects.set(i, rectAt(cursor, main, acrossOf(input, form(i), cross)));
    cursor += main + spacing.gap;
  }
  const last = length - spacing.end - spacing.entry;
  return { rects, entry: rectAt(squeezed ? last : Math.max(cursor, last), spacing.entry) };
}
