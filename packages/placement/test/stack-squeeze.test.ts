/**
 * A stack that doesn't fit is squeezed, inside its length. When no item can give way and the stack is still `over` px too
 * long (the `overflow` note), the drawn items are squeezed under their least, in one order, each rung to 0 before the
 * next:
 *
 * 1. the items that take no steps (`itemSteps` false: fixed, not `stepping`) whose form grows share the loss, in
 *    proportion to their least;
 * 2. the other items that take no steps, one at a time, in the squeeze order;
 * 3. the items that take steps (movable, or fixed with `stepping`): those whose form grows share, then the others one at
 *    a time, in the squeeze order;
 * 4. the gaps, all alike; 5. the padding, both ends in proportion; 6. the » entry, cut to the length.
 *
 * The squeeze order is the give-way order, every key of it: the lowest `rank` of the form the item is in first, then
 * unkept before kept, then the item used longest ago, and only then the later in the stack. Nothing the user can act on
 * goes out of reach while something else can still yield; elastic parts share the loss, rigid ones take it one at a
 * time. A fit without `overflow` is the 26.11.64 fit, bit for bit.
 */
import { describe, expect, it } from "vitest";
import { dividers, fitStack, formMenu, itemSteps, resetBetween, resizeBetween, type FitOptions, type StackFit, type StackForm, type StackInput, type StackItem } from "../src/stack";
import { sizesOf } from "../src/stack/layout";
import { fitStack as baseFit } from "./legacy/layout-26.11.64";
import { barGroup, group, panel, seeded } from "./stack-fixture";

const EPS = 1e-6;
type Span = [number, number];

const form = (kind: StackForm["kind"], min: number, natural = min, extra: { grows?: boolean; rank?: number } = {}): StackForm => ({
  kind,
  main: { min, natural, ...(extra.grows ? { grows: true } : {}) },
  cross: { natural: 24 },
  ...(extra.rank !== undefined ? { rank: extra.rank } : {}),
});

/** A random stack: fixed parts (rigid, growing, growing from 0, stepping), toolbars with and without a menu form, panels. */
function sample(rnd: () => number): { input: StackInput; options: FitOptions } {
  const axis = rnd() < 0.5 ? "row" : "column";
  const items: StackItem[] = [];
  const n = 1 + Math.floor(rnd() * 7);
  const rank = (): number | undefined => (rnd() < 0.3 ? Math.floor(rnd() * 3) : undefined);
  for (let k = 0; k < n; k++) {
    const id = `i${k}`;
    const r = rnd();
    const min = 10 + Math.floor(rnd() * 90);
    if (r < 0.2) items.push({ id, used: k, fixed: true, forms: [form("row", min, min, { rank: rank() })] });
    else if (r < 0.32) items.push({ id, used: k, fixed: true, forms: [form("row", min, min + Math.floor(rnd() * 80), { grows: true, rank: rank() })] });
    else if (r < 0.37) items.push({ id, used: k, fixed: true, forms: [form("row", 0, 0, { grows: true })] });
    else if (r < 0.45) items.push({ id, used: k, fixed: true, stepping: true, forms: [form("row", min + 30, min + 30, { rank: rank() }), form("row", min, min, { rank: rank() })] });
    else if (r < 0.62) items.push(axis === "row" ? barGroup(id, k, rnd() < 0.2) : group(id, k, rnd() < 0.2));
    else if (r < 0.74) items.push({ id, used: k, forms: [form("row", min + 40, min + 40), form("icons", min, min, { rank: rank() })] });
    else if (r < 0.82) items.push({ id, used: k, forms: [form("row", min, min + 60, { grows: true, rank: rank() })] });
    else items.push(panel(id, k, 100 + Math.floor(rnd() * 200)));
  }
  const least = items.reduce((s, it) => s + it.forms[it.forms.length - 1]!.main.min, 0);
  const input: StackInput = {
    axis,
    length: Math.round(rnd() * (least * 1.2 + 60) * 10) / 10,
    cross: { min: 24, max: 300, rail: 30 },
    gap: Math.floor(rnd() * 9),
    pad: { start: Math.floor(rnd() * 9), end: Math.floor(rnd() * 9) },
    menu: { main: rnd() < 0.1 ? 0 : 16 + Math.floor(rnd() * 25) },
    ...(rnd() < 0.5 ? { ownCross: true } : {}),
    items,
  };
  if (rnd() < 0.3) {
    const previous = fitStack({ ...input, length: input.length * (0.6 + rnd()) });
    return { input, options: { previous } };
  }
  return { input, options: {} };
}

