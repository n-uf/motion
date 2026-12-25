/** Forms: an item's forms along an axis, its hand fold, where its ladder starts, and its growth on a bar. */
import { formFolded, formMenu, type StackForm } from "@n-uf/placement/stack";
import type { DockEdge, DockItem, DockState, Orient } from "../model";
import { axisOf, keepsLengths } from "./edges";
import { placingOf, viewOf } from "./view";

export const formsOf = (item: DockItem, axis: Orient): readonly StackForm[] => item.forms[axis] ?? [];

/**
 * What a form tells of its controls, as an item's layout reports it: `hidden` (`StackForm.hides`) and `tiers`
 * (`StackForm.tiers`, left out when the form has none). One reader for every path that lays an item out.
 */
export const controlsOf = (f: StackForm | undefined): { hidden: readonly string[]; tiers?: Readonly<Record<string, number>> } => ({ hidden: f?.hides ?? [], ...(f?.tiers ? { tiers: f.tiers } : {}) });

const PANEL_FORMS: ReadonlySet<string> = new Set(["open", "header", "rail"]);
/**
 * A panel that counts as docked for `insetWhen: "docked"`: not closed, not fixed, and by default its first column form a
 * panel's (open, header or rail). The item's `countsAsDocked` overrides that either way: `false` for a side strip,
 * `true` for an item of another form.
 */
export const isDockingPanel = (item: DockItem): boolean => !item.closed && !item.fixed && (item.countsAsDocked ?? PANEL_FORMS.has(formsOf(item, "column")[0]?.kind ?? ""));

/**
 * Whether `id`, drawn in its form `form` along `e`, is a movable grower on a bar: not fixed, on an edge that keeps
 * lengths (`keepsLengths`), in a form that grows and isn't the » entry. Once placed it takes its bar's free span; for
 * drop room and for a landing it counts at its natural length.
 */
export function growsOnBar(state: DockState, e: DockEdge, id: string, form: number): boolean {
  const it = Object.hasOwn(state.items, id) ? state.items[id] : undefined;
  if (!it || it.fixed || !keepsLengths(state, e)) return false;
  const f = formsOf(it, axisOf(e.side))[form];
  return !!f && f.main.grows === true && !formMenu(f);
}

/**
 * `state` with every movable item on a bar (`keepsLengths`) declaring no growth along that bar: the window as it lies
 * with each movable grower at its natural length, the drop room it counts in. With `only`, that item alone (a held
 * grower's layout). The same object when none grows there. Where it lies is read as `solve` draws it: an item a hidden
 * edge lends to a bar (`showIn`) lies on that bar (`viewOf`, `placingOf`).
 */
export function withoutBarGrowth(state: DockState, only?: string): DockState {
  let items: Record<string, DockItem> | undefined;
  const view = only !== undefined ? placingOf(state, only) : viewOf(state).view;
  for (const e of view.edges) {
    if (e.hidden === true || !keepsLengths(view, e)) continue;
    const axis = axisOf(e.side);
    for (const id of e.items) {
      if (only !== undefined && id !== only) continue;
      const it = Object.hasOwn(state.items, id) ? state.items[id] : undefined;
      const forms = it?.forms[axis];
      if (!it || it.fixed || !forms?.some((f) => f.main.grows === true)) continue;
      const plain = forms.map((f) => (f.main.grows === true ? { ...f, main: { min: f.main.min, natural: f.main.natural } } : f));
      items ??= { ...state.items };
      items[id] = { ...it, forms: { ...it.forms, [axis]: plain } };
    }
  }
  return items ? { ...state, items } : state;
}

/**
 * The orient a float of `item` takes when it names none: its `floatOrient`, else the axis of its first form (the first
 * of `forms.row` / `forms.column` it declares with any form), else column.
 */
export const floatOrientOf = (item: DockItem): Orient => {
  if (item.floatOrient === "row" || item.floatOrient === "column") return item.floatOrient;
  for (const k of Object.keys(item.forms)) if ((k === "row" || k === "column") && formsOf(item, k).length > 0) return k;
  return "column";
};

