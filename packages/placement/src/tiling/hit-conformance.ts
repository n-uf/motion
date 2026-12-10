/**
 * The properties of a tiling drag's hit half (`TILING_HIT_PROPERTIES`), run on any `TilingTree` adapter: the library's tests on the reference
 * one, a host on its own (its `parts` included). Pure: no test runner, no DOM. The zone rule is checked against a second
 * copy of it written here (the center by its formula, the side regions as trapezoids), never the library's own call.
 * See docs/placement.md, Entry: tiling, "A tiling drag's hit half".
 */
import { contains, type Point, type Rect } from "../geometry";
import type { Side } from "../side";
import { tilingDrag, type TilingDrag, type TilingDragOptions, type TilingHeld, type TilingSubject } from "./drag";
import { TILING_HIT_DEFAULTS, type TilingBasis, type TilingHit, type TilingHitOptions, type TilingHitRead, type TilingHitTarget, type TilingHold } from "./hit";
import { layoutSplitTree, withOrder } from "./tree-layout";
import { paintedSpines } from "./painted";
import { PANE_REGION_DEFAULTS } from "./regions";
import type { Split } from "./split";
import { liftable, propertyTally, showHeld, tilingSubjects } from "./conformance";

/** No pane has a least size: every room check passes. */
const NO_LEAST = (): { width: number; height: number } => ({ width: 0, height: 0 });

/** The properties, by name (each is a key of `TilingHitConformance.counts`). */
export const TILING_HIT_PROPERTIES = [
  /** The targets after any sequence of frames are the ones built at the lift; with nothing held the place at a point is the same before and after holding every other place. */
  "fixed-map",
  /** The place at a point is the one a second copy of the rule names: home inside its rect, a part over the body, a slot over its part, else the pane's region; a refused zone falls to the one beneath; a place that gives the lift back is home. */
  "zone-rule",
  /** A still pointer changes nothing: the same point again reads the same frame. */
  "stillness",
  /**
   * A path within the edge measure of the held zone's visible part, or inside its pane (not over home) within the travel
   * measure of where it was taken, never changes the place; and a point past both (over home's rim on the base included,
   * where a zone runs on beneath home) reads the zone map, unless the map's place there names a pane drawn as a strip at
   * the lift and in the frame drawn for the place (a pane you see folded takes no drop).
   */
  "hold-measures",
  /** A straight sweep meets each place but home (which shows nothing) at most once. */
  "one-pass",
  /** A place on the map is offered exactly when `after(place).refusal` is null (a side the run-neighbor rule removed is neither); over a refused zone nothing is held and the refusal is named. */
  "existence",
  /** Every place whose release gives the lift back reads as home, and its release commits the lift tree (never for a subject folded at the lift: any drop opens it). */
  "lift-equals-home",
  /** With no hold: lift basis, the mark contains the pointer and lies inside the target pane as drawn; base basis, the landing contains the pointer for every insert and join (swaps whose landing lies beside the pointer are counted, not failed). */
  "shown-under-pointer",
  /** At every frame of a gesture a release commits `after(held)`, else the lift tree; the base basis draws `after(held)` for a held place, the lift at home, the base with nothing held. */
  "shown-equals-landed",
  /**
   * Among panes with the subject's bounds across its run, a side takes an insert exactly when that insert gives a new
   * arrangement, neither the lift's nor the swap's; a pane with other bounds across (a fixed length) keeps its sides.
   * Where a side takes none, no insert of that side is offered: the facing side's band reads home
   * (`neighbor-facing-band`), the far side's strip the swap. A second copy judges it from the lift tree and the lift
   * rects only, never the basis, and both bases are checked against it, so a pane has the same sides on both.
   */
  "new-arrangement-sides",
  /**
   * For every lift and every run neighbor of the subject whose facing side gives the lift back: every point of its
   * facing band (the facing end of its swap rectangle, as deep as the pane's edge band there and never more than a
   * quarter of the pane along the run; off parts and rails) reads home, the same place as the lift rect (a hold at home
   * stays the very same hold there), and a release there commits the lift tree; every other point of its swap rectangle
   * reads the swap (nothing where the swap is refused); and home reaches no deeper than a quarter of the pane along the
   * run, so the swap keeps the rest. The library's own tests keep floors on it: neighbors along each axis, on each side of the subject,
   * short ones and tab groups.
   */
  "neighbor-facing-band",
  /** Every zone of every pane is convex: the midpoint of two points in one zone is in it too. */
  "zones-convex",
  /**
   * Room does not move the map: the same drag with every room check passing (no least size) has the same sides on every
   * pane, every point reads the same place where both are live, and where a place is refused the point falls to the
   * target beneath (nothing, or a part's pane body), never to a neighboring zone.
   */
  "room-free-map",
  /**
   * Under a fold, a painted strip is read as painted and moves nothing, in every frame: for each hold and the frame drawn
   * for it (the lift on the lift basis; on the base basis the base with nothing held, the lift at home, `after(held)`),
   * every point of that frame's rail boxes (edges included) reads `folded` with that rail and the pane painted there
   * (`paintedSpines` at the drag's rail offsets), null in a gap; the frame stays (the lift basis holds nothing, the base
   * basis keeps the hold), a second step changes nothing, a release gives what the frame shows, nothing is refused, and
   * with nothing held there is no place (the rails that take no place are those of the frame drawn for the hold).
   */
  "spine-no-place",
  /**
   * Under a fold, on the lift basis, a pane the lift draws open and the base folds (the named case) is a target, and
   * every place on it is refused `folded`: the pointer over it holds nothing and names the refused place.
   */
  "named-case-refused",
  /**
   * For every zone withheld by the adapter (`drag.after(held).refusal?.code === "withheld"`): at uncovered sample points
   * with `{ shown: null }`, `placeAt` and `hold(null, p)` are null, `read` reports `{ held: null, refused: held, mark:
   * null }`, `drawn` is `base` on the base basis and `lift` on the lift basis, and `release` commits the lift tree.
   */
  "withheld-refused",
] as const;

export type TilingHitProperty = (typeof TILING_HIT_PROPERTIES)[number];