const along = (axis: StackInput["axis"], r: { x: number; y: number; width: number; height: number }): Span => (axis === "column" ? [r.y, r.y + r.height] : [r.x, r.x + r.width]);
const across = (axis: StackInput["axis"], r: { x: number; y: number; width: number; height: number }): Span => (axis === "column" ? [r.x, r.x + r.width] : [r.y, r.y + r.height]);
const overOf = (fit: StackFit): number => {
  const n = fit.notes.find((x) => x.code === "overflow");
  return n && n.code === "overflow" ? n.over : 0;
};
const rankOf = (f: StackForm): number => f.rank ?? 0;

/** A drawn item as the squeeze order reads it: the form it is in, its item, its place among the drawn items. */
interface Ordered {
  readonly f: StackForm;
  readonly it: StackItem;
  readonly at: number;
}
/** The test's own copy of the squeeze order: negative when `a` yields before `b` (rank, unkept, used longest ago, later). */
const squeezeOrder = (a: Ordered, b: Ordered): number => rankOf(a.f) - rankOf(b.f) || (a.it.kept ? 1 : 0) - (b.it.kept ? 1 : 0) || a.it.used - b.it.used || b.at - a.at;

/** The deepest rung a fit's yield reached: 0 none, 1 to 3 the items, 4 the gaps, 5 the padding, 6 the entry. */
interface Reading {
  readonly problems: string[];
  readonly rung: number;
  readonly frame: boolean;
}

