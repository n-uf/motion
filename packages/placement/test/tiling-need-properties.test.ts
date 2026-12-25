/**
 * ./tiling, what a split needs, as properties over seeded trees: the decision is the rule written apart in this file,
 * every size is sound, there are no cliffs and no memory, the ratio in effect is a fixed point, a split that doesn't
 * fit is squeezed alike, the need is tight, and `floor` is asked as documented. The spec here (`specNeed`,
 * `specLadder`) is written from docs/placement.md, Entry: tiling, apart from the layout's code.
 */
import { describe, expect, it } from "vitest";
import type { Rect } from "../index";
import { decideSplit, layoutSplitTree, splitNeed, type FixedLength, type Split, type SplitOptions, type SplitSide } from "../src/tiling";
import { fitExtentBySearch, layoutPanes as layoutSplit, seeded } from "./tiling-fixture";

type Dim = "x" | "y";
type Node = Split<number>;
type Branch = Exclude<Node, { pane: number }>;

interface Host {
  readonly floors: Map<object, Record<Dim, { min: number; net: boolean }>>;
  readonly fixed: Map<number, Partial<Record<Dim, FixedLength>>>;
  readonly across: Map<number, Partial<Record<Dim, number>>>;
  readonly gap: number;
  readonly handle: number;
}

interface Shape {
  readonly pins: boolean;
  readonly nets: boolean;
  /** Master splits and splits with no axis (soundness and memory rows only). */
  readonly loose: boolean;
  /** Half the areas under 60 × 60. */
  readonly tiny?: boolean;
}

/** A tree with named splits, per-split gaps (30 %), and with `loose` some master splits and splits with no axis. */
function tree(rnd: () => number, n: number, loose: boolean): Node {
  let next = 0;
  const grow = (panes: number[]): Node => {
    if (panes.length === 1) return { pane: panes[0]! };
    const cut = 1 + Math.floor(rnd() * (panes.length - 1));
    const axis = loose && rnd() < 0.1 ? undefined : rnd() < 0.5 ? ("x" as const) : ("y" as const);
    const master = loose && rnd() < 0.08 ? { count: 1 + Math.floor(rnd() * 2) } : undefined;
    return {
      id: `s${next++}`,
      a: grow(panes.slice(0, cut)),
      b: grow(panes.slice(cut)),
      ...(axis ? { axis } : {}),
      ...(rnd() < 0.9 ? { ratio: rnd() } : {}),
      ...(rnd() < 0.3 ? { gap: Math.floor(rnd() * 16) } : {}),
      ...(master ? { master } : {}),
    };
  };
  return grow(Array.from({ length: n }, (_, i) => i));
}

/** The host's answers: floors per node and axis (a split's own floor in 20 %), and two tables, `fixed` and `fixedAcross`, never one value. */
function host(rnd: () => number, t: Node, pins: boolean, nets: boolean): Host {
  const h: Host = { floors: new Map(), fixed: new Map(), across: new Map(), gap: [0, 4, 10, 22][Math.floor(rnd() * 4)]!, handle: rnd() < 0.3 ? 2 : 0 };
  const visit = (node: Node): void => {
    const own = (): { min: number; net: boolean } => ({
      min: "pane" in node ? (rnd() < 0.7 ? rnd() * 160 : 0) : rnd() < 0.2 ? rnd() * 300 : 0,
      net: nets ? rnd() < 0.5 : false,
    });
    h.floors.set(node, { x: own(), y: own() });
    if ("pane" in node) {
      const f: Partial<Record<Dim, FixedLength>> = {};
      const a: Partial<Record<Dim, number>> = {};
      if (pins)
        for (const d of ["x", "y"] as const) {
          if (rnd() < 0.25) f[d] = { length: 20 + rnd() * 700, keep: rnd() < 0.15 };
          if (rnd() < 0.2) a[d] = 20 + rnd() * 900;
        }
      h.fixed.set(node.pane, f);
      h.across.set(node.pane, a);
      return;
    }
    visit(node.a);
    visit(node.b);
  };
  visit(t);
  return h;
}

const cross = (d: Dim): Dim => (d === "x" ? "y" : "x");

