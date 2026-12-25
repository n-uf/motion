/**
 * What `fitStack` returns, and what it takes from the fit before. A fit is a plain value: everything there is to know about
 * it is in it and in the input it was made from, so a copy (`structuredClone`, JSON) reads exactly as the original.
 */
import type { Rect } from "../geometry";
import type { StackAxis, StackFormKind } from "./kinds";

/**
 * An item drawn: the form it took, its kind and its rect (stack-local px), always inside the stack's length. One in the
 * menu has the menu entry's rect. In a fit with the `overflow` note the rect can be shorter than the form's `main.min`
 * (squeezed), down to 0, so a host clips or ellipsizes each item to its rect; a rect of no length has no hit area.
 */
export interface PlacedStackItem {
  readonly id: string;
  /** Index into the item's `forms`. */
  readonly form: number;
  readonly kind: StackFormKind;
  readonly rect: Rect;
}

export interface StackMenu {
  /**
   * The » entry's rect, inside the stack: at its end, before the end padding (squeezed, it starts at
   * `length - pad.end - menu.main` while the padding is whole), and cut only when the length is under its size.
   */
  readonly rect: Rect;
  /** The items in it, in the stack's order: exactly the items in a menu form (`StackForm.menu`). */
  readonly items: readonly string[];
}

/**
 * Why a stack looks as it does:
 * - `form-down`: an item took a smaller form than the one it started in (`from`, an index into its forms), by length
 *   or by cross size.
 * - `to-menu`: an item is in the » menu.
 * - `too-wide`: an item's form doesn't set the cross size and its `cross.min` is over the stack's, or (with `strictCross`)
 *   it does and its `cross.min` is over the limits' `max`. Cross size never puts an item in the menu, so it keeps its last drawn form
 *   and the app clips it.
 * - `no-forms`: an item with no forms, left out of `items`.
 * - `overflow`: no item can give more way and the stack is still `over` px too long (forms that don't end in a `menu`
 *   form can't give more; neither can a stack where going into the menu would only make it longer). The stack is then
 *   drawn squeezed, inside its length, and `over` is what its items, then its gaps, padding and » entry gave up.
 */
export type StackNote =
  | { readonly code: "form-down"; readonly id: string; readonly from: number; readonly to: number }
  | { readonly code: "to-menu"; readonly id: string }
  | { readonly code: "too-wide"; readonly id: string }
  | { readonly code: "no-forms"; readonly id: string }
  | { readonly code: "overflow"; readonly over: number };
export type StackNoteCode = StackNote["code"];

export interface StackFit {
  readonly axis: StackAxis;
  readonly length: number;
  /** The stack's size across: the widest `open` (clamped to the limits), or the rail. */
  readonly cross: number;
  /** One per input item that has forms, in order. */
  readonly items: readonly PlacedStackItem[];
  /** The » entry, or null while no item is in the menu. */
  readonly menu: StackMenu | null;
  /** `no-forms` first, then `form-down` per item in the order they gave way, `to-menu`, `too-wide`, and `overflow`. */
  readonly notes: readonly StackNote[];
  /**
   * The length the chosen forms need at least: their smallest sizes, the » entry, the gaps and the padding. Over `length`
   * only when the stack overflows. `fitStack`'s `previous` reads it to tell room coming back from a change of ages.
   */
  readonly need?: number;
  /**
   * The give-way history: every step down from the items' starting forms to the forms chosen, in the order taken (items
   * that went into the » menu together share a `batch`). `fitStack`'s `previous` carries it on, and room coming back
   * undoes it from the last step: growing back is exactly the reverse of giving way.
   */
  readonly steps?: readonly StackStep[];
}

/** One give-way step: item `id` went from form `from` to form `to`; steps sharing a `batch` were taken together. */
export interface StackStep {
  readonly id: string;
  readonly from: number;
  readonly to: number;
  readonly batch?: number;
  /**
   * Set on a stack with a growing fixed item (a title): `true` when the step was taken while it held its natural length,
   * `false` when it came after its shrink. Growing back undoes a step under the same hold, and a fit whose history still
   * holds a step taken after the shrink starts with the title shrunk. Without it (a history from an older version) the
   * step's level and kind stand in.
   */
  readonly held?: boolean;
}

/** What `fitStack` takes besides the input. */
export interface FitOptions {
  /**
   * The fit the stack had before. While the forms it chose still fit, they are kept: a change of `used` ages alone (a press
   * on a header) reshapes nothing. Ages decide only who gives way anew (the length shrank, an item was added or opened),
   * and room that came back is used, but growing never re-ranks: the fresh fit is taken when the stack got wider across;
   * otherwise room comes back by undoing the give-way history (`StackFit.steps`, carried on from fit to fit) from its
   * last step: a batch that went into the » menu together comes out together, an item goes back to the nearest earlier
   * form the stack fits with (the last item out of the menu takes the » entry with it), and the first step that can't
   * be undone stops all growth. Growing back is exactly the reverse of giving way, the menu included: at every length
   * the way back holds what the way down held, whatever presses changed the ages since; an item made `kept` after its
   * step comes back in step order, it doesn't jump ahead. A `previous` without a history
   * (built by hand, or by an older version) grows the old way: a fresh fit that is a pure gain, else the item that gave
   * way most recently (highest rank, then `kept`, the newest used, the earlier in the stack) first, menu items out only
   * while that keeps the order.
   * One px of room moves nothing. Results under `previous` depend on history: a shrink then a grow may end at another
   * arrangement than a fresh solve of the same input, and more room never undoes a growth along successive solves.
   * Growing back is meant for stacks of up to about 50 items (60 small menu items take about 9 ms; the cost grows with
   * about the cube of the count). Items it doesn't know start from their largest form; an item whose `from` went down
   * since (a panel opened), or whose form at the kept index is of another kind, starts over. A form that was only
   * re-measured keeps its place: smaller, it frees room that grows the kept forms; larger, it gives way from the kept
   * forms.
   *
   * Not covered: a lowered `cross.min` (or any change of the forms' cross sizes) doesn't bring a form back under
   * `previous`. After changing cross sizes, solve once without `previous`.
   */
  readonly previous?: StackFit;
}
