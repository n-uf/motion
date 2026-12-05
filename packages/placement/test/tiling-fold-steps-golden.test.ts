/**
 * ./tiling, the fold's steps and count rule against their golden corpus (test/fixtures/tiling-fold-steps.json.gz,
 * written by scripts/tiling-fold-golden.mjs from the planner they were ported from): every step list it asked for, and
 * every split it judged, over its whole fold population, give the same answer here, to the bit. One test per family
 * of trees.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { Axis, Side } from "../src/side";
import type { FixedLength, Split, SplitOptions } from "../src/tiling";
import type { SplitFold } from "../src/tiling/fold";
import { countRule, FoldSteps, leastKeeping, type FoldForm, type FoldStep } from "../src/tiling/fold-steps";

type Num = number | "Infinity";
type Call = [path: string, axis: Axis, boundary: string | null, rails: Side[], form: FoldForm, cross: Num, counted: Num];
interface Group {
  readonly family: string;
  readonly case: number;
  readonly tree: Split<number>;
  readonly gap: number;
  readonly handle: number;
  readonly spine: number;
  readonly floors: Record<string, Record<Axis, Record<string, number>>>;
  readonly pins: Record<string, { x?: number; y?: number; keep?: true }>;
  readonly empty: number[];
  readonly queries: [...Call, [Num, number][]][];
  readonly judged: {
    readonly split: string;
    readonly calls: [Call, Call, Call];
    readonly extent: number;
    readonly gutter: number;
    readonly middle: number;
    readonly result: "fold" | [number, number, number];
    readonly leastKeeping: [number, number] | null;
  }[];
}

const corpus = JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/tiling-fold-steps.json.gz", import.meta.url))).toString()) as {
  source: string;
  groups: Group[];
};
const generator = readFileSync(new URL("../scripts/tiling-fold-golden.mjs", import.meta.url), "utf8");
const num = (n: Num): number => (n === "Infinity" ? Infinity : n);
const other = (axis: Axis): Axis => (axis === "x" ? "y" : "x");

/** A group's tree with its host answering from the corpus's tables, and a replay of one call. */
function host(group: Group): { steps: FoldSteps<number>; run: (call: Call) => readonly FoldStep[] } {
  const nodeOf = new Map<string, Split<number>>();
  const pathOf = new Map<Split<number>, string>();
  const walk = (node: Split<number>, path: string): void => {
    nodeOf.set(path, node);
    pathOf.set(node, path);
    if (!("pane" in node)) {
      walk(node.a, `${path}a`);
      walk(node.b, `${path}b`);
    }
  };
  walk(group.tree, "");
  const path = (node: Split<number>): string => {
    const p = pathOf.get(node);
    if (p === undefined) throw new Error("a node outside the tree");
    return p;
  };
  const options: SplitOptions<number> = {
    gap: group.gap,
    handle: group.handle,
    fixed: (child, axis): FixedLength | undefined => {
      const pin = group.pins[path(child)];
      const length = pin?.[axis];
      return length === undefined ? undefined : { length, keep: pin?.keep === true };
    },
    fixedAcross: (child, axis) => group.pins[path(child)]?.[other(axis)],
  };
  const fold: SplitFold<number> = {
    floor: (node, axis, split) => {
      const v = group.floors[path(node)]?.[axis][split === null ? "" : path(split)];
      if (v === undefined) throw new Error(`no floor for ${path(node)} along ${axis} at ${split === null ? "none" : path(split)}`);
      return v;
    },
    spine: group.spine,
    order: [],
    weight: (pane) => (group.empty.includes(pane) ? 0 : 1),
  };
  const steps = new FoldSteps(group.tree, options, fold);
  const at = (p: string): Split<number> => {
    const node = nodeOf.get(p);
    if (node === undefined) throw new Error(`no node at ${p}`);
    return node;
  };
  const run = ([p, axis, boundary, rails, form, cross, counted]: Call): readonly FoldStep[] =>
    steps.steps(at(p), axis, boundary === null ? null : at(boundary), new Set(rails), form, num(cross), num(counted));
  return { steps, run };
}

const asData = (steps: readonly FoldStep[]): [number, number][] => steps.map((s) => [s.length, s.panes]);

/** Every difference between the corpus and this code over a family's groups, and how many answers were compared. */
function replay(family: string): { compared: number; differ: string[] } {
  let compared = 0;
  const differ: string[] = [];
  for (const group of corpus.groups.filter((g) => g.family === family)) {
    const { run } = host(group);
    for (const query of group.queries) {
      const want = query[7].map(([l, n]): [number, number] => [num(l), n]);
      const got = asData(run(query.slice(0, 7) as Call));
      compared += 1;
      if (JSON.stringify(got) !== JSON.stringify(want)) differ.push(`case ${group.case} steps ${JSON.stringify(query.slice(0, 7))}: ${JSON.stringify(got)}`);
    }
    for (const j of group.judged) {
      const [a, b, folded] = j.calls.map(run) as [readonly FoldStep[], readonly FoldStep[], readonly FoldStep[]];
      const got = countRule(a, b, folded, j.extent, j.gutter, j.middle);
      const data = got === "fold" ? "fold" : [got.panes, got.a, got.b];
      const keeping = got === "fold" ? null : [leastKeeping(a, got.a), leastKeeping(b, got.b)];
      compared += 1;
      if (JSON.stringify(data) !== JSON.stringify(j.result) || JSON.stringify(keeping) !== JSON.stringify(j.leastKeeping)) {
        differ.push(`case ${group.case} split "${j.split}": ${JSON.stringify(data)} ${JSON.stringify(keeping)}`);
      }
    }
  }
  return { compared, differ };
}

describe("./tiling: the fold's steps and count rule equal their golden corpus", () => {
  it("names its source, the generator's, and holds the whole population", () => {
    const named = /const SOURCE = "([^"]+)";/.exec(generator)?.[1];
    expect(named, "the generator names a commit").toMatch(/^hypr-tiling [0-9a-f]{40}$/);
    expect(corpus.source, "the corpus's source is the generator's").toBe(named);
    expect(corpus.groups.length, "totals: trees and configs").toBe(547);
    expect(corpus.groups.reduce((n, g) => n + g.queries.length, 0), "totals: step lists").toBe(34_138);
    expect(corpus.groups.reduce((n, g) => n + g.judged.length, 0), "totals: judged splits").toBe(10_698);
  });

  it.each([
    ["plain", 10_000],
    ["pins and floors", 2_000],
    ["groups", 500],
    ["master", 200],
    ["collapsed", 500],
    ["all-fit", 5],
    ["outer-squeeze", 5],
    ["row-of-three", 5],
    ["one-rail", 5],
    ["two-rows", 5],
  ])("%s", (family, least) => {
    const { compared, differ } = replay(family);
    expect(compared, `${family}: answers compared`).toBeGreaterThan(least);
    expect(differ.slice(0, 5), `${family}: differences (${differ.length})`).toEqual([]);
  });
});