/** Every rule of the squeeze read off a fit: problems found, and how deep the yield went. */
function read(input: StackInput, fit: StackFit): Reading {
  const problems: string[] = [];
  const say = (s: string): void => {
    problems.push(s);
  };
  const L = fit.length;
  const gap = Math.max(0, input.gap ?? 0);
  const ps = Math.max(0, input.pad?.start ?? 0);
  const pe = Math.max(0, input.pad?.end ?? 0);
  const menu = Math.max(0, input.menu?.main ?? 28);
  const byId = new Map(input.items.map((it) => [it.id, it]));
  const drawn = fit.items.filter((p) => !fit.menu?.items.includes(p.id)).map((p, at) => {
    const it = byId.get(p.id)!;
    const f = it.forms[p.form]!;
    const [a, b] = along(fit.axis, p.rect);
    return { id: p.id, at, it, f, a, b, size: b - a, least: f.main.min, steps: itemSteps(it), grows: f.main.grows === true };
  });
  const spans: Span[] = [...drawn.map((d): Span => [d.a, d.b]), ...(fit.menu ? [along(fit.axis, fit.menu.rect)] : [])];
  // Inside, along and across.
  for (const [a, b] of spans) if (a < -EPS || b > L + EPS || b < a - EPS) say(`span ${a}..${b} outside 0..${L}`);
  for (const p of fit.items) {
    const [c0, c1] = across(fit.axis, p.rect);
    if (c0 < -EPS || c1 > fit.cross + EPS) say(`${p.id} across ${c0}..${c1} outside 0..${fit.cross}`);
  }
  for (const p of fit.items) if (fit.menu?.items.includes(p.id) && JSON.stringify(p.rect) !== JSON.stringify(fit.menu.rect)) say(`${p.id} in the menu has not the entry's rect`);
  // Order and the gaps: all alike; the stack's own gap unless the yield reached the gaps.
  const gaps: number[] = [];
  for (let k = 1; k < spans.length; k++) gaps.push(spans[k]![0] - spans[k - 1]![1]);
  for (const g of gaps) if (g < -EPS) say(`overlap ${g}`);
  // Between drawn items the gap is always alike; before the entry too once squeezed (a stack that fits keeps its entry at
  // the end, with any room left before it).
  const squeezedFit = overOf(fit) > EPS;
  const compared = squeezedFit || !fit.menu ? gaps : gaps.slice(0, Math.max(0, drawn.length - 1));
  if (compared.some((g) => Math.abs(g - compared[0]!) > 1e-6)) say(`gaps differ: ${gaps.join(" ")}`);
  if (!squeezedFit && compared.some((g) => Math.abs(g - gap) > 1e-6)) say(`a gap of ${compared.join(" ")} in a stack that fits`);
  if (!squeezedFit && fit.menu && gaps.length > 0 && gaps[gaps.length - 1]! < gap - 1e-6) say("the entry closer than a gap");
  const gapNow = gaps.length > 0 ? gaps[0]! : gap;
  const padStart = spans.length > 0 ? spans[0]![0] : ps;
  const padEnd = spans.length > 0 ? L - spans[spans.length - 1]![1] : pe;
  const entry = fit.menu ? along(fit.axis, fit.menu.rect)[1] - along(fit.axis, fit.menu.rect)[0] : menu;
  const over = overOf(fit);
  const frame = L < ps + pe + (spans.length > 1 ? (spans.length - 1) * gap : 0) + (fit.menu ? menu : 0) - EPS;
  // Squeezed means overflow.
  const squeezed = drawn.filter((d) => d.size < d.least - 1e-6);
  if (over <= EPS) {
    if (squeezed.length > 0) say(`squeezed without overflow: ${squeezed.map((d) => d.id).join(" ")}`);
    return { problems, rung: 0, frame };
  }
  // With it, what was lost adds up to `over`.
  const lostItems = drawn.reduce((s, d) => s + Math.max(0, d.least - d.size), 0);
  const lostGaps = gaps.length * (gap - gapNow);
  const lostPad = ps - padStart + (pe - padEnd);
  const lostEntry = fit.menu ? menu - entry : 0;
  if (Math.abs(lostItems + lostGaps + lostPad + lostEntry - over) > 1e-5) say(`lost ${lostItems}+${lostGaps}+${lostPad}+${lostEntry} != over ${over}`);
  // The rungs, in order: a rung may lose only when every earlier one is at 0.
  const groups = [
    drawn.filter((d) => !d.steps && d.grows),
    drawn.filter((d) => !d.steps && !d.grows),
    drawn.filter((d) => d.steps && d.grows),
    drawn.filter((d) => d.steps && !d.grows),
  ];
  const lostIn = (g: typeof drawn): number => g.reduce((s, d) => s + Math.max(0, d.least - d.size), 0);
  const allZero = (g: typeof drawn): boolean => g.every((d) => d.size <= 1e-6);
  const losses = [...groups.map(lostIn), lostGaps, lostPad, lostEntry];
  const atZero = [...groups.map(allZero), gapNow <= 1e-6 || gaps.length === 0, padStart + padEnd <= 1e-6, entry <= 1e-6];
  let rung = 0;
  losses.forEach((l, k) => {
    if (l <= 1e-6) return;
    rung = Math.max(rung, k <= 1 ? k + 1 : k <= 3 ? 3 : k);
    for (let j = 0; j < k; j++) if (!atZero[j]) say(`rung ${k + 1} lost ${l} while rung ${j + 1} still has length`);
  });
  // Elastic parts share: one ratio of drawn to least in a growing group (items with least 0 are at 0 and say nothing).
  for (const g of [groups[0]!, groups[2]!]) {
    const ratios = g.filter((d) => d.least > EPS).map((d) => d.size / d.least);
    if (ratios.some((x) => Math.abs(x - ratios[0]!) > 1e-6)) say(`growers don't share: ${ratios.join(" ")}`);
  }
  // Rigid parts one at a time, in the squeeze order: zeros first, at most one partly cut, then whole.
  for (const g of [groups[1]!, groups[3]!]) {
    const order = [...g].sort(squeezeOrder);
    let phase = 0; // 0 zeros, 1 partial seen, 2 whole
    for (const d of order) {
      const st = d.size <= 1e-6 ? 0 : d.size < d.least - 1e-6 ? 1 : 2;
      if (st < phase || (st === 1 && phase === 1)) say(`rigid order broken at ${d.id} (${d.size} of ${d.least})`);
      phase = Math.max(phase, st);
    }
  }
  // At most one rigid part partly cut, anywhere.
  if (drawn.filter((d) => !d.grows && d.size > 1e-6 && d.size < d.least - 1e-6).length > 1) say("two rigid parts partly cut");
  // The entry: whole while the length allows it, before the end padding while the padding is whole.
  if (fit.menu && L >= menu - EPS && entry < menu - 1e-6) say(`entry cut to ${entry} in a ${L} stack`);
  return { problems, rung, frame };
}

