/**
 * ./tiling, each pane's least size in a drag: "A drop breaks no pane" (a place is refused `fit` only for a pane it
 * makes smaller than it is now and smaller than its least size, and the refusal says which, where and by how much),
 * "What can fit, does" (the panes give way through the whole tree, no further than each is owed), "The result holds
 * still" (the committed tree laid out again changes nothing), and the case of a thin band.
 *
 * Scenes: panes with boxes from 40 to 180 px (strips, ordinary, large), boxes in one dimension and in both, collapsed
 * panes (a 40 px title bar along their axis, pinned there), pinned panes, nested splits, areas larger than, equal to
 * and smaller than the tree's least size, and two ordinary floor regimes: "chrome" (every pane's floor 40 px, no net,
 * the boxes read by drops alone) and "body" (the floor is the box). Some scenes fold.
 */
import { describe, expect, it } from "vitest";
import type { Rect, Size } from "../index";
import {
  dropFits,
  layOutChange,
  layoutSplitTree,
  panesOf,
  splitNeed,
  splitTreeOps,
  tilingDrag,
  type MinLength,
  type Split,
  type SplitFold,
  type StackedSplit,
  type TilingDragOptions,
  type TilingHeld,
  type TilingRefusal,
} from "../src/tiling";
import { under } from "../src/geometry";
import { laySplitTree } from "../src/tiling/layout";
import { randomTree, seeded } from "./tiling-fixture";

type K = number;
type Tree = StackedSplit<K>;
const ops = splitTreeOps<K>();
const EPS = 1e-6;
const SIDES = ["left", "right", "top", "bottom"] as const;
type Kind = "swap" | "beside" | "join";
type Regime = "chrome" | "body";

const dim = (axis: "x" | "y"): "width" | "height" => (axis === "x" ? "width" : "height");

interface Scene {
  readonly tree: Tree;
  readonly box: ReadonlyMap<K, Size>;
  /** A pane's kept length and the axis it is kept along (a pin, or a collapsed pane's title bar). */
  readonly pins: ReadonlyMap<K, { readonly axis: "x" | "y"; readonly length: number }>;
  readonly regime: Regime;
  readonly options: TilingDragOptions<Tree, K>;
}

/** A random box: a strip, an ordinary pane, a large one, one declared in one dimension only, or a collapsed pane. */
function boxOf(rnd: () => number): { box: Size; collapsed: boolean } {
  const u = (a: number, b: number): number => Math.round(a + rnd() * (b - a));
  const r = rnd();
  if (r < 0.2) return { box: { width: u(120, 180), height: u(40, 62) }, collapsed: false };
  if (r < 0.55) return { box: { width: u(80, 120), height: u(80, 120) }, collapsed: false };
  if (r < 0.75) return { box: { width: u(140, 180), height: u(140, 180) }, collapsed: false };
  if (r < 0.9) return { box: rnd() < 0.5 ? { width: 40, height: u(60, 160) } : { width: u(60, 160), height: 40 }, collapsed: false };
  return { box: { width: u(80, 120), height: 40 }, collapsed: true };
}

/** The axis of the split right above `pane` in `split`, or null. */
function parentAxis(split: Split<K> | null, pane: K): "x" | "y" | null {
  if (!split || "pane" in split) return null;
  if (("pane" in split.a && split.a.pane === pane) || ("pane" in split.b && split.b.pane === pane)) return split.axis ?? null;
  return parentAxis(split.a, pane) ?? parentAxis(split.b, pane);
}

