/** Shared helpers of the tiling tests: seeded random split trees and the checks every layout has to pass. */
import { overlap, type Point, type Rect, type Side } from "../index";
import { layoutSplitTree, tilingDrag, type FoldingSplitOptions, type Split, type TilingBasis, type TilingDragOptions, type TilingHeld, type TilingHit, type TilingHitRead, type TilingHold, type TilingSubject } from "../src/tiling";
import { seeded, shuffle } from "./stack-fixture";

export { seeded };

/** The rects of a split tree's panes, alone. */
export const layoutPanes = <K>(tree: Split<K> | null, area: Rect, options?: FoldingSplitOptions<K>): Map<K, Rect> => layoutSplitTree(tree, area, options).panes;

/** One least size for every pane, `n` px wide and high: the drop rules' `min` where every pane is alike. */
export const uniform =
  (n: number) =>
  (): { width: number; height: number } => ({ width: n, height: n });

type Branch = Exclude<Split<number>, { readonly pane: number }>;

export interface TreeShape {
  /** Chance a split carries its own axis (else it divides the longer side). */
  readonly axis?: number;
  /** Chance a split carries a gap of its own. */
  readonly gap?: number;
  /** Chance a split carries an id (`s<n>`, unique in the tree). */
  readonly id?: number;
  /** Chance a split lays its panes out as master and stack. */
  readonly master?: number;
  /** Chance a ratio is left out. */
  readonly noRatio?: number;
}

const SIDES: readonly Side[] = ["left", "right", "top", "bottom"];

/** A random tree over panes 0..n-1 (shuffled). */
export function randomTree(rnd: () => number, n: number, shape: TreeShape = {}): Split<number> {
  const ids = shuffle(rnd, Array.from({ length: n }, (_, i) => i));
  let next = 0;
  const grow = (panes: readonly number[]): Split<number> => {
    if (panes.length === 1) return { pane: panes[0]! };
    const cut = 1 + Math.floor(rnd() * (panes.length - 1));
    const axis = rnd() < (shape.axis ?? 0.7) ? (rnd() < 0.5 ? "x" : "y") : undefined;
    const ratio = rnd() < (shape.noRatio ?? 0.2) ? undefined : 0.02 + rnd() * 0.96;
    const gap = rnd() < (shape.gap ?? 0) ? Math.floor(rnd() * 14) : undefined;
    const id = rnd() < (shape.id ?? 0) ? `s${next++}` : undefined;
    const master = rnd() < (shape.master ?? 0) ? { count: 1 + Math.floor(rnd() * 3), side: SIDES[Math.floor(rnd() * 4)]! } : undefined;
    const node: Branch = {
      a: grow(panes.slice(0, cut)),
      b: grow(panes.slice(cut)),
      ...(axis ? { axis } : {}),
      ...(ratio === undefined ? {} : { ratio }),
      ...(gap === undefined ? {} : { gap }),
      ...(id === undefined ? {} : { id }),
      ...(master ? { master } : {}),
    };
    return node;
  };
  return grow(ids);
}

/**
 * The problems of a layout: a negative size, a pane outside `whole`, two panes overlapping. Empty when it is sound. A
 * pane of no size may sit up to half a gutter past the end, so only panes with room are held inside.
 */
export function unsound(rects: readonly Rect[], whole: Rect, e = 1e-6): string[] {
  const out: string[] = [];
  rects.forEach((r, i) => {
    if (!(r.width >= 0) || !(r.height >= 0)) out.push(`size ${i}: ${JSON.stringify(r)}`);
    if (r.width === 0 || r.height === 0) return;
    if (r.x < whole.x - e || r.y < whole.y - e || r.x + r.width > whole.x + whole.width + e || r.y + r.height > whole.y + whole.height + e) out.push(`outside ${i}: ${JSON.stringify(r)}`);
  });
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) if (overlap(rects[i]!, rects[j]!) > e) out.push(`overlap ${i} ${j}`);
  return out;
}

/**
 * The spec of a ratio split's need along its axis, by search, apart from the layout's closed form: the least extent
 * E at which both needs, each raised to the net's `0.05 E − g/2` where the net is on, and the gutter fit E. The fit
 * grows with E, so a bisection finds it.
 */
