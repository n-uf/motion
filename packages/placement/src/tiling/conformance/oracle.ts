/**
 * The second copy of a tiling hit's zone rule, written apart from the library's own: the center by its formula, the side
 * regions as trapezoids, the run neighbors by what their inserts give. The hit's conformance checks (./hit) read it;
 * never the library's regions, zones or arrangement.
 */
import { contains, type Point, type Rect } from "../../geometry";
import type { Side } from "../../side";
import type { TilingDrag, TilingDragOptions, TilingHeld } from "../drag";
import type { TilingBasis, TilingHitOptions } from "../hit";
import { PANE_REGION_DEFAULTS } from "../regions";
import type { Split } from "../split";
import { layoutSplitTree, withOrder } from "../tree-layout";
import { showHeld } from "./layout";

export const inside = (r: Rect, p: Point): boolean => contains(r, p, 0);
/** A held place in words, or "nothing". */
export const show = (h: TilingHeld<unknown> | null): string => (h === null ? "nothing" : showHeld(h));
const cross = (a: Point, b: Point, p: Point): number => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
/** Strictly inside the convex quad `q` (corners in order), by the signs of its edges. */
function inQuad(q: readonly Point[], p: Point): boolean {
  const s = q.map((a, i) => cross(a, q[(i + 1) % q.length]!, p));
  return s.every((v) => v > 1e-9) || s.every((v) => v < -1e-9);
}

/** A pane of the basis as the copy judges it. */
interface PaneRow<K> {
  readonly pane: K;
  readonly at: K;
  readonly rect: Rect;
  readonly sides: Side[];
  /** The gone side whose insert gives the lift back (the side facing the subject), and its home band; else null. */
  readonly facing: Side | null;
  readonly band: Rect | null;
}

/** What the copy expects at a point. */
export interface Expect<K> {
  /** The live place on top at the point, before home-likeness; null over nothing or a refused zone. */
  readonly raw: TilingHeld<K> | null;
  readonly refused: TilingHeld<K> | null;
  /** The zone the raw place lies in, and its extent (for the measures); the pane it lies on. */
  readonly box: Rect | null;
  readonly pane: PaneRow<K> | null;
  /** A shared edge of two regions: not decided by this copy. */
  readonly tie: boolean;
}