function scene(rnd: () => number, regime: Regime, scale: number, fold: boolean): Scene {
  const n = 3 + Math.floor(rnd() * 5);
  const split = randomTree(rnd, n, { axis: 1, noRatio: 0.1 });
  const box = new Map<K, Size>();
  const pins = new Map<K, { axis: "x" | "y"; length: number }>();
  for (const pane of panesOf(split)) {
    const b = boxOf(rnd);
    box.set(pane, b.box);
    const axis = parentAxis(split, pane);
    if (b.collapsed && axis === "y") pins.set(pane, { axis: "y", length: 40 });
    else if (!b.collapsed && axis && rnd() < 0.08) pins.set(pane, { axis, length: Math.round(b.box[dim(axis)] + rnd() * 60) });
  }
  const floor =
    regime === "chrome"
      ? (): MinLength => ({ min: 40, net: false })
      : (child: Split<K>, axis: "x" | "y"): MinLength => ({ min: "pane" in child ? box.get(child.pane)![dim(axis)] : 0 });
  const fixed = (child: Split<K>, axis: "x" | "y") => {
    if (!("pane" in child)) return undefined;
    const pin = pins.get(child.pane);
    return pin && pin.axis === axis ? { length: pin.length, keep: true } : undefined;
  };
  const gap = 6;
  const handle = 2;
  const least = { width: splitNeed(split, "x", { gap, handle, floor: (c, a) => ({ min: "pane" in c ? box.get(c.pane)![dim(a)] : 0, net: false }), fixed }), height: splitNeed(split, "y", { gap, handle, floor: (c, a) => ({ min: "pane" in c ? box.get(c.pane)![dim(a)] : 0, net: false }), fixed }) };
  const area: Rect = { x: 0, y: 0, width: Math.max(200, Math.round(least.width * scale)), height: Math.max(160, Math.round(least.height * scale)) };
  const foldOpt: SplitFold<K> | undefined = fold
    ? { floor: (node, axis) => ("pane" in node ? Math.max(40, box.get(node.pane)![dim(axis)]) : 40), spine: 14, order: panesOf(split) }
    : undefined;
  const options: TilingDragOptions<Tree, K> = { ops, area, gap, handle, min: (k) => box.get(k)!, floor, fixed, ...(foldOpt ? { fold: foldOpt } : {}) };
  return { tree: { split }, box, pins, regime, options };
}

function* scenes(seed: number, count: number, opts: { fold?: boolean; regimes?: readonly Regime[] } = {}): Generator<Scene> {
  const rnd = seeded(seed);
  const regimes = opts.regimes ?? ["chrome", "body"];
  for (let i = 0; i < count; i++) yield scene(rnd, regimes[i % regimes.length]!, [1.4, 1, 0.8][i % 3]!, opts.fold ?? false);
}

/** Every place of a drag of `subject`: a swap, the four sides and a join on every other pane. */
const placesOf = (tree: Tree, subject: K): TilingHeld<K>[] =>
  panesOf(tree.split)
    .filter((k) => k !== subject)
    .flatMap((at): TilingHeld<K>[] => [{ kind: "swap", at }, ...SIDES.map((side): TilingHeld<K> => ({ kind: "beside", at, side })), { kind: "join", at }]);

const otherRefusal = (r: TilingRefusal<K> | null): boolean => r !== null && r.code !== "fit";

/** One drag's places, with what each check reads: the changed tree (made here, apart from the drag), the owed sizes and the verdict. */
function* casesOf(s: Scene) {
  for (const subject of panesOf(s.tree.split)) {
    const drag = tilingDrag(s.tree, { kind: "pane", pane: subject }, s.options);
    const now = (k: K): Rect | undefined => drag.lift.layout.get(k);
    const owed = (k: K): Size => {
      const b = s.box.get(k)!;
      const r = now(k);
      return r ? { width: Math.min(b.width, r.width), height: Math.min(b.height, r.height) } : b;
    };
    for (const held of placesOf(s.tree, subject)) {
      if (held.kind === "home") continue;
      const a = drag.after(held);
      if (otherRefusal(a.refusal)) continue;
      const sub = { kind: "pane", pane: subject } as const;
      const changed = ops.normalize!(held.kind === "swap" ? ops.swap(s.tree, sub, held.at) : held.kind === "beside" ? ops.beside(drag.base.tree, sub, held.at, held.side, { kind: "half" }) : ops.join!(drag.base.tree, sub, held.at, undefined));
      yield { subject, held, at: held.at, kind: held.kind, a, drag, changed, owed, now };
    }
  }
}

