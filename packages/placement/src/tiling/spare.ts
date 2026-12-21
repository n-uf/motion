/**
 * Spare room shared among panes, by water-filling in closed form: what a side takes of the spare is stored as consecutive
 * positive-slope segments in one rising level, with no interior flat plateaus, so trimming the bottom and combining two
 * sides along or across a split stay continuous everywhere. Internal: `naturalRatios` shares a split's spare with it.
 * See docs/placement.md, *Start ratios from natural sizes*.
 */
import { ratioFitExtent } from "./split-decision";

/**
 * One positive-slope linear segment of a rise: width `span > 0` in level, rate `slope > 0` of taken length per unit
 * level. Only the last segment of a rise may have `span === Infinity`.
 */
interface Seg {
  readonly span: number;
  readonly slope: number;
}

/** A continuous, strictly increasing sequence of segments (empty when nothing can be taken). */
type Rise = readonly Seg[];

const FLAT: Rise = [];
const NET_KEEP = 0.95;
const NET_RATIO = 19;
const REL_EPS = 1e-12;

/** The most a rise takes. */
function topOf(r: Rise): number {
  let total = 0;
  for (const seg of r) {
    if (!Number.isFinite(seg.span)) return Infinity;
    total += seg.span * seg.slope;
  }
  return total;
}

/** Appends a segment, skipping empty ones and merging adjacent segments of equal slope. */
function pushSeg(out: Seg[], span: number, slope: number): void {
  if (!(span > 0) || !(slope > 0)) return;
  const last = out[out.length - 1];
  if (last && Math.abs(last.slope - slope) <= REL_EPS * Math.max(1, slope)) {
    out[out.length - 1] = { span: !Number.isFinite(last.span) || !Number.isFinite(span) ? Infinity : last.span + span, slope: last.slope };
    return;
  }
  out.push({ span, slope });
}

/** What remains of `r` after `skip` has already been taken from the bottom. */
function after(r: Rise, skip: number): Rise {
  if (!(skip > 0)) return r;
  let left = skip;
  for (let i = 0; i < r.length; i++) {
    const seg = r[i]!;
    if (!Number.isFinite(seg.span)) return i === 0 ? r : r.slice(i);
    const take = seg.span * seg.slope;
    if (left < take * (1 - REL_EPS)) {
      const rem = seg.span - left / seg.slope;
      return [{ span: rem, slope: seg.slope }, ...r.slice(i + 1)];
    }
    left -= take;
  }
  return FLAT;
}

/** `r`, cut off once `most` has been taken. */
function upTo(r: Rise, most: number): Rise {
  if (!(most > 0)) return FLAT;
  if (!Number.isFinite(most)) return r;
  const out: Seg[] = [];
  let left = most;
  for (const seg of r) {
    const take = seg.span * seg.slope;
    if (left <= take) {
      pushSeg(out, left / seg.slope, seg.slope);
      return out;
    }
    out.push(seg);
    left -= take;
  }
  return out;
}

const sizeOf = (seg: Seg, byTake: boolean): number => (byTake ? seg.span * seg.slope : seg.span);

/** Steps two rises together in level (`byTake = false`) or taken length (`byTake = true`) until `step` returns false. */
function walkPairs(a: Rise, b: Rise, byTake: boolean, step: (delta: number, wA: number, wB: number) => boolean): void {
  let i = 0;
  let j = 0;
  let leftA = a[0] ? sizeOf(a[0], byTake) : 0;
  let leftB = b[0] ? sizeOf(b[0], byTake) : 0;
  while (i < a.length || j < b.length) {
    const segA = a[i];
    const segB = b[j];
    const delta = Math.min(segA ? leftA : Infinity, segB ? leftB : Infinity);
    if (!step(delta, segA ? segA.slope : 0, segB ? segB.slope : 0) || !Number.isFinite(delta)) return;
    if (segA && Number.isFinite(segA.span)) {
      leftA -= delta;
      if (leftA <= sizeOf(segA, byTake) * REL_EPS) leftA = a[++i] ? sizeOf(a[i]!, byTake) : 0;
    }
    if (segB && Number.isFinite(segB.span)) {
      leftB -= delta;
      if (leftB <= sizeOf(segB, byTake) * REL_EPS) leftB = b[++j] ? sizeOf(b[j]!, byTake) : 0;
    }
  }
}

