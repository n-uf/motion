/**
 * Per-pane maximum size caps (`SplitOptions.max`, `SplitSide.max`, `SplitGeometry.caps` in
 * src/tiling/split-decision.ts, src/tiling/layout/, src/tiling/fold-plan/, src/tiling/fold-steps.ts) and their
 * red controls: each mutant breaks one part of a rule, and a named assertion in test/tiling-max-size.test.ts has to
 * fail on it. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/max-size-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/max-size-mutants.mjs 1 3        these
 *   node scripts/max-size-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";
import { placed } from "./placed.mjs";

const TEST_FILE = "test/tiling-max-size.test.ts";
const decision = "src/tiling/split-decision.ts";
const layout = "src/tiling/layout";
const foldPlan = "src/tiling/fold-plan";
const foldSteps = "src/tiling/fold-steps.ts";

const MUTANTS = [
  // P-C1 red controls.
  {
    n: 1,
    what: "P-C1 (a): drop both caps when effCapA + effCapB < room (breaks continuity and both-capped surplus)",
    patches: [
      [
        decision,
        `  if (effCapA + effCapB < room) {
    const lo = (effCapA + g / 2) / E;
    const hi = Math.max(lo, (room - effCapB + g / 2) / E);
    const r = Math.min(Math.max(unit(ratio), lo), hi);
    return { a: Math.max(0, E * r - g / 2), b: Math.max(0, E * (1 - r) - g / 2), ratio: r, step: "ratio", divider: true };
  }`,
        `  if (effCapA + effCapB < room) {
    const r = unit(ratio);
    return { a: Math.max(0, E * r - g / 2), b: Math.max(0, E * (1 - r) - g / 2), ratio: r, step: "ratio", divider: true };
  }`,
      ],
    ],
    by: [TEST_FILE, /both-capped surplus|continuous leaving capA \+ capB === room/],
  },
  {
    n: 2,
    what: "P-C1 (b): apply raw 5% net without bounding by effCap",
    patches: [
      [
        decision,
        `  const nA = Math.max(needA, Math.min(rawNet, effCapA));
  const nB = Math.max(needB, Math.min(rawNet, effCapB));`,
        `  const nA = Math.max(needA, rawNet);
  const nB = Math.max(needB, rawNet);`,
      ],
    ],
    by: [TEST_FILE, /5% net never inflates a capped side above effCap|capped side a <= effCapA/],
  },
  {
    n: 3,
    what: "P-C1 (c): let max override need (breaks floor priority)",
    patches: [
      [
        decision,
        `  const effCapA = Math.max(needA, px(a.least), capA);
  const effCapB = Math.max(needB, px(b.least), capB);`,
        `  const effCapA = capA;
  const effCapB = capB;`,
      ],
    ],
    by: [TEST_FILE, /max < need: floor wins over max|a >= nA/],
  },
  {
    n: 4,
    what: "P-C1 (d): leave Step 0 gap rule active when only max is passed",
    patches: [[decision, "if (!lead && !floors && !hasCap) {", "if (!lead && !floors) {"]],
    by: [TEST_FILE, /max-only without floor still enforces cap|capped side a <= effCapA/],
  },
  {
    n: 5,
    what: "P-C1 (e): drop defensive least floor inside decideSplit Step 4",
    patches: [
      [
        decision,
        `  const effCapA = Math.max(needA, px(a.least), capA);
  const effCapB = Math.max(needB, px(b.least), capB);`,
        `  const effCapA = Math.max(needA, capA);
  const effCapB = Math.max(needB, capB);`,
      ],
    ],
    by: [TEST_FILE, /direct decideSplit: least wins over max/],
  },

  // P-C2 red controls.
  {
    n: 6,
    what: "P-C2 (a): treat 0 as a 0 px cap instead of uncapped",
    patches: [
      [
        decision,
        "export const capPx = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) && v > 0 ? v : Infinity);",
        "export const capPx = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) && v >= 0 ? v : Infinity);",
      ],
    ],
    by: [TEST_FILE, /invalid max values equal omitting max|invalid or omitted max is bit-identical/],
  },
  {
    n: 7,
    what: "P-C2 (b): aggregate cross-axis splits with Math.min instead of Math.max",
    patches: [
      [
        layout,
        "return Math.max(ownNeed, this.capWithin(node.a, axis, split), this.capWithin(node.b, axis, split));",
        "return Math.max(ownNeed, Math.min(this.capWithin(node.a, axis, split), this.capWithin(node.b, axis, split)));",
      ],
    ],
    by: [TEST_FILE, /mixed capped\+uncapped cross-axis row stays uncapped|homogeneous cross-axis row caps at Math\.max/],
  },
  {
    n: 8,
    what: "P-C2 (c): omit capLower in ratioFitExtent (breaks splitNeed exactness under net)",
    patches: [
      [
        decision,
        "return Math.min((upper + g / 2) / (1 - NET_SHARE), capLower + upper + g);",
        "return (upper + g / 2) / (1 - NET_SHARE);",
      ],
    ],
    by: [TEST_FILE, /splitNeed matches exact unsqueezed threshold with net bounded by effCap|capped splitNeed is strictly below/],
  },
  {
    n: 9,
    what: "P-C2 (d): report [Infinity, Infinity] instead of null on SplitGeometry.caps when both sides are uncapped",
    patches: [
      [
        layout,
        "const caps: readonly [number, number] | null = sideCaps !== null && (sideCaps[0] < Infinity || sideCaps[1] < Infinity) ? sideCaps : null;",
        "const caps: readonly [number, number] | null = sideCaps;",
      ],
    ],
    by: [TEST_FILE, /both sides uncapped along row axis => caps is null|mixed capped\+uncapped cross-axis row stays uncapped|invalid max leaves caps null/],
  },

  // P-C3 red controls.
  {
    n: 10,
    what: "P-C3 (a): omit max in aimedRatio",
    patches: [
      [
        layout,
        `      ...(max ? { max: max[i] } : {}),`,
        "",
      ],
    ],
    by: [TEST_FILE, /aimedRatio with max keeps capped pane 0 at 100 px|aimedRatio with max leaves left's stored ratio/],
  },
  {
    n: 11,
    what: "P-C3 (b): fail to raise leaf cap to >= min in Needs.cap",
    patches: [
      [
        layout,
        "      if (this.min && this.tree) c = Math.max(c, leastOf(this.min, node.pane, this.tree)[dim]);",
        "",
      ],
    ],
    by: [TEST_FILE, /max < min under floor < min never causes spurious drop refusal|pane with max < min lands >= min/],
  },
  {
    n: 12,
    what: "P-C3 (c): drop no-ratchet write guard in solveAndWrite (overwrites unaffected capped splits)",
    patches: [
      [
        layout,
        'if (d.step === "squeezed" || !(Math.abs(d.ratio - before.ratio) <= 1e-9)) ctx.options.aim!.read.add(tree);',
        "ctx.options.aim!.read.add(tree);",
      ],
    ],
    by: [TEST_FILE, /unaffected capped split retains its exact stored ratio/],
  },

  // P-C4 red controls.
  {
    n: 13,
    what: "P-C4 (a): omit max from layOutKept (kept splits ignore chosenCap)",
    patches: [
      [
        foldPlan,
        "const caps: readonly [number, number] | undefined = options.max ? [sideCapOf(decided.a, axis, node), sideCapOf(decided.b, axis, node)] : undefined;",
        "const caps: readonly [number, number] | undefined = undefined;",
      ],
    ],
    by: [TEST_FILE, /kept root reads order-independent chosenCap|kept root obeys chosenCap/],
  },
  {
    n: 14,
    what: "P-C4 (b): compute folded-split chosenCap from only the open side instead of Math.max over both sides",
    patches: [
      [
        foldPlan,
        `      for (const side of ["a", "b"] as const) {
        const { layout, decided: open } = decided.sides[side];
        cap = Math.max(cap, alongIt ? chosenCap(open, axis, node) + layout.taken : chosenCap(open, axis, boundary));
      }`,
        `      const { layout, decided: open } = decided.sides[decided.open];
      cap = alongIt ? chosenCap(open, axis, node) + layout.taken : chosenCap(open, axis, boundary);`,
      ],
    ],
    by: [TEST_FILE, /kept root reads order-independent chosenCap|flipping asymmetric-cap spine moves nothing/],
  },
  {
    n: 15,
    what: "P-C4 (c): filter FoldSteps by max (causes spurious folds when max < fold.floor)",
    patches: [
      [
        foldSteps,
        'if (isPane(node) || "pane" in node) return [{ length: this.floor(node, axis, boundary), panes: this.weight(node) }];',
        'if (isPane(node) || "pane" in node) { const f = this.floor(node, axis, boundary); const c = "pane" in node ? this.options.max?.(node.pane, node)?.[axis === "x" ? "width" : "height"] : undefined; return [{ length: c !== undefined && c > 0 && c < f ? Infinity : f, panes: this.weight(node) }]; }',
      ],
    ],
    by: [TEST_FILE, /max < fold\.floor never triggers extra folds/],
  },
];

await runMutants({ startVitest, packagePath: "packages/placement", mutants: placed(MUTANTS) });
