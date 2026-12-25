/**
 * How a stack's length is shared once each item has its form (step 5 of `fitStack`), and the same sharing read back from a
 * finished fit (`sizesOf`). Both run `shareLength`, so a fit needs nothing kept beside it: the input and the fit say it all.
 *
 * The room the items leave goes to the forms that grow, shared by their natural sizes. With none, the items keep their
 * natural sizes from the start of the stack. Between the minimum and natural sizes every item shrinks by the same share of
 * what it can give. A growing form whose item asks for a length (`StackItem.lengths`, for the stack's axis) is read at that
 * length in place of its natural size, nothing else changes. With room, an ask is a weight and the least a floor on the
 * drawn size: a form whose share would be under its least is drawn at its least, the others share the rest.
 */
import { EPS } from "../geometry";
import { measureOf, type StackMeasure } from "./measure";
import { askedLength, formMain, formMenu, menuMain, spacingOf, type StackFit, type StackForm, type StackInput, type StackItem } from "./model";

/** What the sizes of a fit were shared by, and the fit doesn't say. */
export interface FitSizes {
  /** How far from the least to the asked sizes the items were drawn: 1 with room for all of them, less when short, 0 squeezed. */
  readonly tight: number;
  /** How much longer than it asks each growing form was drawn: 1 + spare / weight with spare length, else 1. */
  readonly scale: number;
  /**
   * The least each drawn item could take as the sizes were shared (a held growing fixed item's is its natural). A squeezed
   * item (the `overflow` note) is drawn under it.
   */
  readonly least: ReadonlyMap<string, number>;
}

/** A stack whose items have their forms: what the sharing reads. */
export interface ChosenForms {
  readonly input: StackInput;
  /** The input's items that have forms. */
  readonly items: readonly StackItem[];
  /** The form item `i` is in. */
  readonly form: (i: number) => StackForm;
  readonly measure: StackMeasure;
  readonly length: number;
  readonly cross: number;
  /** Whether the growing fixed items hold their natural length: the forms fit with them there, so the others take the shortage first. */
  readonly held: boolean;
}

/** The length each drawn item gets (by index), before any squeeze, with the `tight` and `scale` of `FitSizes`. */
export function shareLength(chosen: ChosenForms): { size: Map<number, number>; tight: number; scale: number } {
  const { input, items, form, measure, length, cross, held } = chosen;
  const sp = spacingOf(input);
  const avail = Math.max(0, length - sp.start - sp.end - measure.gaps() - (measure.inMenu() ? menuMain(input) : 0));
  const drawn = items.map((_, i) => i).filter((i) => !formMenu(form(i)));
  const min = (i: number): number => measure.least(i, held, cross);
  // What a growing form asks for: its item's asked length (`StackItem.lengths`) when it has one, else the form's natural.
  const nat = (i: number): number => Math.max(min(i), askedLength(items[i]!, form(i), input.axis) ?? formMain(form(i), "natural", cross));
  const sumMin = drawn.reduce((s, i) => s + min(i), 0);
  const sumNat = drawn.reduce((s, i) => s + nat(i), 0);
  const size = new Map<number, number>();
  if (sumNat > avail + EPS) {
    const tight = avail > sumMin && sumNat > sumMin ? (avail - sumMin) / (sumNat - sumMin) : 0;
    for (const i of drawn) size.set(i, min(i) + (nat(i) - min(i)) * tight);
    return { size, tight, scale: 1 };
  }
  const growers = drawn.filter((i) => form(i).main.grows);
  const spare = Math.max(0, avail - sumNat);
  const weight = growers.reduce((s, i) => s + nat(i), 0);
  let scale = weight > EPS ? 1 + spare / weight : 1;
  for (const i of drawn) {
    const share = growers.includes(i) ? (weight > EPS ? nat(i) / weight : 1 / growers.length) : 0;
    size.set(i, nat(i) + spare * share);
  }
  // An ask is a weight, and the least a floor on the drawn size: a form asking for less than its least is drawn at its
  // least, and the others share what is left in proportion to their asks (the scale is the one that fills the length).
  const ask = (i: number): number => askedLength(items[i]!, form(i), input.axis) ?? nat(i);
  if (weight > EPS && growers.some((i) => ask(i) < min(i))) {
    const pinned = new Set<number>();
    const room = avail - drawn.reduce((s, i) => (growers.includes(i) ? s : s + nat(i)), 0);
    let s = scale;
    for (;;) {
      const free = growers.filter((i) => !pinned.has(i));
      const weights = free.reduce((sum, i) => sum + ask(i), 0);
      if (weights <= EPS) {
        for (const i of free) pinned.add(i);
        break;
      }
      s = (room - [...pinned].reduce((sum, i) => sum + min(i), 0)) / weights;
      const under = free.filter((i) => ask(i) * s < min(i));
      if (under.length === 0) break;
      for (const i of under) pinned.add(i);
    }
    if (pinned.size < growers.length) {
      scale = s;
      for (const i of growers) size.set(i, pinned.has(i) ? min(i) : ask(i) * s);
    }
  }
  return { size, tight: 1, scale };
}

/**
 * How the length of `fit`, a fit of `input`, was shared: the sharing run again over the forms the fit chose. A divider drag
 * reads it to write lengths that reproduce the drawn sizes exactly. Pure: a copied fit, a stored one or one built by hand
 * reads as the original.
 *
 * The growing fixed items held their natural length when the forms fit with them there and no step of the history was
 * taken after their shrink: the solver lets go only when the held forms don't fit, and every step after that says so.
 */
export function sizesOf(input: StackInput, fit: StackFit): FitSizes {
  const byId = new Map(input.items.map((it) => [it.id, it]));
  const placed = fit.items.flatMap((p) => {
    const item = byId.get(p.id);
    const form = item?.forms[p.form];
    return item && form ? [{ item, form }] : [];
  });
  const items = placed.map((p) => p.item);
  const form = (i: number): StackForm => placed[i]!.form;
  const measure = measureOf(input, items, form);
  const { length, cross } = fit;
  const held = fit.steps?.some((s) => s.held === false) !== true && measure.leastSum(true, cross) - length <= EPS;
  const { size, tight, scale } = shareLength({ input, items, form, measure, length, cross, held });
  // (Squeezed, the items are drawn under their least, none of the way toward their asks.)
  const squeezed = fit.notes.some((n) => n.code === "overflow");
  return { tight: squeezed ? 0 : tight, scale, least: new Map([...size.keys()].map((i) => [items[i]!.id, measure.least(i, held, cross)])) };
}
