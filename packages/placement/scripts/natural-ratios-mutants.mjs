/**
 * Start ratios from natural sizes (`naturalRatios`, `splitLeast` in src/tiling/natural.ts, src/tiling/spare/) and
 * their red controls: each mutant breaks one part of a rule, and a named assertion in
 * test/tiling-natural-ratios.test.ts has to fail on it. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/natural-ratios-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/natural-ratios-mutants.mjs 1 3        these
 *   node scripts/natural-ratios-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";
import { placed } from "./placed.mjs";

const TEST_FILE = "test/tiling-natural-ratios.test.ts";
const natural = "src/tiling/natural.ts";
const spare = "src/tiling/spare";
const layout = "src/tiling/layout";
const decision = "src/tiling/split-decision.ts";

const MUTANTS = [
  // The one order, and the spare.
  {
    n: 1,
    what: "natural-fits: spare given to a pane that doesn't grow",
    patches: [[spare, "const group = (grows ? 0 : 2) + (natural > 0 ? 0 : 1);", "const group = natural > 0 ? 0 : 1;"]],
    by: [TEST_FILE, /natural-fits: the spare by the growing natural sizes/],
  },
  {
    n: 2,
    what: "natural-shape-free: spare shared by the sides' natural sizes, not by the growing panes'",
    patches: [
      [natural, "return held(firstOfRoom(room, heldFill(lowA, [claimsA.fill]), heldFill(lowB, [claimsB.fill])));", "return held(lowA + shareOf(room - lowA - lowB, lowA, lowB));"],
    ],
    by: [TEST_FILE, /natural-shape-free: pane/],
  },
  {
    n: 3,
    what: "natural-short: shared in proportion to the natural sizes, not by the same share given up",
    patches: [[natural, "return held(lowA + shareOf(room - lowA - lowB, highA - lowA, highB - lowB));", "return held(shareOf(room, highA, highB));"]],
    by: [TEST_FILE, /natural-short: a/],
  },
  {
    n: 4,
    what: "pin-last-in-outer: a pin gives in the natural tier",
    patches: [[natural, "(c: Claims): number => c.least, (c: Claims): number => c.pin, ", "(c: Claims): number => c.least, "]],
    by: [TEST_FILE, /pin-last-in-outer: the (natural sizes give, the pin nothing|pin is cut only)/],
  },
  {
    n: 5,
    what: "left-alone: a ratio for a split under which nothing asks",
    patches: [[natural, "if (!claimsA.asks && !claimsB.asks) return undefined;", ""]],
    by: [TEST_FILE, /left-alone: no ratio for/],
  },
  {
    n: 6,
    what: "natural-net: the net left out of the solve",
    patches: [[natural, "ratioBounds(extent, gutter, a, b);", "ratioBounds(extent, gutter, { ...a, net: false }, b);"]],
    by: [TEST_FILE, /natural-net: the ratio/],
  },
  {
    n: 7,
    what: "drawn-as-solved: the net left out of the solve",
    patches: [[natural, "ratioBounds(extent, gutter, a, b);", "ratioBounds(extent, gutter, { ...a, net: false }, b);"]],
    by: [TEST_FILE, /drawn-as-solved: drawn at its ratio/],
  },
  {
    n: 8,
    what: "natural-skips-fixed: a ratio for a split a pin decides",
    patches: [[natural, 'if (fixed && decideSplit(extent, gutter, undefined, a, b).step !== "squeezed") return undefined;', ""]],
    by: [TEST_FILE, /natural-skips-fixed: a pinned split/],
  },
  {
    n: 9,
    what: "natural-reads-no-ratio: a stored ratio read",
    patches: [[natural, "return (length + gutter / 2) / extent;", "return Math.min((length + gutter / 2) / extent, node.ratio ?? 1);"]],
    by: [TEST_FILE, /natural-reads-no-ratio/],
  },
  {
    n: 10,
    what: "natural-absent-byte-equal: a natural size read by the ordinary layout",
    patches: [[layout, "let d = decideSplit(extent, gutter, tree.ratio, a, b);", 'let d = decideSplit(extent, gutter, "natural" in ctx.options ? 0.5 : tree.ratio, a, b);']],
    by: [TEST_FILE, /natural-absent-byte-equal: naturals in the options/],
  },
  {
    n: 11,
    what: "natural-one-least: the least size read from the floors",
    patches: [[natural, "const least = Math.max(need, leastOf(layout.min, node.pane, tree)[dimOf(axis)]);", "const least = need;"]],
    by: [TEST_FILE, /natural-one-least/],
  },
  {
    n: 12,
    what: "least-short: the least sizes' tier left out",
    patches: [[natural, "(c: Claims): number => c.least, (c: Claims): number => c.pin, ", ""]],
    by: [TEST_FILE, /least-short: a/],
  },
  {
    n: 13,
    what: "natural-squeeze: a short room halved, not shared by the needs",
    patches: [[natural, "if (nA + nB > room) return shareOf(room, nA, nB);", "if (nA + nB > room) return room / 2;"]],
    by: [TEST_FILE, /natural-squeeze: a/],
  },
  {
    n: 14,
    what: "drawn-as-solved: a folded side asks for its open pane alone, without the spine",
    patches: [[natural, "const taken = alongIt ? open.taken : 0;", "const taken = 0;"]],
    by: [TEST_FILE, /drawn-as-solved: a folded side asks for its open pane and the spine/],
  },

  {
    n: 24,
    what: "natural-absent-byte-equal: the ordinary layout moved, where least sizes beside a pin don't fit",
    patches: [[decision, "(a + b > 0 ? (amount * a) / (a + b) : amount / 2);", "amount / 2;"]],
    by: [TEST_FILE, /natural-absent-byte-equal: as before/],
  },

  // A pinned split in a short room.
  {
    n: 15,
    what: "natural-pinned-short-room: no ratio for a pinned split in a short room",
    patches: [[natural, 'if (fixed && decideSplit(extent, gutter, undefined, a, b).step !== "squeezed") return undefined;', "if (fixed) return undefined;"]],
    by: [TEST_FILE, /natural-pinned-short-room: the squeeze by needs/],
  },
  {
    n: 16,
    what: "natural-pinned-short-room: a ratio for a split a kept length decides",
    patches: [[natural, '.step !== "squeezed") return undefined;', '.step === "fixed") return undefined;']],
    by: [TEST_FILE, /natural-pinned-short-room: a kept side/],
  },

  // Caps.
  {
    n: 17,
    what: "natural-max-cap: the spare shared without the caps, so a capped growing pane's spills onto the pane beside it",
    patches: [[spare, "(i === group ? upTo(free, cap - natural) : flat)", "(i === group ? free : flat)"]],
    by: [TEST_FILE, /natural-max-cap: (nothing to the pane that doesn't grow|the capped pane at its cap)/],
  },
  {
    n: 18,
    what: "natural-max-cap: a natural size over the cap",
    patches: [[natural, "paneFill(Math.min(Math.max(least, asked), cap), cap, takes)", "paneFill(Math.max(least, asked), cap, takes)"]],
    by: [TEST_FILE, /natural-max-cap: a natural size over its cap reads as the cap/],
  },
  {
    n: 19,
    what: "natural-max-cap: with both sides at their caps, the first held at its cap",
    patches: [[natural, "return effCapA + shareOf(surplus, wA, wB);", "return effCapA;"]],
    by: [TEST_FILE, /natural-max-cap: (shared by the caps|surplus by the caps)/],
  },

  // Nested collapsed panes.
  {
    n: 20,
    what: "natural-nested-kept: a kept pane counted where no pane grows",
    patches: [[natural, "fill: fixedFill(fixed.length), asks, flex: 0 };", "fill: paneFill(fixed.length, Infinity, false), asks, flex: 0 };"]],
    by: [TEST_FILE, /natural-nested-kept: (A|B) at its length|natural-nested-kept: the open pane takes the rest/],
  },
  {
    n: 21,
    what: "natural-nested-kept: a kept pane counted as asking",
    patches: [[natural, "const asks = !single && claimsOf(child, axis, split).asks;", "const asks = claimsOf(child, axis, split).asks;"]],
    by: [TEST_FILE, /natural-nested-kept: (only the outer split has a ratio|nothing asks)/],
  },

  // The least length.
  {
    n: 22,
    what: "split-least: a pin counted at its length",
    patches: [[natural, "return usable(fixed) && fixed.keep ? fixed.length : least(child);", "return usable(fixed) ? fixed.length : least(child);"]],
    by: [TEST_FILE, /split-least: by the rule/],
  },
  {
    n: 23,
    what: "split-least: a split's own gap and the handle ignored",
    patches: [[natural, "return side(node.a) + needs.gutter(node) + side(node.b);", "return side(node.a) + px(options.gap) + side(node.b);"]],
    by: [TEST_FILE, /split-least: by the rule/],
  },
  {
    n: 25,
    what: "natural-max-cap: net growth omitted from alongFill",
    patches: [[natural, "const along = alongFill(a.fill, b.fill, gutter, net, capA, capB);", "const along = alongFill(a.fill, b.fill, gutter);"]],
    by: [TEST_FILE, /natural-max-cap: case A grower at its cap/],
  },
  {
    n: 26,
    what: "natural-max-cap: net growth omits 1/0.95 factor",
    patches: [[spare, "pushSeg(out, dLead / wLead, wLead / NET_KEEP);", "pushSeg(out, dLead / wLead, wLead);"]],
    by: [TEST_FILE, /natural-max-cap: case C (smaller side holds 5% net|grower reaches cap under net growth)/],
  },
  {
    n: 27,
    what: "natural-nested-kept: pinned or kept master or unaxised split still reads grows and leaks asks",
    patches: [[natural, 'const single = child.kind === "pane" || child.node.axis === undefined;', 'const single = "pane" in child.node;']],
    by: [TEST_FILE, /natural-nested-kept: outer split stays left alone/],
  },
  {
    n: 28,
    what: "natural-max-cap: heldFill trims top instead of bottom, keeping capped growers active",
    patches: [[spare, "const rest = after(segs, left);", "const rest = upTo(segs, top - left);"]],
    by: [TEST_FILE, /natural-max-cap: remaining column grower shares spare equally/],
  },
  {
    n: 29,
    what: "natural-max-cap: alongFill skips pre-lifting the smaller side to the 5% net",
    patches: [[spare, "const a0 = Math.max(a.start, Math.min(capA, NET_SHARE * start - gutter / 2));", "const a0 = a.start;"]],
    by: [TEST_FILE, /natural-max-cap: case E capped non-grower stays at natural/],
  },
  {
    n: 30,
    what: "natural-max-cap: largerOf uses max slope instead of level-wise maximum",
    patches: [[spare, "pushSeg(out, span, gap > 0 || (gap === 0 && wA >= wB) ? wA : wB);", "pushSeg(out, span, Math.max(wA, wB));"]],
    by: [TEST_FILE, /natural-max-cap: cross-split (B shares spare|E not starved|dominance)/],
  },
  {
    n: 31,
    what: "natural-max-cap: firstLength skips net-aware firstOfRoom",
    patches: [
      [
        natural,
        "if (!net) return held(firstOfRoom(room, heldFill(lowA, [claimsA.fill]), heldFill(lowB, [claimsB.fill])));",
        "return held(firstOfRoom(room, heldFill(lowA, [claimsA.fill]), heldFill(lowB, [claimsB.fill])));",
      ],
    ],
    by: [TEST_FILE, /natural-max-cap: unreachable net cap/],
  },
  {
    n: 32,
    what: "natural-max-cap: acrossClaims ignores fixedAcross cap",
    patches: [[natural, "if (!(limit > 0)) return claims;", "return claims;"]],
    by: [TEST_FILE, /natural-max-cap: fixed-across (sibling B takes no spare|outer grower C takes spare)/],
  },
  {
    n: 33,
    what: "natural-max-cap: acrossClaims lowers least and pin under fixedAcross, breaking neighboring pin",
    patches: [
      [
        natural,
        "return { ...claims, fill: capFill(claims.fill, Math.max(claims.pin, limit)), flex: 0 };",
        "return { ...claims, least: Math.min(claims.least, limit), pin: Math.min(claims.pin, limit), fill: capFill(claims.fill, limit), flex: 0 };",
      ],
    ],
    by: [TEST_FILE, /natural-max-cap: fixed-across pin (B at sibling least|C keeps pin above min)/],
  },
  {
    n: 34,
    what: "natural-max-cap: heldFill does not flatten nested cross-axis contributors",
    patches: [[spare, 'if (fill.kind === "held") return heldFill(length, fill.parts, maxGroup);', 'if (fill.kind === "held") return consumeFill(fill, skip);']],
    by: [TEST_FILE, /natural-max-cap: (nested cross splits match|cross-along-cross continuous across plateau)/],
  },
  {
    n: 35,
    what: "natural-max-cap: liftFill does not recompose along-axis fills containing cross splits",
    patches: [
      [
        spare,
        "return alongFill(la, lb, fill.gutter, fill.net, fill.capA, fill.capB, maxGroup, fill.net ? { start, a0: ax, b0: by, risesA: la.rises, risesB: lb.rises } : undefined);",
        "return consumeFill(fill, skip);",
      ],
    ],
    by: [TEST_FILE, /natural-max-cap: cross-along-cross continuous across plateau/],
  },
  {
    n: 36,
    what: "natural-max-cap: sideClaims caps pinned subtree least at pin length",
    patches: [
      [
        natural,
        'const least = Math.max(base, "pane" in child.node ? Math.min(own, fixed.length) : own);',
        "const least = Math.max(base, Math.min(own, fixed.length));",
      ],
    ],
    by: [TEST_FILE, /natural-max-cap: pinned subtree (C at sibling least|preserves neighboring pin)/],
  },
  {
    n: 37,
    what: "natural-max-cap: rideNet strips leading plateau zeros instead of preserving them",
    patches: [[spare, "consumeRises(follower, group, dFollow, true);", "consumeRises(follower, group, dFollow, false);"]],
    by: [TEST_FILE, /natural-max-cap: net plateau continuous across cap/],
  },
  {
    n: 38,
    what: "natural-max-cap: firstLength ignores nested base lengths when floors are absent",
    patches: [[natural, "const baseA = Math.max(nA, claimsA.base);", "const baseA = nA;"]],
    by: [TEST_FILE, /natural-max-cap: floorless short-room grouping/],
  },
  {
    n: 39,
    what: "natural-max-cap: surplus beyond caps weights by total cap instead of flexible cap",
    patches: [[natural, "const wA = claimsA.flex + claimsB.flex > 0 ? claimsA.flex : effCapA;", "const wA = effCapA;"]],
    by: [TEST_FILE, /natural-max-cap: surplus beyond caps grouping/],
  },
  {
    n: 40,
    what: "natural-max-cap: consumeRises drops leading plateau zeros in later growth groups",
    patches: [[spare, "if (keepLeadingZero) idx++;", "if (keepLeadingZero && g === from) idx++;"]],
    by: [TEST_FILE, /natural-max-cap: net plateau continuous across growth groups/],
  },
  {
    n: 41,
    what: "natural-max-cap: acrossClaims keeps flex weight under fixedAcross",
    patches: [
      [
        natural,
        "return { ...claims, fill: capFill(claims.fill, Math.max(claims.pin, limit)), flex: 0 };",
        "return { ...claims, fill: capFill(claims.fill, Math.max(claims.pin, limit)) };",
      ],
    ],
    by: [TEST_FILE, /natural-max-cap: fixed-across unreachable cap keeps surplus unchanged/],
  },
];

await runMutants({ startVitest, packagePath: "packages/placement", mutants: placed(MUTANTS) });
