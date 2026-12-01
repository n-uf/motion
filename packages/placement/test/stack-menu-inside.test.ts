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

/** The drawn parts and the entry, in order, inside the bar, the gap between each pair exactly the stack's gap. */
function expectInsideWithGaps(fit: StackFit, gap: number): void {
  const drawn = fit.items.filter((p) => !fit.menu?.items.includes(p.id)).map((p) => span(p.rect));
  const spans = fit.menu ? [...drawn, span(fit.menu.rect)] : drawn;
  for (const [a, b] of spans) {
    expect(a).toBeGreaterThanOrEqual(-EPS);
    expect(b).toBeLessThanOrEqual(fit.length + EPS);
  }
  for (let k = 1; k < spans.length; k++) expect(spans[k]![0] - spans[k - 1]![1]).toBeCloseTo(gap, 6);
}

describe("a stack that doesn't fit stays inside its length", () => {
  // The least of the drawn parts is 238; with the start padding, the four gaps (the last one before the entry), the entry
  // and the end padding the stack needs 4 + 238 + 16 + 24 + 4 = 286 px.
  it("the » entry of a title bar whose fixed parts fill it lies inside the bar, after the last drawn part", () => {
    const fit: StackFit = fitStack(titleBar(279.4));
    expect(fit.menu?.items).toEqual(["tools", "view"]);
    expect(fit.notes).toContainEqual({ code: "overflow", over: 286 - 279.4 });
    expectInsideWithGaps(fit, 4);
  });

  it("over by more than the end padding and a gap, the entry still overlaps no drawn part", () => {
    // 21 px over: an entry pulled back to the bar's end (241 to 265) would lie over the page (226 to 254).
    const fit: StackFit = fitStack(titleBar(265));
    expect(fit.notes).toContainEqual({ code: "overflow", over: 21 });
    expectInsideWithGaps(fit, 4);
  });
});