/** The copy of the rule for one drag on one basis. */
export function hitOracle<T, K>(drag: TilingDrag<T, K>, basis: TilingBasis, options: TilingDragOptions<T, K>, hitOptions: TilingHitOptions<K>) {
  const { ops, area } = options;
  const { subject } = drag;
  const laid = basis === "lift" ? drag.lift : drag.base;
  // The swap share across a run neighbor, pinned here as a literal apart from the library's default.
  const neighborSwap = hitOptions.neighborSwap ?? 0.56;
  const reg = { ...PANE_REGION_DEFAULTS, ...hitOptions.regions };
  const stackOf = (t: T, k: K) => ops.stackOf?.(t, k) ?? null;
  const drawnAs = (t: T, k: K): K => stackOf(t, k)?.active ?? k;
  const home = drag.home;
  const subjectKey = subject.kind === "pane" ? subject.pane : subject.stack.active;
  const inSubject = (k: K): boolean => (subject.kind === "pane" ? k === subject.pane : subject.stack.members.includes(k));
  const HOME: TilingHeld<K> = { kind: "home" };

  const subjectDrawn = drawnAs(drag.lift.tree, subjectKey);
  // Under a fold: the panes the base folds (a target on the lift basis where the lift draws one open, every place
  // refused), and the basis's rail boxes, which take no place with nothing held (the rails that take no place are
  // those of the frame drawn for the hold, and with nothing held that frame is the basis's layout).
  const baseFolded = new Set(drag.base.folds.flatMap((f) => f.panes));
  const rails = laid.folds.map((f, i) => ({ f, i })).filter(({ f, i }) => f.railOf === i);
  const railOf = (p: Point): number | null => rails.find(({ f }) => inside(f.rail, p))?.i ?? null;
  const atOf = (pane: K): K | null => {
    if (drag.base.layout.has(pane) || baseFolded.has(pane)) return pane;
    for (const m of stackOf(laid.tree, pane)?.members ?? []) {
      if (inSubject(m)) continue;
      const d = drawnAs(drag.base.tree, m);
      if (drag.base.layout.has(d) || baseFolded.has(d)) return d;
    }
    return null;
  };
  // The second copy of the arrangement: every pane in reading order of its runs, a stack as its members, sizes dropped.
  // A split's axis is its own, else read off its two halves' panes as laid out; a split along its parent's axis joins
  // the parent's run; a master split stands apart.
  const flatOf = (t: T): string => {
    const placed = layoutSplitTree(ops.split(t), area, withOrder(options, laid.order)).panes;
    const keysIn = (n: Split<K>): K[] => ("pane" in n ? [n.pane] : [...keysIn(n.a), ...keysIn(n.b)]);
    const box = (n: Split<K>) => {
      const rs = keysIn(n).map((k) => placed.get(k)).filter((r): r is Rect => !!r);
      return { x0: Math.min(...rs.map((r) => r.x)), x1: Math.max(...rs.map((r) => r.x + r.width)) };
    };
    const dir = (n: Exclude<Split<K>, { readonly pane: K }>): "x" | "y" => {
      if (n.axis) return n.axis;
      const [a, b] = [box(n.a), box(n.b)];
      return a.x1 <= b.x0 + 0.5 || b.x1 <= a.x0 + 0.5 ? "x" : "y";
    };
    const items = (n: Split<K>, d: "x" | "y" | null): string[] => {
      if ("pane" in n) {
        const s = stackOf(t, n.pane);
        return [s ? `<${s.members.map(String).join(" ")}>` : String(n.pane)];
      }
      if (n.master) return [`M${JSON.stringify(n.master)}{${items(n.a, null).join(";")}|${items(n.b, null).join(";")}}`];
      const own = dir(n);
      if (own === d) return [...items(n.a, own), ...items(n.b, own)];
      return [`${own}{${[...items(n.a, own), ...items(n.b, own)].join(";")}}`];
    };
    const s = ops.split(t);
    return s ? items(s, null).join(";") : "";
  };
  const liftFlat = flatOf(ops.normalize ? ops.normalize(drag.lift.tree) : drag.lift.tree);
  const refusalBefore = (h: { kind: "swap"; at: K } | { kind: "beside"; at: K; side: Side }): boolean => {
    if (inSubject(h.at)) return true;
    if (h.kind === "swap") {
      const own = stackOf(drag.lift.tree, subjectKey);
      if (own && stackOf(drag.lift.tree, h.at)?.id === own.id) return true;
    }
    if (!drag.base.layout.has(h.at)) return true;
    if (options.still?.(h.at)) return true;
    return false;
  };
  const changed = (h: { kind: "swap"; at: K } | { kind: "beside"; at: K; side: Side }): T | null => {
    if (refusalBefore(h)) return null;
    const t = h.kind === "swap" ? ops.swap(drag.lift.tree, subject, h.at) : ops.beside(ops.release(drag.lift.tree, subject), subject, h.at, h.side, { kind: "half" });
    return t === null ? null : ops.normalize ? ops.normalize(t) : t;
  };
  const masterIn = (n: Split<K> | null): boolean => !!n && !("pane" in n) && (!!n.master || masterIn(n.a) || masterIn(n.b));
  const hasMaster = masterIn(ops.split(drag.lift.tree));
  /** Whether the smallest split holding both `x` and `y` in the lift tree lays its panes out as master and stack. */
  const meetInMaster = (x: K, y: K): boolean => {
    let node = ops.split(drag.lift.tree);
    let master = false;
    while (node && !("pane" in node)) {
      const has = (n: Split<K>, k: K): boolean => ("pane" in n ? n.pane === k : has(n.a, k) || has(n.b, k));
      master = !!node.master;
      if (has(node.a, x) && has(node.a, y)) node = node.a;
      else if (has(node.b, x) && has(node.b, y)) node = node.b;
      else break;
    }
    return master && !!node && !("pane" in node);
  };
  /**
   * The second copy of the rule, by result: a side is gone when its insert gives no new arrangement (the lift's or the
   * swap's), the release leaves a slot, the two panes meet in no master split (a master split is no run), and the pane
   * has the subject's bounds across that side's axis (a narrower one, a fixed length across, keeps its side). The copy
   * asks this of every pane; the drag's own rule judges only a whole child of a run next to the subject.
   */
  const sidesOf = (at: K): Side[] => {
    const swapTree = changed({ kind: "swap", at });
    const swap = swapTree === null ? null : flatOf(swapTree);
    const r = drag.lift.layout.get(at);
    const same = (a: number, b: number): boolean => Math.abs(a - b) <= 0.5;
    return (["top", "right", "bottom", "left"] as Side[]).filter((side) => {
      const sideTree = changed({ kind: "beside", at, side });
      if (sideTree === null) return true;
      const f = flatOf(sideTree);
      if (f !== liftFlat && (swap === null || f !== swap)) return true;
      if (!home || !r || meetInMaster(subjectDrawn, at)) return true;
      const across = side === "top" || side === "bottom" ? same(r.x, home.x) && same(r.width, home.width) : same(r.y, home.y) && same(r.height, home.height);
      return !across;
    });
  };
  /** The center rectangle, by its formula: the share of each axis (clamped), the floor, the device-pixel grid; a side gone toward a pane's edge reaches it. */
  const centerOf = (r: Rect, sides: readonly Side[] = ["top", "right", "bottom", "left"]) => {
    const clamp = (v: number): number => Math.min(0.95, Math.max(0.05, v));
    const ratio = reg.pixelRatio > 0 ? reg.pixelRatio : 1;
    const alongGone = !sides.includes("top") || !sides.includes("bottom");
    const acrossGone = !sides.includes("left") || !sides.includes("right");
    // A run neighbor's swap share across the run (the copy's own literal default, above).
    const sx = alongGone ? neighborSwap : (reg.centerX ?? reg.center);
    const sy = acrossGone ? neighborSwap : (reg.centerY ?? reg.center);
    const cw = Math.min(r.width, Math.max(r.width * clamp(sx), Math.min(reg.centerMin, r.width)));
    const ch = Math.min(r.height, Math.max(r.height * clamp(sy), Math.min(reg.centerMin, r.height)));
    const g = (v: number): number => Math.round(v * ratio) / ratio;
    return {
      l: sides.includes("left") ? r.x + g((r.width - cw) / 2) : r.x,
      t: sides.includes("top") ? r.y + g((r.height - ch) / 2) : r.y,
      r: sides.includes("right") ? r.x + g((r.width + cw) / 2) : r.x + r.width,
      b: sides.includes("bottom") ? r.y + g((r.height + ch) / 2) : r.y + r.height,
      // The edges a side that exists is cut at (the band it would have had).
      cl: r.x + g((r.width - cw) / 2),
      ct: r.y + g((r.height - ch) / 2),
      cr: r.x + g((r.width + cw) / 2),
      cb: r.y + g((r.height + ch) / 2),
    };
  };
  /**
   * The region of `r` the point is in: the center (reaching the pane's edge where a side is gone), else a side that
   * exists and the point lies past the center toward, two such sides parted by the diagonal from the pane's corner to
   * the center's; null on a shared edge.
   */
  const regionOf = (r: Rect, p: Point, sides: readonly Side[] = ["top", "right", "bottom", "left"]): "center" | Side | null => {
    const c = centerOf(r, sides);
    if (p.x >= c.l && p.x <= c.r && p.y >= c.t && p.y <= c.b) return "center";
    const past = sides.filter((s) => (s === "top" ? p.y < c.ct : s === "bottom" ? p.y > c.cb : s === "left" ? p.x < c.cl : p.x > c.cr));
    if (past.length === 1) return past[0]!;
    const [x0, y0, x1, y1] = [r.x, r.y, r.x + r.width, r.y + r.height];
    const quads: Record<Side, Point[]> = {
      top: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: c.cr, y: c.ct }, { x: c.cl, y: c.ct }],
      right: [{ x: x1, y: y0 }, { x: x1, y: y1 }, { x: c.cr, y: c.cb }, { x: c.cr, y: c.ct }],
      bottom: [{ x: x1, y: y1 }, { x: x0, y: y1 }, { x: c.cl, y: c.cb }, { x: c.cr, y: c.cb }],
      left: [{ x: x0, y: y1 }, { x: x0, y: y0 }, { x: c.cl, y: c.ct }, { x: c.cl, y: c.cb }],
    };
    return past.find((s) => inQuad(quads[s], p)) ?? null;
  };
  /** The bounding box of a region of `r`. */
  const regionBox = (r: Rect, region: "center" | Side, sides?: readonly Side[]): Rect => {
    const c = centerOf(r, sides);
    if (region === "center") return { x: c.l, y: c.t, width: c.r - c.l, height: c.b - c.t };
    if (region === "top") return { x: r.x, y: r.y, width: r.width, height: c.ct - r.y };
    if (region === "bottom") return { x: r.x, y: c.cb, width: r.width, height: r.y + r.height - c.cb };
    if (region === "left") return { x: r.x, y: r.y, width: c.cl - r.x, height: r.height };
    return { x: c.cr, y: r.y, width: r.x + r.width - c.cr, height: r.height };
  };
  /**
   * A run neighbor's home band, by the ruling: the end of the center (which reaches the pane's edge on the gone
   * `facing` side) on that side, as deep as the band that side would have had, never more than a quarter of the pane
   * along the run (the copy's own literal); null when it has no depth.
   */
  const bandOf = (r: Rect, sides: readonly Side[], facing: Side): Rect | null => {
    const c = centerOf(r, sides);
    const along = facing === "top" || facing === "bottom" ? r.height : r.width;
    const edgeBand = facing === "top" ? c.ct - r.y : facing === "bottom" ? r.y + r.height - c.cb : facing === "left" ? c.cl - r.x : r.x + r.width - c.cr;
    const d = Math.min(edgeBand, 0.25 * along);
    if (!(d > 0) || c.r <= c.l || c.b <= c.t) return null;
    if (facing === "top") return { x: c.l, y: r.y, width: c.r - c.l, height: d };
    if (facing === "bottom") return { x: c.l, y: r.y + r.height - d, width: c.r - c.l, height: d };
    if (facing === "left") return { x: r.x, y: c.t, width: d, height: c.b - c.t };
    return { x: r.x + r.width - d, y: c.t, width: d, height: c.b - c.t };
  };
  const panes: PaneRow<K>[] = [];
  for (const [pane, rect] of laid.layout) {
    if (basis === "lift" && home && pane === subjectDrawn) continue;
    const at = atOf(pane);
    if (at === null || options.still?.(at)) continue;
    const sides = sidesOf(at);
    const facing =
      (["top", "right", "bottom", "left"] as Side[]).find((s) => {
        if (sides.includes(s)) return false;
        const t = changed({ kind: "beside", at, side: s });
        return t !== null && flatOf(t) === liftFlat;
      }) ?? null;
    panes.push({ pane, at, rect, sides, facing, band: facing ? bandOf(rect, sides, facing) : null });
  }
  const live = (h: TilingHeld<K>): boolean => h.kind === "home" || drag.after(h).refusal === null;
  // A subject folded at the lift opens on any drop: no place gives the lift back.
  const carriedIn = drag.lift.spines.has(subjectDrawn);
  /** A live place whose release has the lift's arrangement (by the copy's own flattening). */
  const givesLift = (h: TilingHeld<K>): boolean => {
    if (h.kind === "home") return true;
    if (carriedIn) return false;
    const a = drag.after(h);
    return !a.refusal && (a.tree === drag.lift.tree || flatOf(a.tree) === liftFlat);
  };
  const expectAt = (p: Point): Expect<K> => {
    if (railOf(p) !== null) return { raw: null, refused: null, box: null, pane: null, tie: false };
    if (home && inside(home, p)) return { raw: HOME, refused: null, box: home, pane: null, tie: false };
    const pane = panes.find((x) => inside(x.rect, p));
    if (!pane) return { raw: null, refused: null, box: null, pane: null, tie: false };
    const members = stackOf(laid.tree, pane.pane)?.members ?? [pane.pane];
    let refused: TilingHeld<K> | null = null;
    for (const part of ops.parts?.(laid.tree, pane.pane, pane.rect) ?? []) {
      if (!inside(part.rect, p)) continue;
      const i = (part.slots ?? []).findIndex((s) => inside(s, p));
      if (i >= 0) {
        const index = i < members.length ? members.slice(0, i).filter((m) => !inSubject(m)).length : undefined;
        const held: TilingHeld<K> = index === undefined ? { kind: "join", at: pane.at } : { kind: "join", at: pane.at, index };
        if (live(held)) return { raw: held, refused: null, box: part.slots![i]!, pane, tie: false };
        refused ??= held;
      }
      const held: TilingHeld<K> = { kind: "join", at: pane.at };
      if (live(held)) return { raw: held, refused: null, box: part.rect, pane, tie: false };
      refused ??= held;
    }
    // A run neighbor's home band is home (under a part, the part's).
    if (pane.band && inside(pane.band, p)) return { raw: HOME, refused: null, box: pane.band, pane, tie: false };
    const region = regionOf(pane.rect, p, pane.sides);
    if (region === null) return { raw: null, refused: null, box: null, pane, tie: true };
    const held: TilingHeld<K> = region === "center" ? { kind: "swap", at: pane.at } : { kind: "beside", at: pane.at, side: region };
    return live(held) ? { raw: held, refused: null, box: regionBox(pane.rect, region, pane.sides), pane, tie: false } : { raw: null, refused: refused ?? held, box: null, pane, tie: false };
  };
  const expectedPlace = (e: Expect<K>): TilingHeld<K> | null => (e.raw && givesLift(e.raw) ? HOME : e.raw);
  return { laid, home, subjectKey, subjectDrawn, baseFolded, hasMaster, HOME, panes, stackOf, drawnAs, inSubject, atOf, railOf, changed, givesLiftTree: (t: T): boolean => flatOf(t) === liftFlat, live, givesLift, centerOf, regionOf, regionBox, expectAt, expectedPlace };
}

export type HitOracle<T, K> = ReturnType<typeof hitOracle<T, K>>;
