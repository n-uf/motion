/**
 * A form's level (`StackForm.level`): a pin, read before the rank in the one give-way order.
 *
 * - the two readings: `formRank` is any finite rank, else 0; `formLevel` a whole number 0 or more, else 0;
 * - steps are taken level by level: no step into a form that isn't a menu form follows a step into a higher level, and a
 *   batch into the » never takes a higher level while a step of a lower one is open, a growing title's hold included;
 * - ranks are relative: adding one number to every rank changes no fit; a junk level is no level;
 * - the ladder's pin is its level, and its ranks are the same at every level;
 * - the promise, as drawn: while a pinned group hides a control, every group of a lower level is at its last form,
 *   whatever the priorities (here: a number added to all of a group's ranks), and beside a growing title, the title is
 *   at its least;
 * - growing back is the exact reverse with levels too, and a change of levels alone takes no step under `previous`.
 */
import { describe, expect, it } from "vitest";
import { controlLadder, fitStack, formLevel, formMenu, formRank, type ControlLadderSpec, type StackFit, type StackForm, type StackInput, type StackItem } from "../src/stack";
import { seeded } from "./stack-fixture";
import { GAP, barAt, down, randomSpec, shapeOf, tierEnd, up, walk, wide } from "./ladder-fixture";

const int = (rnd: () => number, lo: number, hi: number): number => lo + Math.floor(rnd() * (hi - lo + 1));
const KINDS = ["row", "icons", "fold"] as const;
const JUNK = [-1, 0.5, Number.NaN, Infinity, -Infinity, 2.5] as const;

/**
 * A random bar of hand-written items: 2 to 5 forms each, shorter one after another, levels that never go down along an
 * item's forms (a pin lifts its later forms), ranks from -2000 to 3000, random ages and kept flags; most items end in a
 * menu form, and some forms are shorter than the » entry, so batches happen. With `title`, a growing title (fixed, least
 * 20, natural 120) stands at a random place.
 */
function randomBar(rnd: () => number, o: { title?: boolean; titleLevel?: number } = {}): StackInput {
  const n = int(rnd, 2, 10);
  const items: StackItem[] = [];
  for (let i = 0; i < n; i++) {
    const count = int(rnd, 1, 4);
    let length = int(rnd, 20, 160);
    let level = rnd() < 0.3 ? int(rnd, 0, 2) : 0;
    const forms: StackForm[] = [];
    for (let k = 0; k < count; k++) {
      if (k > 0) {
        length = Math.max(2, length - int(rnd, 1, 60));
        if (rnd() < 0.3) level += 1;
      }
      forms.push({ kind: KINDS[Math.min(k, 2)]!, main: { min: length, natural: length }, cross: { natural: 28 }, rank: int(rnd, -2000, 3000), ...(level > 0 ? { level } : {}) });
    }
    if (rnd() < 0.8) {
      if (rnd() < 0.3) level += 1;
      forms.push({ kind: "menu", main: { min: 0, natural: 0 }, cross: { natural: 0 }, rank: int(rnd, -2000, 3000), ...(level > 0 ? { level } : {}) });
    }
    items.push({ id: `i${i}`, used: int(rnd, 0, 9), ...(rnd() < 0.2 ? { kept: true } : {}), forms });
  }
  if (o.title) items.splice(int(rnd, 0, items.length), 0, { id: "title", used: 0, fixed: true, forms: [{ kind: "header", main: { min: 20, natural: 120, grows: true }, cross: { natural: 28 }, ...(o.titleLevel ? { level: o.titleLevel } : {}) }] });
  const need = items.reduce((s, it) => s + it.forms[0]!.main.min, 0) + (n - 1) * 4;
  return { axis: "row", length: int(rnd, 0, need), cross: { min: 20, max: 60 }, items, gap: 4, menu: { main: 24 } };
}

/** The input with `f` applied to every form. */
const mapForms = (input: StackInput, f: (form: StackForm, item: StackItem) => StackForm): StackInput => ({ ...input, items: input.items.map((it) => ({ ...it, forms: it.forms.map((x) => f(x, it)) })) });
/** What a fit draws: each item's form and rect, the » and the notes. */
const drawn = (fit: StackFit) => ({ items: fit.items, menu: fit.menu, notes: fit.notes });