/** Whether what each pane is owed, summed up the tree (`splitNeed` with the owed lengths as floors), fits the area: apart from the drag. */
function owedFits(s: Scene, changed: Tree, owed: (k: K) => Size): boolean {
  const floor = (c: Split<K>, axis: "x" | "y"): MinLength => ({ min: "pane" in c ? owed(c.pane)[dim(axis)] : 0, net: false });
  const opts = { gap: s.options.gap, handle: s.options.handle, floor, fixed: s.options.fixed };
  return splitNeed(changed.split, "x", opts) <= s.options.area.width + EPS && splitNeed(changed.split, "y", opts) <= s.options.area.height + EPS;
}

/** Whether every pane's box, summed up the tree, fits the area. */
function boxesFit(s: Scene, changed: Tree): boolean {
  return owedFits(s, changed, (k) => s.box.get(k)!);
}

/** The panes of `layout` short of what they are owed, as `[pane, dimension]`, in `order` (then the layout's). */
function shortIn(layout: ReadonlyMap<K, Rect>, owed: (k: K) => Size, order: readonly K[]): [K, "width" | "height"][] {
  const out: [K, "width" | "height"][] = [];
  for (const k of new Set([...order, ...layout.keys()])) {
    const r = layout.get(k);
    if (!r) continue;
    const o = owed(k);
    if (under(r.width, o.width)) out.push([k, "width"]);
    else if (under(r.height, o.height)) out.push([k, "height"]);
  }
  return out;
}

const plainOptions = (s: Scene) => ({ gap: s.options.gap, handle: s.options.handle, floor: s.options.floor, fixed: s.options.fixed, ...(s.options.fold ? { fold: s.options.fold } : {}) });

/** The host's floors with each pane's owed length as its floor (the net as the host's floor says; a split node 0). */
const owedFloorOf =
  (s: Scene, owed: (k: K) => Size) =>
  (c: Split<K>, axis: "x" | "y", at: Split<K>): MinLength => {
    const net = s.options.floor!(c, axis, at).net;
    return { min: "pane" in c ? owed(c.pane)[dim(axis)] : 0, ...(net === undefined ? {} : { net }) };
  };

/** `split` with every split node given an id of its own (`n0`, `n1`, …), so a layout reports each one's ratio. */
function withIds(split: Split<K>): Split<K> {
  let next = 0;
  const go = (n: Split<K>): Split<K> => ("pane" in n ? n : { ...n, id: `n${next++}`, a: go(n.a), b: go(n.b) });
  return go(split);
}

/**
 * The layout the rules commit for `changed` (no fold), rebuilt here from `layoutSplitTree` alone, apart from
 * `layOutChange`: the ordinary layout where it gives every pane what it is owed; else the solve (each split classed by
 * the host's options, the ratio aimed at the owed floors where that class reads one), its ratio written into every
 * split whose ratio it read and the tree does not store, and the result laid out with the host's options.
 */
function committedApart(s: Scene, changed: Tree, owed: (k: K) => Size): { layout: ReadonlyMap<K, Rect>; split: Split<K> } {
  const host = { ...plainOptions(s), ...(s.options.min ? { min: s.options.min } : {}) };
  const ided = withIds(changed.split!);
  const plain = layoutSplitTree(ided, s.options.area, host);
  if (shortIn(plain.panes, owed, []).length === 0) return { layout: plain.panes, split: ided };
  const ratios = new Map<Split<K>, number>();
  const read = new Set<Split<K>>();
  laySplitTree(ided, s.options.area, { ...host, aim: { floor: owedFloorOf(s, owed), read } }, ratios);
  const stored = (r: number | undefined): number => (r === undefined || !Number.isFinite(r) ? 0.5 : Math.min(1, Math.max(0, r)));
  const write = (n: Split<K>): Split<K> => {
    if ("pane" in n) return n;
    const now = ratios.get(n);
    const ratio = read.has(n) && now !== undefined && !(Math.abs(stored(n.ratio) - now) <= 1e-9) ? now : n.ratio;
    return { ...n, ...(ratio === undefined ? {} : { ratio }), a: write(n.a), b: write(n.b) };
  };
  const written = write(ided);
  return { layout: layoutSplitTree(written, s.options.area, host).panes, split: written };
}

