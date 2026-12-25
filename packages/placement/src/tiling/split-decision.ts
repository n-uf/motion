/**
 * One split's decision: given its extent, its gutter, its stored ratio and what each side needs, how long each side
 * is along the split, and the ratio in effect. `layoutSplitTree` makes it for every split; a host that draws or stores a
 * split itself makes the same one. See docs/placement.md, Entry: tiling.
 */

/** A px number: finite and above 0, else 0. */
const px = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) && v > 0 ? v : 0);

/** A cap px number: finite and above 0, else Infinity (uncapped). @internal */
export const capPx = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) && v > 0 ? v : Infinity);

/** A ratio: clamped to 0..1; one that is not finite is 0.5. */
const unit = (v: number | undefined): number => (v === undefined || !Number.isFinite(v) ? 0.5 : Math.min(1, Math.max(0, v)));

/** Where the net is on, each side needs at least this share of the extent, less half the gutter. */
const NET_SHARE = 0.05;

/**
 * The needs fit within this share of the extent: a parent lands a nested split at exactly its need, and float error
 * may tip the sum over it by an ulp. Both sides of every boundary give the same lengths within this slack.
 */
const FIT = 1e-9;

/**
 * A side's fixed length along its split. A **kept** length (`keep`) is exact: it is cut only by its box, the extent
 * less the gutter, never by its sibling's need, it decides its split over a fixed length that is not kept, and it is
 * its pane's need. A fixed length that is not kept is honoured between the two needs: no shorter than its own side's
 * need, no longer than what its sibling's need leaves (the extent less the gutter and that need). A host that wants a
 * length under a pane's floor honoured reports the pane's need as at most the length.
 */
export interface FixedLength {
  readonly length: number;
  readonly keep?: boolean;
}

/** Which step of the ladder decided a split. */
export type SplitStep = "no-room" | "kept" | "fixed" | "ratio" | "squeezed";

/** One side of a split as its decision reads it: the layout's own inputs. */
export interface SplitSide {
  /**
   * The least length the side lands at where its split fits: a layout's own number is `SplitGeometry.needs` (the
   * side's floor as this split measures it, its kept length, or a nested split's need). Leave it out on both sides of
   * a split with no floors. `splitNeed` is a tree's need laid out alone, which is not a side's. A need that is not
   * finite and above 0 counts as 0, but a side that has one (NaN included) makes the split one with floors: the gap
   * rule no longer applies.
   */
  readonly need?: number;
  /** False where the side's floor said `net: false`; either side's false takes the net off the split. */
  readonly net?: boolean;
  /** The side's fixed length along the split. */
  readonly fixed?: FixedLength;
  /**
   * The side's least size along the split (`SplitOptions.min`; a nested side's is its panes' along it and the gutters,
   * the largest of theirs across it), read where a fixed length that is not kept decides the split (there the length is
   * honoured only after its sibling has its least size) and as a defensive lower bound on `max` in Step 4. Under the
   * side's need it counts as the need; left out, it is the need.
   */
  readonly least?: number;
  /**
   * The side's upper cap along the split (`SplitOptions.max`): finite and above 0, else uncapped (`Infinity`).
   * Applied on ratio-decided splits (Step 4) after floors and `net`; never shrinks below `need` or `least`, and never
   * overrides a `fixed` or `kept` pin. Where both sides are capped and `effCapA + effCapB < room`, the ratio decides
   * between `[effCapA, room - effCapB]` so both sides get at least their cap with no hole.
   */
  readonly max?: number;
}

/** What one split does: each side's length along it, the ratio in effect, the step that decided, whether it has a divider. */
export interface SplitDecision {
  readonly a: number;
  readonly b: number;
  /** The ratio in effect: the middle of the gutter lies at the split's start plus the extent times this. */
  readonly ratio: number;
  readonly step: SplitStep;
  /** True where no fixed length decides the split: its gutter is a divider. */
  readonly divider: boolean;
}

const usableFixed = (f: FixedLength | undefined): FixedLength | undefined => (f && Number.isFinite(f.length) && f.length > 0 ? f : undefined);

/**
 * The least extent at which a split that a ratio decides fits its two needs: both needs and the gutter; where the net
 * is on and that extent's 5 % (less half the gutter) is above the smaller need, the extent at which the net's length
 * (bounded by that side's effective cap) and the larger need fit, `min((larger + g/2) / 0.95, capLower + larger + g)`.
 * At that extent `decideSplit` lands both sides at their needs (the smaller one at the net's bounded length).
 * Continuous where the two meet. For the needs of a split tree, not exported.
 */
