/**
 * ./tiling, `layoutSplitTree` with a fold against its golden corpus (test/fixtures/tiling-fold-golden.json.gz, written
 * by scripts/tiling-fold-golden.mjs from the planner it was ported from): every tree and config of its fold population,
 * at every size, with every shown pane first in the order, gives the same open panes, kept splits (with the needs
 * chosen), folds and spines, to 1e-6 px; and every sideways fold's flip preview is the layout with the order "its
 * target, then every pane open in the drawn layout, then the drawn order" (the drawn order picks the sides of the folds
 * inside the side the flip opens, where no pane was open). One test per family of trees, and one for the previews.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { Rect } from "../index";
import type { Axis, Side } from "../src/side";
import { layoutSplitTree, panesOf, type FixedLength, type MinLength, type Split, type SplitFold, type SplitLayout, type SplitOptions } from "../src/tiling";

type R = [number, number, number, number];
interface Data {
  readonly panes: [number, R][];
  readonly splits: [string, R, number, [number, number] | null][];
  readonly folds: {
    id: string;
    axis: Axis;
    open: "a" | "b";
    edge: Side;
    rect: R;
    openRect: R;
    spine: R;
    rail: R;
    railOf: number;
    parent: number | null;
    panes: number[];
    target: number | null;
  }[];
}
interface Group {
  readonly family: string;
  readonly case: number;
  readonly tree: Split<number>;
  readonly gap: number;
  readonly handle: number;
  readonly spine: number;
  readonly floor: Record<string, Record<Axis, Record<string, MinLength>>>;
  readonly fixed: Record<string, Partial<Record<Axis, FixedLength>>>;
  readonly across: Record<string, Partial<Record<Axis, number>>>;
  readonly foldFloor: Record<string, Record<Axis, Record<string, number>>>;
  readonly empty: number[];
  readonly sizes: { area: R; plans: { order: number[]; targetOrder: number[]; layout: Data; flips: { fold: number; layout: Data }[] }[] }[];
}

const corpus = JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/tiling-fold-golden.json.gz", import.meta.url))).toString()) as {
  source: string;
  layouts: Group[];
};
const generator = readFileSync(new URL("../scripts/tiling-fold-golden.mjs", import.meta.url), "utf8");

const rect = ([x, y, width, height]: R): Rect => ({ x, y, width, height });
const close = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-6;
const sameRect = (a: Rect | undefined, b: R): boolean => a !== undefined && close(a.x, b[0]) && close(a.y, b[1]) && close(a.width, b[2]) && close(a.height, b[3]);

/** A group's host: its options and fold answer from the corpus's tables, made once (so the step memo is shared). */
function host(group: Group): { options: SplitOptions<number>; fold: Omit<SplitFold<number>, "order"> } {
  const pathOf = new Map<Split<number>, string>();
  const walk = (node: Split<number>, path: string): void => {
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
    floor: (child, axis, split) => {
      const v = group.floor[path(child)]?.[axis][path(split)];
      if (v === undefined) throw new Error(`no floor for ${path(child)} along ${axis} at ${path(split)}`);
      return v;
    },
    fixed: (child, axis) => group.fixed[path(child)]?.[axis],
    fixedAcross: (child, axis) => group.across[path(child)]?.[axis],
  };
  const fold = {
    floor: (node: Split<number>, axis: Axis, split: Split<number> | null): number => {
      const v = group.foldFloor[path(node)]?.[axis][split === null ? "" : path(split)];
      if (v === undefined) throw new Error(`no fold floor for ${path(node)} along ${axis}`);
      return v;
    },
    spine: group.spine,
    weight: (pane: number): 0 | 1 => (group.empty.includes(pane) ? 0 : 1),
  };
  return { options, fold };
}