function optionsOf(h: Host, withFloor = true): SplitOptions<number> {
  return {
    gap: h.gap,
    handle: h.handle,
    ...(withFloor ? { floor: (c: Node, axis: Dim) => h.floors.get(c)![axis] } : {}),
    fixed: (c, axis) => ("pane" in c ? h.fixed.get(c.pane)![axis] : undefined),
    // A child's length across a split along `axis` is its length along the other axis.
    fixedAcross: (c, axis) => ("pane" in c ? h.across.get(c.pane)![cross(axis)] : undefined),
  };
}

const gutterOf = (h: Host, s: Branch): number => (s.gap ?? h.gap) + h.handle;
const usable = (f: FixedLength | undefined): f is FixedLength => !!f && Number.isFinite(f.length) && f.length > 0;
const keptOf = (h: Host, c: Node, d: Dim): FixedLength | undefined => ("pane" in c && usable(h.fixed.get(c.pane)![d]) && h.fixed.get(c.pane)![d]!.keep ? h.fixed.get(c.pane)![d] : undefined);

/** The spec need of `node` along `d`; `measured`: a split above it runs along `d`. */
function specNeed(h: Host, node: Node, d: Dim, measured: boolean): number {
  const own = measured ? h.floors.get(node)![d].min : 0;
  if ("pane" in node || node.master || node.axis === undefined) return own;
  if (node.axis === d) {
    // A ratio decides it where neither side has a usable fixed length; then its net, if on, needs room as well.
    const fixedSide = [node.a, node.b].some((c) => "pane" in c && usable(h.fixed.get(c.pane)![d]));
    const net = !fixedSide && h.floors.get(node.a)![d].net && h.floors.get(node.b)![d].net;
    return Math.max(own, fitExtentBySearch(specSide(h, node.a, d), specSide(h, node.b, d), gutterOf(h, node), net));
  }
  return Math.max(own, specNeed(h, node.a, d, measured), specNeed(h, node.b, d, measured));
}

/** The spec need of a direct child of a split along `d`: its kept length, or its need. */
function specSide(h: Host, c: Node, d: Dim): number {
  return keptOf(h, c, d)?.length ?? specNeed(h, c, d, true);
}

/** The ladder, written from the docs' words. */
function specLadder(E: number, g: number, ratio: number | undefined, a: SplitSide, b: SplitSide): { a: number; b: number } {
  const ok = (f?: FixedLength): FixedLength | undefined => (usable(f) ? f : undefined);
  const fa = ok(a.fixed);
  const fb = ok(b.fixed);
  const r0 = ratio === undefined || !Number.isFinite(ratio) ? 0.5 : Math.min(1, Math.max(0, ratio));
  if (!fa && !fb && a.need === undefined && b.need === undefined) return { a: Math.max(0, E * r0 - g / 2), b: Math.max(0, E * (1 - r0) - g / 2) };
  if (E < g) return { a: 0, b: 0 };
  const room = E - g;
  if (fa?.keep && fb?.keep) {
    const la = Math.min(fa.length, room);
    return { a: la, b: Math.min(fb.length, room - la) };
  }
  // Who decides, in the docs' words: the kept sides first, in order, then the usable ones, in order.
  const usableSides = [fa, fb].filter((f): f is FixedLength => f !== undefined);
  const lead = [...usableSides.filter((f) => f.keep), ...usableSides.filter((f) => !f.keep)][0];
  // A short room: the ratio decides between what each need leaves the other.
  const shortRoom = (nA: number, nB: number): { a: number; b: number } => {
    const la = Math.min(room, Math.max(0, room - nB, Math.min(nA, E * r0 - g / 2)));
    return { a: la, b: room - la };
  };
  if (lead) {
    const first = lead === fa;
    let l: number;
    if (lead.keep) l = Math.min(lead.length, room);
    else {
      // Held between the two needs (no least size here); where they don't fit, a short room: the length claims nothing.
      const own = (first ? a.need : b.need) ?? 0;
      const other = (first ? b.need : a.need) ?? 0;
      if (own + other > room) return shortRoom(a.need ?? 0, b.need ?? 0);
      l = Math.min(Math.max(lead.length, own), room - other);
    }
    return first ? { a: l, b: room - l } : { a: room - l, b: l };
  }
  const net = a.net !== false && b.net !== false ? Math.max(0, 0.05 * E - g / 2) : 0;
  const nA = Math.max(a.need ?? 0, net);
  const nB = Math.max(b.need ?? 0, net);
  if (nA + nB > room) return shortRoom(nA, nB);
  const la = Math.min(Math.max(E * r0 - g / 2, nA), room - nB);
  return { a: la, b: room - la };
}

