/**
 * The walk that lays a split tree out with no fold: each split decided by `decideSplit` from its sides' needs, and, in a
 * change's solve, at the ratio the change's aim chooses. Internal: see ./index.
 */
import type { Rect } from "../../geometry";
import type { Axis } from "../../side";
import { masterCount, masterRatio, masterStack, type MasterOptions } from "../order";
import { panesOf, type Split } from "../split";
import { decideSplit, type SplitDecision, type SplitSide } from "../split-decision";
import { aimNeeds, Needs } from "./needs";
import { px, usable, type AimedSplitOptions, type Branch, type SplitGeometry, type SplitOptions } from "./options";

/**
 * Where an aim applies to a split decided at `d` (its class reads the ratio): the ratio the aim chooses, by
 * `decideSplit` on the sides' needs under the aim's floors at the stored ratio (where exactly one side holds the
 * opening line, the ratio of the nearest-first model: `AimedSplitOptions`); else null. `stored`: the split's side
 * lengths in the stored layout; without them the line's side gets its need and no more. @internal
 */
function aimedRatio<K>(
  aim: Needs<K> | null,
  d: SplitDecision,
  tree: Branch<K>,
  axis: Axis,
  extent: number,
  gutter: number,
  yields?: (child: Split<K>) => boolean,
  least?: (child: Split<K>) => number,
  stored?: readonly [number, number],
  cap?: (child: Split<K>) => number,
  max?: readonly [number, number] | null,
): number | null {
  if (!aim || (d.step !== "ratio" && d.step !== "squeezed")) return null;
  // The side holding the opening line asks at least what its line needs (`least`), so a pin decided inside it has the
  // room its least sizes claim before the pin.
  const side = (child: Split<K>, i: 0 | 1): SplitSide => {
    const need = aim.side(child, axis, tree);
    return {
      need: least && yields?.(child) ? Math.max(need, least(child)) : need,
      net: aim.net(child, axis, tree),
      ...(max ? { max: max[i] } : {}),
    };
  };
  const a = side(tree.a, 0);
  const b = side(tree.b, 1);
  const at = decideSplit(extent, gutter, tree.ratio, a, b);
  if (!yields) return at.ratio;
  const ya = yields(tree.a);
  if (ya === yields(tree.b)) return at.ratio;
  if (!stored) return decideSplit(extent, gutter, ya ? 0 : 1, a, b).ratio;
  // Nearest first: the other side gives down to what it is owed and never grows past what the stored layout gives it;
  // the line's side takes the rest, so it is raised to what its line needs and never cut. In a short room the other
  // side keeps what it is owed. Only where the room is more than the line can take with its opening panes at their least
  // sizes (`cap`: a split no ratio decides above handed it more), the other side takes the rest: no opening pane is
  // drawn above its least size.
  const room = Math.max(0, extent - gutter);
  const line = px((ya ? a : b).need);
  const owed = px((ya ? b : a).need);
  const most = cap ? Math.max(line, cap(ya ? tree.a : tree.b)) : Infinity;
  const other = Math.max(Math.min(stored[ya ? 1 : 0], room - line), Math.min(owed, room), room - most);
  return ((ya ? room - other : other) + gutter / 2) / extent;
}

interface Ctx<K> {
  readonly options: AimedSplitOptions<K>;
  readonly gap: number;
  readonly handle: number;
  readonly panes: Map<K, Rect>;
  /** Where the geometry of the named splits goes. */
  readonly splits: Map<string, SplitGeometry>;
  /** Where each decided split's ratio in effect goes, by node; null unless asked (`laySplitTree`). */
  readonly ratios: Map<Split<K>, number> | null;
  /** Where each split decided in a short room goes (its stored ratio was read there); null unless asked. */
  readonly short: Set<Split<K>> | null;
  /** The host's answers and the needs, for this layout. */
  readonly needs: Needs<K>;
  /** The needs under the aim's floors (`AimedSplitOptions`); null with no aim. */
  readonly aim: Needs<K> | null;
}

/**
 * The split tree laid out with no fold: every pane's rect and the geometry of every split that has an `id`
 * (`layoutSplitTree` without `fold`, whose doc has the rules). `ratios`, when given, takes each decided split's ratio in
 * effect, by node; `short` each split decided in a short room. With an aim (`AimedSplitOptions`), a change's solve.
 * `whole`: the tree `min` is asked for, where `tree` is a part of it laid out on its own (default `tree`). Internal.
 */
