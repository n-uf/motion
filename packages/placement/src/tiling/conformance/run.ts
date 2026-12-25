/** One hit under check: a drag on one basis, driven as a drag intent drives it, with the copy of the rule beside it. */
import type { Point, Rect } from "../../geometry";
import type { PropertyCheck } from "../../harness";
import type { TilingDrag, TilingDragOptions, TilingHeld } from "../drag";
import { TILING_HIT_DEFAULTS, type TilingBasis, type TilingHit, type TilingHitOptions, type TilingHitRead, type TilingHold } from "../hit";
import type { TilingHitConformance, TilingHitFacingBands, TilingHitProperty } from "./hit-properties";
import { hitOracle, type HitOracle } from "./oracle";

export const sameHold = (a: TilingHold | null, b: TilingHold | null): boolean => JSON.stringify(a) === JSON.stringify(b);
export const holdName = (s: TilingHold | null): string => (s ? `${s.place} from ${s.from.x.toFixed(1)},${s.from.y.toFixed(1)}` : "nothing");

type Counted<R> = { -readonly [Key in keyof R]: number };

/** What a run counts beside its checks, added to by every hit under check. */
export interface HitTotals {
  readonly reported: Counted<TilingHitConformance["reported"]>;
  readonly facingBands: Counted<TilingHitFacingBands>;
}

export interface HitRun<T, K> extends HitTotals {
  readonly drag: TilingDrag<T, K>;
  readonly hit: TilingHit<T, K>;
  readonly basis: TilingBasis;
  readonly options: TilingDragOptions<T, K>;
  readonly measures: { readonly edge: number; readonly travel: number; readonly cap: number };
  readonly oracle: HitOracle<T, K>;
  readonly check: PropertyCheck<TilingHitProperty>;
  readonly rnd: () => number;
  readonly randomPoint: (r: Rect) => Point;
  /** Seeded points over the area and on every target, and the map there before any hold. */
  readonly samples: readonly Point[];
  readonly zonesBefore: readonly (string | null)[];
  readonly targetsAtLift: TilingHit<T, K>["targets"];
  readonly snapshot: string;
  /** A point far off the stage, where nothing is held. */
  readonly FAR: Point;
  /** The frame at a point: the target the held place is on shows, as an intent with the hit's tuning has it. */
  readonly frame: (p: Point) => TilingHitRead<K>;
  /** The frame at a point from nothing held. */
  readonly fresh: (p: Point) => TilingHitRead<K>;
  /** The place the map gives at a point. */
  readonly placeAt: (p: Point) => TilingHeld<K> | null;
}

export function hitRun<T, K>(
  drag: TilingDrag<T, K>,
  basis: TilingBasis,
  options: TilingDragOptions<T, K>,
  hitOptions: TilingHitOptions<K>,
  check: PropertyCheck<TilingHitProperty>,
  rnd: () => number,
  totals: HitTotals,
): HitRun<T, K> {
  const { area } = options;
  const hit = drag.hit(basis, hitOptions);
  const frame = (p: Point): TilingHitRead<K> => hit.read({ shown: hit.targets.find((t) => hit.placeOf(t, p) !== null) ?? null }, p);
  const FAR: Point = { x: area.x - 1e5, y: area.y - 1e5 };
  const randomPoint = (r: Rect): Point => ({ x: r.x + rnd() * r.width, y: r.y + rnd() * r.height });
  const samples: Point[] = [];
  for (let i = 0; i < 300; i++) samples.push(randomPoint(area));
  for (const t of hit.targets) for (let i = 0; i < 6; i++) samples.push(randomPoint(t.hit));
  return {
    ...totals,
    drag,
    hit,
    basis,
    options,
    measures: { edge: hitOptions.edge ?? TILING_HIT_DEFAULTS.edge, travel: hitOptions.travel ?? TILING_HIT_DEFAULTS.travel, cap: hitOptions.cap ?? TILING_HIT_DEFAULTS.cap },
    oracle: hitOracle(drag, basis, options, hitOptions),
    check,
    rnd,
    randomPoint,
    samples,
    zonesBefore: samples.map((p) => hit.placeAt(p)),
    targetsAtLift: hit.targets,
    snapshot: JSON.stringify(hit.targets),
    FAR,
    frame,
    fresh: (p) => {
      frame(FAR);
      return frame(p);
    },
    placeAt: (p) => {
      const id = hit.placeAt(p);
      return id === null ? null : hit.heldOf(id);
    },
  };
}
