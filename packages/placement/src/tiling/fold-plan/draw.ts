/**
 * A folding split tree drawn from its plan: every kept split from its ratio on the needs its sides chose, every folded
 * one as its open side and a spine, and each rail's segments. Internal: see ./index.
 */
import type { Rect } from "../../geometry";
import type { SplitFold, SplitFoldGeometry } from "../fold";
import { askOnce, askOnceMax, laySplitTree, px, type AimedSplitOptions, type SplitGeometry, type SplitLayout } from "../layout";
import { panesOf, type Split } from "../split";
import { NO_RAILS, SEGMENT_GAP, segments, type OpenRails } from "./geometry";
import { planFold, type Decided, type DecidedFold } from "./plan";

/** Ratios this close are one. */
const RATIO_EPSILON = 1e-9;

/** A segment this close to the floor reaches it. */
const FLOOR_EPSILON = 1e-9;

/**
 * `tree` laid out in `area` with `fold`: see the module's comment. Where nothing folds and every kept split is drawn at
 * the ratio the layout without the fold draws it at, the panes and splits are that layout's (fresh maps), the needs
 * those the fold chose.
 */
export function foldLayout<K>(
  tree: Split<K> | null,
  area: Rect,
  given: AimedSplitOptions<K>,
  fold: SplitFold<K>,
  ratios: Map<Split<K>, number> | null = null,
  short: Set<Split<K>> | null = null,
): SplitLayout<K> {
  // `min` and `max` asked each pane once per tree for the whole fold, across every layout it makes.
  const options: AimedSplitOptions<K> =
    given.min || given.max
      ? { ...given, ...(given.min ? { min: askOnce(given.min) } : {}), ...(given.max ? { max: askOnceMax(given.max) } : {}) }
      : given;
  const plainRatios = new Map<Split<K>, number>();
  const plainShort = new Set<Split<K>>();
  const base = laySplitTree(tree, area, options, plainRatios, plainShort);
  if (!tree) return { ...base, spines: new Map(), folds: [] };
  /** Each kept split's ratio in effect as drawn, by node, into `ratios` (when asked); those drawn in a short room. */
  const drawnRatios = new Map<Split<K>, number>();
  const drawnShort = new Set<Split<K>>();
  const { root, chosenNeed, sideCapOf, layOutKept, openLayout } = planFold(tree, area, options, fold);
  const targetOrder = fold.targetOrder ?? fold.order;
  const weight = (pane: K): number => fold.weight?.(pane) ?? 1;

  const panes = new Map<K, Rect>();
  const splits = new Map<string, SplitGeometry>();
  const folds: SplitFoldGeometry<K>[] = [];
  /** Whether a kept split is drawn at another ratio than the layout without the fold draws it at. */
  const drawnAt = { moved: false };

  /** Draws `decided` in `rect`: a kept split from its ratio on the chosen needs and caps of its sides. */
  const draw = (decided: Decided<K>, rect: Rect, enclosing: readonly number[], rails: OpenRails): void => {
    if (decided.kind === "fold") {
      drawFold(decided, rect, enclosing, rails);
      return;
    }
    if (decided.kind === "pane") {
      const node = decided.node;
      if ("pane" in node) {
        panes.set(node.pane, { ...rect });
        return;
      }
      // A master split never folds: laid out as the layout lays it out, its panes flat.
      const laid = laySplitTree(node, rect, options, null, null, tree);
      for (const [pane, r] of laid.panes) panes.set(pane, r);
      for (const [id, geometry] of laid.splits) splits.set(id, geometry);
      return;
    }
    const node = decided.node;
    const axis = node.axis!;
    const caps: readonly [number, number] | undefined = options.max ? [sideCapOf(decided.a, axis, node), sideCapOf(decided.b, axis, node)] : undefined;
    const laid = layOutKept(node, rect, chosenNeed(decided.a, axis, node), chosenNeed(decided.b, axis, node), caps, true);
    if (node.id !== undefined) splits.set(node.id, laid.geometry);
    drawnRatios.set(node, laid.geometry.ratio);
    if (laid.geometry.step === "squeezed") drawnShort.add(node);
    if (!drawnAt.moved) {
      const plain = plainRatios.get(node);
      if (plain === undefined || !(Math.abs(plain - laid.geometry.ratio) <= RATIO_EPSILON)) drawnAt.moved = true;
    }
    draw(decided.a, laid.a, enclosing, rails);
    draw(decided.b, laid.b, enclosing, rails);
  };

  /** Draws a folded split: its open side in the box less the spine, the other side a spine on its edge. */
  const drawFold = (decided: DecidedFold<K>, rect: Rect, enclosing: readonly number[], rails: OpenRails): void => {
    const node = decided.node;
    const index = folds.length;
    const layout = openLayout(node, decided.open, rect, decided.room, rails, index);
    const folded = panesOf(node[decided.open === "a" ? "b" : "a"]);
    const shown = folded.filter((pane) => weight(pane) > 0);
    const target = targetOrder.find((pane) => shown.includes(pane)) ?? shown[0] ?? null;
    folds.push({
      id: node.id,
      axis: node.axis!,
      open: decided.open,
      edge: layout.edge,
      rect: { ...rect },
      openRect: layout.openRect,
      spine: { ...layout.railRect },
      rail: layout.railRect,
      // Set with the rail's segments, below.
      railContentLength: 0,
      railOf: layout.railOf,
      parent: enclosing.length > 0 ? enclosing[enclosing.length - 1]! : null,
      panes: folded,
      target,
    });
    draw(decided.sides[decided.open].decided, layout.openRect, [...enclosing, index], layout.openRails);
  };

  draw(root, area, [], NO_RAILS);

  // Each rail's segments. A rail holding more than one fold is shared by its folds, by the panes that show in each (at
  // least 1); each fold's spine by its panes that show, in reading order. A pane that shows nothing has none, as the
  // rail gives it no share. Under a segment floor that a segment would fall under, every segment is the floor long.
  const onRail = new Map<number, number[]>();
  folds.forEach((each, index) => onRail.set(each.railOf, [...(onRail.get(each.railOf) ?? []), index]));
  const drawn: SplitFoldGeometry<K>[] = [...folds];
  const paneParts: Rect[][] = folds.map(() => []);
  const asked = px(fold.segmentFloor);
  for (const members of onRail.values()) {
    const head = folds[members[0]!]!;
    const along = head.axis === "x" ? "height" : "width";
    const length = head.rail[along];
    const shownOf = (i: number): K[] => folds[i]!.panes.filter((pane) => weight(pane) > 0);
    const shares = members.length < 2 ? [head.spine] : segments(head.rail, head.axis, members.map((i) => Math.max(1, shownOf(i).length)));
    let spinesOf = shares;
    let partsOf = members.map((i, n) => segments(shares[n]!, head.axis, shownOf(i).map(() => 1)));
    let content = length;
    // The floor used: never longer than the rail's box, so one pane alone always fits it.
    const floor = Math.min(asked, length);
    const shortest = Math.min(...members.map((i, n) => (shownOf(i).length > 0 ? Math.min(...partsOf[n]!.map((r) => r[along])) : shares[n]![along])));
    if (floor > 0 && shortest < floor - FLOOR_EPSILON) {
      // Every segment the floor long, 2 px apart, from the box's top or left; a fold showing nothing takes one length.
      const unit = (at: number, size: number): Rect => (head.axis === "x" ? { ...head.rail, y: head.rail.y + at, height: size } : { ...head.rail, x: head.rail.x + at, width: size });
      let at = 0;
      const floored: Rect[] = [];
      partsOf = members.map((i) => {
        const start = at;
        const parts: Rect[] = [];
        for (let u = 0; u < Math.max(1, shownOf(i).length); u++, at += floor + SEGMENT_GAP) parts.push(unit(at, floor));
        floored.push(unit(start, at - SEGMENT_GAP - start));
        return shownOf(i).length > 0 ? parts : [];
      });
      spinesOf = floored;
      content = Math.max(length, at - SEGMENT_GAP);
    }
    members.forEach((i, n) => {
      drawn[i] = { ...folds[i]!, spine: { ...spinesOf[n]! }, railContentLength: content };
      paneParts[i] = partsOf[n]!;
    });
  }
  // Each folded pane that shows: its segment, in the folds' order.
  const spines = new Map<K, Rect>();
  drawn.forEach((each, i) => each.panes.filter((pane) => weight(pane) > 0).forEach((pane, n) => spines.set(pane, paneParts[i]![n]!)));

  if (drawn.length === 0 && !drawnAt.moved) {
    // Nothing folds or moves: the layout without the fold, with the needs and caps the fold chose.
    const out = new Map<string, SplitGeometry>();
    for (const [id, geometry] of base.splits) {
      const mine = splits.get(id);
      out.set(id, mine === undefined ? geometry : { ...geometry, needs: mine.needs, caps: mine.caps });
    }
    if (ratios) for (const [node, ratio] of plainRatios) ratios.set(node, ratio);
    if (short) for (const node of plainShort) short.add(node);
    return { panes: base.panes, splits: out, spines, folds: drawn };
  }
  if (ratios) for (const [node, ratio] of drawnRatios) ratios.set(node, ratio);
  if (short) for (const node of drawnShort) short.add(node);
  return { panes, splits, spines, folds: drawn };
}