/** Every pane inside the area and no two overlapping (a 0-long pane may overhang under the gap rule: `zeroMayOverhang`). */
function unsoundStrict(panes: ReadonlyMap<number, Rect>, area: Rect, zeroMayOverhang: boolean): string[] {
  const e = 1e-6;
  const out: string[] = [];
  const rs = [...panes.entries()];
  for (const [k, r] of rs) {
    if (!(r.width >= 0 && r.height >= 0)) out.push(`negative ${k}`);
    if (zeroMayOverhang && (r.width === 0 || r.height === 0)) continue;
    if (r.x < area.x - e || r.y < area.y - e || r.x + r.width > area.x + area.width + e || r.y + r.height > area.y + area.height + e) out.push(`outside ${k} ${JSON.stringify(r)}`);
  }
  for (let i = 0; i < rs.length; i++)
    for (let j = i + 1; j < rs.length; j++) {
      const p = rs[i]![1];
      const q = rs[j]![1];
      const w = Math.min(p.x + p.width, q.x + q.width) - Math.max(p.x, q.x);
      const hh = Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y);
      if (w > e && hh > e) out.push(`overlap ${rs[i]![0]} ${rs[j]![0]}`);
    }
  return out;
}

function cases(seed: number, count: number, s: Shape): { t: Node; h: Host; area: Rect }[] {
  const rnd = seeded(seed);
  return Array.from({ length: count }, () => {
    const t = tree(rnd, 2 + Math.floor(rnd() * 7), s.loose);
    const h = host(rnd, t, s.pins, s.nets);
    const big = { x: 13 + rnd() * 50, y: 7 + rnd() * 50, width: 80 + rnd() * 1700, height: 80 + rnd() * 1000 };
    const area = s.tiny && rnd() < 0.5 ? { ...big, width: rnd() * 60, height: rnd() * 60 } : big;
    return { t, h, area };
  });
}

const hasMaster = (t: Node): boolean => !("pane" in t) && (!!t.master || hasMaster(t.a) || hasMaster(t.b));

