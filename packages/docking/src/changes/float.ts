/** Floats: an item floated, turned, resized or raised, and which float comes over an anchored one. */
import { clampInto, type Rect, type Size } from "@n-uf/placement";
import { fitResize, type ResizeEdges } from "../float-resize";
import { declaresFloatSizes, floatOrientOf, floatShape, floatSizeOf, floatSizesOf, formsOf, isSince, sizedByHand } from "../helpers";
import type { DockFloat, DockItem, DockState, Orient } from "../model";
import { solve } from "../solve";
import { itemOf, withItem } from "./items";
import { liftItem } from "./lift";

/**
 * One more than the largest `since` among the state's floats (a missing or unusable one counts as 0); 1 when there are
 * none. Never past `Number.MAX_SAFE_INTEGER`.
 */
function nextSince(state: DockState): number {
  const most = state.floats.reduce((m, f) => Math.max(m, isSince(f.since) ? f.since : 0), 0);
  return Math.min(most + 1, Number.MAX_SAFE_INTEGER);
}

/** The anchored floats' rects as `state` draws them, remembered per state. */
const anchoredDrawn = new WeakMap<DockState, readonly { readonly id: string; readonly rect: Rect }[]>();

/**
 * Whether `r`, where the hand puts float `id`, lies over an anchored float as drawn now. Only then does the hand's float
 * win over it (a renewed `since`): what the hand covers it wins, what it doesn't cover never moves.
 */
function overAnchored(state: DockState, id: string, r: Rect): boolean {
  if (!state.floats.some((f) => f.anchor && f.id !== id)) return false;
  let drawn = anchoredDrawn.get(state);
  if (!drawn) {
    const l = solve(state);
    drawn = state.floats.filter((f) => f.anchor && l.items[f.id]?.floating).map((f) => ({ id: f.id, rect: l.items[f.id]!.rect }));
    anchoredDrawn.set(state, drawn);
  }
  const touch = 1e-3;
  return drawn.some((d) => d.id !== id && Math.min(r.x + r.width, d.rect.x + d.rect.width) - Math.max(r.x, d.rect.x) > touch && Math.min(r.y + r.height, d.rect.y + d.rect.height) - Math.max(r.y, d.rect.y) > touch);
}

export function floatAt(state: DockState, id: string, at?: Rect, orient?: Orient): DockState {
  const item = itemOf(state, id);
  if (!item || item.fixed || !state.floatKinds.includes(item.kind)) return state;
  const was = state.floats.find((f) => f.id === id);
  const o: Orient | undefined = orient ?? was?.orient;
  const fo = o ?? floatOrientOf(item);
  const size = floatSizeOf(item, fo);
  // Placed at a rect over an anchored float (a drop: the hand placed it there), it comes after every float there, so it
  // wins over that anchored float (`DockFloat.since`); placed clear of every anchored float, or re-anchored with no
  // rect, a float that floats already keeps its `since`, so nothing it doesn't cover moves.
  const since = was && !(at && overAnchored(state, id, at)) ? was.since : nextSince(state);
  const seq = since !== undefined ? { since } : {};
  const float: DockFloat = at
    ? { id, rect: { x: at.x, y: at.y, width: at.width, height: at.height }, ...(o ? { orient: o } : {}), ...seq }
    : { id, rect: { x: 0, y: 0, width: size.width, height: size.height }, anchor: "content-top-right", ...(o ? { orient: o } : {}), ...seq };
  // A float keeps no bar space (`DockItem.space`). Lifted first, as it lies, so the room it held (its own space
  // included) goes back to its stretch.
  const { space: _space, ...unspaced } = item;
  // A rect sets the size for the orient it floats in (`floatSizes`). With no rect, an item that declares none keeps
  // declaring none, framed at its stored rect.
  const set = at && at.width > 0 && at.height > 0 ? { orient: fo, size: { width: at.width, height: at.height } } : undefined;
  const next = set || declaresFloatSizes(item) ? withFloatSizes(unspaced, set) : unspaced;
  const lifted = withItem(liftItem(state, id), next);
  return { ...lifted, floats: [...lifted.floats, float] };
}

