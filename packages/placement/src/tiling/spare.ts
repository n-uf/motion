/**
 * Spare room shared among panes, by water-filling in closed form: what a side takes of the spare is stored as consecutive
 * segments in one rising level (`slope >= 0`, no trailing zero-slope segments), so two sides across a split take the
 * exact level-wise maximum and two sides along a split share one continuous net-aware walk. Internal: `naturalRatios`
 * shares a split's spare with it. See docs/placement.md, *Start ratios from natural sizes*.
 */
import { ratioFitExtent } from "./split-decision";

/**
 * One linear segment of a rise: width `span > 0` in level, rate `slope >= 0` of taken length per unit level.
 * Only the last segment of a rise may have `span === Infinity`, and its `slope` is always above 0.
 */
interface Seg {
  readonly span: number;
  readonly slope: number;
}

/** A continuous, non-decreasing sequence of segments (empty when nothing can be taken, no trailing flat segment). */
type Rise = readonly Seg[];

const FLAT: Rise = [];
const NET_SHARE = 0.05;
const NET_KEEP = 0.95;
const NET_RATIO = 19;
const REL_EPS = 1e-12;

/** Drops any trailing zero-slope segments. */
function trimTrailingZero(out: Seg[]): Rise {
  while (out.length > 0 && out[out.length - 1]!.slope === 0) out.pop();
  return out;
}

/** The most a rise takes. */
function topOf(r: Rise): number {
  let total = 0;
  for (const seg of r) {
    if (seg.slope === 0) continue;
    if (!Number.isFinite(seg.span)) return Infinity;
    total += seg.span * seg.slope;
  }
  return total;
}