describe("the two readings", () => {
  it("formRank reads any finite rank as it is, everything else as 0; formLevel a whole number 0 or more, everything else as 0", () => {
    const f = (more: Partial<StackForm>): StackForm => ({ kind: "row", main: { min: 1, natural: 1 }, cross: { natural: 1 }, ...more });
    for (const r of [0, -1, -5000, 1.5, 2000, 1e9]) expect(formRank(f({ rank: r })), `one reading: rank ${r}`).toBe(r);
    for (const r of [Number.NaN, Infinity, -Infinity, undefined]) expect(formRank(f(r === undefined ? {} : { rank: r })), `one reading: rank ${r}`).toBe(0);
    for (const l of [0, 1, 2, 7]) expect(formLevel(f({ level: l })), `one reading: level ${l}`).toBe(l);
    for (const l of [...JUNK, undefined]) expect(formLevel(f(l === undefined ? {} : { level: l })), `one reading: level ${l}`).toBe(0);
  });
});

describe("a level comes before the rank", () => {
  it("steps are taken level by level: no step into a form that isn't a menu form follows a step into a higher level (batches and a growing title's hold included)", () => {
    const rnd = seeded(8030);
    let levelled = 0;
    let batches = 0;
    let mixed = 0;
    for (let k = 0; k < 1500; k++) {
      const input = randomBar(rnd, { title: k % 2 === 1 });
      const fit = fitStack(input);
      const byId = new Map(input.items.map((it) => [it.id, it]));
      let top = 0;
      const levels = new Set<number>();
      const sizes = new Map<number, Set<number>>();
      for (const s of fit.steps ?? []) {
        const f = byId.get(s.id)!.forms[s.to]!;
        const level = formLevel(f);
        levels.add(level);
        if (!formMenu(f)) expect(level, `seed ${k}: level by level (${s.id} into ${s.to} after a step of level ${top})`).toBeGreaterThanOrEqual(top);
        top = Math.max(top, level);
        if (s.batch !== undefined) sizes.set(s.batch, new Set([...(sizes.get(s.batch) ?? []), level]));
      }
      if (levels.size > 1) levelled++;
      for (const set of sizes.values()) {
        batches++;
        if (set.size > 1) mixed++;
      }
    }
    expect(levelled, "fits whose steps span levels").toBeGreaterThan(200);
    expect(batches, "batches into the »").toBeGreaterThan(20);
    expect(mixed, "batches that span levels (no lower step open)").toBeGreaterThan(5);
  });

  it("a title's shrink is a step of its level: a growing title below its natural length leaves no item a step of a lower level, whatever its kind", () => {
    const rnd = seeded(8040);
    let shrunk = 0;
    for (let k = 0; k < 1500; k++) {
      const titleLevel = int(rnd, 1, 2);
      const input = randomBar(rnd, { title: true, titleLevel });
      const fit = fitStack(input);
      if (fit.items.find((x) => x.id === "title")!.rect.width >= 120 - 0.5) continue;
      shrunk++;
      for (const p of fit.items) {
        const forms = input.items.find((it) => it.id === p.id)!.forms;
        const next = forms[p.form + 1];
        // (a step into the » alone may not shorten the bar: the entry costs its length, so it waits for a batch; a form
        // no shorter is no step)
        if (!next || formMenu(next) || next.main.min >= forms[p.form]!.main.min) continue;
        expect(formLevel(next), `seed ${k}: the title (level ${titleLevel}) shrank while ${p.id} had a step of level ${formLevel(next)} left`).toBeGreaterThanOrEqual(titleLevel);
      }
    }
    expect(shrunk, "fits where a levelled title shrank").toBeGreaterThan(200);
  });

  it("growing back beside a levelled title: a step of a lower level, whatever its kind, comes back only while the title holds", () => {
    const title: StackItem = { id: "title", used: 0, fixed: true, forms: [{ kind: "header", main: { min: 20, natural: 120, grows: true }, cross: { natural: 28 }, level: 1 }] };
    const a: StackItem = { id: "a", used: 0, forms: [{ kind: "row", main: { min: 100, natural: 100 }, cross: { natural: 28 } }, { kind: "icons", main: { min: 50, natural: 50 }, cross: { natural: 28 } }] };
    const bar = (length: number): StackInput => ({ axis: "row", length, cross: { min: 20, max: 60 }, items: [a, title], gap: 4 });
    // At 174 the icons and the title's natural length fit (50 + 4 + 120); at 200 the row and the title's do not (224).
    const down = fitStack(bar(174), { previous: fitStack(bar(240)) });
    expect(down.items.map((p) => p.form), "the level-0 icons step before the level-1 title shrinks").toEqual([1, 0]);
    expect(down.items[1]!.rect.width).toBe(120);
    const back = fitStack(bar(200), { previous: down });
    expect(back.items.map((p) => p.form), "growing back beside a levelled title: as fresh, the icons stay while the title holds").toEqual(fitStack(bar(200)).items.map((p) => p.form));
    expect(back.items[0]!.form).toBe(1);
  });

  it("a batch into the » of a lower level than a title's comes before the title shrinks", () => {
    const title: StackItem = { id: "title", used: 0, fixed: true, forms: [{ kind: "header", main: { min: 20, natural: 120, grows: true }, cross: { natural: 28 }, level: 1 }] };
    const item = (id: string): StackItem => ({ id, used: 0, forms: [{ kind: "row", main: { min: 20, natural: 20 }, cross: { natural: 28 } }, { kind: "menu", main: { min: 0, natural: 0 }, cross: { natural: 0 } }] });
    // Neither row goes into the » alone (the entry costs 24 + a gap), both together do: a level-0 batch.
    const fit = fitStack({ axis: "row", length: 120, cross: { min: 20, max: 60 }, items: [item("a"), item("b"), title], gap: 4, menu: { main: 24 } });
    expect(fit.menu?.items, "the level-0 batch went into the » before the level-1 title shrank").toEqual(["a", "b"]);
    expect(fit.items.find((p) => p.id === "title")!.rect.width).toBeCloseTo(120 - 24 - 4, 6);
  });

  it("a step into the » that opens only after the title shrank comes back with the title at its least", () => {
    const form = (kind: StackForm["kind"], min: number, more: Partial<StackForm> = {}): StackForm => ({ kind, main: { min, natural: min }, cross: { natural: kind === "menu" ? 0 : 28 }, ...more });
    const items: StackItem[] = [
      { id: "i0", used: 0, forms: [form("row", 51, { rank: 522 }), form("icons", 44, { level: 1, rank: -656 }), form("menu", 0, { level: 1, rank: -523 })] },
      { id: "title", used: 0, fixed: true, forms: [{ kind: "header", main: { min: 20, natural: 120, grows: true }, cross: { natural: 28 }, level: 1 }] },
      { id: "i1", used: 0, forms: [form("row", 31, { rank: 1185 }), form("icons", 2, { rank: 1756 }), form("fold", 2, { rank: -652 }), form("menu", 0, { rank: 2571 })] },
    ];
    const bar = (length: number): StackInput => ({ axis: "row", length, cross: { min: 20, max: 60 }, items, gap: 4, menu: { main: 24 } });
    const back = fitStack(bar(131), { previous: fitStack(bar(33)) });
    expect(back.items.map((p) => p.form), "from 33 to 131: out of the », as fresh").toEqual(fitStack(bar(131)).items.map((p) => p.form));
    expect(back.menu, "nothing left in the »").toBeNull();
  });

  it("ranks are relative: adding one number to every rank changes no fit, fresh or along a walk", () => {
    const rnd = seeded(8031);
    for (let k = 0; k < 600; k++) {
      const input = randomBar(rnd);
      const c = int(rnd, -5000, 5000) + (rnd() < 0.5 ? 0.25 : 0);
      const shifted = mapForms(input, (f) => ({ ...f, rank: formRank(f) + c }));
      expect(drawn(fitStack(shifted)), `seed ${k}: ranks are relative, +${c}`).toEqual(drawn(fitStack(input)));
      const shorter = { ...input, length: Math.max(0, input.length - int(rnd, 1, 80)) };
      const a = fitStack(shorter, { previous: fitStack(input) });
      const b = fitStack({ ...shifted, length: shorter.length }, { previous: fitStack(shifted) });
      expect(drawn(b), `seed ${k}: ranks are relative under previous, +${c}`).toEqual(drawn(a));
    }
  });

  it("no level, no change: a junk level anywhere reads as no level", () => {
    const rnd = seeded(8032);
    for (let k = 0; k < 600; k++) {
      const input = mapForms(randomBar(rnd), (f) => {
        const { level: _drop, ...rest } = f;
        return rest;
      });
      const junk = mapForms(input, (f) => (rnd() < 0.6 ? { ...f, level: JUNK[int(rnd, 0, JUNK.length - 1)]! } : f));
      expect(drawn(fitStack(junk)), `seed ${k}: a junk level is no level`).toEqual(drawn(fitStack(input)));
      const zero = mapForms(input, (f) => ({ ...f, level: 0 }));
      expect(drawn(fitStack(zero)), `seed ${k}: level 0 is no level`).toEqual(drawn(fitStack(input)));
    }
  });

  it("an overflowed bar squeezes the lower level first, whatever the ranks", () => {
    const one = (id: string, more: Partial<StackForm>): StackItem => ({ id, used: 0, forms: [{ kind: "row", main: { min: 100, natural: 100 }, cross: { natural: 28 }, ...more }] });
    const fit = fitStack({ axis: "row", length: 150, cross: { min: 20, max: 60 }, gap: 0, items: [one("pinned", { rank: 0, level: 1 }), one("plain", { rank: 500 })] });
    expect(fit.items.map((p) => Math.round(p.rect.width)), "squeezed level by level").toEqual([100, 50]);
  });

  it("without a history, the item whose step was of the higher level grows back first, whatever the ranks", () => {
    const row = (length: number, more: Partial<StackForm> = {}): StackForm => ({ kind: "row", main: { min: length, natural: length }, cross: { natural: 28 }, ...more });
    // c's step is last when the fit is made, first after (so a fresh fit is no pure gain, and the kept forms grow back)
    const input = (length: number, cLevel: number): StackInput => ({
      axis: "row",
      length,
      cross: { min: 20, max: 60 },
      gap: 4,
      items: [
        { id: "a", used: 0, forms: [row(100), row(40, { rank: 900 })] },
        { id: "b", used: 0, forms: [row(100), row(40, { rank: 0, level: 1 })] },
        { id: "c", used: 0, forms: [row(60), row(30, { rank: -5, level: cLevel })] },
      ],
    });
    const shrunk = fitStack(input(148, 2));
    expect(shrunk.items.map((p) => p.form), "the hand case shrinks as meant").toEqual([1, 1, 0]);
    const { steps: _, ...handBuilt } = shrunk;
    expect(fitStack(input(208, 0), { previous: handBuilt }).items.map((p) => p.form), "the higher level grows back first, with no history").toEqual([1, 0, 0]);
  });

  it("without a history, an item leaves the » only after a later step of a higher level came back, at the same rank too", () => {
    const row = (length: number, more: Partial<StackForm> = {}): StackForm => ({ kind: "row", main: { min: length, natural: length }, cross: { natural: 28 }, ...more });
    const input = (length: number): StackInput => ({
      axis: "row",
      length,
      cross: { min: 20, max: 60 },
      gap: 4,
      menu: { main: 24 },
      items: [
        { id: "late", used: 0, forms: [row(200), row(60, { rank: 5, level: 1 })] },
        { id: "early", used: 0, forms: [row(100), row(80, { rank: 1 }), { kind: "menu", main: { min: 0, natural: 0 }, cross: { natural: 0 }, rank: 5 }] },
      ],
    });
    const shrunk = fitStack(input(88));
    expect(shrunk.items.map((p) => p.form), "the hand case shrinks as meant").toEqual([1, 2]);
    const { steps: _, ...handBuilt } = shrunk;
    expect(fitStack(input(150), { previous: handBuilt }).items.map((p) => p.form), "grows back level by level, with no history").toEqual([1, 2]);
  });

  // (as with ranks: an overflowed bar squeezes its items in the order, which is no step taken, so only its lengths may move)
  it("a change of levels alone takes no step under previous, as a change of ranks alone takes none", () => {
    const steps = (fit: StackFit) => ({ forms: fit.items.map((p) => [p.id, p.form]), menu: fit.menu?.items ?? [] });
    const over = (fit: StackFit): boolean => fit.notes.some((n) => n.code === "overflow");
    const rnd = seeded(8033);
    let moved = 0;
    for (let k = 0; k < 600; k++) {
      const input = randomBar(rnd);
      const before = fitStack(input);
      const relevelled = mapForms(input, (f) => (rnd() < 0.5 ? { ...f, level: int(rnd, 0, 3) } : f));
      if (JSON.stringify(steps(fitStack(relevelled))) !== JSON.stringify(steps(before))) moved++;
      const kept = fitStack(relevelled, { previous: before });
      expect(steps(kept), `seed ${k}: a level change alone keeps every form and the »`).toEqual(steps(before));
      if (!over(before)) expect(drawn(kept), `seed ${k}: and with no overflow, the whole fit`).toEqual(drawn(before));
    }
    expect(moved, "fits a fresh solve would change").toBeGreaterThan(50);
  });
});

