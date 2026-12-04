/**
 * Growing back is the exact reverse of giving way for a form too wide across too: an item whose last drawn form has a
 * `cross.min` over the stack's cross size keeps that form on the way down (B2: cross size never puts an item in the »),
 * so the way back brings it out of the » into that same form.
 */
import { describe, expect, it } from "vitest";
import { fitStack, type StackFit, type StackForm, type StackInput, type StackItem } from "../src/stack";
import { seeded } from "./stack-fixture";

const f = (kind: StackForm["kind"], main: number, crossMin?: number): StackForm => ({
  kind,
  main: { min: main, natural: main },
  cross: { natural: crossMin ?? 20, ...(crossMin !== undefined ? { min: crossMin } : {}) },
});

/** A column drawn as a rail: no form sets the cross size, so the stack is `rail` (30) across. */
const column = (items: readonly StackItem[], length: number): StackInput => ({ axis: "column", length, cross: { min: 120, max: 360, rail: 30 }, items, gap: 4, menu: { main: 24 } });

function walk(items: readonly StackItem[], lengths: readonly number[], first?: StackFit): StackFit[] {
  const out: StackFit[] = [];
  let previous = first;
  for (const length of lengths) {
    const fit = fitStack(column(items, length), previous ? { previous } : {});
    out.push(fit);
    previous = fit;
  }
  return out;
}

const formsOf = (fit: StackFit): number[] => fit.items.map((p) => p.form);

describe("growing back with a form too wide across", () => {
  it("an item whose last drawn form is wider than the rail comes back out of the » into it, as a fresh fit has it", () => {
    const a: StackItem = { id: "a", used: 0, forms: [f("row", 44, 40), f("icons", 20, 40), f("menu", 0)] };
    const b: StackItem = { id: "b", used: 1, forms: [f("row", 100), f("icons", 30), f("menu", 0)] };
    const items = [a, b];
    const shrink = walk(items, [200, 100, 60, 40, 10]);
    expect(formsOf(shrink.at(-1)!), "both in the » at 10").toEqual([2, 2]);
    const grow = walk(items, [40, 60, 100, 200], shrink.at(-1));
    for (const fit of grow) {
      expect(formsOf(fit), `at ${fit.length}: back up as fresh`).toEqual(formsOf(fitStack(column(items, fit.length))));
    }
    expect(formsOf(grow.at(-1)!), "at 200: a in its icons (too wide, kept), b open").toEqual([1, 0]);
    expect(grow.at(-1)!.notes, "the too-wide note says a is clipped").toContainEqual({ code: "too-wide", id: "a" });
  });
});

/** A random column of 2–5 groups, some forms wider across than the rail (`cross.min` 31–60), each ending in the menu. */
function randomColumn(rnd: () => number): StackItem[] {
  const n = 2 + Math.floor(rnd() * 4);
  const kinds: StackForm["kind"][] = ["row", "stacked", "icons"];
  return Array.from({ length: n }, (_, i) => {
    let main = 40 + Math.floor(rnd() * 80);
    const forms: StackForm[] = [];
    for (const kind of kinds) {
      if (forms.length > 0 && rnd() < 0.3) continue;
      const wide = rnd() < 0.4 ? 31 + Math.floor(rnd() * 30) : undefined;
      forms.push(f(kind, main, wide));
      main = Math.max(8, main - 10 - Math.floor(rnd() * 30));
    }
    forms.push(f("menu", 0));
    return { id: `g${i}`, used: Math.floor(rnd() * 5), ...(rnd() < 0.2 ? { kept: true } : {}), forms };
  });
}

describe("property: growing back after giving way is the exact reverse, with forms too wide across", () => {
  it("a random column with cross-wide forms, walked down and back up: the same forms at every length", () => {
    const rnd = seeded(9120);
    let wideKept = 0;
    for (let k = 0; k < 300; k++) {
      const items = randomColumn(rnd);
      const top = items.reduce((s, it) => s + it.forms[0]!.main.natural + 4, 20);
      const lengths = Array.from({ length: Math.floor(top / 3) + 1 }, (_, i) => top - 3 * i);
      const shrink = walk(items, lengths);
      const grow = walk(items, [...lengths].reverse(), shrink.at(-1));
      const back = new Map(grow.map((fit) => [fit.length, formsOf(fit)]));
      for (const fit of shrink) {
        if (fit.notes.some((n) => n.code === "too-wide")) wideKept++;
        expect(back.get(fit.length), `seed ${k} at ${fit.length}: exact reverse with a form too wide across`).toEqual(formsOf(fit));
      }
    }
    expect(wideKept, "fits that keep a form too wide across").toBeGreaterThan(1000);
  });
});