/** A conformance run, as `tilingConformance`'s, and the rows the ruling counts rather than fails. */
export interface TilingHitConformance {
  readonly ok: boolean;
  readonly failures: readonly string[];
  readonly counts: Readonly<Record<TilingHitProperty, { readonly checked: number; readonly failed: number }>>;
  /**
   * The rows the ruling counts rather than fails, all on the base basis, where a frame draws the landed layout. Two
   * kinds of row, three counters: a swap whose landing lies beside the pointer, and an insert or join that moves other
   * panes, of which some also land beside the pointer.
   */
  readonly reported: {
    /** A held swap whose landing does not contain the pointer: the partner moved at the lift, and the swap is hit at its base rect. */
    readonly swapsBeside: number;
    /** An insert or join whose layout moves a pane other than its target (a floor, a fixed length, a master split laid out anew). */
    readonly insertsMoveOthers: number;
    /** Of `insertsMoveOthers`, the ones whose landing does not contain the pointer. */
    readonly insertsMoveOthersBeside: number;
  };
}

/**
 * The run neighbors `neighbor-facing-band` checked a point of the facing band on, per lift and basis: the library's
 * own test floors. Along each axis of the run (`x`, `y`), before and after the subject in it, short ones (at most 64 px
 * along the run, little more than a title bar) and tab groups. @internal
 */
export interface TilingHitFacingBands {
  readonly x: number;
  readonly y: number;
  readonly before: number;
  readonly after: number;
  readonly short: number;
  readonly group: number;
}

/** A short run neighbor for `facingBands.short`: at most this many px along the run, little more than a title bar. */
const SHORT_NEIGHBOR = 64;

/** A small seeded generator (the library has no `Math.random`). */
function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const inside = (r: Rect, p: Point): boolean => contains(r, p, 0);
const within = (a: Rect, b: Rect, e = 1e-6): boolean => a.x >= b.x - e && a.y >= b.y - e && a.x + a.width <= b.x + b.width + e && a.y + a.height <= b.y + b.height + e;
const sameRect = (a: Rect | undefined, b: Rect | undefined, e = 1e-3): boolean =>
  !!a && !!b && Math.abs(a.x - b.x) <= e && Math.abs(a.y - b.y) <= e && Math.abs(a.width - b.width) <= e && Math.abs(a.height - b.height) <= e;
const show = (h: TilingHeld<unknown> | null): string => (h === null ? "nothing" : showHeld(h));
const cross = (a: Point, b: Point, p: Point): number => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
/** Strictly inside the convex quad `q` (corners in order), by the signs of its edges. */
function inQuad(q: readonly Point[], p: Point): boolean {
  const s = q.map((a, i) => cross(a, q[(i + 1) % q.length]!, p));
  return s.every((v) => v > 1e-9) || s.every((v) => v < -1e-9);
}

/**
 * Runs every property on every subject of every tree (`tilingSubjects`), on both bases, over seeded points,
 * walks and sweeps. Gives the first `limit` failures (default 20) in words.
 */
export function tilingHitConformance<T, K>(trees: Iterable<T>, options: TilingDragOptions<T, K>, hitOptions: TilingHitOptions<K> = {}, limit = 20): TilingHitConformance {
  const { ok, failures, counts, reported } = tilingHitConformanceRun(trees, options, hitOptions, limit);
  return { ok, failures, counts, reported };
}