describe("the ladder's pin is its level", () => {
  it("keep sets the level of the partial folds, the fold and the menu (and the column's menu); the ranks are the same at every level", () => {
    const rnd = seeded(8034);
    for (let k = 0; k < 120; k++) {
      const spec = randomSpec(rnd, { strict: k % 2 === 0 });
      const plain = controlLadder(spec);
      const keep = [0, 1, 2, 3, ...JUNK][k % 10]!;
      const pinned = controlLadder({ ...spec, keep });
      const level = Number.isInteger(keep) && keep > 0 ? keep : 0;
      const end = tierEnd(shapeOf(spec));
      expect(pinned.row.map((f) => f.rank), `spec ${k}, keep ${keep}: the ladder's ranks at every level`).toEqual(plain.row.map((f) => f.rank));
      expect(pinned.row.map((f) => formLevel(f)), `spec ${k}, keep ${keep}: the ladder's pin is its level`).toEqual(plain.row.map((_, i) => (i <= end ? 0 : level)));
      expect(pinned.row.slice(0, end + 1).every((f) => f.level === undefined), `spec ${k}: the ladder's tier steps carry no level`).toBe(true);
      expect(pinned.column!.map((f) => formLevel(f)), `spec ${k}, keep ${keep}: the ladder's column menu`).toEqual([0, level]);
    }
  });
});

