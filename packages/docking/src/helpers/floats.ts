/** Floats: the region they lie in, where a held item lies in it, and a float's orient, size and form. */
import { clampInto, type Point, type Rect, type Size } from "@n-uf/placement";
import { formBody, type StackForm } from "@n-uf/placement/stack";
import { DEFAULT_FLOAT_SIZE, type DockItem, type DockState, type FloatAnchor, type FloatAnchorAt, type Orient } from "../model";
import { floatOrientOf, formsOf, isDockingPanel, pastWrap, startOf } from "./forms";

const insetPx = (v: number | undefined): number => (Number.isFinite(v) ? Math.max(0, v!) : 0);

/**
 * The region floats lie in, as `solve` lays them: the stage less the inset at its left and right (none with
 * `insetWhen: "docked"` while no panel is docked beside the content), the stage's full height. `lifted`: an item that
 * counts as off its edge, as a held one does.
 */
export function floatRegion(state: DockState, lifted?: string): Rect {
  const floating = new Set(state.floats.map((f) => f.id));
  const docked = state.edges.some((e) => (e.side === "left" || e.side === "right") && e.accepts.length > 0 && e.items.some((id) => id !== lifted && !floating.has(id) && !!state.items[id] && isDockingPanel(state.items[id])));
  const inset = state.insetWhen === "docked" && !docked ? {} : (state.inset ?? {});
  const { stage } = state;
  return { x: stage.x + insetPx(inset.left), y: stage.y, width: Math.max(0, stage.width - insetPx(inset.left) - insetPx(inset.right)), height: stage.height };
}

/**
 * Where item `id`, of `size`, held at `grab` (the pointer's offset from its top-left corner) lies with the pointer at
 * `pointer`: the grip under the pointer where it fits, else moved just enough to lie wholly inside the float region (the
 * stage less the inset at its left and right). With `floatFromHeld` the float target starts from this rect, so an item
 * held clear of everything lands where it is drawn.
 */
export const heldRect = (state: DockState, id: string, size: Size, pointer: Point, grab: Point): Rect =>
  clampInto({ x: pointer.x - grab.x, y: pointer.y - grab.y, width: size.width, height: size.height }, floatRegion(state, id));

/** The name of a float's anchor, with or without an offset: `"content-top-right"` for `{ at: "content-top-right", dy: 12 }`. */
export const anchorName = (anchor: FloatAnchorAt): FloatAnchor => (typeof anchor === "string" ? anchor : anchor.at);

/**
 * Whether `x` is a usable `DockFloat.since`: a number from 0 to `Number.MAX_SAFE_INTEGER`. Past that, one more is the
 * same number, so new floats would tie.
 */
export const isSince = (x: unknown): x is number => typeof x === "number" && x >= 0 && x <= Number.MAX_SAFE_INTEGER;

const sized = (s: Size | undefined): s is Size => !!s && Number.isFinite(s.width) && Number.isFinite(s.height) && s.width > 0 && s.height > 0;

/**
 * Whether `item` declares `floatSizes` (the per-orient float sizes). Only such an item is sized per orient; one that
 * declares none is framed as before them: a float at its first form keeps its stored rect.
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the `null` check guards stored states read from JSON, which the type doesn't allow
export const declaresFloatSizes = (item: DockItem): boolean => item.floatSizes !== undefined && item.floatSizes !== null;

/**
 * Whether a float in form `f` is sized by hand: a form that grows and shows a body (a panel's card), whose float size is
 * its rect, the one a person sizes. A form that grows without a body (a toolbar group that grows on a bar) floats at its
 * natural size, as it previews and lands: its growth is a bar's spare room, and a float has none.
 */
export const sizedByHand = (f: StackForm | undefined): boolean => !!f && f.main.grows === true && formBody(f);

/**
 * The natural size of `item`'s first form along `orient`, a form whose length is its own: its main natural length along
 * `orient` and its cross. Undefined when the item has no form there, or it is sized by hand (`sizedByHand`: a panel's
 * card has no natural float length) or has no size.
 */