/** `tilingHitConformance`, and the run neighbors its facing-band property checked (the library's test floors). @internal */
export function tilingHitConformanceRun<T, K>(
  trees: Iterable<T>,
  options: TilingDragOptions<T, K>,
  hitOptions: TilingHitOptions<K> = {},
  limit = 20,
): TilingHitConformance & { readonly facingBands: TilingHitFacingBands } {
  const { ops, area } = options;
  const { counts, failures, checkFor } = propertyTally(TILING_HIT_PROPERTIES, limit);
  const reported = { swapsBeside: 0, insertsMoveOthers: 0, insertsMoveOthersBeside: 0 };
  const facingBands = { x: 0, y: 0, before: 0, after: 0, short: 0, group: 0 };
  const edge = hitOptions.edge ?? TILING_HIT_DEFAULTS.edge;
  const travel = hitOptions.travel ?? TILING_HIT_DEFAULTS.travel;
  const cap = hitOptions.cap ?? TILING_HIT_DEFAULTS.cap;
  // The ruling's swap share across a run neighbor, pinned here as a literal apart from the library's default.
  const neighborSwap = hitOptions.neighborSwap ?? 0.56;
  const reg = { ...PANE_REGION_DEFAULTS, ...hitOptions.regions };
  const stackOf = (t: T, k: K) => ops.stackOf?.(t, k) ?? null;
  const drawnAs = (t: T, k: K): K => stackOf(t, k)?.active ?? k;
  const keyOf = hitOptions.key ?? String;
  /** The sides a hit's map has on the pane `at`, as a word: a side's place exists only where its region does. */
  const sidesOnMap = (h: TilingHit<T, K>, at: K): string =>
    (["top", "right", "bottom", "left"] as const).filter((s) => h.heldOf(`beside:${s}:${keyOf(at)}`) !== null).join(",");
  let n = 0;
  for (const tree of trees) {
    for (const subject of tilingSubjects(tree, options)) {
      if (!liftable(tree, subject, options)) continue;
      const drag = tilingDrag(tree, subject, options);
      const name = `tree ${n}, ${subject.kind === "pane" ? `pane ${String(subject.pane)}` : `stack ${subject.stack.id}`}`;
      for (const basis of ["lift", "base"] as const) {
        const check = checkFor(`${name}, ${basis}`);
        runOne(drag, subject, basis, check, seeded(1 + n * 7919 + (basis === "base" ? 1 : 0)));
        // room-free-map: the same drag with no minimum (every room check passes) has the same sides on every pane; a
        // point reads the same place where both are live; where the tight drag refuses a place, the point falls to the
        // target beneath (nothing, or for a part the region of its pane's body), never to a neighboring zone.
        const roomy = tilingDrag(tree, subject, { ...options, min: NO_LEAST });
        const [tight, loose] = [drag.hit(basis, hitOptions), roomy.hit(basis, hitOptions)];
        for (const t of tight.targets) {
          if (t.part || t.home) continue;
          check("room-free-map", sidesOnMap(tight, t.at) === sidesOnMap(loose, t.at), () => `${String(t.at)} has sides ${sidesOnMap(tight, t.at)}, with all the room ${sidesOnMap(loose, t.at)}`);
        }
        const rnd = seeded(7 + n * 131 + (basis === "base" ? 1 : 0));
        const samples: Point[] = [];
        for (let i = 0; i < 120; i++) samples.push({ x: area.x + rnd() * area.width, y: area.y + rnd() * area.height });
        for (const t of tight.targets) if (t.part) for (let i = 0; i < 4; i++) samples.push({ x: t.hit.x + rnd() * t.hit.width, y: t.hit.y + rnd() * t.hit.height });
        for (const p of samples) {
          const [z, wide] = [tight.placeAt(p), loose.placeAt(p)];
          if (z === wide) continue;
          const onPart = tight.targets.find((t) => t.part && inside(t.hit, p));
          const h = z === null ? null : tight.heldOf(z);
          // Where the two differ, the tight place is refused there: nothing, or (over a part) its pane's body beneath.
          const beneath = z === null || (!!onPart && !!h && h.kind !== "home" && h.kind !== "join" && h.at === onPart.at);
          const wideHeld = wide === null ? null : loose.heldOf(wide);
          const refusedHere = wideHeld === null || wideHeld.kind === "home" || drag.after(wideHeld).refusal !== null;
          check("room-free-map", beneath && refusedHere, () => `at ${p.x.toFixed(1)},${p.y.toFixed(1)}: ${z}, with all the room ${wide}`);
        }
      }
      // new-arrangement-sides, across the bases: the copy judges sides from the lift alone, so a pane has the same
      // sides on the lift map and the base map.
      const [onLift, onBase] = [drag.hit("lift", hitOptions), drag.hit("base", hitOptions)];
      const check = checkFor(name);
      for (const t of onBase.targets) {
        if (t.part || t.home || !onLift.targets.some((u) => !u.part && !u.home && u.at === t.at)) continue;
        check("new-arrangement-sides", sidesOnMap(onLift, t.at) === sidesOnMap(onBase, t.at), () => `${String(t.at)} has ${sidesOnMap(onLift, t.at)} on the lift, ${sidesOnMap(onBase, t.at)} on the base`);
      }
    }
    n++;
  }
  return { ok: failures.length === 0 && Object.values(counts).every((c) => c.failed === 0), failures, counts, reported, facingBands };

  function runOne(drag: TilingDrag<T, K>, subject: TilingSubject<K>, basis: TilingBasis, check: (p: TilingHitProperty, ok: boolean, why: () => string) => void, rnd: () => number): void {
    const hit = drag.hit(basis, hitOptions);
    const laid = basis === "lift" ? drag.lift : drag.base;
    const home = drag.home;
    const subjectKey = subject.kind === "pane" ? subject.pane : subject.stack.active;
    const inSubject = (k: K): boolean => (subject.kind === "pane" ? k === subject.pane : subject.stack.members.includes(k));
    const HOME: TilingHeld<K> = { kind: "home" };
    const targetsAtLift = hit.targets;
    const snapshot = JSON.stringify(hit.targets);

    // ---- The second copy of the zone rule.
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
    interface PaneRow {
      readonly pane: K;
      readonly at: K;
      readonly rect: Rect;
      readonly sides: Side[];
      /** The gone side whose insert gives the lift back (the side facing the subject), and its home band; else null. */
      readonly facing: Side | null;
      readonly band: Rect | null;
    }
    const panes: PaneRow[] = [];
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
    interface Expect {
      /** The live place on top at the point, before home-likeness; null over nothing or a refused zone. */
      readonly raw: TilingHeld<K> | null;
      readonly refused: TilingHeld<K> | null;
      /** The zone the raw place lies in, and its extent (for the measures); the pane it lies on. */
      readonly box: Rect | null;
      readonly pane: { pane: K; at: K; rect: Rect } | null;
      /** A shared edge of two regions: not decided by this copy. */
      readonly tie: boolean;
    }
    const expectAt = (p: Point): Expect => {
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
    const expectedPlace = (e: Expect): TilingHeld<K> | null => (e.raw && givesLift(e.raw) ? HOME : e.raw);
    const placeAt = (p: Point): TilingHeld<K> | null => {
      const id = hit.placeAt(p);
      return id === null ? null : hit.heldOf(id);
    };

    // ---- Driving the hit as an intent with the hit's tuning does: the target the held place is on shows.
    const frame = (p: Point): TilingHitRead<K> => {
      const shown: TilingHitTarget<K> | null = hit.targets.find((t) => hit.placeOf(t, p) !== null) ?? null;
      return hit.read({ shown }, p);
    };
    const FAR: Point = { x: area.x - 1e5, y: area.y - 1e5 };
    const fresh = (p: Point): TilingHitRead<K> => {
      frame(FAR);
      return frame(p);
    };
    const randomPoint = (r: Rect): Point => ({ x: r.x + rnd() * r.width, y: r.y + rnd() * r.height });
    const samples: Point[] = [];
    for (let i = 0; i < 300; i++) samples.push(randomPoint(area));
    for (const t of hit.targets) for (let i = 0; i < 6; i++) samples.push(randomPoint(t.hit));
    const zonesBefore = samples.map((p) => hit.placeAt(p));

    // ---- zone-rule, existence, lift-equals-home, shown-under-pointer: point by point, from nothing held.
    for (const p of samples) {
      const e = expectAt(p);
      if (e.tie) continue;
      const want = expectedPlace(e);
      const got = placeAt(p);
      check("zone-rule", show(got) === show(want), () => `at ${p.x.toFixed(1)},${p.y.toFixed(1)}: ${show(got)}, the rule says ${show(want)}`);
      if (got && got.kind !== "home") check("existence", drag.after(got).refusal === null, () => `${show(got)} is offered but refused (${drag.after(got).refusal?.code})`);
      const r = fresh(p);
      if (e.raw === null && e.refused) check("existence", r.held === null && show(r.refused) === show(e.refused), () => `over refused ${show(e.refused)}: held ${show(r.held)}, refused ${show(r.refused)}`);
      if (e.raw && e.raw.kind !== "home" && givesLift(e.raw)) {
        check("lift-equals-home", r.held?.kind === "home" && hit.release(r).tree === drag.lift.tree, () => `${show(e.raw)} gives the lift back but reads ${show(r.held)}`);
      }
      if (basis === "lift" && r.mark && e.pane) {
        const m = r.mark;
        check("shown-under-pointer", inside(m.rect, p) && within(m.rect, e.pane.rect) && (m.kind !== "swap" || sameRect(m.wash ?? undefined, home ?? undefined) || (m.wash === null && home === null)), () => `${show(r.held)}: mark ${JSON.stringify(m.rect)} at ${p.x.toFixed(1)},${p.y.toFixed(1)}, pane ${JSON.stringify(e.pane!.rect)}`);
      }
      if (basis === "base" && r.held && r.held.kind !== "home") {
        const a = drag.after(r.held);
        if (r.held.kind === "swap") {
          if (!a.landing || !inside(a.landing, p)) reported.swapsBeside++;
        } else {
          const at = drawnAs(a.tree, r.held.at);
          const own = drawnAs(a.tree, subjectKey);
          const others = [...a.layout].some(([k, rect]) => k !== at && k !== own && drag.base.layout.has(k) && !sameRect(rect, drag.base.layout.get(k)));
          const under = !!a.landing && inside(a.landing, p);
          // A fixed length keeps the subject's size wherever it lands, and a master split lays its stack out anew: the
          // landing need not reach the pointer (counted).
          // Under a fold the layout may fold again around the landing, and a new split's fold floors move the landing's
          // edge without opening or folding anything (counted, not failed).
          if (others || options.fixed || options.fixedAcross || hasMaster || options.fold) {
            reported.insertsMoveOthers++;
            if (!under) reported.insertsMoveOthersBeside++;
          } else check("shown-under-pointer", under, () => `${show(r.held)}: landing ${JSON.stringify(a.landing)} does not contain ${p.x.toFixed(1)},${p.y.toFixed(1)}`);
        }
      }
    }

    // ---- new-arrangement-sides: at a point 1 px in from the middle of each of a pane's edges (off parts and home), a
    // side insert shows exactly when its insert gives a new arrangement (the copy's `sidesOf`); where it does not, no
    // insert of that side is offered there.
    for (const pn of panes) {
      const r = pn.rect;
      if (r.width < 4 || r.height < 4) continue;
      const partRects = (ops.parts?.(laid.tree, pn.pane, r) ?? []).map((q) => q.rect);
      const free = (p: Point): boolean => !(home && inside(home, p)) && !partRects.some((q) => inside(q, p));
      const probes: [Side, Point][] = [
        ["top", { x: r.x + r.width / 2, y: r.y + 1 }],
        ["bottom", { x: r.x + r.width / 2, y: r.y + r.height - 1 }],
        ["left", { x: r.x + 1, y: r.y + r.height / 2 }],
        ["right", { x: r.x + r.width - 1, y: r.y + r.height / 2 }],
      ];
      for (const [side, p] of probes) {
        if (!free(p)) continue;
        const got = placeAt(p);
        const want: TilingHeld<K> = { kind: "beside", at: pn.at, side };
        const isSide = got?.kind === "beside" && got.side === side;
        if (pn.sides.includes(side)) {
          // A pane narrower than the center's floor has no band there: the point is in its middle.
          // A side kept by the bounds clause whose insert gives the lift's arrangement reads as home.
          if (live(want) && regionOf(r, p, pn.sides) === side) check("new-arrangement-sides", isSide || (givesLift(want) && got?.kind === "home"), () => `${String(pn.at)} reads ${show(got)} at its ${side} edge, a new arrangement`);
        } else {
          const t = changed(want);
          check("new-arrangement-sides", !isSide, () => `${String(pn.at)} offers its ${side} insert, which gives the ${t !== null && flatOf(t) === liftFlat ? "lift's" : "swap's"} arrangement`);
        }
      }
    }
    // ---- neighbor-facing-band: on a run neighbor whose facing side gives the lift back, the band at that end of its swap
    // rectangle is home (one place with the lift rect: a hold at home stays that very hold, and a release changes
    // nothing), the rest of the rectangle is the swap, and home reaches no deeper than a quarter along the run.
    for (const pn of panes) {
      if (!pn.facing || !home) continue;
      const r = pn.rect;
      const alongY = pn.facing === "top" || pn.facing === "bottom";
      const along = alongY ? r.height : r.width;
      const partRects = (ops.parts?.(laid.tree, pn.pane, r) ?? []).map((q) => q.rect);
      const free = (p: Point): boolean => !partRects.some((q) => inside(q, p)) && railOf(p) === null;
      const name = `${String(pn.at)}'s ${pn.facing} band`;
      // Distance from the facing edge along the run, and the point at that depth and a share across the swap.
      const c = centerOf(r, pn.sides);
      const pointAt = (depth: number, across: number): Point => {
        const x = c.l + (c.r - c.l) * across;
        const y = c.t + (c.b - c.t) * across;
        if (pn.facing === "top") return { x, y: r.y + depth };
        if (pn.facing === "bottom") return { x, y: r.y + r.height - depth };
        if (pn.facing === "left") return { x: r.x + depth, y };
        return { x: r.x + r.width - depth, y };
      };
      const fromHome: TilingHold = { place: "home", from: { x: home.x + home.width / 2, y: home.y + home.height / 2 } };
      let banded = 0;
      const depth = pn.band ? (alongY ? pn.band.height : pn.band.width) : 0;
      for (const f of [0.1, 0.5, 0.9]) {
        for (const a of [0.1, 0.5, 0.9]) {
          const p = pointAt(depth * f, a);
          if (!pn.band || !free(p)) continue;
          banded++;
          const kept = hit.hold(fromHome, p);
          const r0 = fresh(p);
          check(
            "neighbor-facing-band",
            hit.placeAt(p) === "home" && JSON.stringify(kept) === JSON.stringify(fromHome) && r0.held?.kind === "home" && hit.release(r0).tree === drag.lift.tree,
            () => `${name} at ${p.x.toFixed(1)},${p.y.toFixed(1)}: reads ${hit.placeAt(p)}, a hold at home goes to ${JSON.stringify(kept)}, a release commits ${show(hit.release(r0).held)}`,
          );
        }
      }
      // The rest of the swap rectangle: just past the band, at its middle and at its far end.
      const swap: TilingHeld<K> = { kind: "swap", at: pn.at };
      const want = show(live(swap) ? (givesLift(swap) ? HOME : swap) : null);
      const farEnd = alongY ? c.b - c.t : c.r - c.l;
      for (const d of [depth + 1, along / 2, farEnd - 1]) {
        for (const a of [0.1, 0.5, 0.9]) {
          const p = pointAt(d, a);
          if (!free(p) || inside(home, p) || (pn.band && inside(pn.band, p))) continue;
          check("neighbor-facing-band", show(placeAt(p)) === want, () => `${String(pn.at)}'s swap rectangle at ${p.x.toFixed(1)},${p.y.toFixed(1)} (${d.toFixed(1)} px from its ${pn.facing} edge) reads ${show(placeAt(p))}, not ${want}`);
        }
      }
      // Home reaches no deeper than a quarter along the run: probed every half pixel down the swap's middle line.
      let deepest = 0;
      for (let d = 0.25; d < along; d += 0.5) {
        const p = pointAt(d, 0.5);
        if (free(p) && !inside(home, p) && hit.placeAt(p) === "home") deepest = d;
      }
      check("neighbor-facing-band", deepest <= along * 0.25 + 0.5, () => `${name}: home reaches ${deepest.toFixed(1)} px into ${String(pn.at)}, more than a quarter of its ${along.toFixed(1)} px along the run`);
      if (banded > 0) {
        facingBands[alongY ? "y" : "x"]++;
        facingBands[pn.facing === "bottom" || pn.facing === "right" ? "before" : "after"]++;
        if (along <= SHORT_NEIGHBOR) facingBands.short++;
        if (stackOf(laid.tree, pn.pane)) facingBands.group++;
      }
    }
    // ---- zones-convex: two points in one zone of a pane (off parts and home) have their midpoint in it too.
    for (const pn of panes) {
      const partRects = (ops.parts?.(laid.tree, pn.pane, pn.rect) ?? []).map((q) => q.rect);
      const free = (p: Point): boolean => !(home && inside(home, p)) && !partRects.some((q) => inside(q, p));
      for (let k = 0; k < 24; k++) {
        const a = randomPoint(pn.rect);
        const b = randomPoint(pn.rect);
        const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (!free(a) || !free(b) || !free(m)) continue;
        const za = hit.placeAt(a);
        if (za === null || za === "home" || za !== hit.placeAt(b)) continue;
        check("zones-convex", hit.placeAt(m) === za, () => `${za} at ${a.x.toFixed(1)},${a.y.toFixed(1)} and ${b.x.toFixed(1)},${b.y.toFixed(1)}, ${hit.placeAt(m)} between`);
      }
    }

    // ---- Gestures: random walks and straight sweeps, through the intent-like driver.
    const checkFrame = (p: Point, r: TilingHitRead<K>): void => {
      const ok = r.held === null || r.held.kind === "home" || drag.after(r.held).refusal === null;
      const rel = hit.release(r);
      const drawn = hit.drawn(r);
      const wantDrawn = basis === "lift" ? drag.lift : r.held === null ? drag.base : r.held.kind === "home" ? drag.lift : drag.after(r.held);
      check(
        "shown-equals-landed",
        ok && rel === drag.after(r.held ?? HOME) && drawn === wantDrawn && (r.held !== null || rel.tree === drag.lift.tree),
        () => `at ${p.x.toFixed(1)},${p.y.toFixed(1)}: held ${show(r.held)}${ok ? "" : " (refused)"}, release ${show(rel.held)}`,
      );
    };
    const sameHold = (a: TilingHold | null, b: TilingHold | null): boolean => JSON.stringify(a) === JSON.stringify(b);
    const holdName = (s: TilingHold | null): string => (s ? `${s.place} from ${s.from.x.toFixed(1)},${s.from.y.toFixed(1)}` : "nothing");
    for (let w = 0; w < 4; w++) {
      frame(FAR);
      let p = randomPoint(area);
      // The pure hold along the same walk (the stateful one memoizes the last point, so it cannot show stillness).
      let state: TilingHold | null = null;
      for (let i = 0; i < 40; i++) {
        p = { x: Math.min(area.x + area.width, Math.max(area.x, p.x + (rnd() - 0.5) * 60)), y: Math.min(area.y + area.height, Math.max(area.y, p.y + (rnd() - 0.5) * 60)) };
        checkFrame(p, frame(p));
        state = hit.hold(state, p);
        // Stillness: the same point again changes nothing, from the walk's state and from nothing held.
        const still = hit.hold(state, p);
        check("stillness", sameHold(still, state), () => `a still pointer at ${p.x.toFixed(1)},${p.y.toFixed(1)} changed ${holdName(state)} to ${holdName(still)}`);
        const fresh0 = hit.hold(null, p);
        const twice = hit.hold(fresh0, p);
        check("stillness", sameHold(twice, fresh0), () => `at ${p.x.toFixed(1)},${p.y.toFixed(1)} hold(hold(null, p), p) is ${holdName(twice)}, hold(null, p) ${holdName(fresh0)}`);
        // Away (far outside the stage, where nothing is held) and back: as if nothing had been held.
        const back = hit.hold(hit.hold(state, FAR), p);
        check("stillness", sameHold(back, fresh0), () => `away and back to ${p.x.toFixed(1)},${p.y.toFixed(1)} reads ${holdName(back)}, nothing held gives ${holdName(fresh0)}`);
      }
    }
    // One pass: a straight sweep meets each place at most once (the pure hold, so the stateful one is left alone). Home
    // shows nothing and may come back: its rect, then a title bar's join, then the pane's band that gives the lift back
    // is the ruling's own sequence for a drag onto the pane below.
    for (let s = 0; s < 6; s++) {
      const a = randomPoint(area);
      const b = randomPoint(area);
      const steps = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 1.5));
      let state: TilingHold | null = null;
      const met: string[] = [];
      for (let i = 0; i <= steps; i++) {
        const p = { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps };
        state = hit.hold(state, p);
        if (state && met[met.length - 1] !== state.place) met.push(state.place);
      }
      const twice = met.filter((m, i) => m !== "home" && met.indexOf(m) !== i);
      check("one-pass", twice.length === 0, () => `a sweep from ${a.x.toFixed(0)},${a.y.toFixed(0)} to ${b.x.toFixed(0)},${b.y.toFixed(0)} met ${met.join(" > ")}`);
    }
    // Wobble: within the edge measure of the held zone, or inside its pane within the travel measure, the place stays.
    for (let k = 0; k < 12; k++) {
      const a = samples[Math.floor(rnd() * samples.length)]!;
      const e = expectAt(a);
      if (e.tie || !e.raw || e.raw.kind === "home" || givesLift(e.raw) || !e.box || !e.pane) continue;
      const start = hit.hold(null, a);
      if (!start) continue;
      const box = e.box;
      const ex = Math.min(edge, cap * box.width);
      const ey = Math.min(edge, cap * box.height);
      const zoneOf = (p: Point): string => show(expectedPlace(expectAt(p)));
      const want = show(e.raw);
      const path: Point[] = [];
      for (let i = 0; i < 20 && path.length < 10; i++) {
        // A point of the same zone near the start, moved within the edge measure.
        const z = { x: a.x + (rnd() - 0.5) * box.width * 0.5, y: a.y + (rnd() - 0.5) * box.height * 0.5 };
        if (zoneOf(z) !== want || !inside(e.box, z)) continue;
        const ang = rnd() * Math.PI * 2;
        const len = Math.sqrt(rnd()) * 0.9;
        const p = { x: z.x + Math.cos(ang) * ex * len, y: z.y + Math.sin(ang) * ey * len };
        // A rail holds nothing (spine-no-place): not a point of a place's measure.
        if (railOf(p) === null) path.push(p);
      }
      // And points inside the pane (not over home) within the travel measure of the start.
      const tb = hit.heldOf(start.place)?.kind === "join" ? null : box;
      if (tb) {
        const rx = Math.min(travel, cap * tb.width);
        const ry = Math.min(travel, cap * tb.height);
        for (let i = 0; i < 10; i++) {
          const ang = rnd() * Math.PI * 2;
          const len = Math.sqrt(rnd()) * 0.9;
          const p = { x: a.x + Math.cos(ang) * rx * len, y: a.y + Math.sin(ang) * ry * len };
          if (inside(e.pane.rect, p) && !(home && inside(home, p)) && railOf(p) === null) path.push(p);
        }
      }
      let state: TilingHold | null = start;
      for (const p of path) {
        state = hit.hold(state, p);
        check("hold-measures", state?.place === start.place, () => `${want} taken at ${a.x.toFixed(1)},${a.y.toFixed(1)} went to ${state ? show(hit.heldOf(state.place)) : "nothing"} at ${p.x.toFixed(1)},${p.y.toFixed(1)}`);
        if (state?.place !== start.place) break;
      }
    }
    // The upper bound: a place taken at one point and kept at another is within the edge measure of where its zone shows
    // on the map (probed every half pixel), or within the travel measure (at most `travel` px per axis) of where it was
    // taken. Past both the point reads the map. Probed at random pairs and, with a home, in home's rim, where a zone may
    // run on beneath home: home wins there, so a place is measured from its visible part alone.
    const shows = (p: Point, place: string): boolean => {
      for (let dx = -edge; dx <= edge; dx += 0.5) for (let dy = -edge; dy <= edge; dy += 0.5) if (hit.placeAt({ x: p.x + dx, y: p.y + dy }) === place) return true;
      return false;
    };
    const rim: Point[] = [];
    if (home && home.width > 2 * edge && home.height > 2 * edge) {
      const d = Math.min(edge / 2, 2);
      for (const f of [0.15, 0.5, 0.85]) {
        rim.push({ x: home.x + home.width * f, y: home.y + d }, { x: home.x + home.width * f, y: home.y + home.height - d });
        rim.push({ x: home.x + d, y: home.y + home.height * f }, { x: home.x + home.width - d, y: home.y + home.height * f });
      }
    }
    let probed = 0;
    const pairs: [Point, Point][] = [];
    for (const p of rim) for (let i = 0; i < 4; i++) pairs.push([randomPoint(area), p]);
    for (let i = 0; i < 40; i++) pairs.push([randomPoint(area), randomPoint(area)]);
    for (const [q, p] of pairs) {
      const taken = hit.hold(null, q);
      if (!taken || taken.place === "home") continue;
      const kept = hit.hold(taken, p);
      if (kept?.place !== taken.place || hit.placeAt(p) === taken.place) continue;
      // Over a strip of the frame drawn for the place, the place stays by the strip rule (spine-no-place), not a measure.
      const shownFrame = basis === "lift" ? drag.lift : drag.after(hit.heldOf(taken.place)!);
      if (shownFrame.folds.some((f, i) => f.railOf === i && inside(f.rail, p))) continue;
      // A pane you see folded takes no drop: where the map's place names a pane drawn as a strip at the lift and in that
      // frame, the place stays by that rule, not a measure.
      const mapHeld = hit.placeAt(p) === null ? null : hit.heldOf(hit.placeAt(p)!);
      const takenHeld = hit.heldOf(taken.place);
      if (basis === "base" && mapHeld && mapHeld.kind !== "home" && drag.lift.spines.has(mapHeld.at) && shownFrame.spines.has(mapHeld.at) && !(takenHeld && takenHeld.kind !== "home" && takenHeld.at === mapHeld.at)) continue;
      // Over home the travel measure never keeps a place.
      if (!(home && inside(home, p)) && Math.abs(p.x - taken.from.x) < travel && Math.abs(p.y - taken.from.y) < travel) continue;
      if (probed++ >= 24) break;
      check("hold-measures", shows(p, taken.place), () => `${taken.place} taken at ${q.x.toFixed(1)},${q.y.toFixed(1)} is kept at ${p.x.toFixed(1)},${p.y.toFixed(1)}, past both measures (the map reads ${hit.placeAt(p)})`);
    }

    // ---- spine-no-place: a painted strip is read as painted and moves nothing, in every frame. For each hold S (nothing,
    // home, and places held at sample points) and the frame F drawn for it (`frameFor`), every point of F's rail boxes,
    // corners and edges included: the read names F's rail and the pane `paintedSpines(F, railOffset)` paints there (null
    // in a gap); the hold after it draws F again (the lift basis holds nothing, its frame is the lift whatever is held;
    // the base basis keeps S), and a second step at the point changes nothing; a release gives what F shows (the lift
    // tree from nothing or home, `after(S)` from a place); nothing is refused there; with nothing held there is no place.
    const frameFor = (s: TilingHold | null) =>
      basis === "lift" ? drag.lift : s === null ? drag.base : s.place === "home" ? drag.lift : drag.after(hit.heldOf(s.place)!);
    const holdStates: (TilingHold | null)[] = [null];
    if (home) holdStates.push({ place: "home", from: { x: home.x + home.width / 2, y: home.y + home.height / 2 } });
    const heldPlaces = new Set<string>();
    for (const q of samples) {
      if (heldPlaces.size >= 6) break;
      const s = hit.hold(null, q);
      if (s && s.place !== "home" && !heldPlaces.has(s.place)) {
        heldPlaces.add(s.place);
        holdStates.push(s);
      }
    }
    for (const s of holdStates) {
      const F = frameFor(s);
      const railsOfF = F.folds.map((f, i) => ({ f, i })).filter(({ f, i }) => f.railOf === i);
      if (railsOfF.length === 0) continue;
      const painted = paintedSpines(F, options.railOffset);
      // The stateful hit, brought to S: nothing held, then S's own point.
      const enter = (): boolean => {
        frame(FAR);
        if (s === null) return true;
        const r = frame(s.from);
        return s.place === "home" ? r.held?.kind === "home" : r.held !== null && show(r.held) === show(hit.heldOf(s.place));
      };
      const keeps = basis === "lift" ? null : s;
      const wantHeld = keeps === null ? null : keeps.place === "home" ? HOME : hit.heldOf(keeps.place);
      for (const { f, i } of railsOfF) {
        const r = f.rail;
        const points: Point[] = [
          { x: r.x, y: r.y },
          { x: r.x + r.width, y: r.y + r.height },
          { x: r.x + r.width / 2, y: r.y },
          { x: r.x, y: r.y + r.height / 2 },
        ];
        for (let k = 0; k < 16; k++) points.push(randomPoint(r));
        for (const p of points) {
          const want = [...painted].find(([pane, q]) => F.folds.some((g) => g.railOf === i && g.panes.includes(pane)) && inside(q, p))?.[0] ?? null;
          const step = hit.hold(s, p);
          const again = hit.hold(step, p);
          const where = `rail ${i} of the frame for ${s ? s.place : "nothing"} at ${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          check(
            "spine-no-place",
            sameHold(step, keeps) && sameHold(again, keeps) && (s !== null || hit.placeAt(p) === null),
            () => `${where}: the hold went to ${holdName(step)}, then ${holdName(again)}; it stays ${holdName(keeps)} (place with nothing held: ${hit.placeAt(p)})`,
          );
          if (!enter()) continue;
          const read = frame(p);
          const second = frame(p);
          check(
            "spine-no-place",
            show(read.held) === show(wantHeld) && read.refused === null && hit.drawn(read) === F && JSON.stringify(second) === JSON.stringify(read),
            () => `${where}: held ${show(read.held)} (stays ${show(wantHeld)}), refused ${show(read.refused)}, the frame ${hit.drawn(read) === F ? "stays" : "moved"}`,
          );
          const rel = hit.release(read);
          check(
            "spine-no-place",
            wantHeld === null || wantHeld.kind === "home" ? rel.tree === drag.lift.tree : rel === drag.after(wantHeld),
            () => `${where}: a release commits ${show(rel.held)}, the frame shows ${show(wantHeld)}`,
          );
          const at = s === null ? hit.foldedAt(p) : read.folded;
          check(
            "spine-no-place",
            read.folded?.rail === i && read.folded.pane === want && at?.rail === i && at.pane === want,
            () => `${where}: reads ${JSON.stringify(read.folded)}, foldedAt ${JSON.stringify(at)}, painted ${String(want)}`,
          );
        }
      }
    }
    // ---- named-case-refused: on the lift, a pane the lift draws open and the base folds is a target, every place on
    // it refused `folded`; over it nothing is held and the refused place is named.
    if (basis === "lift") {
      for (const [pane, r] of drag.lift.layout) {
        // The pane, or what the base draws in its slot (a torn stack's remnant): folded there, it is the named case.
        const at = atOf(pane);
        if (at === null || !baseFolded.has(at)) continue;
        const target = hit.targets.find((t) => !t.part && !t.home && t.pane === pane);
        // A swap with the stack a tab is torn from is the subject's own place (`self`), folded or not.
        const torn = !!stackOf(drag.lift.tree, at) && stackOf(drag.lift.tree, at)?.id === stackOf(drag.lift.tree, subjectKey)?.id;
        const places: TilingHeld<K>[] = [...(torn ? [] : [{ kind: "swap", at } as const]), ...(["top", "right", "bottom", "left"] as const).map((side): TilingHeld<K> => ({ kind: "beside", at, side }))];
        const codes = places.map((h) => drag.after(h).refusal?.code);
        const c = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        const read = fresh(c);
        check(
          "named-case-refused",
          target?.at === at && codes.every((code) => code === "folded") && hit.placeAt(c) === null && read.held === null && read.refused !== null,
          () => `${String(pane)}, open at the lift and folded in the base as ${String(at)}: target ${target ? String(target.at) : "none"}, refusals ${codes.join(",")}, place ${hit.placeAt(c)}, refused ${show(read.refused)}`,
        );
      }
    }

    // ---- withheld-refused: for every zone whose `drag.after(held).refusal?.code === "withheld"`, at uncovered sample
    // points with `{ shown: null }`: `placeAt` and `hold(null, p)` are null, `read` reports `{ held: null, refused:
    // held, mark: null }`, `drawn` is `base` on `"base"` / `lift` on `"lift"`, `release` commits the lift tree, and a
    // hold on home does not stick over withheld zones far from home.
    const nearRect = (r: Rect, p: Point, pad: number): boolean => p.x >= r.x - pad && p.x <= r.x + r.width + pad && p.y >= r.y - pad && p.y <= r.y + r.height + pad;
    const homeSources: Rect[] = [];
    if (home) homeSources.push(home);
    for (const pn of panes) {
      if (pn.band) homeSources.push(pn.band);
      const members = stackOf(laid.tree, pn.pane)?.members ?? [pn.pane];
      const hasLiveLiftPlace =
        (live({ kind: "swap", at: pn.at }) && givesLift({ kind: "swap", at: pn.at })) ||
        pn.sides.some((side) => live({ kind: "beside", at: pn.at, side }) && givesLift({ kind: "beside", at: pn.at, side })) ||
        (ops.parts?.(laid.tree, pn.pane, pn.rect) ?? []).some((part) => {
          if (live({ kind: "join", at: pn.at }) && givesLift({ kind: "join", at: pn.at })) return true;
          return (part.slots ?? []).some((_, i) => {
            const index = i < members.length ? members.slice(0, i).filter((m) => !inSubject(m)).length : undefined;
            const h: TilingHeld<K> = index === undefined ? { kind: "join", at: pn.at } : { kind: "join", at: pn.at, index };
            return live(h) && givesLift(h);
          });
        });
      if (hasLiveLiftPlace) homeSources.push(pn.rect);
    }
    const nearHomeSource = (p: Point): boolean =>
      drag.lift.folds.some((f, i) => f.railOf === i && inside(f.rail, p)) || homeSources.some((r) => nearRect(r, p, edge + 1));
    const withheldProbes: Point[] = [...samples];
    for (const pn of panes) {
      const r = pn.rect;
      if (drag.after({ kind: "swap", at: pn.at }).refusal?.code === "withheld") {
        const box = regionBox(r, "center", pn.sides);
        withheldProbes.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
        if (pn.band && pn.facing) {
          const b = pn.band;
          if (pn.facing === "top") withheldProbes.push({ x: box.x + box.width / 2, y: (b.y + b.height + box.y + box.height) / 2 });
          else if (pn.facing === "bottom") withheldProbes.push({ x: box.x + box.width / 2, y: (box.y + b.y) / 2 });
          else if (pn.facing === "left") withheldProbes.push({ x: (b.x + b.width + box.x + box.width) / 2, y: box.y + box.height / 2 });
          else withheldProbes.push({ x: (box.x + b.x) / 2, y: box.y + box.height / 2 });
        }
      }
      for (const side of pn.sides) {
        if (drag.after({ kind: "beside", at: pn.at, side }).refusal?.code !== "withheld") continue;
        const box = regionBox(r, side, pn.sides);
        withheldProbes.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
        if (r.width >= 4 && r.height >= 4) {
          withheldProbes.push(
            side === "top"
              ? { x: r.x + r.width / 2, y: r.y + 1 }
              : side === "bottom"
                ? { x: r.x + r.width / 2, y: r.y + r.height - 1 }
                : side === "left"
                  ? { x: r.x + 1, y: r.y + r.height / 2 }
                  : { x: r.x + r.width - 1, y: r.y + r.height / 2 },
          );
        }
      }
      for (const part of ops.parts?.(laid.tree, pn.pane, r) ?? []) {
        withheldProbes.push({ x: part.rect.x + part.rect.width / 2, y: part.rect.y + part.rect.height / 2 });
        for (const s of part.slots ?? []) withheldProbes.push({ x: s.x + s.width / 2, y: s.y + s.height / 2 });
      }
    }
    const wantDrawn = basis === "base" ? drag.base : drag.lift;
    for (const p of withheldProbes) {
      const e = expectAt(p);
      if (e.tie || e.raw !== null || !e.refused || drag.after(e.refused).refusal?.code !== "withheld") continue;
      frame(FAR);
      const read = hit.read({ shown: null }, p);
      const place = hit.placeAt(p);
      const held0 = hit.hold(null, p);
      const drawn = hit.drawn(read);
      const released = hit.release(read);
      check(
        "withheld-refused",
        place === null &&
          held0 === null &&
          read.held === null &&
          show(read.refused) === show(e.refused) &&
          read.mark === null &&
          drawn === wantDrawn &&
          released.tree === drag.lift.tree,
        () =>
          `over withheld ${show(e.refused)} at ${p.x.toFixed(1)},${p.y.toFixed(1)}: placeAt=${String(place)}, hold=${holdName(held0)}, held=${show(read.held)}, refused=${show(read.refused)}, mark=${read.mark ? read.mark.kind : "null"}, drawn=${drawn === wantDrawn ? "ok" : "wrong"}, release=${released.tree === drag.lift.tree ? "lift" : "other"}`,
      );
      if (home !== null && !nearHomeSource(p)) {
        const fromHome: TilingHold = { place: "home", from: { x: home.x + home.width / 2, y: home.y + home.height / 2 } };
        const heldFromHome = hit.hold(fromHome, p);
        check("withheld-refused", heldFromHome === null, () => `over withheld ${show(e.refused)} at ${p.x.toFixed(1)},${p.y.toFixed(1)} (far from home): hold(home, p) kept ${holdName(heldFromHome)}`);
      }
    }

    // ---- fixed-map: the targets are the lift's, and the zone map never moved.
    check("fixed-map", hit.targets === targetsAtLift && Object.isFrozen(hit.targets) && JSON.stringify(hit.targets) === snapshot, () => "the targets changed during the drag");
    const zonesAfter = samples.map((p) => hit.placeAt(p));
    const moved = zonesAfter.findIndex((z, i) => z !== zonesBefore[i]);
    check("fixed-map", moved < 0, () => `the zone at ${samples[moved]!.x.toFixed(1)},${samples[moved]!.y.toFixed(1)} changed from ${zonesBefore[moved]} to ${zonesAfter[moved]}`);
    // Holding every other place, then nothing, then a point: the place there is what nothing held gives.
    const places = new Map<string, Point>();
    samples.forEach((p, i) => {
      const z = zonesBefore[i] as (typeof zonesBefore)[number];
      if (z !== null && !places.has(z)) places.set(z, p);
    });
    const probes = samples.slice(0, 12);
    for (const [, at] of [...places].slice(0, 10)) {
      for (const q of probes) {
        frame(at);
        const r = fresh(q);
        const z = hit.placeAt(q);
        check("fixed-map", show(r.held) === show(z === null ? null : hit.heldOf(z)), () => `after holding the place at ${at.x.toFixed(1)},${at.y.toFixed(1)}, the point ${q.x.toFixed(1)},${q.y.toFixed(1)} reads ${show(r.held)}, nothing held gives ${z}`);
      }
    }
  }
}