/** The clamp the rule replaces: the base fit with its » entry pulled back to the stack's end. */
function clamped(fit: StackFit): StackFit {
  if (!fit.menu) return fit;
  const [a, b] = along(fit.axis, fit.menu.rect);
  const start = Math.min(a, fit.length - (b - a));
  const rect = fit.axis === "column" ? { ...fit.menu.rect, y: start } : { ...fit.menu.rect, x: start };
  return { ...fit, menu: { ...fit.menu, rect }, items: fit.items.map((p) => (fit.menu!.items.includes(p.id) ? { ...p, rect } : p)) };
}

/** A fit as data, its steps without `held` (newer than the 26.11.64 fit it is compared with). */
const plain = (fit: StackFit): unknown => JSON.parse(JSON.stringify({ ...fit, ...(fit.steps ? { steps: fit.steps.map(({ held: _, ...s }) => s) } : {}) }));

describe("a stack that doesn't fit is squeezed, inside its length", () => {
  it("holds every rule over a seeded sweep, which is not vacuous", () => {
    const rnd = seeded(5160);
    const bad: string[] = [];
    const count = { overflowMenu: 0, overflowNoMenu: 0, frame: 0, rung: [0, 0, 0, 0, 0, 0, 0] };
    for (let s = 0; s < 6000; s++) {
      const { input, options } = sample(rnd);
      const fit = fitStack(input, options);
      const r = read(input, fit);
      for (const p of r.problems) bad.push(`${s}: ${p}`);
      if (overOf(fit) > EPS) {
        // (What a divider reads of a squeezed fit: none of the way from the least toward the asks.)
        if (sizesOf(fit)?.tight !== 0) bad.push(`${s}: tight ${sizesOf(fit)?.tight} in a squeezed fit`);
        if (fit.menu) count.overflowMenu++;
        else count.overflowNoMenu++;
        if (r.frame) count.frame++;
      }
      count.rung[r.rung]!++;
      // Outside overflow, the 26.11.64 fit exactly; with it, the same forms, notes, need and history. A previous fit
      // whose history has a step taken after a title's shrink starts with the title shrunk (that fit held it again), so
      // there the growers may share the room as a fresh fit has them: the same forms, notes, need and history.
      const base = baseFit(input, options);
      const keep = (f: StackFit) => JSON.stringify({ forms: f.items.map((p) => [p.id, p.form, p.kind]), notes: f.notes, need: f.need, steps: (plain(f) as StackFit).steps, cross: f.cross, menu: f.menu?.items });
      const shrank = options.previous?.steps?.some((x) => x.held === false) === true;
      if (overOf(fit) <= EPS && !shrank) {
        if (JSON.stringify(plain(fit)) !== JSON.stringify(plain(base))) bad.push(`${s}: a fit without overflow moved`);
      } else if (keep(fit) !== keep(base)) bad.push(`${s}: forms, notes, need or history moved`);
    }
    expect(bad.slice(0, 10)).toEqual([]);
    expect(count.overflowMenu).toBeGreaterThan(50);
    expect(count.overflowNoMenu).toBeGreaterThan(50);
    expect(count.frame).toBeGreaterThan(20);
    for (let k = 1; k <= 6; k++) expect(count.rung[k], `rung ${k}`).toBeGreaterThan(20);
  });

  it("the » is null or holds an item: never an empty entry, fresh or from a history, and exactly the items placed in it", () => {
    const rnd = seeded(9080);
    let withMenu = 0;
    for (let s = 0; s < 3000; s++) {
      const { input, options } = sample(rnd);
      const fit = fitStack(input, options);
      const inMenu = fit.items.filter((p) => formMenu(input.items.find((it) => it.id === p.id)!.forms[p.form]!)).map((p) => p.id);
      if (fit.menu === null) {
        expect(inMenu, `${s}: no » entry, no item in a menu form`).toEqual([]);
        continue;
      }
      withMenu++;
      expect(fit.menu.items.length, `${s}: a » entry holds at least one item`).toBeGreaterThan(0);
      expect(fit.menu.items, `${s}: the » holds the items placed in it`).toEqual(inMenu);
    }
    expect(withMenu, "fits with a » entry").toBeGreaterThan(300);
  });

  it("finds the defect in the base fit and in the clamp (the property bites)", () => {
    const rnd = seeded(5160);
    let base = 0;
    let clamp = 0;
    for (let s = 0; s < 3000; s++) {
      const { input, options } = sample(rnd);
      const fit = baseFit(input, options);
      if (read(input, fit).problems.length > 0) base++;
      if (read(input, clamped(fit)).problems.length > 0) clamp++;
    }
    expect(base).toBeGreaterThan(50);
    expect(clamp).toBeGreaterThan(50);
  });

  it("each drawn size moves continuously and never grows as a squeezed stack gets shorter, from the onset down", () => {
    const rnd = seeded(5161);
    let compared = 0;
    for (let s = 0; s < 150; s++) {
      const { input } = sample(rnd);
      let prev: StackFit | null = null;
      for (let length = 600; length >= 0; length -= 0.5) {
        const fit = fitStack({ ...input, length });
        // (Only where the stack is squeezed on at least one side: above the onset the give-way sizes are not this rule's.)
        if (prev && overOf(fit) > EPS && prev.items.every((p, i) => p.form === fit.items[i]!.form)) {
          for (let i = 0; i < fit.items.length; i++) {
            if (fit.menu?.items.includes(fit.items[i]!.id)) continue;
            const was = along(fit.axis, prev.items[i]!.rect);
            const now = along(fit.axis, fit.items[i]!.rect);
            const d = was[1] - was[0] - (now[1] - now[0]);
            expect(d, `${s} @ ${length} ${fit.items[i]!.id}`).toBeGreaterThanOrEqual(-1e-6);
            expect(d, `${s} @ ${length} ${fit.items[i]!.id}`).toBeLessThanOrEqual(0.5 + 1e-6);
            compared++;
          }
        }
        prev = fit;
      }
    }
    expect(compared).toBeGreaterThan(10000);
  });

  it("leaves the dividers of a squeezed stack still: no range, and a drag or reset writes nothing", () => {
    const rnd = seeded(5162);
    let pairs = 0;
    for (let s = 0; s < 4000; s++) {
      const { input } = sample(rnd);
      const fit = fitStack(input);
      if (overOf(fit) <= EPS) continue;
      for (const d of dividers(input, fit)) {
        pairs++;
        expect(d.range).toEqual({ min: 0, max: 0 });
        expect(resizeBetween(input, d.before, d.after, 30)).toBe(input);
        expect(resizeBetween(input, d.before, d.after, -30)).toBe(input);
        expect(resetBetween(input, d.before, d.after)).toBe(input);
      }
    }
    expect(pairs).toBeGreaterThan(20);
  });

  it("squeezes a host row that grows from 0 not at all, and a stepping fixed part with the movable items", () => {
    const f = (id: string, min: number, extra: Partial<StackItem> = {}, grows = false): StackItem => ({ id, used: 0, fixed: true, forms: [form("row", min, grows ? min + 60 : min, { grows })], ...extra });
    const input: StackInput = {
      axis: "row",
      length: 150,
      cross: { min: 24, max: 24, rail: 24 },
      gap: 4,
      pad: { start: 4, end: 4 },
      menu: { main: 24 },
      items: [f("row", 0, {}, true), f("name", 60, {}, true), f("lights", 52), { id: "page", used: 0, fixed: true, stepping: true, forms: [form("row", 56)] }, barGroup("tools", 1)],
    };
    const fit = fitStack(input);
    expect(read(input, fit).problems).toEqual([]);
    const size = (id: string): number => fit.items.find((p) => p.id === id)!.rect.width;
    expect(size("row")).toBe(0);
    // Over by 4 + 0 + 60 + 52 + 56 + 4 * 4 (four drawn, the entry) + 24 + 4 - 150 = 66: the name gives 60, the lights 6,
    // and the stepping page, with the movable items, keeps its 56.
    expect(fit.notes).toContainEqual({ code: "overflow", over: 66 });
    expect(size("name")).toBeCloseTo(0, 9);
    expect(size("lights")).toBeCloseTo(46, 9);
    expect(size("page")).toBe(56);
  });
});