/** A bar of ladder groups, one pinned (`keep` 1), every group's ranks moved by a priority of up to ±1500. */
function pinnedBar(rnd: () => number): { items: StackItem[]; pinned: string } {
  const n = int(rnd, 2, 4);
  const items: StackItem[] = [];
  const pinned = `g${int(rnd, 0, n - 1)}`;
  for (let i = 0; i < n; i++) {
    // (a fold longer than the » entry and a gap: every group's menu step shortens the bar alone, so no batch decides)
    const spec: ControlLadderSpec = { ...randomSpec(rnd, { strict: true }), more: 40 };
    const id = `g${i}`;
    const p = int(rnd, -1500, 1500);
    const forms = controlLadder({ ...spec, ...(id === pinned ? { keep: 1 } : {}) }).row.map((f) => ({ ...f, rank: formRank(f) + p }));
    items.push({ id, used: int(rnd, 0, 9), forms });
  }
  return { items, pinned };
}
/** A growing title of a bar (fixed, natural 180, least 40): it holds its natural length while it can. */
const TITLE_NATURAL = 180;
const titleItem: StackItem = { id: "title", used: 0, fixed: true, forms: [{ kind: "header", main: { min: 40, natural: TITLE_NATURAL, grows: true }, cross: { natural: 28 } }] };
const widthOf = (items: readonly StackItem[]): number => Math.ceil(items.reduce((s, it) => s + it.forms[0]!.main.natural, 0) + (items.length - 1) * GAP + 10);

