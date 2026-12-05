/**
 * Writes test/fixtures/tiling-fold-steps.json.gz: the golden corpus of the tiling fold's steps and count rule
 * (src/tiling/fold-steps.ts), read from the fold planner it was ported from. Run once, by hand, against a read-only
 * copy of that planner's package; the corpus is committed and test/tiling-fold-steps-golden.test.ts replays it.
 *
 *   node scripts/tiling-fold-golden.mjs <planner package dir>
 *
 * Generated from hypr-tiling at cebe15509c329a01d791d6436589a2c72cd94ff6 (packages/hypr-tiling: engine/split-fit.ts,
 * engine/fold-plan.ts, the fold population in __tests__/helpers/fold-population.ts), copied with `git archive` and its
 * installed node_modules linked beside it. Nothing of that package is committed here: only this script and its output.
 *
 * What it records, per tree and config of the population (every size planned once with the source planner):
 * - the tree as a `Split<number>` (panes keyed by slot in reading order, as that package maps its trees), each node
 *   named by its path from the root (`""`, then `a`/`b` per step down);
 * - the host's answers as tables: each pane's fold floor per axis and measuring split (every ancestor, and none), each
 *   node's pin per axis (for `fixed` and `fixedAcross`), the panes that show nothing (weight 0), gap, handle, spine;
 * - every step list the planner asked for (its step memo after planning every size), each as the arguments of one
 *   call and its answer, each answer checked again here against a fresh call of the source;
 * - every split the planner judged: the three step lists the count rule read, its extent, gutter and middle, its
 *   answer, and `leastKeeping` of each side at the kept pair.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { registerTsHooks } from "../../../scripts/ts-hooks.mjs";

const SOURCE = "hypr-tiling cebe15509c329a01d791d6436589a2c72cd94ff6";
const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, "../test/fixtures/tiling-fold-steps.json.gz");

const dir = process.argv[2];
if (!dir) {
  console.error("usage: node scripts/tiling-fold-golden.mjs <planner package dir>");
  process.exit(2);
}
registerTsHooks();
const from = (path) => import(pathToFileURL(resolve(dir, path)).href);
const fit = await from("engine/split-fit.ts");
const plan = await from("engine/fold-plan.ts");
const sizing = await from("engine/pane-sizing.ts");
const pop = await from("__tests__/helpers/fold-population.ts");
const { TILING_DEFAULT_FOLD_SPINE_PX } = await from("engine/types.ts");

const AXIS = { width: "x", height: "y" };
const inf = (n) => (n === Number.POSITIVE_INFINITY ? "Infinity" : n);

/** The tree as a `Split<number>`, every node's path, and the tables the host answers from. */
function mapTree(tree, config) {
  const fold = config.fold;
  const rules = fit.foldStepRules(config, fold);
  const pathOf = new Map();
  const nodeOf = new Map();
  const ancestors = new Map();
  const floors = {};
  const pins = {};
  const empty = [];
  let slots = 0;
  const map = (node, path, above) => {
    pathOf.set(node, path);
    nodeOf.set(path, node);
    ancestors.set(node, above);
    const pin = {};
    for (const dim of ["width", "height"]) {
      const px = sizing.pinPx(node, dim);
      if (px != null) pin[AXIS[dim]] = px;
    }
    if (Object.keys(pin).length > 0) pins[path] = node.kind === "leaf" && node.collapsed === true ? { ...pin, keep: true } : pin;
    if (node.kind !== "split") {
      const key = slots++;
      if (node.kind === "group" && !node.members.some((m) => m.id === node.activeMemberId)) empty.push(key);
      return { pane: key };
    }
    const out = { id: node.id, a: map(node.first, `${path}a`, [...above, node]), b: map(node.second, `${path}b`, [...above, node]) };
    out.axis = node.axis === "horizontal" ? "x" : "y";
    if (node.layoutMode === "master") {
      out.ratio = node.ratio;
      out.master = {};
      if (node.masterCount !== undefined) out.master.count = node.masterCount;
      if (node.masterOrientation !== undefined) out.master.side = node.masterOrientation;
    } else {
      out.ratio = node.ratio;
      if (node.gapPx != null) out.gap = node.gapPx;
    }
    return out;
  };
  const split = map(tree, "", []);
  // Every pane the steps can reach (a leaf, a group, a master split; never inside a master split), each axis, each
  // measuring split it can be asked at: none, or any split above it.
  const panes = (node, inMaster) => {
    if (inMaster) return;
    if (node.kind !== "split" || node.layoutMode === "master") {
      const path = pathOf.get(node);
      floors[path] = {};
      for (const dim of ["width", "height"]) {
        const byBoundary = { "": rules.paneFloorPx(node, dim, null) };
        for (const b of ancestors.get(node)) byBoundary[pathOf.get(b)] = rules.paneFloorPx(node, dim, b);
        floors[path][AXIS[dim]] = byBoundary;
      }
      if (node.kind === "split") for (const child of [node.first, node.second]) panes(child, true);
      return;
    }
    panes(node.first, false);
    panes(node.second, false);
  };
  panes(tree, false);
  const spine = fold.spineSizePx != null && Number.isFinite(fold.spineSizePx) && fold.spineSizePx > 0 ? fold.spineSizePx : TILING_DEFAULT_FOLD_SPINE_PX;
  return { split, pathOf, nodeOf, rules, floors, pins, empty, spine };
}