/** Appends a segment, skipping empty ones and merging adjacent segments of equal slope. */
function pushSeg(out: Seg[], span: number, slope: number): void {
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
function after(r: Rise, skip: number): Rise {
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
function upTo(r: Rise, most: number): Rise {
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
function sumAlong(a: Rise, b: Rise): Rise {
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
function largerOf(a: Rise, b: Rise): Rise {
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
function shareAt(a: Rise, b: Rise, amount: number): number {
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
function consumeRises(rises: Seg[][], from: number, amount: number): void {
  let left = amount;
  for (let g = from; g < GROUPS && left > 0; g++) {
    const segs = rises[g]!;
    while (segs.length > 0 && left > 0) {
      const seg = segs[0]!;
      if (seg.slope === 0) {
        segs.shift();
        continue;
      }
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
  /** Unmerged cross-axis contributors, kept flat across nested `heldFill` calls. */
  readonly parts?: readonly Fill[];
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

/** `fill`, capped so it never grows past `limit` (used for `fixedAcross` on a cross-axis child). */
export function capFill(fill: Fill, limit: number): Fill {
  if (!Number.isFinite(limit)) return fill;
  if (fill.parts) return heldFill(Math.min(fill.start, limit), fill.parts.map((part) => capFill(part, limit)));
  if (fill.start >= limit) return fixedFill(limit);
  let left = limit - fill.start;
  return {
    start: fill.start,
    rises: fill.rises.map((r) => {
      if (!(left > 0)) return FLAT;
      const cut = upTo(r, left);
      const top = topOf(cut);
      left = Number.isFinite(top) ? Math.max(0, left - top) : 0;
      return cut;
    }),
  };
}

/**
 * Unified net-aware walk for two sides along a split: returns the combined `Fill` when `targetRoom` is undefined,
 * or the first side's length at `targetRoom` when given.
 */
function walkNetAlong(a: Fill, b: Fill, gutter: number, capA: number, capB: number, targetRoom?: number): Fill | number {
  const start = ratioFitExtent(a.start, b.start, gutter, true, capA, capB);
  const a0 = Math.max(a.start, Math.min(capA, NET_SHARE * start - gutter / 2));
  const b0 = Math.max(b.start, Math.min(capB, NET_SHARE * start - gutter / 2));
  const remA: Seg[][] = heldFill(a0, [a]).rises.map((r) => [...r]);
  const remB: Seg[][] = heldFill(b0, [b]).rises.map((r) => [...r]);
  let x = a0;
  let y = b0;
  let extent = start;
  let remRoom = targetRoom !== undefined ? Math.max(0, targetRoom - (a0 + b0)) : Infinity;

  /** Advances while `follower` rides the 5 % net driven by `leader`. */
  const rideNet = (
    leader: Seg[],
    follower: Seg[][],
    group: number,
    wLead: number,
    lead: number,
    follow: number,
    capFollow: number,
    segFollow: Seg | undefined,
    out: Seg[],
  ): { readonly done: true; readonly roomUsed: number } | { readonly done: false; readonly lead: number; readonly follow: number } | null => {
    const dLeadL = leader[0]!.span * wLead;
    const dLeadCap = Number.isFinite(capFollow) ? (capFollow - follow) * NET_RATIO : Infinity;
    const dLeadSeg = segFollow ? segFollow.span * segFollow.slope * NET_RATIO : Infinity;
    const dLead = Math.min(dLeadL, dLeadCap, dLeadSeg);
    if (!(dLead > 0)) return null;
    const dRoom = dLead / NET_KEEP;
    if (targetRoom !== undefined && remRoom <= dRoom) return { done: true, roomUsed: remRoom };
    if (targetRoom !== undefined) remRoom -= dRoom;
    else pushSeg(out, dLead / wLead, wLead / NET_KEEP);
    if (!Number.isFinite(dLead)) {
      extent = Infinity;
      return null;
    }
    const dFollow = dLead / NET_RATIO;
    const followNext = dLead === dLeadCap ? capFollow : follow + dFollow;
    const leadNext = lead + dLead;
    if (dLead === dLeadL) leader.shift();
    else consumeFront(leader, dLead);
    if (dLead === dLeadSeg) follower[group]!.shift();
    else consumeRises(follower, group, dFollow);
    return { done: false, lead: leadNext, follow: followNext };
  };

  const rises: Rise[] = [];
  for (let i = 0; i < GROUPS; i++) {
    if (targetRoom !== undefined && !(remRoom > 0)) return x;
    if (!Number.isFinite(extent)) {
      rises.push(FLAT);
      continue;
    }
    const out: Seg[] = [];
    let guard = 6 * (remA[i]!.length + remB[i]!.length + 4);
    while (guard-- > 0 && Number.isFinite(extent)) {
      if (targetRoom !== undefined && !(remRoom > 0)) return x;
      const eps = REL_EPS * Math.max(1, extent);
      if (x >= capA - eps && remA[i]!.length > 0) for (let g = i; g < GROUPS; g++) remA[g]!.length = 0;
      if (y >= capB - eps && remB[i]!.length > 0) for (let g = i; g < GROUPS; g++) remB[g]!.length = 0;
      const segA = remA[i]![0];
      const segB = remB[i]![0];
      if (!segA && !segB) break;
      const wA = segA ? segA.slope : 0;
      const wB = segB ? segB.slope : 0;
      if (wA === 0 && wB === 0) {
        const du = Math.min(segA?.span ?? Infinity, segB?.span ?? Infinity);
        if (!(du > 0)) break;
        if (targetRoom === undefined) pushSeg(out, du, 0);
        if (!Number.isFinite(du)) break;
        if (segA) {
          if (du === segA.span) remA[i]!.shift();
          else consumeSpan(remA[i]!, du);
        }
        if (segB) {
          if (du === segB.span) remB[i]!.shift();
          else consumeSpan(remB[i]!, du);
        }
        continue;
      }
      const gapA = x + gutter / 2 - NET_SHARE * extent;
      const gapB = y + gutter / 2 - NET_SHARE * extent;
      if (gapA <= eps && x < capA - eps && wB > 0 && segA && wA === 0) {
        remA[i]!.shift();
        continue;
      }
      if (gapB <= eps && y < capB - eps && wA > 0 && segB && wB === 0) {
        remB[i]!.shift();
        continue;
      }
      if (gapA <= eps && x < capA - eps && wB > 0 && wA < wB / NET_RATIO) {
        const res = rideNet(remB[i]!, remA, i, wB, y, x, capA, segA, out);
        if (!res) break;
        if (res.done) return x + res.roomUsed * NET_SHARE;
        y = res.lead;
        x = res.follow;
        extent = x + y + gutter;
        continue;
      }
      if (gapB <= eps && y < capB - eps && wA > 0 && wB < wA / NET_RATIO) {
        const res = rideNet(remA[i]!, remB, i, wA, x, y, capB, segB, out);
        if (!res) break;
        if (res.done) return x + res.roomUsed * NET_KEEP;
        x = res.lead;
        y = res.follow;
        extent = x + y + gutter;
        continue;
      }
      const duA = segA ? segA.span : Infinity;
      const duB = segB ? segB.span : Infinity;
      const duCapA = wA > 0 && Number.isFinite(capA) ? (capA - x) / wA : Infinity;
      const duCapB = wB > 0 && Number.isFinite(capB) ? (capB - y) / wB : Infinity;
      const duHitA = gapA > eps && x < capA - eps && wA < wB / NET_RATIO ? gapA / (NET_SHARE * wB - NET_KEEP * wA) : Infinity;
      const duHitB = gapB > eps && y < capB - eps && wB < wA / NET_RATIO ? gapB / (NET_SHARE * wA - NET_KEEP * wB) : Infinity;
      const du = Math.min(duA, duB, duCapA, duCapB, duHitA, duHitB);
      if (!(du > 0)) break;
      const dRoom = du * (wA + wB);
      if (targetRoom !== undefined && remRoom <= dRoom) return x + (remRoom * wA) / (wA + wB);
      if (targetRoom !== undefined) remRoom -= dRoom;
      else pushSeg(out, du, wA + wB);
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
    rises.push(trimTrailingZero(out));
  }
  if (targetRoom !== undefined) return x + y > 0 ? (targetRoom * x) / (x + y) : targetRoom / 2;
  return { start, rises };
}

/** Two sides along their split, and what lies between them (with the net's 5 % lift and growth when `net` is on). */
export function alongFill(a: Fill, b: Fill, gutter: number, net = false, capA = Infinity, capB = Infinity): Fill {
  if (!net) return { start: a.start + b.start + gutter, rises: a.rises.map((r, i) => sumAlong(r, b.rises[i]!)) };
  return walkNetAlong(a, b, gutter, capA, capB) as Fill;
}

/** `fill`, longer by a fixed `length`. */
export const longerFill = (fill: Fill, length: number): Fill => ({
  start: fill.start + length,
  rises: fill.rises,
  ...(fill.parts ? { parts: fill.parts.map((part) => longerFill(part, length)) } : {}),
});

/**
 * One side holding `parts` side by side across it, drawn from `start` (none of them starts above it): each part takes
 * spare only from where it reaches `start`, and the side takes the largest at each level.
 */
export function heldFill(start: number, parts: readonly Fill[]): Fill {
  const flat = parts.flatMap((part) => part.parts ?? [part]);
  let length = start;
  const reach = flat.map((part) => part.start);
  const rises = Array.from({ length: GROUPS }, (_, i) => {
    if (!Number.isFinite(length)) return FLAT;
    let rise = FLAT;
    flat.forEach((part, p) => {
      const prev = reach[p]!;
      const segs = part.rises[i]!;
      const top = topOf(segs);
      reach[p] = prev + top;
      rise = largerOf(rise, after(segs, length - prev));
    });
    length += topOf(rise);
    return rise;
  });
  return { start, rises, parts: flat };
}

/**
 * The first side's length where two sides fill `room`, at least both starts long: each group in turn takes what it can.
 * What no pane can take (fixed lengths on both sides) is shared by the lengths reached.
 */
export function firstOfRoom(room: number, a: Fill, b: Fill, gutter = 0, net = false, capA = Infinity, capB = Infinity): number {
  if (net) return walkNetAlong(a, b, gutter, capA, capB, room) as number;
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
