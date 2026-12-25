/**
 * What folds in a split tree, decided top-down with the count rule, and what a walk that draws or solves the tree reads
 * of it: the needs and caps the forms chose, a kept split laid out from its ratio, a folded split's open side. Internal:
 * see ./index.
 */
import type { Rect, Size } from "../../geometry";
import type { Axis, Side } from "../../side";
import type { SplitFold } from "../fold";
import { countRule, FoldSteps, leastKeeping, type FoldKept, type FoldStep } from "../fold-steps";
import { aimNeeds, laySplitTree, leastOf, Needs, netOf, px, usable, type AimedSplitOptions, type Branch, type FixedLength, type MinLength, type SplitGeometry } from "../layout";
import { panesOf, type Split } from "../split";
import { capPx } from "../split-decision";
import { foldBoxes, isPane, joinsRail, lengthOf, NO_RAILS, otherAxis, railBoundary, sideEdges, wholeRoom, withLength, type Lengths, type OpenRails, type Room } from "./geometry";

/** One side of a folded split laid out as the open one: its box, its room and rails, and what the spine takes. */
interface OpenLayout {
  readonly edge: Side;
  readonly openRect: Rect;
  readonly railRect: Rect;
  readonly railOf: number;
  readonly openRails: OpenRails;
  readonly openRoom: Room;
  /** What the spine and the split's gap take from the split's length: none where the spine joins a rail. */
  readonly taken: number;
}

/**
 * A node as decided, before it is drawn: what folds, and the forms each kept split's sides chose. A tree with no fold
 * is all panes (a master split is one) and kept splits.
 */
export type Decided<K> =
  | { readonly kind: "pane"; readonly node: Split<K> }
  | { readonly kind: "kept"; readonly node: Branch<K>; readonly a: Decided<K>; readonly b: Decided<K> }
  | {
      readonly kind: "fold";
      readonly node: Branch<K>;
      readonly room: Room;
      readonly open: "a" | "b";
      /** Each side decided as the open one: whichever shows, the split holds room for it. */
      readonly sides: Readonly<Record<"a" | "b", { readonly layout: OpenLayout; readonly decided: Decided<K> }>>;
    };

export type DecidedFold<K> = Extract<Decided<K>, { kind: "fold" }>;

const NONE: ReadonlySet<Side> = new Set<Side>();
const EDGES: readonly Side[] = ["left", "right", "top", "bottom"];

/** A tree's folds as decided in an area, and what a walk that draws or solves the tree reads of them (`planFold`). */
export interface FoldPlan<K> {
  /** The tree as decided: what folds, and the forms each kept split's sides chose. */
  readonly root: Decided<K>;
  /** The need along `axis` of the forms `decided` chose, measured by `boundary`. */
  readonly chosenNeed: (decided: Decided<K>, axis: Axis, boundary: Split<K> | null) => number;
  /** The upper cap along `axis` of the forms `decided` chose, measured by `boundary`. Asked only with `max`. */
  readonly chosenCap: (decided: Decided<K>, axis: Axis, boundary: Split<K> | null) => number;
  /** The upper cap of a direct child of a kept split, its fixed length read. Asked only with `max`. */
  readonly sideCapOf: (child: Decided<K>, axis: Axis, parent: Branch<K>) => number;
  /** A kept split's side as its layout reads it: its fixed length and its net. */
  readonly sideOf: (child: Split<K>, split: Branch<K>) => { readonly fixed: FixedLength | undefined; readonly net: boolean };
  /** A kept split laid out in `rect` on its sides' needs and caps, from its stored ratio, or from `solved`. */
  readonly layOutKept: (
    node: Branch<K>,
    rect: Rect,
    a: number,
    b: number,
    caps?: readonly [number, number],
    drawing?: boolean,
    solved?: number,
  ) => { geometry: SplitGeometry; a: Rect; b: Rect };
  /** `side` of a folded split laid out as the open one. */
  readonly openLayout: (node: Branch<K>, side: "a" | "b", rect: Rect, room: Room, rails: OpenRails, foldIndex: number) => OpenLayout;
}

/**
 * What folds in `tree` laid out in `area`, no ratio read, and what a walk that draws it reads: the needs and caps the
 * forms chose, a kept split laid out from its ratio, a folded split's open side. `foldLayout` draws from it, and
 * `naturalRatios` solves on it. `min` and `max` in `options` are already asked once.
 */