describe("the promise, as drawn", () => {
  it("while a pinned group hides a control, every group of a lower level is at its last form, whatever the priorities", () => {
    const rnd = seeded(8035);
    let hiding = 0;
    for (let k = 0; k < 60; k++) {
      const { items, pinned } = pinnedBar(rnd);
      const lengths = down(widthOf(items), 0).filter((_, i) => i % 3 === 0);
      const walked = walk(items, lengths);
      lengths.forEach((length, j) => {
        for (const fit of [walked[j]!, fitStack(barAt(items, length))]) {
          const p = fit.items.find((x) => x.id === pinned)!;
          const pf = items.find((x) => x.id === pinned)!.forms[p.form]!;
          if (!((pf.hides?.length ?? 0) > 0 || formMenu(pf))) continue;
          hiding++;
          for (const it of items) {
            if (it.id === pinned) continue;
            const at = fit.items.find((x) => x.id === it.id)!.form;
            expect(at, `bar ${k} at ${length}: the promise, as drawn: ${it.id} at its last form while ${pinned} hides a control`).toBe(it.forms.length - 1);
          }
        }
      });
    }
    expect(hiding, "fits where the pinned group hides a control").toBeGreaterThan(200);
  });

  it("a pin is absolute beside a growing title: while the pinned group hides a control, the title is at its least and no lower-level group has a step left", () => {
    const rnd = seeded(8039);
    let hiding = 0;
    for (let k = 0; k < 60; k++) {
      const bar = pinnedBar(rnd);
      const items = rnd() < 0.5 ? [titleItem, ...bar.items] : [...bar.items, titleItem];
      const lengths = down(widthOf(items), 0).filter((_, i) => i % 3 === 0);
      const walked = walk(items, lengths);
      lengths.forEach((length, j) => {
        for (const fit of [walked[j]!, fitStack(barAt(items, length))]) {
          const p = fit.items.find((x) => x.id === bar.pinned)!;
          const pf = items.find((x) => x.id === bar.pinned)!.forms[p.form]!;
          if (!((pf.hides?.length ?? 0) > 0 || formMenu(pf))) continue;
          hiding++;
          // (at its least: it has given up its natural length; the room no step can use still goes to it, as it grows)
          const t = fit.items.find((x) => x.id === "title")!.rect;
          expect(t.width, `bar ${k} at ${length}: pin first: the title shrank before ${bar.pinned} hides a control`).toBeLessThan(TITLE_NATURAL - 0.5);
          for (const it of bar.items) {
            if (it.id === bar.pinned) continue;
            expect(fit.items.find((x) => x.id === it.id)!.form, `bar ${k} at ${length}: pin first: ${it.id} has no step left while ${bar.pinned} hides a control`).toBe(it.forms.length - 1);
          }
        }
      });
    }
    expect(hiding, "fits where the pinned group hides a control beside a title").toBeGreaterThan(200);
  });

  it("exact reverse, with levels: shrinking then growing step by step gives the same fits on the way back, beside a title too", () => {
    const rnd = seeded(8036);
    for (let k = 0; k < 60; k++) {
      const { items: bar } = pinnedBar(rnd);
      // (on every fourth bar the title's shrink is of level 1, after the steps of level 0 whatever their kind)
      const title = k % 4 === 3 ? { ...titleItem, forms: [{ ...titleItem.forms[0]!, level: 1 }] } : titleItem;
      const items = k % 2 === 0 ? bar : [title, ...bar];
      const relevelled = items.map((it) => (rnd() < 0.4 ? { ...it, forms: it.forms.map((f, j) => (j > 1 ? { ...f, level: formLevel(f) + 1 } : f)) } : it));
      const top = widthOf(relevelled);
      const lengths = down(top, 0).filter((_, i) => i % 2 === 0);
      const shrink = walk(relevelled, lengths);
      const grow = walk(relevelled, up(0, top).filter((x) => lengths.includes(x)), shrink.at(-1));
      const back = new Map(grow.map((f) => [f.length, f.items.map((p) => p.form)]));
      for (const f of shrink) expect(back.get(f.length), `bar ${k} at ${f.length}: exact reverse, with levels`).toEqual(f.items.map((p) => p.form));
    }
  });

  it("exact reverse from a history without holds (an older version's, so no levels): a step's kind stands in", () => {
    const rnd = seeded(8036);
    /** A walk whose every fit is handed on as an older version's: its steps carry no `held`. */
    const older = (items: readonly StackItem[], lengths: readonly number[], first?: StackFit): StackFit[] => {
      const out: StackFit[] = [];
      let previous = first;
      for (const length of lengths) {
        const fit = fitStack(barAt(items, length), previous ? { previous } : {});
        out.push(fit);
        previous = { ...fit, steps: fit.steps?.map(({ held: _, ...s }) => s) };
      }
      return out;
    };
    for (let k = 0; k < 60; k++) {
      const { items: bar } = pinnedBar(rnd);
      const unlevelled = bar.map((it) => ({ ...it, forms: it.forms.map(({ level: _, ...f }) => f) }));
      const items = k % 2 === 0 ? unlevelled : [titleItem, ...unlevelled];
      const top = widthOf(items);
      const lengths = down(top, 0).filter((_, i) => i % 2 === 0);
      const shrink = older(items, lengths);
      const last = shrink.at(-1)!;
      const grow = older(items, up(0, top).filter((x) => lengths.includes(x)), { ...last, steps: last.steps?.map(({ held: _, ...s }) => s) });
      const back = new Map(grow.map((f) => [f.length, f.items.map((p) => p.form)]));
      for (const f of shrink) expect(back.get(f.length), `bar ${k} at ${f.length}: exact reverse from an older history`).toEqual(f.items.map((p) => p.form));
    }
  });
});