export function ratioFitExtent(needA: number, needB: number, gutter: number, net: boolean, capA?: number, capB?: number): number {
  const g = px(gutter);
  const a = px(needA);
  const b = px(needB);
  const aLower = a <= b;
  const lower = aLower ? a : b;
  const upper = aLower ? b : a;
  const plain = lower + upper + g;
  if (!net || NET_SHARE * plain - g / 2 <= lower) return plain;
  const capLower = Math.max(lower, capPx(aLower ? capA : capB));
  // The smaller need is under the net: E − g = min(NET_SHARE·E − g/2, capLower) + upper. The larger is then never under it.
  return Math.min((upper + g / 2) / (1 - NET_SHARE), capLower + upper + g);
}

/** The first side's part of `amount` shared in proportion to `a : b`; half of it where both are 0. @internal */
export const shareOf = (amount: number, a: number, b: number): number => (a + b > 0 ? (amount * a) / (a + b) : amount / 2);

/**
 * The bounds a split that a ratio decides lands its sides in, on an extent `E` with a gutter `g`: each side's effective
 * cap (`max(need, least, max)`) and its need raised by the net (`decideSplit`, step 4). @internal
 */
export function ratioBounds(E: number, g: number, a: SplitSide, b: SplitSide): { readonly nA: number; readonly nB: number; readonly effCapA: number; readonly effCapB: number; readonly net: boolean } {
  const floors = a.need !== undefined || b.need !== undefined;
  const needA = px(a.need);
  const needB = px(b.need);
  const capA = capPx(a.max);
  const capB = capPx(b.max);
  const net = floors && a.net !== false && b.net !== false;
  const rawNet = net ? Math.max(0, NET_SHARE * E - g / 2) : 0;
  const effCapA = Math.max(needA, px(a.least), capA);
  const effCapB = Math.max(needB, px(b.least), capB);
  const nA = Math.max(needA, Math.min(rawNet, effCapA));
  const nB = Math.max(needB, Math.min(rawNet, effCapB));
  return { nA, nB, effCapA, effCapB, net };
}

/**
 * One split's decision, the ladder, tested in this order (E the extent, g the gutter, room = E − g):
 *
 * 0. **No floors, no fixed length and no cap** (no side has a `need`, a usable `fixed` or a usable `max`): the gap
 *    rule. The middle of the gutter sits at `E × ratio`; a side too short for half the gutter is 0, and a 0-long second
 *    side may start up to half a gutter past the end.
 * 1. **No room** (E under g): both sides are 0, and the ratio is 0.5.
 * 2. **Kept**: a kept length decides over one that is not kept (the first kept side, else the second). It takes
 *    `min(length, room)`, whatever its sibling needs; the other side takes the rest. Two kept lengths take
 *    `min(first, room)` and `min(second, room − first)`, and what is left stays empty.
 * 3. **Fixed**: else the first side with a usable fixed length (above 0, finite; an unusable first lets the second
 *    decide) claims the room after the needs and the least sizes: each side's need, then each side's least size
 *    (`least`, the fixed side's capped at its length), then the length; the sibling takes the rest. So the fixed side
 *    takes `min(max(length, own need), room − least of its sibling)`, and where the two least sizes don't fit, the room
 *    above the needs is shared in proportion to each side's least less its need. Where the two needs don't fit the
 *    room, it is a short room (step 5), whatever the length: the length claims nothing there. Outside a short room the
 *    stored ratio is never read.
 * 4. **Ratio**: else each effective cap is `max(need, least, max)` (floors and least sizes always beat caps). Where
 *    floors are present and the net is on (neither side's `net` is false), each need is first raised to
 *    `min(0.05 × E − g/2, effCap)` (caps alone never enable the net, and the net never inflates above `effCap`). When
 *    `effCapA + effCapB >= room`, the ratio is clamped so each side lands within `[max(nA, room − effCapB),
 *    min(room − nB, effCapA)]`. When both sides are capped with surplus (`effCapA + effCapB < room`), the ratio is
 *    clamped to `[effCapA, room − effCapB]` so both sides get at least their cap with no hole.
 * 5. **Squeezed**, a short room: where the needs (raised by the net, in step 4 only) and the gutter don't fit the
 *    extent, the ratio still decides between them. The first side takes `clamp(E × ratio − g/2, room − needB, needA)`:
 *    no side gets more than its need, or less than its sibling's need leaves. The ratio in effect is the one drawn, so
 *    a host that stores it after a divider drag stores what it draws.
 *
 * Every step is continuous in the extent: changing it by d changes no side by more than d. At `E = g` both sides are
 * 0; the step is the ratio, or the short room where a side needs more than 0.
 */