export function fitExtentBySearch(needA: number, needB: number, gutter: number, net: boolean): number {
  const raise = (E: number): number => (net ? Math.max(0, 0.05 * E - gutter / 2) : 0);
  const fits = (E: number): boolean => Math.max(needA, raise(E)) + Math.max(needB, raise(E)) + gutter <= E;
  let lo = needA + needB + gutter;
  if (fits(lo)) return lo;
  let hi = lo * 2 + 1;
  while (!fits(hi)) hi *= 2;
  for (let i = 0; i < 200 && hi - lo > 1e-12 * hi; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** The same rect, to a nano px. */
export const same = (a: Rect, b: Rect): boolean => Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9 && Math.abs(a.width - b.width) < 1e-9 && Math.abs(a.height - b.height) < 1e-9;

/** One case of the hit-start check: a tree, its drag options, and the subjects to lift from it. */
export interface HitStartCase<T, K> {
  readonly tree: T;
  readonly options: TilingDragOptions<T, K>;
  readonly subjects: readonly TilingSubject<K>[];
}

/** One first read with a home, for the table of first reads: the basis, whether the point is inside home, and both reads. */
export interface HitStartRow {
  readonly basis: TilingBasis;
  readonly inside: boolean;
  /** The first read of a hit made without the option (from nothing held). */
  readonly nothing: string;
  /** The first read of a hit made with `start: "home"`. */
  readonly home: string;
}

/** What `hitStartCheck` found: each part's failures (the first few), the counts it checked, and every first read with a home. */
export interface HitStartRun {
  readonly fromHome: string[];
  readonly homeless: string[];
  readonly fromNothing: string[];
  readonly later: string[];
  readonly counts: { withHome: number; entered: number; homeless: number };
  readonly rows: HitStartRow[];
}

const heldName = (h: TilingHeld<unknown> | null): string => (h === null ? "nothing" : h.kind === "home" ? "home" : JSON.stringify(h));
/** A read in words: what it holds, and the strip it names, if any. */
const readName = (r: TilingHitRead<unknown>): string => `${heldName(r.held)}${r.folded ? ` (on the strip of ${JSON.stringify(r.folded.pane)})` : ""}`;
/** Drive the hit as an intent with its tuning does: the target the held place is on shows. */
const readAt = <T, K>(hit: TilingHit<T, K>, p: Point) => hit.read({ shown: hit.targets.find((t) => hit.placeOf(t, p) !== null) ?? null }, p);
/** The place a pure hold names, as a read names it. */
const pureName = <T, K>(hit: TilingHit<T, K>, s: TilingHold | null): string => (s === null ? "nothing" : heldName(hit.heldOf(s.place)));

/**
 * Where a hit's one hold starts (`TilingHitOptions.start`), on both bases, at press points (inside and around home, or
 * around the subject's lift rect when there is no home, and elsewhere on the stage), each read twice on fresh drags:
 * - with `start: "home"` and a home, the first read is the read from home: it holds the pure hold from home,
 *   `hold({ place: "home" }, p1)`, and equals in whole the read of a hit brought to home first (its held place, refused
 *   place, mark and strip); the second read is the hold rule from the first's hold (`later`: the start is not applied
 *   again);
 * - with `start: "home"` and no home, both reads equal a hit made without the option;
 * - without the option, the first read is the pure hold from nothing held, `hold(null, p1)`, and the second steps on.
 */
export function hitStartCheck<T, K>(cases: Iterable<HitStartCase<T, K>>, seed: number, pointsPerSubject = 10): HitStartRun {
  const rnd = seeded(seed);
  const run: HitStartRun = { fromHome: [], homeless: [], fromNothing: [], later: [], counts: { withHome: 0, entered: 0, homeless: 0 }, rows: [] };
  const fail = (part: string[], why: string): void => void (part.length < 6 && part.push(why));
  const inRect = (r: Rect, p: Point): boolean => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
  const around = (r: Rect): Point[] => [
    { x: r.x + r.width / 2, y: r.y + r.height / 2 },
    { x: r.x + rnd() * r.width, y: r.y + rnd() * r.height },
    { x: r.x + r.width / 2, y: r.y - 3 },
    { x: r.x + r.width / 2, y: r.y + r.height + 3 },
    { x: r.x - 3, y: r.y + r.height / 2 },
    { x: r.x + r.width + 3, y: r.y + r.height / 2 },
  ];
  for (const c of cases) {
    const a = c.options.area;
    const anywhere = (): Point => ({ x: a.x + rnd() * a.width, y: a.y + rnd() * a.height });
    for (const subject of c.subjects) {
      const probe = tilingDrag(c.tree, subject, c.options);
      const key = subject.kind === "pane" ? subject.pane : subject.stack.active;
      const near = probe.home ?? probe.lift.layout.get(key) ?? null;
      const presses = [...(near ? around(near) : []), ...Array.from({ length: Math.max(0, pointsPerSubject - (near ? 6 : 0)) }, anywhere)];
      for (const p1 of presses) {
        // The second point: elsewhere, a step on, or just outside home (where the hold from home keeps home).
        const pick = rnd();
        const p2 = pick < 0.4 ? anywhere() : pick < 0.7 || !near ? { x: p1.x + 4, y: p1.y + 2 } : around(near)[2 + Math.floor(rnd() * 4)]!;
        // Fresh drags per press, a hit per basis each with its own hold: started, plain, and (with a home) a plain one
        // brought to home first, whose reads are the reads from home. The probe's hits are only asked the pure hold.
        const startedDrag = tilingDrag(c.tree, subject, c.options);
        const plainDrag = tilingDrag(c.tree, subject, c.options);
        const homeDrag = probe.home ? tilingDrag(c.tree, subject, c.options) : null;
        for (const basis of ["lift", "base"] as const) {
          const pure = probe.hit(basis);
          const label = `${JSON.stringify(subject)} on ${basis} at ${p1.x.toFixed(1)},${p1.y.toFixed(1)} then ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
          const started = startedDrag.hit(basis, { start: "home" });
          const s1 = readAt(started, p1);
          const s2 = readAt(started, p2);
          // Without the option: from nothing held, then the hold rule from there.
          const plain = plainDrag.hit(basis);
          const n1 = readAt(plain, p1);
          const n2 = readAt(plain, p2);
          const pn1 = pure.hold(null, p1);
          if (heldName(n1.held) !== pureName(pure, pn1)) fail(run.fromNothing, `${label}: first read ${heldName(n1.held)}, from nothing held ${pureName(pure, pn1)}`);
          if (heldName(n2.held) !== pureName(pure, pure.hold(pn1, p2))) fail(run.fromNothing, `${label}: second read ${heldName(n2.held)}, stepped on ${pureName(pure, pure.hold(pn1, p2))}`);
          if (!homeDrag || !probe.home) {
            run.counts.homeless++;
            if (JSON.stringify([s1, s2]) !== JSON.stringify([n1, n2])) fail(run.homeless, `${label}: with no home ${readName(s1)} then ${readName(s2)}, without the option ${readName(n1)} then ${readName(n2)}`);
            continue;
          }
          run.counts.withHome++;
          // The pure hold from home, and the whole read from home: a plain hit brought to home at a point of home the
          // map gives home (not on a rail of the basis), then read at p1 and p2.
          const ph1 = pure.hold({ place: "home", from: p1 }, p1);
          if (heldName(s1.held) !== pureName(pure, ph1)) fail(run.fromHome, `${label}: first read ${heldName(s1.held)}, from home ${pureName(pure, ph1)}`);
          if (heldName(s2.held) !== pureName(pure, pure.hold(ph1, p2))) fail(run.later, `${label}: second read ${heldName(s2.held)}, stepped on from the first ${pureName(pure, pure.hold(ph1, p2))}`);
          const h = probe.home;
          const entry = [0.5, 0.31, 0.73, 0.12, 0.88]
            .map((f) => ({ x: h.x + f * h.width, y: h.y + (1 - f) * h.height }))
            .find((e) => (e.x !== p1.x || e.y !== p1.y) && pure.hold(null, e)?.place === "home");
          if (entry) {
            run.counts.entered++;
            const ref = homeDrag.hit(basis);
            readAt(ref, entry);
            const h1 = readAt(ref, p1);
            const h2 = readAt(ref, p2);
            if (JSON.stringify(s1) !== JSON.stringify(h1)) fail(run.fromHome, `${label}: first read ${readName(s1)}, from home ${readName(h1)}`);
            if (JSON.stringify(s2) !== JSON.stringify(h2)) fail(run.later, `${label}: second read ${readName(s2)}, stepped on from home ${readName(h2)}`);
          }
          run.rows.push({ basis, inside: inRect(h, p1), nothing: readName(n1), home: readName(s1) });
        }
      }
    }
  }
  return run;
}
