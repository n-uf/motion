/** Shared by the solver tests: seeded states of the three models, each with the solver that lays them out. */
import type { Point, Rect } from "../index";
import type { PlacementLayout, PlacementRefusal, PlacementSolver } from "../src/solver";
import { scrollingStrip, type Strip, type StripColumn, type StripOptions } from "../src/strip";
import { columns, grid, masterStack, orderSolver, panesOf, splitSolver, splitTreeOps, type OrderLayout, type OrderOptions, type SplitFold, type StackedSplit, type TilingDragOptions } from "../src/tiling";
import { shuffle } from "./stack-fixture";
import { randomTree, seeded, uniform } from "./tiling-fixture";

export const AREA: Rect = { x: 12, y: 8, width: 900, height: 560 };

/** One model over its seeded states, its own types left behind: a test here knows no model. */
export interface Model {
  readonly name: string;
  readonly solver: PlacementSolver<unknown, unknown, unknown>;
  readonly states: readonly unknown[];
}

const model = <S, K, P, L extends PlacementLayout<K>, R extends PlacementRefusal>(name: string, solver: PlacementSolver<S, K, P, L, R>, states: readonly S[]): Model => ({ name, solver, states });

/** Seeded strips of 2 to 6 columns, 80 to 420 px wide, some of them stacks. */
export function strips(seed: number, count: number): Strip<string>[] {
  const rnd = seeded(seed);
  return Array.from({ length: count }, () => {
    const n = 2 + Math.floor(rnd() * 5);
    let next = 0;
    const pane = (): string => `p${next++}`;
    return {
      columns: Array.from({ length: n }, (_, i): StripColumn<string> => {
        const panes = rnd() < 0.4 ? [pane(), pane(), pane()].slice(0, 2 + Math.floor(rnd() * 2)) : [pane()];
        return { id: `c${i}`, width: 80 + Math.floor(rnd() * 340), panes, ...(rnd() < 0.5 ? { active: panes[Math.floor(rnd() * panes.length)]! } : {}) };
      }),
    };
  });
}

/** Withholds a join into, and an insert left of, every other column. */
const allows: NonNullable<StripOptions<string>["allows"]> = (place) => place.kind === "append" || Number(place.column.slice(1)) % 2 === 0 || place.kind === "swap" || (place.kind === "insert" && place.side === "right");

const orders = (seed: number, count: number): (readonly string[])[] => {
  const rnd = seeded(seed);
  return Array.from({ length: count }, () => shuffle(rnd, ["a", "b", "c", "d", "e", "f", "g"].slice(0, 2 + Math.floor(rnd() * 6))));
};
const ordered = (name: string, arrange: OrderLayout, options: OrderOptions, seed: number): Model => model(name, orderSolver<string>(arrange, options), orders(seed, 6));

const splits = (seed: number, count: number, axis: number): StackedSplit<number>[] => {
  const rnd = seeded(seed);
  return Array.from({ length: count }, (_, i) => {
    const split = randomTree(rnd, 2 + Math.floor(rnd() * 4), { axis, id: 0.5, gap: 0.2, master: axis === 1 ? 0 : 0.1 });
    const active = panesOf(split)[0]!;
    return { split, ...(i % 2 === 0 ? { stacks: [{ id: "s", members: [active, 90, 91], active }] } : {}) };
  });
};
const ops = splitTreeOps<number>({ bar: 22, tab: () => 60 });
const fold: SplitFold<number> = { floor: (_node, axis) => (axis === "x" ? 210 : 130), spine: 16, order: [0, 1, 2, 3, 4], segmentFloor: 30 };
const splitOf = (options: Partial<TilingDragOptions<StackedSplit<number>, number>> = {}) => splitSolver<StackedSplit<number>, number>({ ops, area: AREA, gap: 6, min: uniform(50), ...options });

/** The strip: as it comes, and stacking, with an end to append to and places the host withholds. Both run past the area. */
export const stripModels: readonly Model[] = [
  model("strip", scrollingStrip<string>({ gap: 8 }), strips(3, 6)),
  model("strip that stacks, with an end and withheld places", scrollingStrip<string>({ gap: 8, stacks: true, append: 60, allows }), strips(5, 8)),
];
export const orderModels: readonly Model[] = [ordered("masterStack", masterStack, { gap: 8, ratio: 0.6 }, 11), ordered("columns", columns, { gap: 6 }, 12), ordered("grid", grid, {}, 13)];
export const splitModels: readonly Model[] = [model("split tree", splitOf(), splits(21, 6, 0.8)), model("folding split tree", splitOf({ fold, railOffset: () => 7 }), splits(22, 8, 1))];
export const MODELS: readonly Model[] = [...stripModels, ...orderModels, ...splitModels];

/** The points of an `n` by `n` grid over a convex shape's box that lie strictly inside it. */
export function pointsIn(shape: readonly Point[], n: number): Point[] {
  const [xs, ys] = [shape.map((p) => p.x), shape.map((p) => p.y)];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  const grid = Array.from({ length: n * n }, (_, i) => ({ x: left + ((i % n) + 0.5) * (width / n), y: top + (Math.floor(i / n) + 0.5) * (height / n) }));
  return grid.filter((p) => {
    const sides = shape.map((a, i) => {
      const b = shape[(i + 1) % shape.length]!;
      return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    });
    return sides.every((v) => v > 1e-3) || sides.every((v) => v < -1e-3);
  });
}