/** `item` with its usable `floatSizes`, and `set`'s size kept for its orient when given. */
export function withFloatSizes(item: DockItem, set?: { readonly orient: Orient; readonly size: Size }): DockItem {
  const { floatSizes: _sizes, ...rest } = item;
  const sizes = { ...floatSizesOf(item), ...(set ? { [set.orient]: set.size } : {}) };
  return sizes.row || sizes.column ? { ...rest, floatSizes: sizes } : rest;
}

export function raiseFloat(state: DockState, id: string): DockState {
  const i = state.floats.findIndex((f) => f.id === id);
  if (i < 0 || i === state.floats.length - 1) return state;
  return { ...state, floats: [...state.floats.slice(0, i), ...state.floats.slice(i + 1), state.floats[i]!] };
}

export function orientFloat(state: DockState, id: string, to: Orient): DockState {
  const i = state.floats.findIndex((f) => f.id === id);
  const item = state.items[id];
  const f = state.floats[i];
  if (!f || !item) return state;
  const from = f.orient ?? floatOrientOf(item);
  if (from === to) return state;
  // An item that declares no `floatSizes` turns as before the per-orient sizes: its rect kept as it is.
  if (!declaresFloatSizes(item)) return { ...state, floats: state.floats.map((g, k) => (k === i ? { ...g, orient: to } : g)) };
  // The orient it leaves keeps the size it is drawn at where the user sizes it (`sizedByHand`), so turning back
  // restores that rect; a toolbar group's size is its form's, known without being kept.
  const grows = sizedByHand(formsOf(item, from)[0]);
  const kept = withFloatSizes(item, grows && f.rect.width > 0 && f.rect.height > 0 ? { orient: from, size: { width: f.rect.width, height: f.rect.height } } : undefined);
  // The frame takes the size the new orient draws at, where its anchor (if any) already puts it: its place is kept.
  const size = drawnFloatSize(kept, { rect: { ...f.rect, ...floatSizeOf(kept, to) }, orient: to });
  const turned: DockFloat = { ...f, rect: { x: f.rect.x, y: f.rect.y, width: size.width, height: size.height }, orient: to };
  return withItem({ ...state, floats: state.floats.map((g, k) => (k === i ? turned : g)) }, kept);
}

/**
 * A float resized by hand: the rect `fitResize(state, floatId, rect, moving)` gives (default `moving`: right and
 * bottom), so a host's preview from `fitResize` is what this commits. The float keeps its stacking order and orient,
 * loses its anchor, and the size becomes the item's `floatSizes` for that orient (stored with the state). The state
 * given back where `fitResize` refuses (a toolbar group, a folded float, anything not floating).
 */
export function resizeFloat(state: DockState, floatId: string, rect: Rect, moving: ResizeEdges = { right: true, bottom: true }): DockState {
  const fit = fitResize(state, floatId, rect, moving);
  const i = state.floats.findIndex((f) => f.id === floatId);
  const item = itemOf(state, floatId);
  if (!fit || i < 0 || !item) return state;
  const { anchor: _a, ...plain } = state.floats[i]!;
  // A hand resize grown over an anchored float comes after every float there (`DockFloat.since`), so it wins over it;
  // one that stays clear of every anchored float keeps its `since`.
  const renew = overAnchored(state, floatId, fit.rect);
  const float: DockFloat = renew ? { ...plain, rect: fit.rect, since: nextSince(state) } : { ...plain, rect: fit.rect };
  const fo = float.orient ?? floatOrientOf(item);
  return withItem({ ...state, floats: state.floats.map((g, k) => (k === i ? float : g)) }, withFloatSizes(item, { orient: fo, size: { width: fit.rect.width, height: fit.rect.height } }));
}

/**
 * A float's rect moved (never resized) so that what `solve` draws of it lies in the stage: `drawn` is its drawn size (the
 * bar's when it is folded). As in `solve`, one drawn larger than the stage keeps its top-left corner on the stage's.
 */
export function clampFloat(r: Rect, stage: Rect, drawn: { readonly width: number; readonly height: number } = r): Rect {
  const at = clampInto({ x: r.x, y: r.y, width: drawn.width, height: drawn.height }, stage);
  return { x: at.x, y: at.y, width: r.width, height: r.height };
}

/** The size `solve` draws a float at (`floatShape`): its rect's, its bar's when folded, its icons' when vertical. */
export function drawnFloatSize(item: DockItem, f: { readonly rect: Rect; readonly orient?: Orient }): { width: number; height: number } {
  const s = floatShape(item, f);
  return { width: s.width, height: s.height };
}