export function laySplitTree<K>(
  tree: Split<K> | null,
  area: Rect,
  options: AimedSplitOptions<K>,
  ratios: Map<Split<K>, number> | null = null,
  short: Set<Split<K>> | null = null,
  whole: Split<K> | null = tree,
): { panes: Map<K, Rect>; splits: Map<string, SplitGeometry> } {
  const splits = new Map<string, SplitGeometry>();
  const gap = px(options.gap);
  const handle = px(options.handle);
  const ctx: Ctx<K> = { options, gap, handle, panes: new Map(), splits, ratios, short, needs: new Needs(options, gap, handle, whole), aim: aimNeeds(options, whole) };
  lay(tree, area, ctx, false);
  return { panes: ctx.panes, splits };
}

/** The strip `gutter` wide centered on `mid` across `box`, clipped to it. */
function strip(box: Rect, x: boolean, mid: number, gutter: number): Rect {
  const lo = Math.max(x ? box.x : box.y, mid - gutter / 2);
  const hi = Math.min(x ? box.x + box.width : box.y + box.height, mid + gutter / 2);
  const length = Math.max(0, hi - lo);
  return x ? { x: lo, y: box.y, width: length, height: box.height } : { x: box.x, y: lo, width: box.width, height: length };
}

/** A split that lays its panes out flat as master and stack: the gap only, never the handle. */
function layMaster<K>(tree: Extract<Split<K>, { a: unknown }>, master: MasterOptions, area: Rect, ctx: Ctx<K>, owned: boolean): void {
  const gap = tree.gap === undefined ? ctx.gap : px(tree.gap);
  const panes = panesOf(tree);
  const ratio = masterRatio(tree.ratio);
  const side = master.side ?? "left";
  // Only the count and side come from `master`: the ratio and gap are the split's own.
  for (const [pane, r] of masterStack(panes, area, { gap, ratio, count: master.count, side })) ctx.panes.set(pane, r);
  if (tree.id === undefined) return;
  const x = side === "left" || side === "right";
  const stacked = panes.length > masterCount(master.count, panes.length);
  const room = Math.max(0, (x ? area.width : area.height) - gap);
  const first = side === "left" || side === "top" ? room * ratio : room * (1 - ratio);
  const mid = (x ? area.x : area.y) + first + gap / 2;
  ctx.splits.set(tree.id, { rect: owned ? area : { ...area }, axis: x ? "x" : "y", ratio, divider: stacked ? strip(area, x, mid, gap) : null, step: "ratio", needs: null, caps: null });
}

/**
 * Each side of `tree` (a split along `axis`, whose length across is `cross`) across it: a child with a fixed length
 * shorter than the cross extent takes it from the start; the others, and a longer one, take the whole cross extent.
 * @internal
 */
export function acrossOf<K>(tree: Branch<K>, axis: Axis, cross: number, options: SplitOptions<K>): readonly [number, number] {
  const lenA = options.fixedAcross?.(tree.a, axis);
  const lenB = options.fixedAcross?.(tree.b, axis);
  const acrossA = usable(lenA) && lenA < cross ? lenA : cross;
  const acrossB = usable(lenB) && lenB < cross ? lenB : cross;
  return [acrossA, acrossB];
}

/**
 * Each side of `tree`, a split along `axis`, as its decision reads it: its fixed length, and with floors its need and
 * its net (a kept side has none); with `min`, where a fixed length that is not kept may decide the split, its least
 * size; with `max`, on a split with an axis, its cap. @internal
 */
export function sidesOf<K>(tree: Branch<K>, axis: Axis, ctx: { readonly options: SplitOptions<K>; readonly needs: Needs<K> }): readonly [SplitSide, SplitSide] {
  const pinned = !!ctx.options.min && [tree.a, tree.b].some((c) => usable(ctx.needs.fixed(c, axis)?.length));
  const hasMax = !!ctx.options.max && tree.axis !== undefined;
  const sideOf = (child: Split<K>): SplitSide => {
    const fixed = ctx.needs.fixed(child, axis);
    const sideLeast = pinned ? { least: ctx.needs.least(child, axis, tree) } : {};
    const sideMax = hasMax ? { max: ctx.needs.cap(child, axis, tree) } : {};
    const kept = !!fixed?.keep && usable(fixed.length);
    // With no floor nothing needs a length: the net alone, where the host asks for it, else the gap rule.
    if (!ctx.options.floor) return { fixed, ...(ctx.options.net === "always" ? { need: 0, net: true } : {}), ...sideLeast, ...sideMax };
    return { fixed, need: ctx.needs.side(child, axis, tree), net: kept || ctx.needs.net(child, axis, tree), ...sideLeast, ...sideMax };
  };
  return [sideOf(tree.a), sideOf(tree.b)];
}

