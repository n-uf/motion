/**
 * Spare room shared among panes, by water-filling in closed form: what a side takes of the spare is a function of one
 * level, rising from 0 in straight pieces, so two sides meet where their takings add up to the spare. Internal:
 * `naturalRatios` shares a split's spare with it. See docs/placement.md, *Start ratios from natural sizes*.
 */

/**
 * What is taken as the level rises from 0: straight pieces between `points` (`[level, taken]`, the levels rising, the
 * first `[0, 0]`), then `slope` past the last one. Never falls.
 */
interface Rise {
  readonly points: readonly (readonly [number, number])[];
  readonly slope: number;
}

const FLAT: Rise = { points: [[0, 0]], slope: 0 };

/** The most a rise takes. */
const topOf = (r: Rise): number => (r.slope > 0 ? Infinity : r.points[r.points.length - 1]![1]);

/** What `r` takes at `level`. */
function takenAt(r: Rise, level: number): number {
  const { points, slope } = r;
  let i = points.length - 1;
  while (i > 0 && points[i]![0] > level) i--;
  const [at, taken] = points[i]!;
  const next = points[i + 1];
  if (next === undefined) return taken + slope * (level - at);
  return taken + ((next[1] - taken) * (level - at)) / (next[0] - at);
}

/** The levels at which `a` or `b` bends, rising, each once. */
const bendsOf = (a: Rise, b: Rise): number[] => [...new Set([...a.points, ...b.points].map(([level]) => level))].sort((x, y) => x - y);

/** Both taken at one level: two sides along the split. */
function sumOf(a: Rise, b: Rise): Rise {
  if (a === FLAT) return b;
  if (b === FLAT) return a;
  return { points: bendsOf(a, b).map((level) => [level, takenAt(a, level) + takenAt(b, level)] as const), slope: a.slope + b.slope };
}

/** The larger of both at each level: two sides across the split. */
function largerOf(a: Rise, b: Rise): Rise {
  if (a === FLAT) return b;
  if (b === FLAT) return a;
  const points: (readonly [number, number])[] = [];
  /** Where the two cross between `from` and `to`, the point there. */
  const cross = (from: number, to: number): void => {
    const gapFrom = takenAt(a, from) - takenAt(b, from);
    const gapTo = to === Infinity ? a.slope - b.slope : takenAt(a, to) - takenAt(b, to);
    if (!(gapFrom * gapTo < 0)) return;
    const level = to === Infinity ? from - gapFrom / gapTo : from + ((to - from) * gapFrom) / (gapFrom - gapTo);
    if (level > from && level < to) points.push([level, Math.max(takenAt(a, level), takenAt(b, level))]);
  };
  const bends = bendsOf(a, b);
  bends.forEach((level, i) => {
    points.push([level, Math.max(takenAt(a, level), takenAt(b, level))]);
    cross(level, bends[i + 1] ?? Infinity);
  });
  return { points, slope: Math.max(a.slope, b.slope) };
}

/** `r`, but never more than `most`. */
function upTo(r: Rise, most: number): Rise {
  if (topOf(r) <= most) return r;
  if (!(most > 0)) return FLAT;
  const points = r.points.filter(([, taken]) => taken < most);
  const [at, taken] = points[points.length - 1]!;
  const next = r.points[points.length];
  const slope = next === undefined ? r.slope : (next[1] - taken) / (next[0] - at);
  return { points: [...points, [at + (most - taken) / slope, most]], slope: 0 };
}

/** What remains of `r` after `skip` has already been taken from the bottom, re-zeroed at `(0, 0)`. */
function after(r: Rise, skip: number): Rise {
  if (!(skip > 0)) return r;
  if (topOf(r) <= skip) return FLAT;
  const { points, slope } = r;
  let i = points.length - 1;
  while (i > 0 && points[i]![1] > skip) i--;
  const [at, taken] = points[i]!;
  const next = points[i + 1];
  const steep = next === undefined ? slope : (next[1] - taken) / (next[0] - at);
  const u0 = steep > 0 ? at + (skip - taken) / steep : at;
  const rest = points.slice(i + 1).filter(([u]) => u > u0).map(([u, t]) => [u - u0, t - skip] as const);
  return { points: [[0, 0], ...rest], slope };
}

