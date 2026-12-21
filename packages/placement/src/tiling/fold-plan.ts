/**
 * The layout of a folding split tree: what folds, which side of each fold shows, and every rect, from one walk. Internal:
 * `layoutSplitTree` calls it when its options hold a `fold`.
 *
 * At each split, top-down, the walk weighs the ways to draw it with the count rule (src/tiling/fold-steps.ts): kept,
 * with each side laid out as its steps allow, or folded. It takes the way that keeps the most panes open on their fold
 * floors whichever side of every fold shows, and on a tie it stays open. Each side is then decided the same way in the
 * length counted for it. Once all is decided, the walk draws: a kept split from its ratio on the needs of the forms its
 * sides chose, as the split layout decides a split, so the boundary moves only as far as a side's need asks. Folded,
 * the side holding the first pane of the order stays open in the split's box less a spine and a gap, and the other side
 * becomes a spine on the edge where it sits. Nested folds on one edge share one rail.
 *
 * What folds depends on the tree, the area and the host's answers only: the order chooses which side of a fold shows,
 * and no ratio decides anything (a split is judged at the length its parent counted for it, not at the box a ratio
 * gave it).
 */
import type { Rect, Size } from "../geometry";
import type { Axis, Side } from "../side";
import type { SplitFold, SplitFoldGeometry } from "./fold";
import { countRule, FoldSteps, leastKeeping, type FoldKept, type FoldStep } from "./fold-steps";
import { aimNeeds, askOnce, askOnceMax, laySplitTree, leastOf, Needs, type AimedSplitOptions, type Branch, type FixedLength, type MinLength, type SplitGeometry, type SplitLayout } from "./layout";
import { panesOf, type Split } from "./split";
import { capPx } from "./split-decision";

/** A length along each axis. */
interface Lengths {
  readonly x: number;
  readonly y: number;
}

/**
 * What a node's box is known to measure whatever the ratios: the length counted for it (what its parent's decision
 * guarantees it) and the most it can measure (the area cut by the needs of what sits beside it).
 */
interface Room {
  readonly counted: Lengths;
  readonly most: Lengths;
}

/** A rail open on one edge: the fold heading it (its index in `folds`), its box, and where the open side next to it starts. */
interface OpenRail {
  readonly fold: number;
  readonly rect: Rect;
  /** The open side's edge next to the rail: an x for a left or right rail, a y for a top or bottom one. */
  readonly boundary: number;
}

export type OpenRails = Readonly<Partial<Record<Side, OpenRail>>>;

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

type DecidedFold<K> = Extract<Decided<K>, { kind: "fold" }>;

/** No rail open: an area's own edges. */
export const NO_RAILS: OpenRails = {};
const NONE: ReadonlySet<Side> = new Set<Side>();
const EDGES: readonly Side[] = ["left", "right", "top", "bottom"];

/** Px between two segments of one rail. */
const SEGMENT_GAP = 2;

/** Ratios this close are one. */
const RATIO_EPSILON = 1e-9;

/** A segment this close to the floor reaches it. */
const FLOOR_EPSILON = 1e-9;

const px = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) && v > 0 ? v : 0);
const usable = (v: number | undefined): v is number => v !== undefined && Number.isFinite(v) && v > 0;
const otherAxis = (axis: Axis): Axis => (axis === "x" ? "y" : "x");
const lengthOf = (rect: Rect, axis: Axis): number => (axis === "x" ? rect.width : rect.height);
const isPane = <K>(node: Split<K>): boolean => "pane" in node || node.master !== undefined;
const sideEdges = (axis: Axis): readonly [Side, Side] => (axis === "x" ? ["left", "right"] : ["top", "bottom"]);
const nearPx = (a: number, b: number): boolean => Math.abs(a - b) <= 0.5;

