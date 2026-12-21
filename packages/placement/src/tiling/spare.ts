/**
 * Spare room shared among panes, by water-filling in closed form: what a side takes of the spare is stored as consecutive
 * segments in one rising level (`slope >= 0`, no trailing zero-slope segments), so two sides across a split take the
 * exact level-wise maximum and two sides along a split share one continuous net-aware walk. Composite fills that hold a
 * cross split keep their structure so lifting them past a taller sibling recomposes from the new start without turning
 * an interior plateau into a jump. Internal: `naturalRatios` shares a split's spare with it. See docs/placement.md,
 * *Start ratios from natural sizes*.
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
function consumeRises(rises: Seg[][], from: number, amount: number, keepLeadingZero = false): void {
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

interface NetBase {
  readonly start: number;
  readonly a0: number;
  readonly b0: number;
  readonly risesA: readonly Rise[];
  readonly risesB: readonly Rise[];
}

interface FillBase {
  readonly start: number;
  readonly rises: readonly Rise[];
  readonly hasHeld: boolean;
  readonly groups: number;
}

interface LeafFill extends FillBase {
  readonly kind: "leaf";
  readonly hasHeld: false;
}

interface HeldFill extends FillBase {
  readonly kind: "held";
  readonly parts: readonly Fill[];
  readonly hasHeld: true;
}

interface AlongFill extends FillBase {
  readonly kind: "along";
  readonly a: Fill;
  readonly b: Fill;
  readonly gutter: number;
  readonly net: boolean;
  readonly capA: number;
  readonly capB: number;
  readonly netBase?: NetBase;
}

interface LongerFill extends FillBase {
  readonly kind: "longer";
  readonly inner: Fill;
  readonly taken: number;
  readonly hasHeld: true;
}

interface CapFill extends FillBase {
  readonly kind: "cap";
  readonly inner: Fill;
  readonly limit: number;
  readonly hasHeld: true;
}

/** A side's length as the spare rises: its `start`, then what each group takes, group by group. */
export type Fill = LeafFill | HeldFill | AlongFill | LongerFill | CapFill;

/** Bitmask of groups that hold at least one segment. */
const maskOf = (rises: readonly Rise[]): number => rises.reduce((m, r, i) => (r.length > 0 ? m | (1 << i) : m), 0);

/** The most `fill` can take across every group. */
function totalTop(fill: Fill): number {
  let total = 0;
  for (const r of fill.rises) {
    const top = topOf(r);
    if (!Number.isFinite(top)) return Infinity;
    total += top;
  }
  return total;
}

/** Consumes `skip` from the bottom of a leaf fill's rises, returning a leaf fill starting at `fill.start + skip`. */
function consumeFill(fill: Fill, skip: number): Fill {
  if (!(skip > 0)) return fill;
  let left = skip;
  const rises = fill.rises.map((segs) => {
    if (!(left > 0)) return segs;
    const top = topOf(segs);
    const rest = after(segs, left);
    left = Number.isFinite(top) ? Math.max(0, left - top) : 0;
    return rest;
  });
  return { kind: "leaf", start: fill.start + skip, rises, hasHeld: false, groups: maskOf(rises) };
}