/** One step-list call as data: `[path, axis, boundary path | null, rails, form, cross, counted]`. */
const call = (m, node, dim, boundary, rails, form, cross, counted) => [
  m.pathOf.get(node),
  AXIS[dim],
  boundary == null ? null : m.pathOf.get(boundary),
  [...rails].sort(),
  form,
  inf(cross),
  inf(counted),
];
const steps = (list) => list.map((s) => [inf(s.lengthPx), s.panes]);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** The family a seeded tree stands for: the first of its features, by how much each changes the count. */
function familyOf(tree) {
  const has = (test) => {
    const walk = (n) => test(n) || (n.kind === "split" && (walk(n.first) || walk(n.second)));
    return walk(tree);
  };
  if (has((n) => n.kind === "split" && n.layoutMode === "master")) return "master";
  if (has((n) => n.kind === "leaf" && n.collapsed === true)) return "collapsed";
  if (has((n) => n.kind === "group")) return "groups";
  if (has((n) => n.sizing != null || n.minBBoxPx != null || n.resizeFloor != null || (n.kind === "split" && (n.minPaneSizePx != null || n.gapPx != null)))) {
    return "pins and floors";
  }
  return "plain";
}

const groups = [];
let checked = 0;
for (const c of pop.population()) {
  for (const config of c.configs) {
    const m = mapTree(c.tree, config);
    const judged = [];
    const memo = fit.foldStepMemoFor(c.tree, config);
    // The source planner's own rule, spied: the same three step lists, read again here, give the same answer.
    const judge = (input) => {
      const answer = plan.judgeSplitByCount(input);
      const { split, rect, rails, rules } = input;
      const dim = split.axis === "horizontal" ? "width" : "height";
      const across = dim === "width" ? "height" : "width";
      const extent = Math.max(0, rect[dim]);
      const gutter = fit.splitGutterPx(split, config);
      const [firstEdge, secondEdge] = split.axis === "horizontal" ? ["left", "right"] : ["top", "bottom"];
      const onEdge = (edge) => (rails.has(edge) ? new Set([edge]) : new Set());
      const cross = Math.max(0, input.crossMaxPx);
      const acrossPx = Math.max(0, rect[across]);
      const sideAcross = (side) => {
        const pin = sizing.pinPx(side, across);
        return pin == null ? acrossPx : Math.min(pin, acrossPx);
      };
      const q = [
        [split.first, dim, split, onEdge(firstEdge), "any", cross, sideAcross(split.first)],
        [split.second, dim, split, onEdge(secondEdge), "any", cross, sideAcross(split.second)],
        [split, dim, null, rails, "folded", cross, acrossPx],
      ];
      const [a, b, f] = q.map(([node, d, bnd, r, form, x, n]) => fit.subtreeFoldSteps(node, d, bnd, r, rules, input.memo, form, x, n));
      const middle = extent / 2 - gutter / 2;
      const counted = fit.countRule(a, b, f, extent, gutter, middle);
      const mine = counted === "fold" ? "fold" : { firstPx: counted.firstPx, secondPx: counted.secondPx };
      if (!same(mine, answer)) throw new Error(`${c.index} ${split.id}: the spied rule disagrees with the source's`);
      judged.push({
        split: m.pathOf.get(split),
        calls: q.map(([node, d, bnd, r, form, x, n]) => call(m, node, d, bnd, r, form, x, n)),
        extent,
        gutter,
        middle,
        result: counted === "fold" ? "fold" : [counted.panes, counted.firstPx, counted.secondPx],
        leastKeeping: counted === "fold" ? null : [fit.leastKeepingPx(a, counted.firstPx), fit.leastKeepingPx(b, counted.secondPx)],
      });
      return answer;
    };
    for (const area of c.sizes) plan.resolveFoldPlanWith(judge, c.tree, area, config, null, []);
    // Every step list the planner asked for, as a call; each answered again by the source with a fresh memo.
    const fresh = new Map();
    const byId = new Map([...m.nodeOf.values()].filter((n) => n.kind === "split").map((n) => [n.id, n]));
    const queries = [];
    for (const [node, byKey] of memo) {
      for (const [key, answer] of byKey) {
        const parts = key.split("|");
        const dim = parts[0];
        const boundary = parts[1] === "" ? null : byId.get(parts[1]);
        let args;
        if (parts.length === 2) args = [node, dim, boundary, new Set(), "any", Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
        else {
          const rails = new Set(parts[2] === "" ? [] : parts[2].split(","));
          const form = parts[3];
          // The bound across is in the key only where it is read past the rails; elsewhere a node pinned across keeps
          // the rails the key holds at a bound no longer than its pin.
          const acrossPin = sizing.countedPinPx(node, dim === "width" ? "height" : "width");
          const cross = parts[4] !== "" ? Number(parts[4]) : form === "any" && rails.size > 0 && acrossPin != null ? acrossPin : Number.POSITIVE_INFINITY;
          args = [node, dim, boundary, rails, form, cross, Number(parts[5])];
        }
        const again = fit.subtreeFoldSteps(args[0], args[1], args[2], args[3], m.rules, fresh, args[4], args[5], args[6]);
        if (!same(steps(again), steps(answer))) throw new Error(`${c.index}: ${key} at ${m.pathOf.get(node)} does not replay`);
        checked += 1;
        queries.push([...call(m, ...args), steps(answer)]);
      }
    }
    groups.push({
      family: c.family === "seeded" ? familyOf(c.tree) : c.family,
      case: c.index,
      tree: m.split,
      gap: config.gapPx,
      handle: config.handleSizePx,
      spine: m.spine,
      floors: m.floors,
      pins: m.pins,
      empty: m.empty,
      queries,
      judged,
    });
  }
}

const corpus = { source: SOURCE, groups };
const json = JSON.stringify(corpus);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, gzipSync(json, { level: 9 }));
const count = (key) => groups.reduce((n, g) => n + g[key].length, 0);
const families = {};
for (const g of groups) families[g.family] = (families[g.family] ?? 0) + 1;
console.log(`${groups.length} trees and configs, ${count("queries")} step lists (${checked} replayed), ${count("judged")} judged splits`);
console.log(`families: ${JSON.stringify(families)}`);
console.log(`${OUT}: ${json.length} bytes of JSON, gzipped`);