export function decideSplit(extent: number, gutter: number, ratio: number | undefined, a: SplitSide, b: SplitSide): SplitDecision {
  const g = px(gutter);
  const E = Number.isFinite(extent) ? extent : 0;
  const fa = usableFixed(a.fixed);
  const fb = usableFixed(b.fixed);
  const floors = a.need !== undefined || b.need !== undefined;
  const capA = capPx(a.max);
  const capB = capPx(b.max);
  const hasCap = capA < Infinity || capB < Infinity;
  const lead = fa?.keep ? fa : fb?.keep ? fb : (fa ?? fb);
  if (!lead && !floors && !hasCap) {
    // The gap rule, exactly as it always was, on the extent as given (an infinite or NaN one included).
    const r = unit(ratio);
    return { a: Math.max(0, extent * r - g / 2), b: Math.max(0, extent * (1 - r) - g / 2), ratio: r, step: "ratio", divider: true };
  }
  if (E < g * (1 - FIT)) return { a: 0, b: 0, ratio: 0.5, step: "no-room", divider: !lead };
  const needA = px(a.need);
  const needB = px(b.need);
  if (!(E > 0)) {
    const step: SplitStep = lead ? (lead.keep ? "kept" : "fixed") : needA + needB > 0 ? "squeezed" : "ratio";
    return { a: 0, b: 0, ratio: 0.5, step, divider: !lead };
  }
  const room = Math.max(0, E - g);
  const at = (lengthA: number): number => (lengthA + g / 2) / E;
  const sides = (lengthA: number, step: SplitStep, divider: boolean): SplitDecision => {
    const la = Math.min(room, Math.max(0, lengthA));
    return { a: la, b: Math.max(0, room - la), ratio: at(la), step, divider };
  };
  /**
   * A short room: the ratio decides between what each side's need leaves the other, `clamp(E·r − g/2, room − nB, nA)`.
   * The clamp is taken on the ratio, as a split a ratio decides takes it, so the ratio in effect read back is a fixed
   * point to the bit: the ratio given where the clamp is not active, else the bound.
   */
  const short = (nA: number, nB: number, divider: boolean): SplitDecision => {
    const r = Math.max(at(room - nB), Math.min(at(nA), unit(ratio)));
    const d = sides(E * r - g / 2, "squeezed", divider);
    return d.a === E * r - g / 2 ? { ...d, ratio: r } : d;
  };
  if (lead) {
    const first = lead === fa;
    if (fa?.keep && fb?.keep) {
      const la = Math.min(fa.length, room);
      return { a: la, b: Math.min(fb.length, room - la), ratio: at(la), step: "kept", divider: false };
    }
    if (lead.keep) {
      const length = Math.min(lead.length, room);
      return sides(first ? length : room - length, "kept", false);
    }
    const own = first ? needA : needB;
    const other = first ? needB : needA;
    if (own + other > room + FIT * E) return short(needA, needB, false);
    // The least sizes come before the length: the fixed side's capped at its length, each at least its need.
    const ownLeast = Math.max(own, Math.min(px(first ? a.least : b.least), lead.length));
    const otherLeast = Math.max(other, px(first ? b.least : a.least));
    const over = ownLeast - own + (otherLeast - other);
    const length =
      ownLeast + otherLeast > room && over > 0
        ? own + shareOf(Math.max(0, room - own - other), ownLeast - own, otherLeast - other)
        : Math.min(Math.max(lead.length, own), room - otherLeast);
    return sides(first ? length : room - length, "fixed", false);
  }
  const { nA, nB, effCapA, effCapB } = ratioBounds(E, g, a, b);
  if (nA + nB > room + FIT * E) return short(nA, nB, true);
  if (effCapA + effCapB < room) {
    const lo = (effCapA + g / 2) / E;
    const hi = Math.max(lo, (room - effCapB + g / 2) / E);
    const r = Math.min(Math.max(unit(ratio), lo), hi);
    return { a: Math.max(0, E * r - g / 2), b: Math.max(0, E * (1 - r) - g / 2), ratio: r, step: "ratio", divider: true };
  }
  const loLen = Math.max(nA, room - effCapB);
  const hiLen = Math.max(loLen, Math.min(room - nB, effCapA));
  const lo = (loLen + g / 2) / E;
  const hi = effCapA === Infinity ? Math.max(lo, 1 - (nB + g / 2) / E) : Math.max(lo, (hiLen + g / 2) / E);
  const r = Math.min(Math.max(unit(ratio), lo), hi);
  return { a: Math.max(0, E * r - g / 2), b: Math.max(0, E * (1 - r) - g / 2), ratio: r, step: "ratio", divider: true };
}