/** `fill` raised to start at `length`, recomposing any nested cross splits so plateaus stay continuous. */
function liftFill(fill: Fill, length: number, maxGroup = GROUPS - 1): Fill {
  const skip = length - fill.start;
  if (!(skip > 0)) return fill;
  if (skip >= totalTop(fill)) return fixedFill(length);
  if (!fill.hasHeld) return consumeFill(fill, skip);
  if (fill.kind === "held") return heldFill(length, fill.parts, maxGroup);
  if (fill.kind === "longer") return longerFill(liftFill(fill.inner, length - fill.taken, maxGroup), fill.taken, maxGroup);
  if (fill.kind === "cap") return length >= fill.limit ? fixedFill(length) : capFill(liftFill(fill.inner, length, maxGroup), fill.limit, maxGroup);
  const room = length - fill.gutter;
  let x = fill.net
    ? (walkNetAlong(fill.a, fill.b, fill.gutter, fill.capA, fill.capB, room, GROUPS - 1, fill.netBase) as number)
    : firstOfRoom(room, fill.a, fill.b);
  if (fill.capA + fill.capB >= room) {
    x = Math.min(Math.max(x, fill.a.start, room - fill.capB), fill.capA, room - fill.b.start);
  }
  const y = room - x;
  const start = fill.net ? ratioFitExtent(x, y, fill.gutter, true, fill.capA, fill.capB) : length;
  const ax = fill.net ? Math.max(x, Math.min(fill.capA, NET_SHARE * start - fill.gutter / 2)) : x;
  const by = fill.net ? Math.max(y, Math.min(fill.capB, NET_SHARE * start - fill.gutter / 2)) : y;
  const la = liftFill(fill.a, ax, maxGroup);
  const lb = liftFill(fill.b, by, maxGroup);
  return alongFill(la, lb, fill.gutter, fill.net, fill.capA, fill.capB, maxGroup, fill.net ? { start, a0: ax, b0: by, risesA: la.rises, risesB: lb.rises } : undefined);
}

/** A side that takes no spare. */
export const fixedFill = (length: number): Fill => ({ kind: "leaf", start: length, rises: Array.from({ length: GROUPS }, () => FLAT), hasHeld: false, groups: 0 });

/** A pane drawn from its `natural` length up to `cap`, sharing the spare by it. */
export function paneFill(natural: number, cap: number, grows: boolean): Fill {
  const group = (grows ? 0 : 2) + (natural > 0 ? 0 : 1);
  const weight = natural > 0 ? natural : 1;
  const free: Rise = [{ span: Infinity, slope: weight }];
  return {
    kind: "leaf",
    start: natural,
    rises: fixedFill(natural).rises.map((flat, i) => (i === group ? upTo(free, cap - natural) : flat)),
    hasHeld: false,
    groups: cap > natural ? 1 << group : 0,
  };
}

/** `fill`, capped so it never grows past `limit` (used for `fixedAcross` on a cross-axis child). */
export function capFill(fill: Fill, limit: number, maxGroup = GROUPS - 1): Fill {
  if (!Number.isFinite(limit)) return fill;
  if (fill.start >= limit) return fixedFill(limit);
  let left = limit - fill.start;
  const rises = fill.rises.map((r, i) => {
    if (i > maxGroup || !(left > 0)) return FLAT;
    const cut = upTo(r, left);
    const top = topOf(cut);
    left = Number.isFinite(top) ? Math.max(0, left - top) : 0;
    return cut;
  });
  if (!fill.hasHeld || maxGroup < GROUPS - 1) return { kind: "leaf", start: fill.start, rises, hasHeld: false, groups: maskOf(rises) };
  return { kind: "cap", start: fill.start, rises, inner: fill, limit, hasHeld: true, groups: fill.groups };
}

/** Computes and caches the net-lifted base rises for two sides along a split. */
function netBase(a: Fill, b: Fill, gutter: number, capA: number, capB: number, maxGroup: number): NetBase {
  const start = ratioFitExtent(a.start, b.start, gutter, true, capA, capB);
  const a0 = Math.max(a.start, Math.min(capA, NET_SHARE * start - gutter / 2));
  const b0 = Math.max(b.start, Math.min(capB, NET_SHARE * start - gutter / 2));
  return { start, a0, b0, risesA: liftFill(a, a0, maxGroup).rises, risesB: liftFill(b, b0, maxGroup).rises };
}

/**
 * Unified net-aware walk for two sides along a split: returns `{ start, rises }` when `targetRoom` is undefined,
 * or the first side's length at `targetRoom` when given.
 */