describe("what a split needs, over seeded trees", () => {
  it("sound at every size, down to an extent under the gutter: every pane inside the area, no overlap (master trees aside)", () => {
    let bad = 0;
    let first = "";
    for (const withFloor of [true, false])
      for (const { t, h, area } of cases(1, 3000, { pins: true, nets: true, loose: true, tiny: true })) {
        if (hasMaster(t)) continue; // a master split's slots are masterStack's, unchanged
        // Without floors a split with no fixed length keeps the gap rule: a 0-long side may sit past the end.
        const found = unsoundStrict(layoutSplit(t, area, optionsOf(h, withFloor)), area, !withFloor);
        if (found.length) {
          bad++;
          first ||= `${withFloor ? "floors" : "no floors"} ${JSON.stringify(area)} ${found[0]}`;
        }
      }
    expect(bad, `unsound: ${first}`).toBe(0);
  });

  it("no cliffs: changing the width or height by d moves no pane's length by more than d", () => {
    let bad = 0;
    let first = "";
    for (const { t, h, area } of cases(2, 2500, { pins: true, nets: true, loose: false, tiny: true }))
      for (const d of [0.25, 1, 7, 40])
        for (const dim of ["width", "height"] as const) {
          const smaller = { ...area, [dim]: Math.max(0, area[dim] - d) };
          const move = area[dim] - smaller[dim];
          const p = layoutSplit(t, area, optionsOf(h));
          const q = layoutSplit(t, smaller, optionsOf(h));
          for (const [k, r] of p) {
            const s = q.get(k)!;
            if (Math.abs(r.width - s.width) > move + 1e-6 || Math.abs(r.height - s.height) > move + 1e-6) {
              bad++;
              first ||= `${dim} -${d}: pane ${k} ${JSON.stringify(r)} -> ${JSON.stringify(s)}`;
            }
          }
        }
    expect(bad, `a cliff: ${first}`).toBe(0);
  });

  it("no memory: shrinking then growing gives the first layout bit for bit", () => {
    for (const { t, h, area } of cases(3, 800, { pins: true, nets: true, loose: true })) {
      const o = optionsOf(h);
      const before = layoutSplit(t, area, o);
      layoutSplit(t, { ...area, width: area.width / 3, height: area.height / 4 }, o);
      expect(layoutSplit(t, area, o), "the same layout").toEqual(before);
    }
  });

  it("the ratio in effect is a fixed point: stored and laid out again, the same rects", () => {
    let bad = 0;
    for (const { t, h, area } of cases(4, 1500, { pins: true, nets: true, loose: true, tiny: true })) {
      const o = optionsOf(h);
      const laid = layoutSplitTree(t, area, o);
      const original = new Map<object, Node>();
      const stored = (n: Node): Node => {
        if ("pane" in n) return n;
        const s: Node = { ...n, ratio: laid.splits.get(n.id!)?.ratio ?? n.ratio, a: stored(n.a), b: stored(n.b) };
        original.set(s, n);
        return s;
      };
      const again = layoutSplit(stored(t), area, { ...o, floor: (c, axis) => h.floors.get(original.get(c) ?? c)![axis] });
      for (const [k, r] of laid.panes) {
        const s = again.get(k)!;
        if (Math.abs(r.x - s.x) + Math.abs(r.y - s.y) + Math.abs(r.width - s.width) + Math.abs(r.height - s.height) > 1e-7) bad++;
      }
    }
    expect(bad, "rects moved").toBe(0);
  });

  it("every split is the spec ladder: decideSplit and the layout agree with the rule written apart (mixed nets, fixed and kept lengths)", () => {
    let seen = 0;
    let keptSeen = 0;
    let bad = 0;
    let first = "";
    for (const { t, h, area } of cases(5, 2000, { pins: true, nets: true, loose: false, tiny: true })) {
      const laid = layoutSplitTree(t, area, optionsOf(h));
      const lengthOf = (n: Node, d: Dim): number => {
        const r = "pane" in n ? laid.panes.get(n.pane)! : laid.splits.get(n.id!)!.rect;
        return d === "x" ? r.width : r.height;
      };
      const walk = (n: Node): void => {
        if ("pane" in n) return;
        const s = laid.splits.get(n.id!)!;
        const d = s.axis;
        const E = d === "x" ? s.rect.width : s.rect.height;
        const side = (c: Node): SplitSide => ({ need: specSide(h, c, d), net: h.floors.get(c)![d].net, fixed: "pane" in c ? h.fixed.get(c.pane)![d] : undefined });
        const sa = side(n.a);
        const sb = side(n.b);
        const g = gutterOf(h, n);
        const decided = decideSplit(E, g, n.ratio, sa, sb);
        const spec = specLadder(E, g, n.ratio, sa, sb);
        const drawn = [lengthOf(n.a, d), lengthOf(n.b, d)];
        const tol = 1e-6 + 1e-9 * E;
        seen++;
        if (keptOf(h, n.a, d) || keptOf(h, n.b, d)) keptSeen++;
        if (
          Math.abs(decided.a - spec.a) > tol ||
          Math.abs(decided.b - spec.b) > tol ||
          Math.abs(drawn[0]! - decided.a) > tol ||
          Math.abs(drawn[1]! - decided.b) > tol ||
          Math.abs(s.ratio - decided.ratio) > 1e-9 ||
          s.needs === null ||
          Math.abs(s.needs[0] - sa.need!) > 1e-6 * (1 + sa.need!) ||
          Math.abs(s.needs[1] - sb.need!) > 1e-6 * (1 + sb.need!)
        ) {
          bad++;
          first ||= JSON.stringify({ E, g, ratio: n.ratio, sa, sb, decided, spec, drawn, needs: s.needs });
        }
        walk(n.a);
        walk(n.b);
      };
      walk(t);
    }
    expect(seen, "splits checked").toBeGreaterThan(5000);
    expect(keptSeen, "splits with a kept side").toBeGreaterThan(300);
    expect(bad, `not the spec ladder: ${first}`).toBe(0);
  });

  it("a kept length is exact: where it decides its split it lands at its length, cut only by its box", () => {
    let seen = 0;
    for (const { t, h, area } of cases(10, 2000, { pins: true, nets: true, loose: false })) {
      const laid = layoutSplitTree(t, area, optionsOf(h));
      const walk = (n: Node): void => {
        if ("pane" in n) return;
        const s = laid.splits.get(n.id!)!;
        const d = s.axis;
        const room = (d === "x" ? s.rect.width : s.rect.height) - gutterOf(h, n);
        const ka = keptOf(h, n.a, d);
        const kb = keptOf(h, n.b, d);
        const decider = ka ? n.a : kb ? n.b : null;
        if (decider && "pane" in decider && room > 0) {
          seen++;
          const r = laid.panes.get(decider.pane)!;
          const want = ka && kb && decider === n.b ? Math.min(kb.length, room - Math.min(ka.length, room)) : Math.min((ka ?? kb)!.length, room);
          expect(d === "x" ? r.width : r.height, `kept ${decider.pane}`).toBeCloseTo(want, 6);
        }
        walk(n.a);
        walk(n.b);
      };
      walk(t);
    }
    expect(seen, "kept sides checked").toBeGreaterThan(300);
  });

  it("where every split fits, every pane keeps its floor; with the net off, where the tree's need fits, no split is squeezed", () => {
    let fitting = 0;
    let bad = 0;
    let squeezedWhileFit = 0;
    let first = "";
    for (const nets of [false, true])
      for (const { t, h, area } of cases(6, 3000, { pins: true, nets, loose: false })) {
        const laid = layoutSplitTree(t, area, optionsOf(h));
        const fits = specNeed(h, t, "x", false) <= area.width && specNeed(h, t, "y", false) <= area.height;
        const gutters = new Map<string, number>();
        const collect = (n: Node): void => {
          if ("pane" in n) return;
          gutters.set(n.id!, gutterOf(h, n));
          collect(n.a);
          collect(n.b);
        };
        collect(t);
        // A split fits when its needs and its gutter fit its extent (a kept length may starve its sibling while its split reports "kept").
        const unfit = [...laid.splits.entries()].some(
          ([id, s]) => s.step === "squeezed" || s.step === "no-room" || (s.needs !== null && s.needs[0] + gutters.get(id)! + s.needs[1] > (s.axis === "x" ? s.rect.width : s.rect.height) * (1 + 1e-9)),
        );
        if (fits && !nets) {
          fitting++;
          if (unfit) squeezedWhileFit++;
        }
        if (unfit) continue;
        const visit = (n: Node, measured: ReadonlySet<Dim>): void => {
          if ("pane" in n) {
            const r = laid.panes.get(n.pane)!;
            for (const d of measured) {
              const length = d === "x" ? r.width : r.height;
              const fixed = h.fixed.get(n.pane)![d];
              const own = [fixed?.keep ? fixed.length : undefined, h.across.get(n.pane)![d]].filter((v): v is number => v !== undefined);
              if (own.some((p) => Math.abs(length - p) < 1e-6)) continue; // at its own kept or across length
              if (length < h.floors.get(n)![d].min - 1e-6) {
                bad++;
                first ||= `pane ${n.pane} ${d}: ${length} under ${h.floors.get(n)![d].min}`;
              }
            }
            return;
          }
          const next = new Set(measured).add(n.axis!);
          visit(n.a, next);
          visit(n.b, next);
        };
        visit(t, new Set());
      }
    expect(fitting, "fitting trees").toBeGreaterThan(1500);
    expect(squeezedWhileFit, "fits but squeezed").toBe(0);
    expect(bad, `a pane under its floor: ${first}`).toBe(0);
  });

  it("one short room: a split in a short room gives no side more than its need, or less than its sibling's need leaves", () => {
    let seen = 0;
    let bad = 0;
    for (const { t, h, area } of cases(7, 3000, { pins: false, nets: false, loose: false })) {
      const small = { ...area, width: area.width / 5, height: area.height / 5 };
      const laid = layoutSplitTree(t, small, optionsOf(h));
      const walk = (n: Node): void => {
        if ("pane" in n) return;
        const s = laid.splits.get(n.id!)!;
        if (s.step === "squeezed" && s.needs && s.needs[0] > 0 && s.needs[1] > 0) {
          seen++;
          const length = (c: Node): number => {
            const r = "pane" in c ? laid.panes.get(c.pane)! : laid.splits.get(c.id!)!.rect;
            return s.axis === "x" ? r.width : r.height;
          };
          const room = Math.max(0, (s.axis === "x" ? s.rect.width : s.rect.height) - gutterOf(h, n));
          const [a, b] = [length(n.a), length(n.b)];
          const e = 1e-9 * (1 + room);
          if (a > s.needs[0] + e || b > s.needs[1] + e || a < room - s.needs[1] - e || b < room - s.needs[0] - e || Math.abs(a + b - room) > 1e-6) bad++;
        }
        walk(n.a);
        walk(n.b);
      };
      walk(t);
    }
    expect(seen, "splits in a short room").toBeGreaterThan(500);
    expect(bad, "a side outside what the needs leave").toBe(0);
  });

  it("the need is tight, the net on or off: splitNeed is the spec need; at the need nothing is squeezed, 1 px under something is", () => {
    for (const nets of [false, true]) {
      let checked = 0;
      let raised = 0;
      for (const { t, h } of cases(nets ? 11 : 8, 1500, { pins: false, nets, loose: false })) {
        const o = optionsOf(h);
        const W = splitNeed(t, "x", o);
        const H = splitNeed(t, "y", o);
        expect(W, "the need along x").toBeCloseTo(specNeed(h, t, "x", false), 6);
        expect(H, "the need along y").toBeCloseTo(specNeed(h, t, "y", false), 6);
        if (W < 2 || H < 2) continue;
        checked++;
        const squeezedAt = (width: number): boolean => [...layoutSplitTree(t, { x: 0, y: 0, width, height: H + 500 }, o).splits.values()].some((s) => s.step === "squeezed" || s.step === "no-room");
        expect(squeezedAt(W), `at its need, net ${nets}`).toBe(false);
        expect(squeezedAt(W - 1), `1 px under, net ${nets}`).toBe(true);
        // Count the trees where the net raised a need, so the net-on pass is not vacuous.
        const netOff: SplitOptions<number> = { ...o, floor: (c, axis) => ({ ...h.floors.get(c)![axis], net: false }) };
        if (nets && W > splitNeed(t, "x", netOff) + 1e-6) raised++;
      }
      expect(checked, `trees checked, net ${nets}`).toBeGreaterThan(800);
      if (nets) expect(raised, "trees where the net raised a need").toBeGreaterThan(50);
    }
  });

  it("floor is asked once per node, axis and measuring split, the nearest split above the node that runs along the axis", () => {
    for (const { t, h, area } of cases(9, 500, { pins: true, nets: true, loose: true })) {
      const parent = new Map<object, Branch | null>();
      const up = (n: Node, p: Branch | null): void => {
        parent.set(n, p);
        if (!("pane" in n)) {
          up(n.a, n);
          up(n.b, n);
        }
      };
      up(t, null);
      const seen = new Set<string>();
      const ids = new Map<object, number>();
      const id = (o: object): number => {
        if (!ids.has(o)) ids.set(o, ids.size);
        return ids.get(o)!;
      };
      layoutSplitTree(t, area, {
        ...optionsOf(h),
        floor: (c, axis, split) => {
          const key = `${id(c)} ${axis} ${id(split)}`;
          expect(seen.has(key), `asked twice: ${key}`).toBe(false);
          seen.add(key);
          let p = parent.get(c);
          while (p && p !== split) {
            expect(p.axis === axis && !p.master, "a nearer split runs along the axis").toBe(false);
            p = parent.get(p);
          }
          expect(p, "the split is above the node").toBe(split);
          const measuring = split as Branch;
          expect(!measuring.master && (measuring.axis === axis || measuring.axis === undefined), "the measuring split runs along the axis").toBe(true);
          return h.floors.get(c)![axis];
        },
      });
    }
  });
});