/**
 * Why `item`, drawn in form `form` of `forms` (the forms of the axis it lies along), counts as folded
 * (`DockItemLayout.foldedBy`): `"hand"` when it is folded by hand and that axis has a folded form (`startOf` over 0),
 * else `"auto"` when `form` lies below `start`, the form it started in (it gave way), else undefined. A closed item, or
 * one in its first form, is never folded. Leave `start` out where nothing gives way (a float).
 */
export function foldedByOf(item: DockItem, forms: readonly StackForm[], form: number, start?: number, edge?: DockEdge): "hand" | "auto" | undefined {
  if (item.closed || form < 1) return undefined;
  if (startOf(item, forms, edge) > 0) return "hand";
  return start !== undefined && form > start ? "auto" : undefined;
}

/** Whether `item` is folded by hand: its `from` is 1 or more (`foldItem(state, id, true)` sets it). */
const foldedByHand = (item: DockItem): boolean => Number.isFinite(item.from) && Math.floor(item.from!) >= 1;

/**
 * Whether `item`, lying on `edge`, folds to its `rail` tile when it has no header or fold: a fixed item on a `foldable`
 * edge (a thumbnail anchor, whose column draws as a rail once it folds). The one rule `solve`, `canFold` and `foldItem` share.
 */
const foldsToRail = (item: DockItem, edge: DockEdge | undefined): boolean => !!item.fixed && edge?.foldable === true;

/**
 * The index of the form a hand fold puts `item` in, among `forms`: the first that shows only its bar (`formFolded`: a
 * panel's `header`, its title bar, or a group's `fold`, its grip and »); where it `foldsToRail` on `edge` and has neither, its first `rail` tile.
 * -1 when there is none: a hand fold means nothing on this axis.
 */
export function foldedIndex(item: DockItem, forms: readonly StackForm[], edge?: DockEdge): number {
  const bar = forms.findIndex(formFolded);
  return bar >= 0 || !foldsToRail(item, edge) ? bar : forms.findIndex((f) => f.kind === "rail");
}

/**
 * Where `item`'s ladder starts among `forms`, the forms of the axis it lies along (on `edge`, when docked). Not folded
 * by hand: its first form. Folded by hand (`from` 1 or more): its folded form there (`foldedIndex`), or `from` itself
 * where a stored state put it further down; with no folded form there, its first form (a hand fold means nothing).
 * Give-way steps down from there.
 */
export function startOf(item: DockItem, forms: readonly StackForm[], edge?: DockEdge): number {
  if (!foldedByHand(item)) return 0;
  const folded = foldedIndex(item, forms, edge);
  return folded < 0 ? 0 : Math.min(Math.max(folded, Math.floor(item.from!)), forms.length - 1);
}

/** The axes item `id` lies along: its edge's (the one it is drawn in, when lent), its float's orient; both when it lies nowhere. */
export function axesOf(given: DockState, id: string): Orient[] {
  const state = placingOf(given, id);
  const item = state.items[id];
  const edge = state.edges.find((e) => e.items.includes(id));
  if (edge) return [axisOf(edge.side)];
  const float = state.floats.find((f) => f.id === id);
  return float && item ? [float.orient ?? floatOrientOf(item)] : ["row", "column"];
}

/**
 * Whether item `id` is folded by hand where it lies, as `solve` draws it: its `from` is 1 or more and it has a folded
 * form on the axis it lies along (`startOf` over 0). A stored `from` with no folded form there is no fold. Every reader
 * of the hand fold asks this, never `from` itself.
 */
export function isHandFolded(given: DockState, id: string): boolean {
  const state = placingOf(given, id);
  const item = Object.hasOwn(given.items, id) ? given.items[id] : undefined;
  const edge = state.edges.find((e) => e.items.includes(id));
  return !!item && axesOf(state, id).some((a) => startOf(item, formsOf(item, a), edge) > 0);
}

/** The first form at or after `from` that isn't a `wrap` form (vertical means icons), or undefined when none is. */
export function pastWrap(forms: readonly StackForm[], from: number): number | undefined {
  for (let j = Math.max(0, Math.floor(from)); j < forms.length; j++) if (forms[j]!.kind !== "wrap" && !forms[j]!.wrap) return j;
  return undefined;
}