function walkNetAlong(
  a: Fill,
  b: Fill,
  gutter: number,
  capA: number,
  capB: number,
  targetRoom?: number,
  maxGroup = GROUPS - 1,
  pre?: NetBase,
): { readonly start: number; readonly rises: readonly Rise[] } | number {
  const base = pre ?? netBase(a, b, gutter, capA, capB, targetRoom !== undefined ? GROUPS - 1 : maxGroup);
  const { start, a0, b0 } = base;
  const remA: Seg[][] = base.risesA.map((r) => [...r]);
  const remB: Seg[][] = base.risesB.map((r) => [...r]);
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
    const dLeadSeg = segFollow ? (segFollow.slope === 0 ? segFollow.span * wLead : segFollow.span * segFollow.slope * NET_RATIO) : Infinity;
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
    else if (segFollow && segFollow.slope === 0) consumeSpan(follower[group]!, dLead / wLead);
    if (!(segFollow && segFollow.slope > 0 && dLead === dLeadSeg)) consumeRises(follower, group, dFollow, true);
    return { done: false, lead: leadNext, follow: followNext };
  };

  const rises: Rise[] = [];
  for (let i = 0; i < GROUPS; i++) {
    if (targetRoom !== undefined && !(remRoom > 0)) return x;
    if ((targetRoom === undefined && i > maxGroup) || !Number.isFinite(extent)) {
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
export function alongFill(
  a: Fill,
  b: Fill,
  gutter: number,
  net = false,
  capA = Infinity,
  capB = Infinity,
  maxGroup = GROUPS - 1,
  pre?: NetBase,
): Fill {
  const hasHeld = a.hasHeld || b.hasHeld;
  const groups = a.groups | b.groups;
  if (!net) {
    const start = a.start + b.start + gutter;
    const rises = a.rises.map((r, i) => (i <= maxGroup ? sumAlong(r, b.rises[i]!) : FLAT));
    if (!hasHeld || maxGroup < GROUPS - 1) return { kind: "leaf", start, rises, hasHeld: false, groups: maskOf(rises) };
    return { kind: "along", start, rises, a, b, gutter, net: false, capA, capB, hasHeld: true, groups };
  }
  const base = pre ?? netBase(a, b, gutter, capA, capB, maxGroup);
  const res = walkNetAlong(a, b, gutter, capA, capB, undefined, maxGroup, base) as { readonly start: number; readonly rises: readonly Rise[] };
  if (!hasHeld || maxGroup < GROUPS - 1) return { kind: "leaf", start: res.start, rises: res.rises, hasHeld: false, groups: maskOf(res.rises) };
  return { kind: "along", start: res.start, rises: res.rises, a, b, gutter, net: true, capA, capB, hasHeld: true, groups, netBase: base };
}

/** `fill`, longer by a fixed `length`. */
export function longerFill(fill: Fill, length: number, maxGroup = GROUPS - 1): Fill {
  if (length === 0) return fill;
  if (!fill.hasHeld || maxGroup < GROUPS - 1) return { kind: "leaf", start: fill.start + length, rises: fill.rises, hasHeld: false, groups: maskOf(fill.rises) };
  return { kind: "longer", start: fill.start + length, rises: fill.rises, inner: fill, taken: length, hasHeld: true, groups: fill.groups };
}

/**
 * One side holding `parts` side by side across it, drawn from `start` (none of them starts above it): each part is
 * lifted to `length` when recomposed, and the side takes the largest at each level.
 */
export function heldFill(start: number, parts: readonly Fill[], maxGroup = GROUPS - 1): Fill {
  if (parts.length === 1) return liftFill(parts[0]!, start, maxGroup);
  const flat = parts.flatMap((part) => (part.kind === "held" ? part.parts : [part]));
  const groups = flat.reduce((m, part) => m | part.groups, 0);
  let length = start;
  const rises = Array.from({ length: GROUPS }, (_, i) => {
    if (i > maxGroup || !Number.isFinite(length) || (groups & (1 << i)) === 0) return FLAT;
    let rise = FLAT;
    for (const part of flat) {
      if ((part.groups & (1 << i)) === 0) continue;
      rise = largerOf(rise, liftFill(part, length, i).rises[i]!);
    }
    length += topOf(rise);
    return rise;
  });
  if (maxGroup < GROUPS - 1) return { kind: "leaf", start, rises, hasHeld: false, groups: maskOf(rises) };
  return { kind: "held", start, rises, parts: flat, hasHeld: true, groups };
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