describe("A drop breaks no pane", () => {
  it("refused fit only where what the panes are owed does not fit, and accepted with no pane under it", () => {
    const seen = { refused: 0, accepted: 0, chromeExact: 0 };
    const wrong: string[] = [];
    for (const s of scenes(1317, 90)) {
      for (const c of casesOf(s)) {
        if (c.a.refusal) {
          seen.refused++;
          // Exact under the chrome floor, where no ordinary floor is above what a pane is owed.
          const floorUnder = panesOf(c.changed.split).every((k) => c.owed(k).width >= 40 && c.owed(k).height >= 40);
          if (s.regime === "chrome" && floorUnder) {
            seen.chromeExact++;
            if (owedFits(s, c.changed, c.owed)) wrong.push(`${c.kind} ${c.subject}->${c.at}: refused ${JSON.stringify(c.a.refusal)} where what is owed fits`);
          }
        } else {
          seen.accepted++;
          const short = shortIn(c.a.layout, c.owed, []);
          if (short.length) wrong.push(`${c.kind} ${c.subject}->${c.at}: accepted with ${short.map(([k, d]) => `${k} ${d}`).join(", ")} under what it is owed`);
        }
      }
    }
    expect(wrong.slice(0, 5), "a drop breaks no pane: refused only where what is owed does not fit, and accepted with no pane under it").toEqual([]);
    expect([seen.refused > 200, seen.accepted > 2000, seen.chromeExact > 50], `counts ${JSON.stringify(seen)}`).toEqual([true, true, true]);
  });

  it("never refused for a pane it does not make smaller than it is now; the refusal is true and named in order", () => {
    let refusals = 0;
    for (const s of scenes(2317, 90)) {
      for (const c of casesOf(s)) {
        const r = c.a.refusal;
        if (!r || r.code !== "fit") continue;
        refusals++;
        const at = c.at;
        const before = c.now(r.pane);
        const least = s.box.get(r.pane)![r.dimension];
        // Never for a pane the change does not make worse: smaller than it was, and under its least size.
        expect(under(r.gets, least) && (before === undefined || under(r.gets, before[r.dimension])),"a drop breaks no pane: never for a pane it does not make worse").toBe(true);
        expect(r.needs, "a drop breaks no pane: needs is what the pane is owed").toBeCloseTo(c.owed(r.pane)[r.dimension], 9);
        // The layout the change makes, rebuilt here from `layoutSplitTree` alone (not `layOutChange`): the first pane
        // short of what it is owed, in order, and its size there.
        const committed = committedApart(s, c.changed, c.owed);
        const short = shortIn(committed.layout, c.owed, [c.subject, at, ...panesOf(committed.split)]);
        expect(short[0] && [short[0][0], short[0][1]], "a drop breaks no pane: the refusal names the first pane short, in order").toEqual([r.pane, r.dimension]);
        expect(r.gets, "a drop breaks no pane: gets is the laid-out size").toBeCloseTo(committed.layout.get(r.pane)![r.dimension], 9);
      }
    }
    expect(refusals, "fit refusals seen").toBeGreaterThan(200);
  });

  it("no pane is special: renaming every pane gives the same refusals, renamed", () => {
    let compared = 0;
    for (const s of scenes(3317, 40, { regimes: ["chrome"] })) {
      const rename = (k: K): K => 1000 + ((k * 7) % 97);
      const back = new Map(panesOf(s.tree.split).map((k) => [rename(k), k]));
      const mapSplit = (n: Split<K> | null): Split<K> | null => (!n ? n : "pane" in n ? { pane: rename(n.pane) } : { ...n, a: mapSplit(n.a)!, b: mapSplit(n.b)! });
      const renamed: Tree = { split: mapSplit(s.tree.split) };
      const opts: TilingDragOptions<Tree, K> = {
        ...s.options,
        min: (k) => s.box.get(back.get(k)!)!,
        fixed: (child, axis) => (s.options.fixed!("pane" in child ? { pane: back.get(child.pane)! } : child, axis)),
      };
      for (const subject of panesOf(s.tree.split)) {
        const d0 = tilingDrag(s.tree, { kind: "pane", pane: subject }, s.options);
        const d1 = tilingDrag(renamed, { kind: "pane", pane: rename(subject) }, opts);
        for (const held of placesOf(s.tree, subject)) {
          if (held.kind === "home") continue;
          const r0 = d0.after(held).refusal;
          const h1: TilingHeld<K> = { ...held, at: rename(held.at) };
          const r1 = d1.after(h1).refusal;
          const named = r1 && r1.code === "fit" ? { ...r1, pane: back.get(r1.pane)! } : r1;
          expect(named, "a drop breaks no pane: no pane is special").toEqual(r0);
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(1000);
  });

  it("the short room: no place is refused where the owed solve spares every pane, counted by kind", () => {
    // Under body floors in a window too small for the boxes, a split in a short room reads its ratio, so the ratios a
    // change writes draw the owed solve: no place the solve spares is refused. Counted by kind and pinned (26.12.15:
    // 178 / 382 / 144), so a change to this behaviour shows here; the refusals counted beside it keep it from passing
    // on an empty sweep.
    const count: Record<Kind, number> = { swap: 0, beside: 0, join: 0 };
    let refused = 0;
    for (const s of scenes(7317, 90, { regimes: ["body"] })) {
      for (const c of casesOf(s)) {
        if (!c.a.refusal) continue;
        refused++;
        const solved = layoutSplitTree(c.changed.split, s.options.area, { ...plainOptions(s), floor: owedFloorOf(s, c.owed) });
        if (shortIn(solved.panes, c.owed, []).length === 0) count[c.kind]++;
      }
    }
    expect(refused, "the sweep refuses places").toBeGreaterThan(100);
    expect(count, "a drop breaks no pane: the short room, counted by kind").toEqual({ swap: 0, beside: 0, join: 0 });
  });
});

describe("One least size", () => {
  it("every reader takes a pane's least size from the one function: a least size that is not finite and above 0 reads as 0", () => {
    // A host's `min` with values that are not finite and above 0 in either dimension, and the same `min` with those
    // values read as 0 (the documented rule, written here apart from the library): every verdict, layout and tree is
    // the same, for the drag (and so `layOutChange`) and for `dropFits`.
    const odd = [Number.NaN, -7, Number.POSITIVE_INFINITY, 0, Number.NEGATIVE_INFINITY];
    const clean = (v: number): number => (Number.isFinite(v) && v > 0 ? v : 0);
    let compared = 0;
    const rnd = seeded(8318);
    for (const s of scenes(8317, 40)) {
      const raw = new Map<K, Size>();
      for (const k of panesOf(s.tree.split)) {
        const b = s.box.get(k)!;
        const r = rnd();
        raw.set(k, r < 0.25 ? { width: odd[Math.floor(rnd() * odd.length)]!, height: b.height } : r < 0.5 ? { width: b.width, height: odd[Math.floor(rnd() * odd.length)]! } : b);
      }
      const minRaw = (k: K): Size => raw.get(k)!;
      const minClean = (k: K): Size => ({ width: clean(raw.get(k)!.width), height: clean(raw.get(k)!.height) });
      for (const subject of panesOf(s.tree.split)) {
        const d0 = tilingDrag(s.tree, { kind: "pane", pane: subject }, { ...s.options, min: minRaw });
        const d1 = tilingDrag(s.tree, { kind: "pane", pane: subject }, { ...s.options, min: minClean });
        for (const held of placesOf(s.tree, subject)) {
          if (held.kind === "home") continue;
          const a0 = d0.after(held);
          const a1 = d1.after(held);
          expect([a0.refusal, a0.layout, a0.tree], "one least size: the drag reads the one function").toEqual([a1.refusal, a1.layout, a1.tree]);
          if (held.kind === "beside") {
            const side = held.side;
            const f0 = dropFits(a1.layout, subject, held.at, s.options.area, { min: minRaw, side });
            const f1 = dropFits(a1.layout, subject, held.at, s.options.area, { min: minClean, side });
            expect(f0, "one least size: dropFits reads the one function").toEqual(f1);
          }
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(1000);
  });
});

describe("What can fit, does", () => {
  it("room is found: where what the panes are owed fits (and under body floors, the boxes too), the drop is accepted", () => {
    const tally: Record<Regime, Record<Kind, { fits: number; boxesShort: number; boxesShortRefused: number }>> = {
      chrome: { swap: { fits: 0, boxesShort: 0, boxesShortRefused: 0 }, beside: { fits: 0, boxesShort: 0, boxesShortRefused: 0 }, join: { fits: 0, boxesShort: 0, boxesShortRefused: 0 } },
      body: { swap: { fits: 0, boxesShort: 0, boxesShortRefused: 0 }, beside: { fits: 0, boxesShort: 0, boxesShortRefused: 0 }, join: { fits: 0, boxesShort: 0, boxesShortRefused: 0 } },
    };
    const wrong: string[] = [];
    for (const s of scenes(4317, 90)) {
      for (const c of casesOf(s)) {
        if (!owedFits(s, c.changed, c.owed)) continue;
        const floorUnder = panesOf(c.changed.split).every((k) => c.owed(k).width >= 40 && c.owed(k).height >= 40);
        if (s.regime === "chrome" && !floorUnder) continue;
        const t = tally[s.regime][c.kind];
        if (s.regime === "body" && !boxesFit(s, c.changed)) {
          // What is owed fits and the boxes do not: the body layout raises panes to their boxes. Counted, by kind.
          t.boxesShort++;
          if (c.a.refusal) t.boxesShortRefused++;
          continue;
        }
        t.fits++;
        if (c.a.refusal) wrong.push(`${s.regime} ${c.kind} ${c.subject}->${c.at}: refused ${JSON.stringify(c.a.refusal)}`);
      }
    }
    expect(wrong.slice(0, 5), "what can fit, does: room is found").toEqual([]);
    expect(tally.chrome.beside.fits + tally.body.beside.fits, `tally ${JSON.stringify(tally)}`).toBeGreaterThan(1000);
  });

  it("no pane pays more than it has, nothing moves that need not, and the layout drawn is the one judged", () => {
    let untouched = 0;
    let gaveWay = 0;
    for (const s of scenes(5317, 90)) {
      for (const c of casesOf(s)) {
        if (c.a.refusal) continue;
        // No pane is laid out under what it is owed (both dimensions, every pane drawn open).
        expect(shortIn(c.a.layout, c.owed, []), "what can fit, does: no pane pays more than it has").toEqual([]);
        // Drawn as judged: the committed tree laid out with the ordinary floors is the layout.
        const again = layoutSplitTree(c.a.tree.split, s.options.area, plainOptions(s));
        expect(again.panes, "what can fit, does: drawn as judged").toEqual(c.a.layout);
        // Nothing moves that need not: where the ordinary layout of the changed tree gives every pane what it is owed, no ratio is written.
        const plain = layoutSplitTree(c.changed.split, s.options.area, plainOptions(s));
        if (shortIn(plain.panes, c.owed, []).length === 0) {
          untouched++;
          expect(c.a.tree, "what can fit, does: nothing moves that need not").toEqual(c.changed);
        } else gaveWay++;
      }
    }
    expect([untouched > 1000, gaveWay > 100], `untouched ${untouched}, gave way ${gaveWay}`).toEqual([true, true]);
  });

  it("a strip in a nested group takes a drop beside it, over the sweep: its own rect decides nothing", () => {
    // Every place beside a strip (a box 40 to 62 px high) two or more splits deep, across its height, where the strip's
    // own rect at the base could not hold it and the dropped pane: wherever what the panes are owed fits (and under body
    // floors the boxes too), the drop is accepted.
    let seen = 0;
    const wrong: string[] = [];
    const depthOf = (n: Split<K> | null, pane: K, d = 0): number => (!n ? -1 : "pane" in n ? (n.pane === pane ? d : -1) : Math.max(depthOf(n.a, pane, d + 1), depthOf(n.b, pane, d + 1)));
    for (const s of scenes(4317, 90)) {
      const gutter = (s.options.gap ?? 0) + (s.options.handle ?? 0);
      for (const c of casesOf(s)) {
        if (c.held.kind !== "beside" || (c.held.side !== "top" && c.held.side !== "bottom")) continue;
        const box = s.box.get(c.at)!;
        if (box.height < 40 || box.height > 62 || s.pins.has(c.at)) continue;
        if (depthOf(c.drag.base.tree.split, c.at) < 2) continue;
        const rect = c.drag.base.layout.get(c.at);
        if (!rect || rect.height >= box.height + s.box.get(c.subject)!.height + gutter) continue;
        if (!owedFits(s, c.changed, c.owed)) continue;
        if (s.regime === "chrome" && !panesOf(c.changed.split).every((k) => c.owed(k).width >= 40 && c.owed(k).height >= 40)) continue;
        if (s.regime === "body" && !boxesFit(s, c.changed)) continue;
        seen++;
        if (c.a.refusal) wrong.push(`${s.regime} ${c.subject}->${c.at} ${c.held.side}: refused ${JSON.stringify(c.a.refusal)}`);
      }
    }
    expect(wrong.slice(0, 5), "what can fit, does: a strip in a nested group takes a drop beside it").toEqual([]);
    expect(seen, "strips in nested groups whose own rect could not take the drop").toBeGreaterThan(50);
  });

  it("a strip in a nested group, with room two dividers away, takes a drop beside it", () => {
    // A 62 px strip S over A, beside C, all in the top 180 px; E and D share the bottom. D dropped under S needs
    // 40 + 96 px in a group 180 px high, beside A's 96: the room is in the bottom, two dividers away from S. S's own
    // rect (62 px high) could never take D; the change, where the root divider gives way, does.
    const [S, A, C, E, D] = [0, 1, 2, 3, 4];
    const tree: Tree = {
      split: { axis: "y", ratio: 0.3, a: { axis: "x", ratio: 0.5, a: { axis: "y", ratio: 62 / 180, a: { pane: S }, b: { pane: A } }, b: { pane: C } }, b: { axis: "x", ratio: 0.5, a: { pane: E }, b: { pane: D } } },
    };
    const area: Rect = { x: 0, y: 0, width: 800, height: 600 };
    const options: TilingDragOptions<Tree, K> = { ops, area, min: (k) => (k === S ? { width: 100, height: 40 } : { width: 100, height: 96 }), floor: () => ({ min: 40, net: false }) };
    const drag = tilingDrag(tree, { kind: "pane", pane: D }, options);
    expect(drag.lift.layout.get(S)!.height, "the strip is 62 px high at the lift").toBeCloseTo(62, 6);
    const a = drag.after({ kind: "beside", at: S, side: "bottom" });
    expect(a.refusal, "what can fit, does: a strip in a nested group, with room two dividers away, takes a drop beside it").toBeNull();
    const d = a.layout.get(D)!;
    const s = a.layout.get(S)!;
    expect([d.height >= 96 - EPS, s.height >= 40 - EPS, d.y >= s.y + s.height - EPS], "D under S, each at what it is owed").toEqual([true, true, true]);
    expect(a.layout.get(E)!.y, "the root divider gave way: the top grew past 180 px").toBeGreaterThan(180 + EPS);
  });
});

describe("The result holds still", () => {
  it("the committed tree, laid out again at the same area, changes nothing and owes nothing", () => {
    let checked = 0;
    for (const s of [...scenes(6317, 60), ...scenes(6318, 30, { fold: true })]) {
      for (const c of casesOf(s)) {
        if (c.a.refusal) continue;
        const again = layOutChange(c.a.tree, c.a.layout, { ...s.options, ...(s.options.fold ? { fold: { ...s.options.fold, order: c.a.order } } : {}) });
        expect(again.short, "the result holds still: it owes nothing").toBeNull();
        expect(again.tree === c.a.tree && again.panes.size === c.a.layout.size && [...again.panes].every(([k, r]) => JSON.stringify(r) === JSON.stringify(c.a.layout.get(k))), "the result holds still").toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(2000);
  });

  it("under a fold, the subject is drawn open, a refusal is true, and what is drawn is what was judged", () => {
    let fits = 0;
    let accepted = 0;
    for (const s of scenes(7317, 60, { fold: true })) {
      for (const c of casesOf(s)) {
        const r = c.a.refusal;
        if (r?.code === "fit") {
          fits++;
          if (c.a.layout.has(r.pane)) continue;
          expect(r.needs, "under a fold: needs is what the pane is owed").toBeCloseTo(c.owed(r.pane)[r.dimension], 9);
          continue;
        }
        if (r) continue;
        accepted++;
        expect(c.a.layout.has(c.subject), "under a fold: the subject is drawn open").toBe(true);
        expect(shortIn(c.a.layout, c.owed, []), "under a fold: no pane drawn open is under what it is owed").toEqual([]);
      }
    }
    expect([fits > 20, accepted > 500], `fits ${fits}, accepted ${accepted}`).toEqual([true, true]);
  });
});

describe("The case that raised it: a thin band", () => {
  // A stack: the 62 px band on top (pinned), the figures row, the editor; 900 x 650, every other pane's floor 40.
  const BAND = 0;
  const FIGURES = 1;
  const EDITOR = 2;
  const tree: Tree = { split: { axis: "y", ratio: 0.1, a: { pane: BAND }, b: { axis: "y", ratio: 0.3, a: { pane: FIGURES }, b: { pane: EDITOR } } } };
  const box: Record<K, Size> = { [BAND]: { width: 120, height: 62 }, [FIGURES]: { width: 120, height: 170 }, [EDITOR]: { width: 200, height: 96 } };
  const options: TilingDragOptions<Tree, K> = {
    ops,
    area: { x: 0, y: 0, width: 900, height: 650 },
    gap: 6,
    min: (k) => box[k]!,
    floor: () => ({ min: 40, net: false }),
    // The band keeps its 62 px wherever it stands along a column; a row it stands in is as high as the band.
    fixed: (child, axis) => (axis === "y" && ("pane" in child ? child.pane === BAND : child.axis === "x" && panesOf(child).includes(BAND)) ? { length: 62, keep: true } : undefined),
  };

  it("the band drags, swaps and takes a drop; an ordinary pane beside it, across its height, is refused naming that pane", () => {
    const band = tilingDrag(tree, { kind: "pane", pane: BAND }, options);
    expect(band.after({ kind: "swap", at: FIGURES }).refusal, "the band case: the band swaps with the figures row").toBeNull();
    expect(band.after({ kind: "beside", at: EDITOR, side: "bottom" }).refusal, "the band case: the band moves under the editor").toBeNull();
    const figures = tilingDrag(tree, { kind: "pane", pane: FIGURES }, options);
    expect(figures.after({ kind: "swap", at: BAND }).refusal, "the band case: a pane swaps onto the band's place").toBeNull();
    const editor = tilingDrag(tree, { kind: "pane", pane: EDITOR }, options);
    expect(editor.after({ kind: "beside", at: BAND, side: "right" }).refusal, "the band case: beside the band, across its height").toEqual({ code: "fit", pane: EDITOR, dimension: "height", needs: 96, gets: 62 });
  });
});

describe("One comparison", () => {
  // Two panes 200.5 px wide side by side, each needing a little more than that: refused from just past the
  // tolerance (1e-6 px) up, by every reader alike; 0.2 px over is a real difference, never rounding.
  it("a pane is under a size in one way only: a drop's fit, the short report and the laws' tests read the same comparison", () => {
    const area = { x: 0, y: 0, width: 401, height: 100 };
    const tree: Tree = { split: { id: "s", axis: "x", ratio: 0.5, a: { pane: 0 }, b: { pane: 1 } } };
    let refused = 0;
    let taken = 0;
    for (const over of [0, 2e-7, 5e-7, 9e-7, 1.1e-6, 2e-6, 0.2, 1]) {
      const needs = 200.5 + over;
      const min = (): Size => ({ width: needs, height: 10 });
      const laid = layoutSplitTree(tree.split, area, { gap: 0, handle: 0 });
      const gets = laid.panes.get(0)!.width;
      const isUnder = under(gets, needs);
      const change = layOutChange(tree, new Map(), { ops, area, min, gap: 0, handle: 0 });
      expect(change.short !== null, `a pane is under a size in one way only: the short report at ${over} px over`).toBe(isUnder);
      const verdict = dropFits(laid.panes, 0, 1, area, { min, side: "left" });
      expect(!verdict.ok, `a pane is under a size in one way only: the drop's fit at ${over} px over`).toBe(isUnder);
      if (isUnder) refused++;
      else taken++;
    }
    expect([refused, taken], "a pane is under a size in one way only: refused from past the tolerance up").toEqual([4, 4]);
  });
});