describe("growing back beside a title is the exact reverse", () => {
  it("a random bar with a growing title of any level, walked down and back up: the same forms at every length", () => {
    const rnd = seeded(9040);
    let titled = 0;
    // (150 bars, every 5th px: a few seconds on an idle machine, well inside the timeout under load)
    for (let k = 0; k < 150; k++) {
      const { items } = randomBar(rnd, { title: true, titleLevel: int(rnd, 0, 2) });
      const top = wide(items);
      const lengths = down(top, 0).filter((_, i) => i % 5 === 0);
      const shrink = walk(items, lengths);
      if (shrink.some((f) => f.items.find((p) => p.id === "title")!.rect.width < 120 - 0.5)) titled++;
      const grow = walk(items, up(0, top).filter((x) => lengths.includes(x)), shrink.at(-1));
      const back = new Map(grow.map((f) => [f.length, f.items.map((p) => p.form)]));
      for (const f of shrink) expect(back.get(f.length), `seed ${k} at ${f.length}: exact reverse beside a title`).toEqual(f.items.map((p) => p.form));
    }
    expect(titled, "walks where the title shrank").toBeGreaterThan(75);
  });

  it("a step taken after the title shrank comes back once it fits with the title at its least, as a fresh fit has it", () => {
    const title: StackItem = { id: "title", used: 0, fixed: true, forms: [{ kind: "header", main: { min: 20, natural: 120, grows: true }, cross: { natural: 28 } }] };
    const form = (kind: StackForm["kind"], main: number): StackForm => ({ kind, main: { min: main, natural: main }, cross: { natural: 28 } });
    // Row to icons changes the kind, so the title shrinks first; icons to the smaller icons is the same kind, but it
    // comes after the shrink too.
    const a: StackItem = { id: "a", used: 0, forms: [form("row", 100), form("icons", 60), form("icons", 40)] };
    const bar = (length: number): StackInput => ({ axis: "row", length, cross: { min: 20, max: 60 }, items: [a, title] });
    const at70 = fitStack(bar(70));
    expect(at70.items[0]!.form, "at 70: the smaller icons").toBe(2);
    const at85 = fitStack(bar(85), { previous: at70 });
    expect(at85.items.map((p) => p.form), "at 85, from 70: the icons, as fresh, never stalled").toEqual(fitStack(bar(85)).items.map((p) => p.form));
    expect(at85.items[0]!.form).toBe(1);
    // And on the way down: from the icons at 85, a fit at 70 takes the smaller icons with the title at its least, as fresh.
    const back70 = fitStack(bar(70), { previous: at85 });
    expect(back70.items.map((p) => p.rect.width), "at 70, from 85: as fresh").toEqual(at70.items.map((p) => p.rect.width));
  });
});