/**
 * Rigid movable items that have no step left (one form each), with random ages (some alike), some kept, a few ranked,
 * on a stack shorter than their least: what the squeeze reads past the rank.
 */
function aged(rnd: () => number): StackInput {
  const n = 2 + Math.floor(rnd() * 5);
  const items: StackItem[] = [];
  for (let k = 0; k < n; k++) {
    const extra = rnd() < 0.2 ? { rank: 1 } : {};
    items.push({ id: `t${k}`, used: Math.floor(rnd() * 4), ...(rnd() < 0.25 ? { kept: true } : {}), forms: [form("rail", 20 + Math.floor(rnd() * 60), undefined, extra)] });
  }
  const need = items.reduce((s, it) => s + it.forms[0]!.main.min, 0) + 4 * (n - 1) + 8;
  return { axis: "column", length: Math.round(need * (0.2 + 0.79 * rnd()) * 10) / 10, cross: { min: 30, max: 30, rail: 30 }, gap: 4, pad: { start: 4, end: 4 }, items };
}

describe("the squeeze reads the whole give-way order", () => {
  it("of two items alike in rank and kept, the one used longer ago is at 0 before the other yields; the place decides only between items alike in every key", () => {
    const rnd = seeded(5163);
    const bad: string[] = [];
    // (the windows where the old order, rank then the later, would have cut the other one first: the property bites)
    const count = { ageOverPlace: 0, keptOverPlace: 0, placeOnly: 0 };
    for (let s = 0; s < 4000; s++) {
      const input = aged(rnd);
      const fit = fitStack(input);
      if (overOf(fit) <= EPS) continue;
      for (const p of read(input, fit).problems) bad.push(`${s}: ${p}`);
      const drawn = fit.items.map((p, at) => {
        const it = input.items.find((i) => i.id === p.id)!;
        const f = it.forms[p.form]!;
        const size = along(fit.axis, p.rect)[1] - along(fit.axis, p.rect)[0];
        return { id: p.id, at, it, f, size, yields: size < f.main.min - 1e-6, zero: size <= 1e-6 };
      });
      for (const a of drawn)
        for (const b of drawn) {
          if (a === b || rankOf(a.f) !== rankOf(b.f)) continue;
          const sameKept = (a.it.kept ?? false) === (b.it.kept ?? false);
          // Older first: b, used later, yields only once a is at 0.
          if (sameKept && a.it.used < b.it.used && b.yields && !a.zero) bad.push(`${s}: ${b.id} (used ${b.it.used}) yields while ${a.id} (used ${a.it.used}) is ${a.size}`);
          // The place only between items alike in every key: the later first.
          if (sameKept && a.it.used === b.it.used && a.at > b.at && b.yields && !a.zero) bad.push(`${s}: ${b.id} yields before the later ${a.id}, alike in every key`);
          if (!a.zero && !a.yields) continue;
          if (sameKept && a.it.used < b.it.used && a.at < b.at && !b.zero) count.ageOverPlace++;
          if (!a.it.kept && b.it.kept && a.at < b.at && !b.zero) count.keptOverPlace++;
          if (sameKept && a.it.used === b.it.used && a.at > b.at && !b.zero) count.placeOnly++;
        }
    }
    expect(bad.slice(0, 10)).toEqual([]);
    expect(count.ageOverPlace).toBeGreaterThan(100);
    expect(count.keptOverPlace).toBeGreaterThan(30);
    expect(count.placeOnly).toBeGreaterThan(30);
  });

  it("cuts the tile used longest ago on a rail of tiles with no » (the earliest in the rail when that is the oldest)", () => {
    const tile = (id: string, used: number): StackItem => ({ id, used, forms: [form("rail", 58)] });
    const input: StackInput = { axis: "column", length: 376, cross: { min: 30, max: 30, rail: 30 }, items: ["a", "b", "c", "d", "e", "f", "g", "h"].map((id, i) => tile(id, i + 1)) };
    const fit = fitStack(input);
    expect(fit.notes).toContainEqual({ code: "overflow", over: 88 });
    const size = (id: string): number => fit.items.find((p) => p.id === id)!.rect.height;
    expect(size("a")).toBe(0);
    expect(size("b")).toBeCloseTo(28, 9);
    for (const id of ["c", "d", "e", "f", "g", "h"]) expect(size(id)).toBe(58);
  });
});
