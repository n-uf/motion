/**
 * A stack that doesn't fit is still drawn inside its length: the » entry lies whole at the stack's end, and no drawn item
 * reaches into it. The sample is a narrow title bar: the window's lights, its name, its status and its page are fixed, the
 * toolbars between them have all gone into the » menu, and the fixed parts plus the entry are a few px longer than the bar.
 */
import { describe, expect, it } from "vitest";
import { fitStack, type StackFit, type StackForm, type StackInput, type StackItem } from "../src/stack";
import { barGroup } from "./stack-fixture";

const EPS = 1e-6;
const form = (kind: StackForm["kind"], min: number, natural = min, grows = false): StackForm => ({ kind, main: { min, natural, ...(grows ? { grows } : {}) }, cross: { natural: 24 } });
const fixed = (id: string, f: StackForm): StackItem => ({ id, used: 0, fixed: true, forms: [f] });

/** lights 52, name 60 (grows to 120), [two toolbars], status 70, page 56; gap 4, pad 4 each side, a 24 px entry. */
const titleBar = (length: number): StackInput => ({
  axis: "row",
  length,
  cross: { min: 24, max: 24, rail: 24 },
  gap: 4,
  pad: { start: 4, end: 4 },
  menu: { main: 24 },
  items: [fixed("lights", form("row", 52)), fixed("name", form("row", 60, 120, true)), barGroup("tools", 1), barGroup("view", 2), fixed("status", form("row", 70)), fixed("page", form("row", 56))],
});

const span = (r: { x: number; width: number }): [number, number] => [r.x, r.x + r.width];

describe("a stack that doesn't fit stays inside its length", () => {
  it("the » entry of a title bar whose fixed parts fill it lies inside the bar, after the last drawn part", () => {
    // Fixed parts at their least, the gaps, the padding: 258 px. With the entry and its gap: 286 px; the bar is 279.4.
    const fit: StackFit = fitStack(titleBar(279.4));
    expect(fit.menu?.items).toEqual(["tools", "view"]);
    expect(fit.notes).toContainEqual({ code: "overflow", over: 286 - 279.4 });
    const [m0, m1] = span(fit.menu!.rect);
    expect(m0).toBeGreaterThanOrEqual(-EPS);
    expect(m1).toBeLessThanOrEqual(fit.length + EPS);
    for (const p of fit.items) {
      if (fit.menu!.items.includes(p.id)) continue;
      const [a, b] = span(p.rect);
      expect(a).toBeGreaterThanOrEqual(-EPS);
      expect(b).toBeLessThanOrEqual(m0 + EPS);
    }
  });
});
