/**
 * What a side takes of the spare, as a rise: consecutive linear segments in one rising level (`slope >= 0`, no trailing
 * zero-slope segments). The arithmetic on rises alone (cut, skip, add, the larger of two); the fills built on them are
 * in ./fill. Internal: see ./index.
 */

/**
 * One linear segment of a rise: width `span > 0` in level, rate `slope >= 0` of taken length per unit level.
 * Only the last segment of a rise may have `span === Infinity`, and its `slope` is always above 0.
 */
export interface Seg {
  readonly span: number;
  readonly slope: number;
}

/** A continuous, non-decreasing sequence of segments (empty when nothing can be taken, no trailing flat segment). */
export type Rise = readonly Seg[];

export const FLAT: Rise = [];
export const NET_SHARE = 0.05;
export const NET_KEEP = 0.95;
export const NET_RATIO = 19;
export const REL_EPS = 1e-12;

/** Drops any trailing zero-slope segments. */
export function trimTrailingZero(out: Seg[]): Rise {
  while (out.length > 0 && out[out.length - 1]!.slope === 0) out.pop();
  return out;
}

/** The most a rise takes. */
export function topOf(r: Rise): number {
  let total = 0;
  for (const seg of r) {
    if (seg.slope === 0) continue;
    if (!Number.isFinite(seg.span)) return Infinity;
    total += seg.span * seg.slope;
  }
  return total;
}

/** Appends a segment, skipping empty ones and merging adjacent segments of equal slope. */
export function pushSeg(out: Seg[], span: number, slope: number): void {
  if (!(span > 0) || !(slope >= 0)) return;
  const last = out[out.length - 1];
  const same = last && (last.slope === 0 ? slope === 0 : slope > 0 && Math.abs(last.slope - slope) <= REL_EPS * Math.max(1, slope));
  if (same) {
    out[out.length - 1] = { span: !Number.isFinite(last.span) || !Number.isFinite(span) ? Infinity : last.span + span, slope: last.slope };
    return;
  }
  out.push({ span, slope });
}

/** What remains of `r` after `skip` has already been taken from the bottom. */
export function after(r: Rise, skip: number): Rise {
  if (!(skip > 0)) return r;
  let left = skip;
  for (let i = 0; i < r.length; i++) {
    const seg = r[i]!;
    if (seg.slope === 0) continue;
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
export function upTo(r: Rise, most: number): Rise {
  if (!(most > 0)) return FLAT;
  if (!Number.isFinite(most)) return r;
  const out: Seg[] = [];
  let left = most;
  for (const seg of r) {
    if (seg.slope === 0) {
      out.push(seg);
      continue;
    }
    const take = seg.span * seg.slope;
    if (left <= take) {
      pushSeg(out, left / seg.slope, seg.slope);
      return trimTrailingZero(out);
    }
    out.push(seg);
    left -= take;
  }
  return trimTrailingZero(out);
}

/** Steps two rises together in level until `step` returns false or an infinite span finishes. */
function walkLevel(a: Rise, b: Rise, step: (span: number, wA: number, wB: number) => boolean): void {
  let i = 0;
  let j = 0;
  let leftA = a[0]?.span ?? 0;
  let leftB = b[0]?.span ?? 0;
  while (i < a.length || j < b.length) {
    const segA = a[i];
    const segB = b[j];
    const span = Math.min(segA ? leftA : Infinity, segB ? leftB : Infinity);
    if (!step(span, segA ? segA.slope : 0, segB ? segB.slope : 0) || !Number.isFinite(span)) return;
    if (segA && Number.isFinite(segA.span)) {
      leftA -= span;
      if (leftA <= segA.span * REL_EPS) leftA = a[++i]?.span ?? 0;
    }
    if (segB && Number.isFinite(segB.span)) {
      leftB -= span;
      if (leftB <= segB.span * REL_EPS) leftB = b[++j]?.span ?? 0;
    }
  }
}

/** Both taken at one level: two sides along a split without the net. */
export function sumAlong(a: Rise, b: Rise): Rise {
  if (a.length === 0) return b;
  if (b.length === 0) return a;
  const out: Seg[] = [];
  walkLevel(a, b, (span, wA, wB) => {
    pushSeg(out, span, wA + wB);
    return true;
  });
  return trimTrailingZero(out);
}

/** The larger of both at each level: two sides across a split. */
export function largerOf(a: Rise, b: Rise): Rise {
  if (a.length === 0) return b;
  if (b.length === 0) return a;
  const out: Seg[] = [];
  let takenA = 0;
  let takenB = 0;
  walkLevel(a, b, (span, wA, wB) => {
    const gap = takenA - takenB;
    const dw = wA - wB;
    const cross = gap * dw < 0 ? -gap / dw : 0;
    if (cross > 0 && cross < span) {
      pushSeg(out, cross, gap > 0 ? wA : wB);
      pushSeg(out, span - cross, dw > 0 ? wA : wB);
    } else {
      pushSeg(out, span, gap > 0 || (gap === 0 && wA >= wB) ? wA : wB);
    }
    if (!Number.isFinite(span)) return false;
    takenA += span * wA;
    takenB += span * wB;
    return true;
  });
  return trimTrailingZero(out);
}

/** What `a` takes at the level where `a` and `b` take `amount` together (`amount` at most what both can take). */
export function shareAt(a: Rise, b: Rise, amount: number): number {
  if (!(amount > 0)) return 0;
  let takenA = 0;
  let rem = amount;
  walkLevel(a, b, (span, wA, wB) => {
    const take = span * (wA + wB);
    if (wA + wB > 0 && rem <= take) {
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
export function consumeRises(rises: Seg[][], from: number, amount: number, keepLeadingZero = false): void {
  let left = amount;
  for (let g = from; g < GROUPS && left > 0; g++) {
    const segs = rises[g]!;
    let idx = 0;
    while (idx < segs.length && left > 0) {
      const seg = segs[idx]!;
      if (seg.slope === 0) {
        if (keepLeadingZero) idx++;
        else segs.splice(idx, 1);
        continue;
      }
      if (!Number.isFinite(seg.span)) return;
      const take = seg.span * seg.slope;
      if (left < take * (1 - REL_EPS)) {
        segs[idx] = { span: seg.span - left / seg.slope, slope: seg.slope };
        return;
      }
      left -= take;
      segs.splice(idx, 1);
    }
    if (keepLeadingZero) {
      while (segs.length > 0 && segs[segs.length - 1]!.slope === 0) segs.pop();
    }
  }
}

/** Consumes `span` from the front of `segs`, popping it when exhausted. */
export function consumeSpan(segs: Seg[], span: number): void {
  const seg = segs[0];
  if (!seg || !Number.isFinite(seg.span)) return;
  const rem = seg.span - span;
  if (rem <= seg.span * REL_EPS) segs.shift();
  else segs[0] = { span: rem, slope: seg.slope };
}

/** Consumes `amount` of taken length from the front of `segs`, popping it when exhausted. */
export function consumeFront(segs: Seg[], amount: number): void {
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
export const GROUPS = 4;