/** Both taken at one level: two sides along a split without the net. */
function sumAlong(a: Rise, b: Rise): Rise {
  if (a.length === 0) return b;
  if (b.length === 0) return a;
  const out: Seg[] = [];
  walkPairs(a, b, false, (span, wA, wB) => {
    pushSeg(out, span, wA + wB);
    return true;
  });
  return out;
}

/** Faster of two sides at each taken length past their shared start: two sides across a split. */
function crossMax(a: Rise, b: Rise): Rise {
  if (a.length === 0) return b;
  if (b.length === 0) return a;
  const out: Seg[] = [];
  walkPairs(a, b, true, (dt, wA, wB) => {
    const maxSlope = Math.max(wA, wB);
    pushSeg(out, dt / maxSlope, maxSlope);
    return true;
  });
  return out;
}

/** What `a` takes at the level where `a` and `b` take `amount` together (`amount` at most what both can take). */
function shareAt(a: Rise, b: Rise, amount: number): number {
  if (!(amount > 0)) return 0;
  let takenA = 0;
  let rem = amount;
  walkPairs(a, b, false, (span, wA, wB) => {
    const take = span * (wA + wB);
    if (rem <= take) {
      takenA += (rem * wA) / (wA + wB);
      return false;
    }
    rem -= take;
    takenA += span * wA;
    return true;
  });
  return takenA;
}

/** Consumes `amount` from the bottom of `rises`, starting at group `from`, mutating `rises` in place. */
function consumeRises(rises: Seg[][], from: number, amount: number): void {
  let left = amount;
  for (let g = from; g < GROUPS && left > 0; g++) {
    const segs = rises[g]!;
    while (segs.length > 0 && left > 0) {
      const seg = segs[0]!;
      if (!Number.isFinite(seg.span)) return;
      const take = seg.span * seg.slope;
      if (left < take * (1 - REL_EPS)) {
        segs[0] = { span: seg.span - left / seg.slope, slope: seg.slope };
        return;
      }
      left -= take;
      segs.shift();
    }
  }
}

/** Consumes `span` from the front of `segs`, popping it when exhausted. */
function consumeSpan(segs: Seg[], span: number): void {
  const seg = segs[0];
  if (!seg || !Number.isFinite(seg.span)) return;
  const rem = seg.span - span;
  if (rem <= seg.span * REL_EPS) segs.shift();
  else segs[0] = { span: rem, slope: seg.slope };
}

/** Consumes `amount` of taken length from the front of `segs`, popping it when exhausted. */
function consumeFront(segs: Seg[], amount: number): void {
  const seg = segs[0];
  if (!seg || !Number.isFinite(seg.span)) return;
  const take = seg.span * seg.slope;
  if (amount >= take * (1 - REL_EPS)) segs.shift();
  else segs[0] = { span: seg.span - amount / seg.slope, slope: seg.slope };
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
  const free: Rise = [{ span: Infinity, slope: weight }];
  return { start: natural, rises: fixedFill(natural).rises.map((flat, i) => (i === group ? upTo(free, cap - natural) : flat)) };
}

