/**
 * What a stack measures with each item in one form: its cross size, and the least length it takes (the smallest sizes, the
 * » entry, the gaps and the padding). The solver asks it at every step (`form` reads the form each item is in now), and
 * `sizesOf` asks it of a finished fit.
 */
import { EPS } from "../geometry";
import { formCrossMin, formFitsCross, formMain, formMenu, formSetsCross, formWraps, itemSteps, limitsOf, menuMain, spacingOf, wrapCross, type StackForm, type StackInput, type StackItem } from "./model";

/** What a form asks for across (a `wrap` form: its one-row width). */
const crossNatural = (f: StackForm): number => (f.wrap ? wrapCross(f.wrap).natural : Number.isFinite(f.cross.natural) ? f.cross.natural : 0);

export interface StackMeasure {
  /** The stack's cross size: the largest asked by a form that sets it, clamped to the limits; with none, the rail. */
  readonly cross: () => number;
  /** Whether item `i`'s form is too wide for cross size `cross`. */
  readonly tooWide: (i: number, cross: number) => boolean;
  /** Whether any item is in the » menu, so its entry is drawn. */
  readonly inMenu: () => boolean;
  /** The gaps between neighbors: the drawn items, and the » entry while any item is in it. */
  readonly gaps: () => number;
  /**
   * A fixed item whose form grows (a title) holds its natural length while the other items can still take a step of a
   * lower level than its form's, or step to a form of the kind they are in (a toolbar's compact variants: row to a
   * smaller row) at its level: its shrink below natural is a give-way step of its form's level that ranks after every
   * such step and before every step of its level that changes a form's kind (icons, fold, the menu) and every step of a
   * higher level.
   */
  readonly holds: (i: number) => boolean;
  /** The least item `i` is drawn at, at cross size `cross`: its form's `main.min`, or its natural while it is `held`. */
  readonly least: (i: number, held: boolean, cross: number) => number;
  /** The shortest the stack can be drawn, at cross size `cross` (a wrap form's length follows it). */
  readonly leastSum: (held: boolean, cross: number) => number;
}

/** The measure of `items` (those of `input` that have forms), each in the form `form` says. */
export function measureOf(input: StackInput, items: readonly StackItem[], form: (i: number) => StackForm): StackMeasure {
  const sp = spacingOf(input);
  const lim = limitsOf(input);
  const idx = items.map((_, i) => i);
  const cross = (): number => {
    const setters = idx.filter((i) => !formMenu(form(i)) && formSetsCross(form(i)));
    if (setters.length === 0) return lim.rail;
    const want = Math.max(...setters.map((i) => crossNatural(form(i))));
    return Math.min(Math.max(want, lim.min), lim.max);
  };
  const tooWide = (i: number, across: number): boolean => {
    const f = form(i);
    if (formMenu(f)) return false;
    // A form that sets the cross size is clamped to `max`, as it always was; only with `strictCross` is it never drawn
    // thinner than its `cross.min`, and steps down when that is over `max`.
    if (formSetsCross(f)) return input.strictCross === true && formCrossMin(f) > lim.max + EPS;
    // A wrap form fits only where its rows do (no single word on a row but the last): checked at this cross itself.
    if (formWraps(f)) return !formFitsCross(f, across);
    return formCrossMin(f) > across + EPS;
  };
  const inMenu = (): boolean => idx.some((i) => formMenu(form(i)));
  const gaps = (): number => {
    const slots = idx.filter((i) => !formMenu(form(i))).length + (inMenu() ? 1 : 0);
    return slots > 1 ? (slots - 1) * sp.gap : 0;
  };
  const holds = (i: number): boolean => !itemSteps(items[i]!) && form(i).main.grows === true;
  const least = (i: number, held: boolean, across: number): number => formMain(form(i), held && holds(i) ? "natural" : "min", across);
  const leastSum = (held: boolean, across: number): number => idx.reduce((s, i) => s + least(i, held, across), 0) + (inMenu() ? menuMain(input) : 0) + gaps() + sp.start + sp.end;
  return { cross, tooWide, inMenu, gaps, holds, least, leastSum };
}