/** Whether a fold in `rect` with its spine on `edge` sits right against `rail`, along its whole length. */
function joinsRail(rail: OpenRail, rect: Rect, edge: Side): boolean {
  switch (edge) {
    case "left":
      return nearPx(rect.x, rail.boundary) && nearPx(rect.y, rail.rect.y) && nearPx(rect.height, rail.rect.height);
    case "right":
      return nearPx(rect.x + rect.width, rail.boundary) && nearPx(rect.y, rail.rect.y) && nearPx(rect.height, rail.rect.height);
    case "top":
      return nearPx(rect.y, rail.boundary) && nearPx(rect.x, rail.rect.x) && nearPx(rect.width, rail.rect.width);
    case "bottom":
      return nearPx(rect.y + rect.height, rail.boundary) && nearPx(rect.x, rail.rect.x) && nearPx(rect.width, rail.rect.width);
  }
}

/** Where the open side next to a rail on `edge` starts, given that side's box. */
function railBoundary(openRect: Rect, edge: Side): number {
  switch (edge) {
    case "left":
      return openRect.x;
    case "right":
      return openRect.x + openRect.width;
    case "top":
      return openRect.y;
    case "bottom":
      return openRect.y + openRect.height;
  }
}

/** The spine's and the open side's boxes in a folded split's `rect`. */
function foldBoxes(rect: Rect, axis: Axis, edge: Side, spine: number, gap: number): { spineRect: Rect; openRect: Rect } {
  if (axis === "x") {
    const spineWidth = Math.max(0, Math.min(spine, rect.width));
    const openWidth = Math.max(0, rect.width - spine - gap);
    return edge === "left"
      ? { spineRect: { x: rect.x, y: rect.y, width: spineWidth, height: rect.height }, openRect: { x: rect.x + rect.width - openWidth, y: rect.y, width: openWidth, height: rect.height } }
      : { spineRect: { x: rect.x + rect.width - spineWidth, y: rect.y, width: spineWidth, height: rect.height }, openRect: { x: rect.x, y: rect.y, width: openWidth, height: rect.height } };
  }
  const spineHeight = Math.max(0, Math.min(spine, rect.height));
  const openHeight = Math.max(0, rect.height - spine - gap);
  return edge === "top"
    ? { spineRect: { x: rect.x, y: rect.y, width: rect.width, height: spineHeight }, openRect: { x: rect.x, y: rect.y + rect.height - openHeight, width: rect.width, height: openHeight } }
    : { spineRect: { x: rect.x, y: rect.y + rect.height - spineHeight, width: rect.width, height: spineHeight }, openRect: { x: rect.x, y: rect.y, width: rect.width, height: openHeight } };
}

/**
 * A rail's (or a spine's) segments by weight, from its top or left end, each as long as its share, with up to
 * `SEGMENT_GAP` px between two. `axis` is the folded split's: a sideways fold's rail runs top to bottom.
 */
function segments(rail: Rect, axis: Axis, weights: readonly number[]): Rect[] {
  const along = axis === "x";
  const length = along ? rail.height : rail.width;
  const gap = weights.length > 1 ? Math.min(SEGMENT_GAP, length / (weights.length * 4)) : 0;
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const free = Math.max(0, length - gap * (weights.length - 1));
  const out: Rect[] = [];
  let offset = 0;
  weights.forEach((weight, index) => {
    const part = index === weights.length - 1 ? Math.max(0, length - offset) : (free * weight) / total;
    out.push(along ? { x: rail.x, y: rail.y + offset, width: rail.width, height: part } : { x: rail.x + offset, y: rail.y, width: part, height: rail.height });
    offset += part + gap;
  });
  return out;
}

/** The room of a box nothing outside it constrains: counted and at most its own size. */
const wholeRoom = (rect: Rect): Room => ({ counted: { x: rect.width, y: rect.height }, most: { x: rect.width, y: rect.height } });

/** `lengths` with `axis` set to `value`. */
const withLength = (lengths: Lengths, axis: Axis, value: number): Lengths => (axis === "x" ? { x: value, y: lengths.y } : { x: lengths.x, y: value });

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
    return { fixed, net: kept || (options.floor ? options.floor(child, axis, split).net !== false : true) };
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
    const aimOf = (side: Split<K>): MinLength => ({ min: aim!.side(side, axis, node), net: aim!.floor(side, axis, node).net !== false });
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