/** The boxes of a split's two sides in `area`, as `d` decides it along `axis`, each its own length `across`. @internal */
export function sideBoxes(area: Rect, axis: Axis, gutter: number, d: SplitDecision, across: readonly [number, number]): readonly [Rect, Rect] {
  const x = axis === "x";
  const extent = x ? area.width : area.height;
  const origin = x ? area.x : area.y;
  // The second side starts after the first and the gutter; under the gap rule, half a gutter past the ratio's middle.
  const startB = d.step === "no-room" ? origin + Math.max(0, extent) : d.step === "ratio" ? origin + extent * d.ratio + gutter / 2 : origin + d.a + gutter;
  return x
    ? [
        { x: area.x, y: area.y, width: d.a, height: across[0] },
        { x: startB, y: area.y, width: d.b, height: across[1] },
      ]
    : [
        { x: area.x, y: area.y, width: across[0], height: d.a },
        { x: area.x, y: startB, width: across[1], height: d.b },
      ];
}

/**
 * Lays `tree` out in `area`. `owned` says `area` is a rect this layout made itself (a split's child), so a pane or a
 * split may keep it as its own; the caller's rect (the root) is copied, never kept.
 */
function lay<K>(tree: Split<K> | null, area: Rect, ctx: Ctx<K>, owned: boolean): void {
  if (!tree) return;
  if ("pane" in tree) {
    ctx.panes.set(tree.pane, owned ? area : { ...area });
    return;
  }
  if (tree.master) {
    layMaster(tree, tree.master, area, ctx, owned);
    return;
  }
  const axis = tree.axis ?? (area.width >= area.height ? "x" : "y");
  const x = axis === "x";
  const extent = x ? area.width : area.height;
  const origin = x ? area.x : area.y;
  const cross = x ? area.height : area.width;
  const gutter = ctx.needs.gutter(tree);
  const across = acrossOf(tree, axis, cross, ctx.options);

  // An expand's solve: the sides that hold the opening line along this split, and what the line needs of them.
  const yieldsAlong = ctx.options.aim?.yields;
  const yields = yieldsAlong ? (child: Split<K>): boolean => yieldsAlong(child, axis) : undefined;
  const aimSide = (c: Split<K>, ax: Axis, s: Split<K>): number => ctx.aim!.side(c, ax, s);
  const least = ctx.options.aim?.least ?? (yields && ctx.options.min ? (child: Split<K>): number => ctx.needs.leastOn(child, axis, tree, yields, aimSide) : undefined);
  // The most the opening line can take in a side holding it, its sides at what the stored layout gives them at most.
  const cap = ctx.options.aim?.cap ?? (yields && ctx.options.min ? (child: Split<K>): number => ctx.needs.capOn(child, axis, tree, yields, (s) => ctx.options.aim?.stored?.get(s)) : undefined);
  // A split no ratio decides is decided as the next layout decides it, so an expand's solve changes nothing there.
  const [a, b] = sidesOf(tree, axis, ctx);
  const sideCaps: readonly [number, number] | null = a.max !== undefined && b.max !== undefined ? [a.max, b.max] : null;
  let d = decideSplit(extent, gutter, tree.ratio, a, b);
  // A change's solve: where the class reads the ratio, the ratio the aim chooses, drawn as this class draws it.
  // A split with no room past its gutter draws both sides at 0 whatever its ratio: it reads none. An aim chooses none
  // there and it is no short room, so a change writes no ratio on it: a ratio a person set stays as set.
  const roomless = !(extent - gutter > 0);
  const aimed = roomless ? null : aimedRatio(ctx.aim, d, tree, axis, extent, gutter, yields, least, ctx.options.aim?.stored?.get(tree), cap, sideCaps);
  if (aimed !== null) {
    const before = d;
    d = decideSplit(extent, gutter, aimed, a, b);
    // No-ratchet guard: only record a write when host decideSplit actually changes (or in a short room, where checkWrite
    // requires every squeezed split to carry the solve's ratio), so unrelated changes never overwrite unaffected capped splits.
    if (d.step === "squeezed" || !(Math.abs(d.ratio - before.ratio) <= 1e-9)) ctx.options.aim!.read.add(tree);
  }
  ctx.options.sides?.set(tree, [d.a, d.b]);
  ctx.ratios?.set(tree, d.ratio);
  if (d.step === "squeezed" && !roomless) ctx.short?.add(tree);
  if (tree.id !== undefined) {
    const divider = d.divider ? strip(area, x, origin + extent * d.ratio, gutter) : null;
    const needs: readonly [number, number] | null = ctx.options.floor ? [a.need!, b.need!] : null;
    const caps: readonly [number, number] | null = sideCaps !== null && (sideCaps[0] < Infinity || sideCaps[1] < Infinity) ? sideCaps : null;
    ctx.splits.set(tree.id, { rect: owned ? area : { ...area }, axis, ratio: d.ratio, divider, step: d.step, needs, caps });
  }
  const [boxA, boxB] = sideBoxes(area, axis, gutter, d, across);
  lay(tree.a, boxA, ctx, true);
  lay(tree.b, boxB, ctx, true);
}