function naturalFloatSize(item: DockItem, orient: Orient): Size | undefined {
  const f = formsOf(item, orient)[0];
  if (!f || sizedByHand(f)) return undefined;
  const main = Number.isFinite(f.main.natural) ? Math.max(0, f.main.natural) : 0;
  const cross = Number.isFinite(f.cross.natural) ? Math.max(0, f.cross.natural) : 0;
  if (main <= 0 || cross <= 0) return undefined;
  return orient === "row" ? { width: main, height: cross } : { width: cross, height: main };
}

/** `item`'s usable float sizes by orient (its `floatSizes`); undefined when it has none. */
export function floatSizesOf(item: DockItem): { row?: Size; column?: Size } | undefined {
  const out: { row?: Size; column?: Size } = {};
  for (const o of ["row", "column"] as const) {
    const s = item.floatSizes?.[o];
    if (sized(s)) out[o] = s;
  }
  return out.row || out.column ? out : undefined;
}

/**
 * A float's size along `orient` (default `floatOrientOf`) when nothing else gives one: the item's `floatSizes` for that
 * orient, else its first form's natural size along `orient`, or `DEFAULT_FLOAT_SIZE` when that form is sized by hand (a
 * form that grows and shows a body, a panel's card, has no natural float length) or the item has no form there.
 */
export function floatSizeOf(item: DockItem, orient: Orient = floatOrientOf(item)): Size {
  const own = item.floatSizes?.[orient];
  if (sized(own)) return own;
  return naturalFloatSize(item, orient) ?? DEFAULT_FLOAT_SIZE;
}

/**
 * How `solve` draws a float: the form it takes (an index into its `orient`'s forms) and its size. A vertical float
 * (`orient: "column"`) skips `wrap` forms, which apply only in a column edge: any form it takes after a skipped `wrap`
 * form (its icons) is drawn at that form's natural size, whatever its `from`. An item with only `wrap` forms left has no
 * form there (`none`: `solve` leaves it out with a `no-vertical-form` note), so a word group needs an `icons` form.
 * Otherwise a float with `from` over 0 is its bar (that form's natural length along its orient, its other size kept), and
 * one at its first form is its rect's size where that form is sized by hand (`sizedByHand`), else `floatSizeOf(item, orient)`: the size kept for
 * that orient (`floatSizes`, which `floatAt` with a rect and a hand resize write), and only without one that form's
 * natural size along its orient. So a toolbar group's float given an
 * explicit size keeps it; one given none fits its content; and one turned to the other orient never keeps the rect it
 * had in the old one. Per-orient sizes apply only to an item that declares `floatSizes` (`declaresFloatSizes`); one
 * that declares none keeps its stored rect at its first form, as before them.
 */
export function floatShape(item: DockItem, f: { readonly rect: Rect; readonly orient?: Orient }): { form: number; width: number; height: number; none?: true } {
  const orient = f.orient ?? floatOrientOf(item);
  const forms = formsOf(item, orient);
  const px = (v: number): number => (Number.isFinite(v) ? Math.max(0, v) : 0);
  const w = px(f.rect.width);
  const h = px(f.rect.height);
  if (forms.length === 0) return { form: 0, width: w, height: h };
  const asked = startOf(item, forms);
  const isWrap = (x: StackForm): boolean => x.kind === "wrap" || !!x.wrap;
  const skipped = orient === "column" ? pastWrap(forms, asked) : asked;
  if (skipped === undefined) return { form: asked, width: w, height: h, none: true };
  const form = skipped;
  const fm = forms[form]!;
  if (orient === "column" && forms.slice(0, form + 1).some(isWrap)) return { form, width: px(fm.cross.natural), height: px(fm.main.natural) };
  if (form > 0) return orient === "column" ? { form, width: w, height: px(fm.main.natural) } : { form, width: px(fm.main.natural), height: h };
  // The first form: a form sized by hand (a panel's card) is the rect's size, the one the user sizes; any other (a
  // toolbar group, one that grows on a bar too) is the size kept for its orient (an explicit size stays), else its own natural size (`floatSizeOf`), never a
  // rect left from the other orient. An item that declares no `floatSizes` keeps its stored rect, as before them.
  return { form, ...(sizedByHand(fm) || !declaresFloatSizes(item) ? { width: w, height: h } : floatSizeOf(item, orient)) };
}