/** What `a` takes at the level where `a` and `b` take `amount` together (`amount` at most what both can take). */
function shareAt(a: Rise, b: Rise, amount: number): number {
  const both = sumOf(a, b);
  const { points, slope } = both;
  let i = points.length - 1;
  while (i > 0 && points[i]![1] > amount) i--;
  const [at, taken] = points[i]!;
  const next = points[i + 1];
  const steep = next === undefined ? slope : (next[1] - taken) / (next[0] - at);
  return takenAt(a, steep > 0 ? at + (amount - taken) / steep : at);
}

/**
 * Who takes spare first: a group takes only once every pane of the group before it is at its cap. The panes that grow
 * come before those that don't; in each, the panes with a natural size share by it, and those with none come after
 * them and share equally (so they share equally where every natural size is 0).
 */
const GROUPS = 4;

/** A side's length as the spare rises: its `start`, then what each group takes, group by group. */
export interface Fill {
  readonly start: number;
  readonly rises: readonly Rise[];
}

/** A side that takes no spare. */
export const fixedFill = (length: number): Fill => ({ start: length, rises: Array.from({ length: GROUPS }, () => FLAT) });

/** A pane drawn from its `natural` length up to `cap`, sharing the spare by it. */
export function paneFill(natural: number, cap: number, grows: boolean): Fill {
  const group = (grows ? 0 : 2) + (natural > 0 ? 0 : 1);
  const weight = natural > 0 ? natural : 1;
  const free: Rise = { points: [[0, 0]], slope: weight };
  return { start: natural, rises: fixedFill(natural).rises.map((flat, i) => (i === group ? upTo(free, cap - natural) : flat)) };
}

/** Two sides along their split, and what lies between them. */
export const alongFill = (a: Fill, b: Fill, gutter: number): Fill => ({ start: a.start + b.start + gutter, rises: a.rises.map((r, i) => sumOf(r, b.rises[i]!)) });

/** `fill`, longer by a fixed `length`. */
export const longerFill = (fill: Fill, length: number): Fill => ({ ...fill, start: fill.start + length });

/**
 * One side holding `parts` side by side across it, drawn from `start` (none of them starts above it): each part takes
 * spare only as far as it can reach, and the side takes the most any of them does.
 */
export function heldFill(start: number, parts: readonly Fill[]): Fill {
  let length = start;
  const reach = parts.map((part) => part.start);
  const rises = Array.from({ length: GROUPS }, (_, i) => {
    if (!Number.isFinite(length)) return FLAT;
    let rise = FLAT;
    parts.forEach((part, p) => {
      const prev = reach[p]!;
      const top = topOf(part.rises[i]!);
      reach[p] = prev + top;
      rise = largerOf(rise, after(part.rises[i]!, length - prev));
    });
    length += topOf(rise);
    return rise;
  });
  return { start, rises };
}

/**
 * The first side's length where two sides fill `room`, at least both starts long: each group in turn takes what it can.
 * What no pane can take (fixed lengths on both sides) is shared by the lengths reached.
 */
export function firstOfRoom(room: number, a: Fill, b: Fill): number {
  let lengthA = a.start;
  let lengthB = b.start;
  for (let i = 0; i < GROUPS; i++) {
    const spare = room - lengthA - lengthB;
    const topA = topOf(a.rises[i]!);
    const topB = topOf(b.rises[i]!);
    if (spare <= topA + topB) return lengthA + shareAt(a.rises[i]!, b.rises[i]!, Math.max(0, spare));
    lengthA += topA;
    lengthB += topB;
  }
  return lengthA + lengthB > 0 ? (room * lengthA) / (lengthA + lengthB) : room / 2;
}