export function planFold<K>(tree: Split<K>, area: Rect, options: AimedSplitOptions<K>, fold: SplitFold<K>): FoldPlan<K> {
  /** The least sizes of the tree's sides, where the host gives `min`. */
  const leastNeeds = options.min ? new Needs(options, px(options.gap), px(options.handle), tree) : null;
  /** A change's solve (`AimedSplitOptions`): the needs under the aim's floors, on the whole tree. */
  const aim = aimNeeds(options, tree);
  const yields = options.aim?.yields;
  const steps = new FoldSteps(tree, options, fold);
  const order = fold.order;
  const spine = px(fold.spine);
  const gapOf = (split: Branch<K>): number => (split.gap === undefined ? px(options.gap) : px(split.gap));

  /** A child's length across its split, as the host fixes it (above 0), else null. */
  const pinAcross = (child: Split<K>, split: Branch<K>): number | null => {
    const length = options.fixedAcross?.(child, split.axis!);
    return usable(length) ? length : null;
  };
  /** A kept split's side counted across: at the split's length across, or at the side's length across where shorter. */
  const sideAcross = (side: Split<K>, split: Branch<K>, across: number): number => {
    const pin = pinAcross(side, split);
    return pin === null ? across : Math.min(pin, across);
  };

  /** A kept split's side as the layout reads it: its fixed length and its net. */
  const sideOf = (child: Split<K>, split: Branch<K>): { fixed: FixedLength | undefined; net: boolean } => {
    const axis = split.axis!;
    const fixed = options.fixed?.(child, axis);
    const kept = !!fixed?.keep && usable(fixed.length);
    return { fixed, net: kept || netOf(options.net, options.floor?.(child, axis, split)) };
  };

  /**
   * A kept split laid out in `rect` from its ratio (`solved`, when given, in its place), on the needs `a` and `b`, each
   * side's net and fixed length as the layout reads them, each child's length across, and (when drawing with
   * `options.max`) each side's chosen upper cap: the split layout's own arithmetic for one split.
   */
  const layOutKept = (
    node: Branch<K>,
    rect: Rect,
    a: number,
    b: number,
    caps?: readonly [number, number],
    drawing = false,
    solved?: number,
  ): { geometry: SplitGeometry; a: Rect; b: Rect } => {
    const axis = node.axis!;
    const sides = { a: sideOf(node.a, node), b: sideOf(node.b, node) };
    const one: Split<0 | 1> = {
      id: "s",
      a: { pane: 0 },
      b: { pane: 1 },
      axis,
      ...(node.ratio !== undefined ? { ratio: node.ratio } : {}),
      ...(solved !== undefined ? { ratio: solved } : {}),
      ...(node.gap !== undefined ? { gap: node.gap } : {}),
    };
    const second = (child: Split<0 | 1>): boolean => "pane" in child && child.pane === 1;
    // With `min`, each side's least size as the layout reads it, for a split a fixed length decides.
    const least =
      leastNeeds && (usable(sides.a.fixed?.length) || usable(sides.b.fixed?.length))
        ? (pane: 0 | 1): Size => {
            const length = leastNeeds.least(pane === 1 ? node.b : node.a, axis, node);
            return { width: length, height: length };
          }
        : undefined;
    const maxOpt =
      caps !== undefined
        ? (pane: 0 | 1): Partial<Size> => {
            const c = pane === 1 ? caps[1] : caps[0];
            return axis === "x" ? { width: c } : { height: c };
          }
        : undefined;
    // A change's solve: the aim on the split's own sides, measured in the whole tree (only on the drawn pass).
    const aimOf = (side: Split<K>): MinLength => ({ min: aim!.side(side, axis, node), net: aim!.net(side, axis, node) });
    const read = new Set<Split<0 | 1>>();
    const laid = laySplitTree(one, rect, {
      gap: options.gap,
      handle: options.handle,
      floor: (child): MinLength => (second(child) ? { min: b, net: sides.b.net } : { min: a, net: sides.a.net }),
      fixed: (child) => (second(child) ? sides.b.fixed : sides.a.fixed),
      ...(least ? { min: least } : {}),
      ...(maxOpt ? { max: maxOpt } : {}),
      fixedAcross: (child) => options.fixedAcross?.(second(child) ? node.b : node.a, axis),
      ...(drawing && aim
        ? {
            aim: {
              floor: (child: Split<0 | 1>): MinLength => aimOf(second(child) ? node.b : node.a),
              read,
              ...(yields ? { yields: (child: Split<0 | 1>, ax: Axis): boolean => yields(second(child) ? node.b : node.a, ax) } : {}),
              ...(yields && leastNeeds
                ? {
                    least: (child: Split<0 | 1>): number =>
                      leastNeeds.leastOn(second(child) ? node.b : node.a, axis, node, (c) => yields(c, axis), (c, ax, s) => aim.side(c, ax, s)),
                    cap: (child: Split<0 | 1>): number =>
                      leastNeeds.capOn(second(child) ? node.b : node.a, axis, node, (c) => yields(c, axis), (s) => options.aim?.stored?.get(s)),
                  }
                : {}),
              ...(options.aim?.stored?.has(node) ? { stored: new Map([[one, options.aim.stored.get(node)!]]) } : {}),
            },
          }
        : {}),
    });
    if (drawing && read.size > 0) options.aim!.read.add(node);
    const empty = (): Rect => ({ x: rect.x, y: rect.y, width: 0, height: 0 });
    const laidA = laid.panes.get(0) ?? empty();
    const laidB = laid.panes.get(1) ?? empty();
    // The kept split's side lengths as drawn (`AimedSplitOptions.sides`), over the layout without the fold's.
    if (drawing) options.sides?.set(node, [lengthOf(laidA, axis), lengthOf(laidB, axis)]);
    const rawGeo = laid.splits.get("s")!;
    const geometry: SplitGeometry =
      caps !== undefined ? { ...rawGeo, caps: caps[0] < Infinity || caps[1] < Infinity ? caps : null } : rawGeo;
    return { geometry, a: laidA, b: laidB };
  };

  /** The count rule on `split`, at the lengths counted for it (`rect`'s width and height), its rails and its bound across. */
  const judge = (split: Branch<K>, rect: Rect, crossMax: number, rails: ReadonlySet<Side>): "fold" | FoldKept => {
    const axis = split.axis!;
    const extent = Math.max(0, lengthOf(rect, axis));
    const gutter = steps.gutter(split);
    const [aEdge, bEdge] = sideEdges(axis);
    const onEdge = (edge: Side): ReadonlySet<Side> => (rails.has(edge) ? new Set<Side>([edge]) : NONE);
    // Rails as drawn: a node inside pinned across reaches a rail where its pin spans the box across, whatever the ratios.
    const cross = Math.max(0, crossMax);
    // Each side is counted across at the split's counted length across, or at its pin there where shorter, as drawn.
    const across = Math.max(0, lengthOf(rect, otherAxis(axis)));
    const a = steps.steps(split.a, axis, split, onEdge(aEdge), "any", cross, sideAcross(split.a, split, across));
    const b = steps.steps(split.b, axis, split, onEdge(bEdge), "any", cross, sideAcross(split.b, split, across));
    const folded = steps.steps(split, axis, null, rails, "folded", cross, across);
    const middle = extent / 2 - gutter / 2;
    return countRule(a, b, folded, extent, gutter, middle);
  };

  /** The side of `split` holding the first pane of the order it holds, else `"a"`. */
  const openSideOf = (split: Branch<K>): "a" | "b" => {
    const a = new Set(panesOf(split.a));
    const b = new Set(panesOf(split.b));
    for (const pane of order) {
      if (a.has(pane)) return "a";
      if (b.has(pane)) return "b";
    }
    return "a";
  };

  /**
   * `side` of folded `node` laid out as the open one in `rect`, with the other side's spine on its edge. `foldIndex`:
   * the fold's index in `folds` (-1 while deciding).
   */
  const openLayout = (node: Branch<K>, side: "a" | "b", rect: Rect, room: Room, rails: OpenRails, foldIndex: number): OpenLayout => {
    const axis = node.axis!;
    const [aEdge, bEdge] = sideEdges(axis);
    const edge = side === "a" ? bEdge : aEdge;
    const gap = gapOf(node);
    // A fold right against an enclosing fold's rail on the same edge joins that rail: no spine or gap of its own.
    const rail = rails[edge];
    const joined = rail !== undefined && joinsRail(rail, rect, edge);
    const own = joined ? null : foldBoxes(rect, axis, edge, spine, gap);
    const openRect = own === null ? { ...rect } : own.openRect;
    const railRect = own === null ? { ...rail!.rect } : own.spineRect;
    const railOf = own === null ? rail!.fold : foldIndex;
    const openRails: OpenRails = own === null ? rails : { ...rails, [edge]: { fold: foldIndex, rect: railRect, boundary: railBoundary(openRect, edge) } };
    // The open side's room is the split's less what the spine and gap take: a length, not read from the box.
    const taken = own === null ? 0 : spine + gap;
    const openRoom: Room = {
      counted: withLength(room.counted, axis, Math.max(0, room.counted[axis] - taken)),
      most: withLength(room.most, axis, Math.max(0, room.most[axis] - taken)),
    };
    return { edge, openRect, railRect, railOf, openRails, openRoom, taken };
  };

  /** `node` decided as folded: each side decided as the open one. The order chooses the side that shows, and only here. */
  const decideFold = (node: Branch<K>, rect: Rect, room: Room, rails: OpenRails): DecidedFold<K> => {
    const sideOf = (side: "a" | "b"): { layout: OpenLayout; decided: Decided<K> } => {
      const layout = openLayout(node, side, rect, room, rails, -1);
      return { layout, decided: decide(node[side], layout.openRect, layout.openRoom, layout.openRails) };
    };
    return { kind: "fold", node, room, open: openSideOf(node), sides: { a: sideOf("a"), b: sideOf("b") } };
  };

  /**
   * What folds, top-down. A split is judged at the length its parent counted for it, never at its box, so no ratio
   * decides anything; the box `rect` is read for edge facts only (which rails it sits against along its whole length).
   *
   * A kept split's sides are counted one after the other (across, a side pinned shorter at its pin): the first at what
   * the second needs to keep its pair's panes leaves (`leastKeeping`), then the second at what the first's chosen forms
   * leave. So slack a side cannot use goes to the other, each side is decided once, the two fit by construction, and
   * neither keeps fewer panes than the pair the count rule kept.
   */
  const decide = (node: Split<K>, rect: Rect, room: Room, rails: OpenRails): Decided<K> => {
    if (isPane(node) || "pane" in node) return { kind: "pane", node };
    const here = new Set<Side>(
      EDGES.filter((edge) => {
        const rail = rails[edge];
        return rail !== undefined && joinsRail(rail, rect, edge);
      }),
    );
    const judged: Lengths = { x: Math.max(0, room.counted.x), y: Math.max(0, room.counted.y) };
    const along = node.axis!;
    const across = otherAxis(along);
    const crossMax = Math.max(lengthOf(rect, across), room.most[across]);
    const verdict = judge(node, { x: rect.x, y: rect.y, width: judged.x, height: judged.y }, crossMax, here);
    if (verdict === "fold") return decideFold(node, rect, { counted: judged, most: room.most }, rails);
    const laid = layOutKept(node, rect, verdict.a, verdict.b);
    const gutter = steps.gutter(node);
    const sideRoom = (child: Split<K>, need: number, otherNeed: number): Room => {
      const pin = pinAcross(child, node);
      const counted = withLength(withLength(judged, along, need), across, pin === null ? judged[across] : Math.min(pin, judged[across]));
      return { counted, most: withLength(room.most, along, Math.max(0, room.most[along] - gutter - otherNeed)) };
    };
    const roomLength = Math.max(0, judged[along] - gutter);
    const bEdge: Side = along === "x" ? "right" : "bottom";
    const bRails = here.has(bEdge) ? new Set<Side>([bEdge]) : NONE;
    const bSteps: readonly FoldStep[] = steps.steps(node.b, along, node, bRails, "any", Math.max(0, crossMax), sideAcross(node.b, node, judged[across]));
    const bLeast = leastKeeping(bSteps, verdict.b);
    const a = decide(node.a, laid.a, sideRoom(node.a, Math.max(0, roomLength - bLeast), bLeast), rails);
    const aNeed = chosenNeed(a, along, node);
    // The second side's box with the first at its chosen need: no divider draws it longer than what the first leaves.
    const bRect = layOutKept(node, rect, aNeed, bLeast).b;
    const b = decide(node.b, bRect, sideRoom(node.b, Math.max(0, roomLength - aNeed), aNeed), rails);
    return { kind: "kept", node, a, b };
  };

  const chosen = new WeakMap<Decided<K>, Map<Split<K> | null, Partial<Record<Axis, number>>>>();

  /**
   * The need along `axis` of the forms `decided` chose, measured by `boundary` (the nearest split along it): a pane its
   * fold floor; a kept split its sides' chosen needs plus its gutter along, the larger of them across; a fold the larger
   * over its two sides each as the open one, plus what its spine takes along, so the order moves nothing outside it.
   */
  const chosenNeed = (decided: Decided<K>, axis: Axis, boundary: Split<K> | null): number => {
    if (decided.kind === "pane") return steps.floor(decided.node, axis, boundary);
    let byBoundary = chosen.get(decided);
    const known = byBoundary?.get(boundary)?.[axis];
    if (known !== undefined) return known;
    const node = decided.node;
    const alongIt = node.axis === axis;
    let need = 0;
    if (decided.kind === "kept") {
      need = alongIt
        ? chosenNeed(decided.a, axis, node) + steps.gutter(node) + chosenNeed(decided.b, axis, node)
        : Math.max(chosenNeed(decided.a, axis, boundary), chosenNeed(decided.b, axis, boundary));
    } else {
      for (const side of ["a", "b"] as const) {
        const { layout, decided: open } = decided.sides[side];
        need = Math.max(need, alongIt ? chosenNeed(open, axis, node) + layout.taken : chosenNeed(open, axis, boundary));
      }
    }
    if (byBoundary === undefined) chosen.set(decided, (byBoundary = new Map<Split<K> | null, Partial<Record<Axis, number>>>()));
    byBoundary.set(boundary, { ...byBoundary.get(boundary), [axis]: need });
    return need;
  };

  const chosenCaps = new WeakMap<Decided<K>, Map<Split<K> | null, Partial<Record<Axis, number>>>>();

  /**
   * The upper cap along `axis` of a direct child of a kept split `parent`, honoring pinned lengths (`fixed`).
   * A kept child reports `fixed.length`; a non-kept pinned child reports `max(fixed.length, chosenNeed)`.
   */
  const sideCapOf = (child: Decided<K>, axis: Axis, parent: Branch<K>): number => {
    const f = options.fixed?.(child.node, axis);
    if (f?.keep && usable(f.length)) return f.length;
    if (usable(f?.length)) return Math.max(f.length, chosenNeed(child, axis, parent));
    return chosenCap(child, axis, parent);
  };

  /**
   * The upper cap along `axis` of the forms `decided` chose, measured by `boundary` (the nearest split along it):
   * a pane its cap raised to at least its least size and fold floor (a master split: Infinity); a kept split its
   * sides' chosen caps plus its gutter along, the larger of them across; a fold the larger over its two sides each
   * as the open one, plus what its spine takes along, so `fold.order` moves nothing outside it.
   */
  const chosenCap = (decided: Decided<K>, axis: Axis, boundary: Split<K> | null): number => {
    if (decided.kind === "pane") {
      const node = decided.node;
      if (!("pane" in node)) return Infinity;
      const dim = axis === "x" ? "width" : "height";
      let cap = capPx(options.max!(node.pane, tree)?.[dim]);
      if (options.min) cap = Math.max(cap, leastOf(options.min, node.pane, tree)[dim]);
      return Math.max(cap, steps.floor(node, axis, boundary));
    }
    let byBoundary = chosenCaps.get(decided);
    const known = byBoundary?.get(boundary)?.[axis];
    if (known !== undefined) return known;
    const node = decided.node;
    const alongIt = node.axis === axis;
    let cap = 0;
    if (decided.kind === "kept") {
      cap = alongIt
        ? sideCapOf(decided.a, axis, node) + steps.gutter(node) + sideCapOf(decided.b, axis, node)
        : Math.max(chosenCap(decided.a, axis, boundary), chosenCap(decided.b, axis, boundary));
    } else {
      for (const side of ["a", "b"] as const) {
        const { layout, decided: open } = decided.sides[side];
        cap = Math.max(cap, alongIt ? chosenCap(open, axis, node) + layout.taken : chosenCap(open, axis, boundary));
      }
    }
    if (byBoundary === undefined) chosenCaps.set(decided, (byBoundary = new Map<Split<K> | null, Partial<Record<Axis, number>>>()));
    byBoundary.set(boundary, { ...byBoundary.get(boundary), [axis]: cap });
    return cap;
  };

  return { root: decide(tree, area, wholeRoom(area), NO_RAILS), chosenNeed, chosenCap, sideCapOf, sideOf, layOutKept, openLayout };
}