/** Where `got` differs from the source's layout `want`, as text; none when they agree. */
function differences(got: SplitLayout<number>, want: Data, empty: readonly number[]): string[] {
  const out: string[] = [];
  const shows = (pane: number): boolean => !empty.includes(pane);
  const open = [...got.panes.keys()].filter(shows).sort();
  if (JSON.stringify(open) !== JSON.stringify(want.panes.map(([k]) => k).sort())) out.push(`open panes ${JSON.stringify(open)}`);
  for (const [key, r] of want.panes) if (!sameRect(got.panes.get(key), r)) out.push(`pane ${key}`);
  if (got.splits.size !== want.splits.length) out.push(`splits ${got.splits.size} of ${want.splits.length}`);
  for (const [id, r, ratio, needs] of want.splits) {
    const g = got.splits.get(id);
    if (!g || !sameRect(g.rect, r) || !close(g.ratio, ratio)) out.push(`split ${id}`);
    // A master split has no needs in the source's plan: it is not decided as two sides.
    else if (needs !== null && (!g.needs || !close(g.needs[0], needs[0]) || !close(g.needs[1], needs[1]))) {
      out.push(`split ${id} needs ${JSON.stringify(g.needs)}`);
    }
  }
  if (got.folds.length !== want.folds.length) out.push(`folds ${got.folds.length} of ${want.folds.length}`);
  want.folds.forEach((w, i) => {
    const g = got.folds[i];
    if (!g) return;
    const same =
      g.id === w.id &&
      g.axis === w.axis &&
      g.open === w.open &&
      g.edge === w.edge &&
      sameRect(g.rect, w.rect) &&
      sameRect(g.openRect, w.openRect) &&
      sameRect(g.spine, w.spine) &&
      sameRect(g.rail, w.rail) &&
      g.railOf === w.railOf &&
      g.parent === w.parent &&
      JSON.stringify(g.panes.filter(shows)) === JSON.stringify(w.panes) &&
      g.target === w.target;
    if (!same) out.push(`fold ${i} (${w.id})`);
    // The source drew no rect per pane on a spine, so `spines` is checked against the fold's spine it did draw: its
    // panes that show, and only they, each a segment of it, the first at its start and the last at its end.
    const parts = w.panes.map((pane) => got.spines.get(pane));
    const along = w.axis === "x" ? 1 : 0;
    const start = w.spine[along];
    const end = w.spine[along] + w.spine[along + 2]!;
    const at = (r: Rect, n: 0 | 1): number => (along === 1 ? r.y + n * r.height : r.x + n * r.width);
    const first = parts[0];
    const last = parts[parts.length - 1];
    const tiled = parts.every((r) => r !== undefined) && (first === undefined || (close(at(first, 0), start) && close(at(last!, 1), end)));
    if (!tiled || g.panes.some((pane) => !shows(pane) && got.spines.has(pane))) out.push(`spines of fold ${i} (${w.id})`);
  });
  return out;
}

/** Lays out every case of `family` (or every flip preview) and returns how many were compared and what differed. */
function replay(family: string): { compared: number; differ: string[] } {
  let compared = 0;
  const differ: string[] = [];
  for (const group of corpus.layouts.filter((g) => family === "previews" || g.family === family)) {
    const { options, fold } = host(group);
    for (const { area, plans } of group.sizes) {
      for (const p of plans) {
        const drawn = layoutSplitTree(group.tree, rect(area), { ...options, fold: { ...fold, order: p.order, targetOrder: p.targetOrder } });
        if (family !== "previews") {
          compared += 1;
          const d = differences(drawn, p.layout, group.empty);
          if (d.length > 0) differ.push(`case ${group.case} ${area.join("x")} order ${JSON.stringify(p.order)}: ${d.join(", ")}`);
          continue;
        }
        for (const flip of p.flips) {
          // The flip: its target first, then every pane open in the drawn layout, then the drawn order.
          const target = drawn.folds[flip.fold]?.target;
          if (target === undefined || target === null) {
            differ.push(`case ${group.case}: no target for fold ${flip.fold}`);
            continue;
          }
          const open = panesOf(group.tree).filter((pane) => drawn.panes.has(pane));
          const turned = layoutSplitTree(group.tree, rect(area), {
            ...options,
            fold: { ...fold, order: [target, ...open, ...p.order], targetOrder: [target, ...p.targetOrder] },
          });
          compared += 1;
          const d = differences(turned, flip.layout, group.empty);
          if (d.length > 0) differ.push(`case ${group.case} ${area.join("x")} flip ${flip.fold}: ${d.join(", ")}`);
        }
      }
    }
  }
  return { compared, differ };
}

describe("./tiling: layoutSplitTree with a fold equals its golden corpus", () => {
  it("names its source, the generator's", () => {
    const named = /const SOURCE = "([^"]+)";/.exec(generator)?.[1];
    expect(named, "the generator names a commit").toMatch(/^hypr-tiling [0-9a-f]{40}$/);
    expect(corpus.source, "the corpus's source is the generator's").toBe(named);
    const plans = corpus.layouts.flatMap((g) => g.sizes.flatMap((s) => s.plans));
    expect(corpus.layouts.length, "totals: trees and configs").toBe(547);
    expect(plans.length, "totals: layouts").toBe(14_221);
    expect(plans.reduce((n, p) => n + p.flips.length, 0), "totals: flip previews").toBe(8_755);
  });

  it.each([
    ["plain", 8_000],
    ["pins and floors", 1_500],
    ["groups", 400],
    ["master", 300],
    ["collapsed", 800],
    ["all-fit", 3],
    ["outer-squeeze", 6],
    ["row-of-three", 6],
    ["one-rail", 16],
    ["two-rows", 24],
    ["previews", 8_000],
  ])("%s", (family, least) => {
    const { compared, differ } = replay(family);
    expect(compared, `${family}: layouts compared`).toBeGreaterThanOrEqual(least);
    expect(differ.slice(0, 5), `${family}: differences (${differ.length})`).toEqual([]);
  });
});