/** Two sides along their split, and what lies between them (with the net's 5 % lift and growth when `net` is on). */
export function alongFill(a: Fill, b: Fill, gutter: number, net = false, capA = Infinity, capB = Infinity): Fill {
  if (!net) return { start: a.start + b.start + gutter, rises: a.rises.map((r, i) => sumAlong(r, b.rises[i]!)) };
  const start = ratioFitExtent(a.start, b.start, gutter, true, capA, capB);
  const a0 = Math.max(a.start, Math.min(capA, 0.05 * start - gutter / 2));
  const b0 = Math.max(b.start, Math.min(capB, 0.05 * start - gutter / 2));
  const remA: Seg[][] = heldFill(a0, [a]).rises.map((r) => [...r]);
  const remB: Seg[][] = heldFill(b0, [b]).rises.map((r) => [...r]);
  let x = a0;
  let y = b0;
  let extent = start;
  const rises: Rise[] = Array.from({ length: GROUPS }, (_, i) => {
    if (!Number.isFinite(extent)) return FLAT;
    const out: Seg[] = [];
    let guard = 4 * (remA[i]!.length + remB[i]!.length + 4);
    while (guard-- > 0 && Number.isFinite(extent)) {
      const segA = remA[i]![0];
      const segB = remB[i]![0];
      const wA = segA ? segA.slope : 0;
      const wB = segB ? segB.slope : 0;
      if (wA === 0 && wB === 0) break;
      const eps = REL_EPS * Math.max(1, extent);
      const gapA = x + gutter / 2 - 0.05 * extent;
      const gapB = y + gutter / 2 - 0.05 * extent;
      if (gapA <= eps && x < capA - eps && wB > 0 && wA < wB / NET_RATIO) {
        const dyB = segB!.span * wB;
        const dyCapA = Number.isFinite(capA) ? (capA - x) * NET_RATIO : Infinity;
        const dySegA = segA ? segA.span * wA * NET_RATIO : Infinity;
        const dy = Math.min(dyB, dyCapA, dySegA);
        if (!(dy > 0)) break;
        pushSeg(out, dy / wB, wB / NET_KEEP);
        if (!Number.isFinite(dy)) {
          extent = Infinity;
          break;
        }
        const dx = dy / NET_RATIO;
        x = dy === dyCapA ? capA : x + dx;
        y += dy;
        extent = x + y + gutter;
        if (dy === dyB) remB[i]!.shift();
        else consumeFront(remB[i]!, dy);
        if (dy === dySegA) remA[i]!.shift();
        else consumeRises(remA, i, dx);
        continue;
      }
      if (gapB <= eps && y < capB - eps && wA > 0 && wB < wA / NET_RATIO) {
        const dxA = segA!.span * wA;
        const dxCapB = Number.isFinite(capB) ? (capB - y) * NET_RATIO : Infinity;
        const dxSegB = segB ? segB.span * wB * NET_RATIO : Infinity;
        const dx = Math.min(dxA, dxCapB, dxSegB);
        if (!(dx > 0)) break;
        pushSeg(out, dx / wA, wA / NET_KEEP);
        if (!Number.isFinite(dx)) {
          extent = Infinity;
          break;
        }
        const dy = dx / NET_RATIO;
        y = dx === dxCapB ? capB : y + dy;
        x += dx;
        extent = x + y + gutter;
        if (dx === dxA) remA[i]!.shift();
        else consumeFront(remA[i]!, dx);
        if (dx === dxSegB) remB[i]!.shift();
        else consumeRises(remB, i, dy);
        continue;
      }
      const duA = segA ? segA.span : Infinity;
      const duB = segB ? segB.span : Infinity;
      const duCapA = wA > 0 && Number.isFinite(capA) ? (capA - x) / wA : Infinity;
      const duCapB = wB > 0 && Number.isFinite(capB) ? (capB - y) / wB : Infinity;
      const duHitA = gapA > eps && x < capA - eps && wA < wB / NET_RATIO ? gapA / (0.05 * wB - NET_KEEP * wA) : Infinity;
      const duHitB = gapB > eps && y < capB - eps && wB < wA / NET_RATIO ? gapB / (0.05 * wA - NET_KEEP * wB) : Infinity;
      const du = Math.min(duA, duB, duCapA, duCapB, duHitA, duHitB);
      if (!(du > 0)) break;
      pushSeg(out, du, wA + wB);
      if (!Number.isFinite(du)) {
        extent = Infinity;
        break;
      }
      x = du === duCapA ? capA : x + wA * du;
      y = du === duCapB ? capB : y + wB * du;
      extent = x + y + gutter;
      if (segA) {
        if (du === duA || du === duCapA) remA[i]!.shift();
        else consumeSpan(remA[i]!, du);
      }
      if (segB) {
        if (du === duB || du === duCapB) remB[i]!.shift();
        else consumeSpan(remB[i]!, du);
      }
    }
    return out;
  });
  return { start, rises };
}

/** `fill`, longer by a fixed `length`. */
export const longerFill = (fill: Fill, length: number): Fill => ({ ...fill, start: fill.start + length });

/**
 * One side holding `parts` side by side across it, drawn from `start` (none of them starts above it): each part takes
 * spare only from where it reaches `start`, and the side moves at the fastest rate among them.
 */
export function heldFill(start: number, parts: readonly Fill[]): Fill {
  let length = start;
  const reach = parts.map((part) => part.start);
  const rises = Array.from({ length: GROUPS }, (_, i) => {
    if (!Number.isFinite(length)) return FLAT;
    let rise = FLAT;
    parts.forEach((part, p) => {
      const prev = reach[p]!;
      const segs = part.rises[i]!;
      const top = topOf(segs);
      reach[p] = prev + top;
      rise = crossMax(rise, after(segs, length - prev));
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
